'use strict';
// Tahap 2: edit transaksi lintas fitur. Dokumen, stok, dan jurnal ikut disesuaikan; jurnal lama dibalik.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { before, after, test } = require('node:test');
const { siap, tutup, minta, form, masuk } = require('./bantu');

let db, kuki, csrf, hariIni;
before(async () => {
  await siap();
  ({ db } = require('../src/db'));
  ({ hariIni } = require('../src/rute/produk'));
  ({ kuki, csrf } = await masuk());
});
after(tutup);

const kirim = (j, data) => {
  const f = form({ _csrf: csrf });
  for (const [k, v] of Object.entries(data)) [].concat(v).forEach(x => f.append(k, String(x)));
  return minta(j, { method: 'POST', headers: { cookie: kuki }, body: f });
};
const ambil = (j) => minta(j, { headers: { cookie: kuki } });
const saldo = (akun) => db.prepare('SELECT COALESCE(SUM(debit) - SUM(kredit), 0) n FROM jurnal_baris WHERE akun_kode = ?').get(akun).n;
const seimbang = () => { const r = db.prepare('SELECT SUM(debit) d, SUM(kredit) k FROM jurnal_baris').get(); assert.equal(r.d, r.k); };
const stok = (pid) => db.prepare('SELECT COALESCE(SUM(jumlah), 0) n FROM batch WHERE produk_id = ?').get(pid).n;

test('Keuangan: edit nominal dan akun membalik jurnal lama; batal mengembalikan saldo', async () => {
  const r = await kirim('/admin/keuangan/baru', { kunci: randomUUID(), jenis: 'biaya', tanggal: hariIni(), dana: '1-101', beban: '5-202', jumlah: '300000', catatan: 'Sewa fiktif' });
  assert.equal(r.status, 303);
  const id = Number(/bukti\/(\d+)/.exec(r.headers.get('location'))[1]);
  const kas = saldo('1-101');
  const e = await kirim(`/admin/keuangan/${id}/edit`, { tanggal: hariIni(), dana: '1-102', beban: '5-203', jumlah: '250000', catatan: 'Listrik fiktif', alasan: 'Salah kategori' });
  assert.equal(e.status, 303);
  assert.equal(saldo('1-101'), kas + 300000);
  assert.equal(saldo('1-102'), -250000);
  assert.equal(saldo('5-202'), 0);
  assert.equal(saldo('5-203'), 250000);
  seimbang();
  const buku = await (await ambil('/admin/keuangan')).text();
  assert.match(buku, /Listrik fiktif/);
  assert.doesNotMatch(buku, /Sewa fiktif/);
  assert.match(await (await ambil(`/admin/keuangan/bukti/${id}`)).text(), /Riwayat Perubahan/);

  assert.equal((await kirim(`/admin/keuangan/${id}/batal`, { alasan: 'Dobel input' })).status, 303);
  assert.equal(saldo('1-102'), 0);
  assert.equal(saldo('5-203'), 0);
  assert.equal(db.prepare('SELECT batal FROM kas_manual WHERE id = ?').get(id).batal, 1);
  assert.equal((await kirim(`/admin/keuangan/${id}/edit`, { tanggal: hariIni(), dana: '1-101', beban: '5-202', jumlah: '1', alasan: 'x' })).status, 400);
  seimbang();
});

test('Pembelian: edit jumlah dan harga menyesuaikan stok batch, utang, dan jurnal; terkunci setelah stok terjual', async () => {
  const pid = Number(db.prepare("INSERT INTO produk (nama, harga_beli, harga_jual, satuan) VALUES ('Vitamin Edit Fiktif', 1000, 2000, 'strip')").run().lastInsertRowid);
  const r = await kirim('/admin/pembelian/baru', { pemasok_baru: 'PT Edit Fiktif', no_faktur: 'F-EDIT-1', tanggal: hariIni(), cara_bayar: 'utang', jatuh_tempo: '2099-01-01',
    'produk_id[]': pid, 'jumlah[]': '10', 'harga[]': '1.000', 'no_batch[]': 'B1', 'kedaluwarsa[]': '2030-01-01', mode_ppn: 'termasuk' });
  assert.equal(r.status, 303, await r.text());
  const id = Number(/pembelian\/(\d+)/.exec(r.headers.get('location'))[1]);
  assert.equal(stok(pid), 10);
  assert.equal(saldo('2-101'), -10000);

  const form1 = await (await ambil(`/admin/pembelian/${id}/edit`)).text();
  assert.match(form1, /Edit Pembelian/);
  assert.match(form1, /name="harga\[\]" inputmode="numeric" required value="1000"/);

  const e = await kirim(`/admin/pembelian/${id}/edit`, { pemasok_id: db.prepare('SELECT pemasok_id FROM pembelian WHERE id = ?').get(id).pemasok_id,
    no_faktur: 'F-EDIT-1', tanggal: hariIni(), cara_bayar: 'utang', jatuh_tempo: '2099-01-01', alasan: 'Jumlah datang 12',
    'produk_id[]': pid, 'jumlah[]': '12', 'harga[]': '1.100', 'no_batch[]': 'B1', 'kedaluwarsa[]': '2030-01-01', mode_ppn: 'termasuk' });
  assert.equal(e.status, 303, await e.text());
  assert.equal(stok(pid), 12);
  assert.equal(db.prepare('SELECT total FROM pembelian WHERE id = ?').get(id).total, 13200);
  assert.equal(saldo('2-101'), -13200);
  assert.equal(db.prepare('SELECT harga_beli FROM produk WHERE id = ?').get(pid).harga_beli, 1100);
  seimbang();

  // Setelah stok terjual, barang faktur tidak bisa diganti.
  const j = form({ _csrf: csrf, cara: 'tunai', diskon: '0', pelanggan: 'Customer Fiktif', dibayar: '10000' });
  j.append('produk_id[]', String(pid)); j.append('jumlah[]', '2');
  assert.equal((await minta('/admin/penjualan', { method: 'POST', body: j, headers: { cookie: kuki } })).status, 303);
  const tolak = await ambil(`/admin/pembelian/${id}/edit`);
  assert.equal(tolak.status, 303);
  assert.match(decodeURIComponent(tolak.headers.get('location')), /sudah terpakai/);
});

test('Penjualan: kurangi dan tambah barang mengembalikan stok, menghitung ulang total, HPP, dan jurnal', async () => {
  const a = Number(db.prepare("INSERT INTO produk (nama, harga_beli, harga_jual) VALUES ('Antasida Edit Fiktif', 800, 2000)").run().lastInsertRowid);
  const b = Number(db.prepare("INSERT INTO produk (nama, harga_beli, harga_jual) VALUES ('Plester Edit Fiktif', 300, 1000)").run().lastInsertRowid);
  db.prepare("INSERT INTO batch (produk_id, kedaluwarsa, jumlah, harga_beli) VALUES (?, '2030-01-01', 10, 800)").run(a);
  db.prepare("INSERT INTO batch (produk_id, kedaluwarsa, jumlah, harga_beli) VALUES (?, '2030-01-01', 5, 300)").run(b);
  const j = form({ _csrf: csrf, cara: 'tunai', diskon: '0', pelanggan: 'Customer Fiktif', dibayar: '20000' });
  j.append('produk_id[]', String(a)); j.append('jumlah[]', '5');
  const r = await minta('/admin/penjualan', { method: 'POST', body: j, headers: { cookie: kuki } });
  const id = Number(/penjualan\/(\d+)/.exec(r.headers.get('location'))[1]);
  // Harga produk diubah setelah transaksi; edit tetap memakai harga lama untuk barang yang sudah ada.
  db.prepare('UPDATE produk SET harga_jual = 2500 WHERE id = ?').run(a);
  const kas = saldo('1-101'), penj = saldo('4-101');

  const e = await kirim(`/admin/penjualan/${id}/edit`, { 'produk_id[]': [a, b], 'jumlah[]': ['3', '2'], pelanggan: 'Customer Fiktif', diskon: '500', cara: 'transfer', dibayar: '', alasan: 'Salah input jumlah' });
  assert.equal(e.status, 303, await e.text());
  const p = db.prepare('SELECT * FROM penjualan WHERE id = ?').get(id);
  assert.equal(p.subtotal, 3 * 2000 + 2 * 1000);
  assert.equal(p.total, 7500);
  assert.equal(p.hpp, 3 * 800 + 2 * 300);
  assert.equal(p.cara, 'transfer');
  assert.equal(stok(a), 7);
  assert.equal(stok(b), 3);
  assert.equal(saldo('1-101'), kas - 10000);
  assert.equal(saldo('4-101'), penj + 10000 - 8000);
  seimbang();
  assert.match(await (await ambil(`/admin/penjualan/${id}`)).text(), /Riwayat Perubahan/);

  const lebih = await kirim(`/admin/penjualan/${id}/edit`, { 'produk_id[]': [b], 'jumlah[]': ['9'], pelanggan: 'Customer Fiktif', diskon: '0', cara: 'tunai', dibayar: '99999', alasan: 'x' });
  assert.equal(lebih.status, 422);
  assert.equal(stok(b), 3, 'stok tidak berubah bila edit ditolak');
});

test('Konsinyasi: edit penerimaan titipan dan edit/batal setoran', async () => {
  const pid = Number(db.prepare("INSERT INTO produk (nama, harga_beli, harga_jual, konsinyasi) VALUES ('Madu Edit Fiktif', 0, 30000, 1)").run().lastInsertRowid);
  const t = form({ _csrf: csrf, pemasok_baru: 'CV Agent Edit Fiktif', jadwal: '14', tanggal: hariIni() });
  t.append('produk_id[]', String(pid)); t.append('jumlah[]', '10'); t.append('harga[]', '22.000'); t.append('kedaluwarsa[]', '2030-01-01');
  assert.equal((await minta('/admin/konsinyasi/terima', { method: 'POST', body: t, headers: { cookie: kuki } })).status, 303);
  const terima = db.prepare('SELECT * FROM titipan_terima ORDER BY id DESC').get();
  const tb = db.prepare('SELECT * FROM titipan_terima_baris WHERE terima_id = ?').get(terima.id);
  const e = await kirim(`/admin/konsinyasi/terima/${terima.id}/edit`, { tanggal: hariIni(), 'baris_id[]': tb.id, 'jumlah[]': '8', 'harga[]': '21000', 'no_batch[]': 'M1', 'kedaluwarsa[]': '2030-02-01', alasan: 'Datang 8' });
  assert.equal(e.status, 303, await e.text());
  assert.equal(stok(pid), 8);
  assert.equal(db.prepare('SELECT harga_beli FROM batch WHERE id = ?').get(tb.batch_id).harga_beli, 21000);

  const j = form({ _csrf: csrf, cara: 'tunai', diskon: '0', pelanggan: 'Customer Fiktif', dibayar: '60000' });
  j.append('produk_id[]', String(pid)); j.append('jumlah[]', '2');
  assert.equal((await minta('/admin/penjualan', { method: 'POST', body: j, headers: { cookie: kuki } })).status, 303);
  assert.equal((await ambil(`/admin/konsinyasi/terima/${terima.id}/edit`)).status, 303, 'terkunci setelah titipan terjual');

  const agen = terima.agen_id;
  assert.equal((await kirim(`/admin/konsinyasi/agen/${agen}/setor`, { jumlah: '42000', tanggal: hariIni(), cara: 'tunai' })).status, 303);
  const s = db.prepare('SELECT * FROM titipan_setoran ORDER BY id DESC').get();
  const utang = saldo('2-102');
  assert.equal((await kirim(`/admin/konsinyasi/setoran/${s.id}/edit`, { jumlah: '40000', tanggal: hariIni(), cara: 'transfer', alasan: 'Salah nominal' })).status, 303);
  assert.equal(saldo('2-102'), utang - 2000);
  assert.equal((await kirim(`/admin/konsinyasi/setoran/${s.id}/edit`, { jumlah: '50000', tanggal: hariIni(), cara: 'tunai', alasan: 'x' })).status, 422, 'tidak boleh melebihi kewajiban');
  assert.equal((await kirim(`/admin/konsinyasi/setoran/${s.id}/batal`, { alasan: 'Batal setor' })).status, 303);
  assert.equal(saldo('2-102'), -42000);
  const { ringkasAgen } = require('../src/rute/konsinyasi');
  assert.equal(ringkasAgen(agen).sisa, 42000);
  seimbang();
});

test('Jurnal otomatis menautkan ke formulir edit transaksi asal; bulan tertutup menolak edit', async () => {
  const km = db.prepare('SELECT id FROM kas_manual WHERE batal = 0 ORDER BY id DESC').get();
  const r = await kirim('/admin/keuangan/baru', { kunci: randomUUID(), jenis: 'modal', tanggal: '2025-06-10', dana: '1-101', jumlah: '500000' });
  const id = Number(/bukti\/(\d+)/.exec(r.headers.get('location'))[1]);
  const jid = db.prepare("SELECT id FROM jurnal WHERE sumber = 'kas_manual' AND sumber_id = ?").get(id).id;
  assert.match(await (await ambil(`/admin/akuntansi/jurnal/${jid}`)).text(), new RegExp(`/admin/keuangan/${id}/edit`));
  assert.equal((await kirim('/admin/akuntansi/tutup-bulan', { bulan: '2025-06', aksi: 'tutup' })).status, 303);
  const e = await kirim(`/admin/keuangan/${id}/edit`, { tanggal: '2025-06-10', dana: '1-101', jumlah: '400000', alasan: 'Koreksi' });
  assert.equal(e.status, 400);
  assert.match(await e.text(), /sudah ditutup/);
  assert.equal(db.prepare('SELECT jumlah FROM kas_manual WHERE id = ?').get(id).jumlah, 500000);
  void km;
});
