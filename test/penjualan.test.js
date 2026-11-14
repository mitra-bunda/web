'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { siap, tutup, minta, form, masuk } = require('./bantu');
before(siap); after(tutup);
const { db } = require('../src/db');
const { hariIni } = require('../src/rute/produk');

function produk(nama, { golongan = 'bebas', konsinyasi = 0, beli = 1000, jual = 1500, batch = [] } = {}) {
  const id = Number(db.prepare('INSERT INTO produk (nama, harga_beli, harga_jual, golongan, konsinyasi) VALUES (?, ?, ?, ?, ?)').run(nama, beli, jual, golongan, konsinyasi).lastInsertRowid);
  for (const [jumlah, ed, hb] of batch) db.prepare('INSERT INTO batch (produk_id, kedaluwarsa, jumlah, harga_beli) VALUES (?, ?, ?, ?)').run(id, ed, jumlah, hb ?? beli);
  return id;
}
async function jual(kuki, csrf, item, extra = {}) {
  const b = new URLSearchParams({ _csrf: csrf, cara: 'tunai', diskon: '0', pelanggan: 'Pelanggan Umum', ...extra });
  for (const [id, n] of item) { b.append('produk_id[]', String(id)); b.append('jumlah[]', String(n)); }
  return minta('/admin/penjualan', { method: 'POST', body: b, headers: { cookie: kuki } });
}
const saldo = (akun) => db.prepare('SELECT COALESCE(SUM(debit)-SUM(kredit),0) n FROM jurnal_baris WHERE akun_kode = ?').get(akun).n;
const seimbang = () => { const r = db.prepare('SELECT SUM(debit) d, SUM(kredit) k FROM jurnal_baris').get(); assert.strictEqual(r.d, r.k); };

test('FEFO, HPP per batch, diskon, kembalian, jurnal seimbang', async () => {
  const { kuki, csrf } = await masuk();
  const id = produk('Antasida', { jual: 2000, batch: [[5, '2030-01-01', 900], [3, '2027-01-01', 800], [10, '2020-01-01', 700]] });
  const r = await jual(kuki, csrf, [[id, 6]], { diskon: '1000', dibayar: '20000' });
  assert.strictEqual(r.status, 303, await r.text());
  const p = db.prepare('SELECT * FROM penjualan ORDER BY id DESC').get();
  assert.strictEqual(p.subtotal, 12000); assert.strictEqual(p.total, 11000); assert.strictEqual(p.hpp, 3 * 800 + 3 * 900);
  const sisa = db.prepare('SELECT kedaluwarsa, jumlah FROM batch WHERE produk_id = ? ORDER BY kedaluwarsa').all(id).map(b => b.jumlah);
  assert.deepStrictEqual(sisa, [10, 0, 2]); // batch kedaluwarsa tidak tersentuh, ED terdekat habis dulu
  assert.strictEqual(saldo('1-101'), 11000); assert.strictEqual(saldo('4-103'), 1000); assert.strictEqual(saldo('5-101'), 5100);
  seimbang();
  db.prepare("UPDATE penjualan SET pelanggan = 'Uji' WHERE id = ?").run(p.id);
  for (const j of ['nota', 'invoice', 'kuitansi']) {
    const t = await (await minta(`/admin/penjualan/${p.id}/${j}`, { headers: { cookie: kuki } })).text();
    assert.match(t, /Rp11\.000/); assert.match(t, /tidak memungut PPN|rupiah/);
  }
});
test('Customer wajib pada penjualan dan transaksi ditolak tanpa identitas', async () => {
  const { kuki, csrf } = await masuk();
  const id = produk('Produk validasi Customer', { batch: [[3, '2030-01-01']] });
  const awal = db.prepare('SELECT COUNT(*) n FROM penjualan').get().n;
  const r = await jual(kuki, csrf, [[id, 1]], { pelanggan: '', dibayar: '5000' });
  assert.strictEqual(r.status, 422);
  assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM penjualan').get().n, awal);
  assert.strictEqual(db.prepare('SELECT jumlah FROM batch WHERE produk_id = ?').get(id).jumlah, 3);
});
test('stok kurang dan uang kurang ditolak', async () => {
  const { kuki, csrf } = await masuk();
  const id = produk('Plester', { batch: [[2, '2030-01-01']] });
  assert.strictEqual((await jual(kuki, csrf, [[id, 3]], { dibayar: '99999' })).status, 422);
  assert.strictEqual((await jual(kuki, csrf, [[id, 1]], { dibayar: '100' })).status, 422);
});
test('obat keras wajib data resep dan tercatat di buku resep', async () => {
  const { kuki, csrf } = await masuk();
  const id = produk('Amoksisilin uji', { golongan: 'keras', batch: [[10, '2030-01-01']] });
  assert.strictEqual((await jual(kuki, csrf, [[id, 1]], { dibayar: '5000' })).status, 422);
  const r = await jual(kuki, csrf, [[id, 1]], { dibayar: '5000', dokter: 'Andi', pasien: 'Budi' });
  assert.strictEqual(r.status, 303);
  const buku = await (await minta('/admin/penjualan/resep', { headers: { cookie: kuki } })).text();
  assert.match(buku, /Budi/); assert.match(buku, /Andi/);
});
test('barang titipan: kewajiban ke agen, bukan persediaan', async () => {
  const { kuki, csrf } = await masuk();
  const id = produk('Minyak titipan', { konsinyasi: 1, beli: 18000, jual: 25000, batch: [[5, '2030-01-01', 18000]] });
  const sebelum = saldo('1-104');
  await jual(kuki, csrf, [[id, 2]], { cara: 'qris' });
  assert.strictEqual(saldo('1-104'), sebelum);
  assert.strictEqual(-saldo('2-102'), 36000);
  seimbang();
});
test('pembatalan mengembalikan stok dan membalik jurnal; tutup kasir mencatat selisih', async () => {
  const { kuki, csrf } = await masuk();
  const id = produk('Kasa', { jual: 5000, batch: [[4, '2030-01-01']] });
  const r = await jual(kuki, csrf, [[id, 2]], { dibayar: '10000' });
  const pid = Number(r.headers.get('location').split('/').pop());
  const kas = saldo('1-101');
  await minta(`/admin/penjualan/${pid}/batal`, { method: 'POST', body: form({ _csrf: csrf, alasan: 'Salah input' }), headers: { cookie: kuki } });
  assert.strictEqual(db.prepare('SELECT SUM(jumlah) n FROM batch WHERE produk_id = ?').get(id).n, 2);
  assert.strictEqual(db.prepare("SELECT SUM(q.jumlah) n FROM karantina_retur q JOIN batch b ON b.id = q.batch_id WHERE b.produk_id = ? AND q.status = 'karantina'").get(id).n, 2);
  assert.strictEqual(saldo('1-101'), kas - 10000);
  seimbang();
  const tunai = db.prepare("SELECT SUM(total) n FROM penjualan WHERE tanggal = ? AND cara='tunai' AND batal=0").get(hariIni()).n;
  const t = await minta('/admin/penjualan/tutup', { method: 'POST', body: form({ _csrf: csrf, modal_awal: '100000', kas_fisik: String(100000 + tunai - 500), catatan: 'Uang kembalian keliru' }), headers: { cookie: kuki } });
  assert.strictEqual(t.status, 303);
  assert.strictEqual(db.prepare('SELECT selisih FROM tutup_kasir').get().selisih, -500);
  assert.strictEqual(saldo('5-299'), 500);
  seimbang();
});

test('surat pesanan reguler & prekursor, kartu stok saldo cocok', async () => {
  const { kuki, csrf } = await masuk();
  const id = produk('Kartu uji', { jual: 3000, batch: [[10, '2030-01-01']] });
  db.prepare("UPDATE batch SET sumber = 'awal' WHERE produk_id = ?").run(id);
  const j = new URLSearchParams({ _csrf: csrf, cara: 'tunai', diskon: '0', pelanggan: 'Pelanggan Umum', dibayar: '9000' }); j.append('produk_id[]', String(id)); j.append('jumlah[]', '3');
  await minta('/admin/penjualan', { method: 'POST', body: j, headers: { cookie: kuki } });
  const k = await (await minta(`/admin/produk/${id}/kartu-stok`, { headers: { cookie: kuki } })).text();
  assert.match(k, /KARTU STOK/); assert.match(k, /Saldo akhir sesuai stok sistem: 7/);
  const pre = produk('Pseudoefedrin uji', { golongan: 'prekursor' });
  const b = new URLSearchParams({ _csrf: csrf, pemasok_baru: 'PBF Uji', alamat: 'Jl. Uji 1', jenis: 'reguler' }); b.append('produk_id[]', String(pre)); b.append('jumlah[]', '2');
  assert.strictEqual((await minta('/admin/pembelian/sp/baru', { method: 'POST', body: b, headers: { cookie: kuki } })).status, 422);
  b.set('jenis', 'prekursor');
  const r = await minta('/admin/pembelian/sp/baru', { method: 'POST', body: b, headers: { cookie: kuki } });
  assert.strictEqual(r.status, 303);
  const d = await (await minta(r.headers.get('location'), { headers: { cookie: kuki } })).text();
  assert.match(d, /SURAT PESANAN PREKURSOR FARMASI/); assert.match(d, /Dua/); assert.match(d, /SP-PREK/);
});

test('pembelian tanpa nomor faktur Supplier memakai nomor internal unik', async () => {
  const { kuki, csrf } = await masuk();
  const id = produk('Barang Pembelian Tanpa Faktur');
  const b = new URLSearchParams({
    _csrf: csrf, pemasok_baru: 'Supplier Tanpa Faktur Uji', tanggal: hariIni(),
    no_faktur: '', cara_bayar: 'tunai', mode_ppn: 'termasuk',
  });
  b.append('produk_id[]', String(id));
  b.append('jumlah[]', '2');
  b.append('harga[]', '1000');
  const res = await minta('/admin/pembelian/baru', { method: 'POST', body: b, headers: { cookie: kuki } });
  assert.strictEqual(res.status, 303, await res.text());
  const pembelian = db.prepare('SELECT no_faktur FROM pembelian ORDER BY id DESC LIMIT 1').get();
  assert.match(pembelian.no_faktur, /^INT-[a-f0-9]{24}$/);
  const pertama = pembelian.no_faktur;
  const ulang = await minta('/admin/pembelian/baru', { method: 'POST', body: b, headers: { cookie: kuki } });
  assert.strictEqual(ulang.status, 303, await ulang.text());
  const daftar = db.prepare('SELECT no_faktur FROM pembelian ORDER BY id DESC LIMIT 2').all();
  assert.equal(daftar.length, 2);
  assert.notEqual(daftar[0].no_faktur, pertama);
  assert.match(daftar[0].no_faktur, /^INT-[a-f0-9]{24}$/);
  assert.strictEqual(db.prepare('SELECT SUM(jumlah) n FROM batch WHERE produk_id = ?').get(id).n, 4);
  seimbang();
});

test('penjualan ditautkan ke Customer terdaftar lewat nomor WhatsApp; nomor tak terdaftar ditolak', async () => {
  const { kuki, csrf } = await masuk();
  const mid = Number(db.prepare("INSERT INTO member (whatsapp, jenis_kelamin, hash, terdaftar) VALUES ('+6281200001111', 'perempuan', 'x', 0)").run().lastInsertRowid);
  const id = produk('Vitamin Uji Member', { jual: 5000, batch: [[5, '2030-01-01', 3000]] });
  const salah = await jual(kuki, csrf, [[id, 1]], { dibayar: '5000', member_wa: '081299999999' });
  assert.notStrictEqual(salah.status, 303);
  const r = await jual(kuki, csrf, [[id, 1]], { dibayar: '5000', member_wa: '0812-0000-1111' });
  assert.strictEqual(r.status, 303);
  assert.strictEqual(db.prepare('SELECT member_id FROM penjualan ORDER BY id DESC').get().member_id, mid);
  assert.strictEqual(db.prepare('SELECT SUM(jumlah) n FROM batch WHERE produk_id = ?').get(id).n, 4); // gagal tidak mengurangi stok
});
