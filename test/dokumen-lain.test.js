'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { siap, tutup, minta, masuk } = require('./bantu');
before(siap); after(tutup);
const { db } = require('../src/db');
const saldo = (a) => db.prepare('SELECT COALESCE(SUM(debit)-SUM(kredit),0) n FROM jurnal_baris WHERE akun_kode = ?').get(a).n;
const ambil = (url, kuki) => minta(url, { headers: { cookie: kuki } });
const kirim = (url, kuki, b) => minta(url, { method: 'POST', body: b instanceof URLSearchParams ? b : new URLSearchParams(b), headers: { cookie: kuki } });

test('etiket, salinan resep, dan surat jalan dari penjualan', async () => {
  const { kuki, csrf } = await masuk();
  const pid = Number(db.prepare("INSERT INTO produk (nama, golongan, harga_jual) VALUES ('Amoksisilin Uji', 'keras', 5000)").run().lastInsertRowid);
  db.prepare("INSERT INTO batch (produk_id, kedaluwarsa, jumlah, harga_beli) VALUES (?, '2030-01-01', 10, 3000)").run(pid);
  const b = new URLSearchParams({ _csrf: csrf, pelanggan: 'Customer Uji', cara: 'tunai', diskon: '0', dibayar: '10000', dokter: 'dr. Fiktif', pasien: 'Pasien Fiktif', tanggal_resep: '2026-11-01' });
  b.append('produk_id[]', String(pid)); b.append('jumlah[]', '2');
  const r = await kirim('/admin/penjualan', kuki, b);
  assert.strictEqual(r.status, 303, await r.text());
  const id = db.prepare('SELECT id FROM penjualan ORDER BY id DESC').get().id;
  const kosong = await kirim(`/admin/penjualan/${id}/etiket`, kuki, { _csrf: csrf, 'produk_id[]': String(pid), 'jenis[]': 'dalam', 'aturan[]': '' });
  assert.strictEqual(kosong.status, 422);
  assert.strictEqual((await kirim(`/admin/penjualan/${id}/etiket`, kuki, { _csrf: csrf, 'produk_id[]': String(pid), 'jenis[]': 'dalam', 'aturan[]': '3 x sehari 1 kapsul' })).status, 303);
  const e = await (await ambil(`/admin/penjualan/${id}/etiket/cetak`, kuki)).text();
  assert.match(e, /3 x sehari 1 kapsul/); assert.match(e, /OBAT DALAM/); assert.match(e, /Pasien Fiktif/);
  const sr = await (await ambil(`/admin/penjualan/${id}/salinan-resep`, kuki)).text();
  assert.match(sr, /SALINAN RESEP/); assert.match(sr, /dr\. Fiktif/); assert.match(sr, /det/);
  assert.match(await (await ambil(`/admin/penjualan/${id}/surat-jalan`, kuki)).text(), /SURAT JALAN/);
});

test('retur ke Supplier memotong utang, mengurangi stok, dan menjurnal; melebihi stok ditolak', async () => {
  const { kuki, csrf } = await masuk();
  const s = Number(db.prepare("INSERT INTO pemasok (nama) VALUES ('PBF Retur Fiktif')").run().lastInsertRowid);
  const pid = Number(db.prepare("INSERT INTO produk (nama) VALUES ('Retur Uji')").run().lastInsertRowid);
  const bid = Number(db.prepare("INSERT INTO batch (produk_id, kedaluwarsa, jumlah, harga_beli, sumber) VALUES (?, '2030-01-01', 10, 2000, 'pembelian')").run(pid).lastInsertRowid);
  const fid = Number(db.prepare("INSERT INTO pembelian (pemasok_id, no_faktur, tanggal, total, terbayar, cara_bayar, jatuh_tempo) VALUES (?, 'F-RTR-1', '2026-11-01', 20000, 0, 'utang', '2026-12-01')").run(s).lastInsertRowid);
  db.prepare("INSERT INTO pembelian_baris (pembelian_id, produk_id, batch_id, jumlah, harga) VALUES (?, ?, ?, 10, 2000)").run(fid, pid, bid);
  const u = saldo('2-101'), p = saldo('1-104');
  const formRetur = await (await ambil(`/admin/pembelian/${fid}/retur`, kuki)).text();
  const kunci = formRetur.match(/name="kunci_permintaan" value="([^"]+)"/)[1];
  const lebih = await kirim(`/admin/pembelian/${fid}/retur`, kuki, { _csrf: csrf, kunci_permintaan: kunci, tanggal: '2026-11-10', penyelesaian: 'potong_utang', alasan: 'Kemasan rusak', 'batch_id[]': String(bid), 'jumlah[]': '11' });
  assert.strictEqual(lebih.status, 422);
  const dataRetur = { _csrf: csrf, kunci_permintaan: kunci, tanggal: '2026-11-10', penyelesaian: 'potong_utang', alasan: 'Kemasan rusak', 'batch_id[]': String(bid), 'jumlah[]': '3' };
  const ok = await kirim(`/admin/pembelian/${fid}/retur`, kuki, dataRetur);
  const ulang = await kirim(`/admin/pembelian/${fid}/retur`, kuki, dataRetur);
  assert.equal(ulang.status, 303);
  assert.equal(ulang.headers.get('location'), ok.headers.get('location'));
  assert.strictEqual(ok.status, 303, await ok.text());
  assert.strictEqual(db.prepare('SELECT jumlah FROM batch WHERE id = ?').get(bid).jumlah, 7);
  assert.strictEqual(db.prepare('SELECT terbayar FROM pembelian WHERE id = ?').get(fid).terbayar, 6000);
  assert.strictEqual(saldo('2-101') - u, 6000); assert.strictEqual(saldo('1-104') - p, -6000);
  const rid = db.prepare('SELECT id FROM retur_pemasok ORDER BY id DESC').get().id;
  assert.match(await (await ambil(`/admin/retur/${rid}/cetak`, kuki)).text(), /NOTA RETUR PEMBELIAN/);
  assert.match(await (await ambil(`/admin/produk/${pid}/kartu-stok`, kuki)).text(), /Retur ke Supplier RTR\//);
});

test('kuitansi cicilan, laporan prekursor, dan bahan SPT tersedia', async () => {
  const { kuki, csrf } = await masuk();
  const b = new URLSearchParams({ _csrf: csrf, pihak: 'Klinik Cicilan Fiktif', tanggal: '2026-11-01', 'keterangan[]': 'Jasa', 'jumlah[]': '1', 'harga[]': '100000' });
  await kirim('/admin/invoice', kuki, b);
  const v = db.prepare('SELECT id FROM invoice_manual ORDER BY id DESC').get().id;
  await kirim(`/admin/invoice/${v}/bayar`, kuki, { _csrf: csrf, tanggal: '2026-11-02', jumlah: '40000', cara: 'tunai' });
  const bid = db.prepare('SELECT id FROM invoice_manual_bayar ORDER BY id DESC').get().id;
  const k = await (await ambil(`/admin/invoice/${v}/kuitansi/${bid}`, kuki)).text();
  assert.match(k, /Cicilan ke-1/); assert.match(k, /Rp60\.000/);
  const pk = await (await ambil('/admin/penjualan/kepatuhan?golongan=keras&awal=2026-01-01', kuki)).text();
  assert.match(pk, /Laporan Pemakaian Obat Keras/);
  const spt = await ambil('/admin/akuntansi/spt?tahun=2026', kuki);
  assert.strictEqual(spt.status, 200); assert.match(await spt.text(), /Jumlah peredaran bruto setahun/);
});

test('penanda OOT hanya untuk obat keras dan muncul di laporan OOT', async () => {
  const { kuki, csrf } = await masuk();
  const kirimProduk = (nama, golongan) => minta('/admin/produk/baru', { method: 'POST', headers: { cookie: kuki },
    body: new URLSearchParams({ _csrf: csrf, nama, golongan, oot: '1', satuan: 'strip', harga_beli: '1000', harga_jual: '2000', stok_awal: '5', kedaluwarsa: '2030-01-01' }) });
  assert.strictEqual((await kirimProduk('Tramadol Uji', 'keras')).status, 303);
  assert.strictEqual((await kirimProduk('Vitamin Bukan OOT', 'bebas')).status, 303);
  assert.strictEqual(db.prepare("SELECT oot FROM produk WHERE nama = 'Tramadol Uji'").get().oot, 1);
  assert.strictEqual(db.prepare("SELECT oot FROM produk WHERE nama = 'Vitamin Bukan OOT'").get().oot, 0);
  const h = await (await ambil('/admin/penjualan/kepatuhan?golongan=oot&awal=2020-01-01', kuki)).text();
  assert.match(h, /Obat-Obat Tertentu/); assert.match(h, /Tramadol Uji/); assert.doesNotMatch(h, /Vitamin Bukan OOT/);
});
