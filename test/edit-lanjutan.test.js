'use strict';
// Lanjutan Tahap 2: Invoice Manual, Tutup Kasir, pembatalan Stok Opname/Pemusnahan, koreksi harga pembelian terpakai.
const assert = require('node:assert/strict');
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
const jual = (pid, n, extra = {}) => {
  const j = form({ _csrf: csrf, cara: 'tunai', diskon: '0', pelanggan: 'Customer Fiktif', dibayar: '999999', ...extra });
  j.append('produk_id[]', String(pid)); j.append('jumlah[]', String(n));
  return minta('/admin/penjualan', { method: 'POST', body: j, headers: { cookie: kuki } });
};

test('Invoice Manual: edit rincian menyesuaikan piutang; pembayaran bisa dibatalkan', async () => {
  const r = await kirim('/admin/invoice', { pihak: 'Klinik Fiktif Sehat', tanggal: hariIni(), 'keterangan[]': ['Jasa cek gula', '', '', '', '', ''], 'jumlah[]': ['10', '', '', '', '', ''], 'harga[]': ['20000', '', '', '', '', ''] });
  assert.equal(r.status, 303, await r.text());
  const id = Number(/invoice\/(\d+)/.exec(r.headers.get('location'))[1]);
  assert.equal(saldo('1-103'), 200000);
  const e = await kirim(`/admin/invoice/${id}/edit`, { tanggal: hariIni(), alasan: 'Tambah jasa', 'keterangan[]': ['Jasa cek gula', 'Jasa tensi', '', '', '', ''], 'jumlah[]': ['10', '5', '', '', '', ''], 'harga[]': ['20000', '10000', '', '', '', ''] });
  assert.equal(e.status, 303, await e.text());
  assert.equal(db.prepare('SELECT total, pihak FROM invoice_manual WHERE id = ?').get(id).total, 250000);
  assert.equal(saldo('1-103'), 250000);
  assert.equal(saldo('4-109'), -250000);

  assert.equal((await kirim(`/admin/invoice/${id}/bayar`, { tanggal: hariIni(), jumlah: '100000', cara: 'tunai' })).status, 303);
  const turun = await kirim(`/admin/invoice/${id}/edit`, { tanggal: hariIni(), alasan: 'x', 'keterangan[]': ['Jasa', '', '', '', '', ''], 'jumlah[]': ['1', '', '', '', '', ''], 'harga[]': ['50000', '', '', '', '', ''] });
  assert.equal(turun.status, 422, 'total tidak boleh di bawah yang sudah dibayar');
  const bid = db.prepare('SELECT id FROM invoice_manual_bayar WHERE invoice_id = ?').get(id).id;
  assert.equal((await kirim(`/admin/invoice/${id}/bayar/${bid}/batal`, { alasan: 'Transfer gagal' })).status, 303);
  assert.equal(db.prepare('SELECT terbayar FROM invoice_manual WHERE id = ?').get(id).terbayar, 0);
  assert.equal(saldo('1-103'), 250000);
  assert.equal((await ambil(`/admin/invoice/${id}/kuitansi/${bid}`)).status, 303, 'kuitansi pembayaran batal tidak dicetak');
  seimbang();
});

test('Tutup Kasir: koreksi uang fisik menghitung ulang jurnal selisih', async () => {
  const pid = Number(db.prepare("INSERT INTO produk (nama, harga_beli, harga_jual) VALUES ('Obat Kasir Fiktif', 500, 1000)").run().lastInsertRowid);
  db.prepare("INSERT INTO batch (produk_id, kedaluwarsa, jumlah, harga_beli) VALUES (?, '2030-01-01', 50, 500)").run(pid);
  assert.equal((await jual(pid, 10)).status, 303);
  const tunai = db.prepare("SELECT SUM(total) n FROM penjualan WHERE tanggal = ? AND cara = 'tunai' AND batal = 0").get(hariIni()).n;
  assert.equal((await kirim('/admin/penjualan/tutup', { modal_awal: '0', kas_fisik: String(tunai - 2000), catatan: 'Kurang' })).status, 303);
  assert.equal(saldo('5-299'), 2000);
  const t = db.prepare('SELECT id FROM tutup_kasir WHERE tanggal = ?').get(hariIni()).id;
  assert.equal((await kirim(`/admin/penjualan/tutup/${t}/edit`, { modal_awal: '0', kas_fisik: String(tunai + 500), catatan: 'Ternyata lebih', alasan: 'Salah hitung' })).status, 303);
  assert.equal(saldo('5-299'), 0);
  assert.equal(saldo('4-109') <= -500, true);
  assert.equal(db.prepare('SELECT selisih FROM tutup_kasir WHERE id = ?').get(t).selisih, 500);
  seimbang();
});

test('Stok opname dan pemusnahan bisa dibatalkan; stok dan jurnal kembali', async () => {
  const pid = Number(db.prepare("INSERT INTO produk (nama, harga_beli, harga_jual) VALUES ('Salep Opname Fiktif', 1000, 2000)").run().lastInsertRowid);
  const batch = Number(db.prepare("INSERT INTO batch (produk_id, kedaluwarsa, jumlah, harga_beli) VALUES (?, '2030-01-01', 20, 1000)").run(pid).lastInsertRowid);
  const ed = Number(db.prepare("INSERT INTO batch (produk_id, kedaluwarsa, jumlah, harga_beli) VALUES (?, '2020-01-01', 4, 1000)").run(pid).lastInsertRowid);
  const awal5206 = saldo('5-206'), awal5204 = saldo('5-204');
  assert.equal((await kirim('/admin/opname', { tanggal: hariIni(), saksi: 'Petugas Fiktif', 'batch_id[]': batch, 'fisik[]': '17' })).status, 303);
  assert.equal(stok(pid), 21);
  assert.equal(saldo('5-206'), awal5206 + 3000);
  const so = db.prepare("SELECT id FROM opname WHERE jenis = 'opname' ORDER BY id DESC").get().id;
  assert.equal((await kirim(`/admin/opname/${so}/batal`, { alasan: 'Salah rak' })).status, 303);
  assert.equal(stok(pid), 24);
  assert.equal(saldo('5-206'), awal5206);
  assert.equal((await kirim(`/admin/opname/${so}/batal`, { alasan: 'Lagi' })).status, 422);

  assert.equal((await kirim('/admin/opname/musnah', { tanggal: hariIni(), saksi: 'Saksi Fiktif', lokasi: 'Gudang', cara: 'dihancurkan', 'batch_id[]': ed })).status, 303);
  assert.equal(saldo('5-204'), awal5204 + 4000);
  const bap = db.prepare("SELECT id FROM opname WHERE jenis = 'musnah' ORDER BY id DESC").get().id;
  assert.equal((await kirim(`/admin/opname/${bap}/batal`, { alasan: 'Belum jadi dimusnahkan' })).status, 303);
  assert.equal(db.prepare('SELECT jumlah FROM batch WHERE id = ?').get(ed).jumlah, 4);
  assert.equal(saldo('5-204'), awal5204);
  // Kartu Stok tetap cocok dengan stok sistem.
  assert.match(await (await ambil(`/admin/produk/${pid}/kartu-stok`)).text(), /Salep Opname Fiktif/);
  seimbang();
});

test('Koreksi harga pembelian yang sebagian stoknya sudah terjual', async () => {
  const pid = Number(db.prepare("INSERT INTO produk (nama, harga_beli, harga_jual, satuan) VALUES ('Vitamin Harga Fiktif', 1000, 3000, 'botol')").run().lastInsertRowid);
  const r = await kirim('/admin/pembelian/baru', { pemasok_baru: 'PT Harga Fiktif', no_faktur: 'H-1', tanggal: hariIni(), cara_bayar: 'utang', jatuh_tempo: '2099-01-01',
    mode_ppn: 'termasuk', 'produk_id[]': pid, 'jumlah[]': '10', 'harga[]': '1.000', 'no_batch[]': 'H1', 'kedaluwarsa[]': '2030-01-01' });
  const id = Number(/pembelian\/(\d+)/.exec(r.headers.get('location'))[1]);
  // Hanya batch faktur ini yang tersedia sehingga penjualan pasti mengambil darinya.
  assert.equal((await jual(pid, 4)).status, 303);
  const rinci = await (await ambil(`/admin/pembelian/${id}`)).text();
  assert.match(rinci, /Koreksi Harga/);
  assert.doesNotMatch(rinci, /Edit Pembelian/);
  const persediaan = saldo('1-104'), hpp = saldo('5-101'), utang = saldo('2-101');
  const e = await kirim(`/admin/pembelian/${id}/koreksi-harga`, { 'produk_id[]': pid, 'harga[]': '1.200', alasan: 'Harga faktur salah ketik' });
  assert.equal(e.status, 303, await e.text());
  assert.equal(saldo('1-104'), persediaan + 6 * 200);
  assert.equal(saldo('5-101'), hpp + 4 * 200);
  assert.equal(saldo('2-101'), utang - 10 * 200);
  assert.equal(db.prepare('SELECT total FROM pembelian WHERE id = ?').get(id).total, 12000);
  assert.equal(db.prepare('SELECT hpp_satuan FROM penjualan_baris WHERE produk_id = ?').get(pid).hpp_satuan, 1200);
  seimbang();
});

test('Koreksi harga faktur berdiskon dan berongkir: biaya dibagi ulang, nilai stok sesuai batch, jurnal seimbang', async () => {
  const a = Number(db.prepare("INSERT INTO produk (nama, harga_beli, harga_jual, satuan) VALUES ('Sirup Diskon Fiktif', 1000, 5000, 'botol')").run().lastInsertRowid);
  const b = Number(db.prepare("INSERT INTO produk (nama, harga_beli, harga_jual, satuan) VALUES ('Kapsul Ongkir Fiktif', 1000, 5000, 'strip')").run().lastInsertRowid);
  const r = await kirim('/admin/pembelian/baru', { pemasok_baru: 'PT Diskon Fiktif', no_faktur: 'D-1', tanggal: hariIni(), cara_bayar: 'utang', jatuh_tempo: '2099-01-01',
    mode_ppn: 'terpisah', ppn: '1.100', diskon_faktur: '1.000', ongkir: '600',
    'produk_id[]': [a, b], 'jumlah[]': ['10', '5'], 'harga[]': ['1.000', '1.000'], 'no_batch[]': ['S1', 'K1'], 'kedaluwarsa[]': ['2030-01-01', '2030-01-01'] });
  assert.equal(r.status, 303, await r.text());
  const id = Number(/pembelian\/(\d+)/.exec(r.headers.get('location'))[1]);
  assert.equal(db.prepare('SELECT total FROM pembelian WHERE id = ?').get(id).total, 15000 - 1000 + 600 + 1100);
  assert.equal((await jual(a, 3)).status, 303);
  const nilaiBatch = () => db.prepare('SELECT SUM(bt.jumlah * bt.harga_beli) n FROM pembelian_baris pb JOIN batch bt ON bt.id = pb.batch_id WHERE pb.pembelian_id = ?').get(id).n;
  const persediaan = saldo('1-104'), stokAwal = nilaiBatch(), utang = saldo('2-101');
  const form1 = await (await ambil(`/admin/pembelian/${id}/koreksi-harga`)).text();
  assert.match(form1, /name="harga\[\]" inputmode="numeric" required value="1000"/);
  const e = await kirim(`/admin/pembelian/${id}/koreksi-harga`, { 'produk_id[]': [a, b], 'harga[]': ['1.300', '1.000'], alasan: 'Harga sirup salah' });
  assert.equal(e.status, 303, await e.text());
  const totalBaru = 13000 + 5000 - 1000 + 600 + 1100;
  assert.equal(db.prepare('SELECT total FROM pembelian WHERE id = ?').get(id).total, totalBaru);
  assert.equal(saldo('2-101'), utang - (totalBaru - 15700));
  assert.equal(saldo('1-104') - persediaan, nilaiBatch() - stokAwal, 'perubahan persediaan sama dengan perubahan nilai batch');
  seimbang();
});
