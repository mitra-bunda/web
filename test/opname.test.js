'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { siap, tutup, minta, masuk } = require('./bantu');
before(siap); after(tutup);
const { db } = require('../src/db');

const saldo = (a) => db.prepare('SELECT COALESCE(SUM(debit)-SUM(kredit),0) n FROM jurnal_baris WHERE akun_kode = ?').get(a).n;
const post = (url, kuki, b) => minta(url, { method: 'POST', body: b, headers: { cookie: kuki } });
function produk(nama, batch, konsinyasi = 0) {
  const id = Number(db.prepare('INSERT INTO produk (nama, harga_beli, harga_jual, konsinyasi) VALUES (?, 1000, 1500, ?)').run(nama, konsinyasi).lastInsertRowid);
  return [id, ...batch.map(([j, ed, hb]) => Number(db.prepare('INSERT INTO batch (produk_id, kedaluwarsa, jumlah, harga_beli) VALUES (?, ?, ?, ?)').run(id, ed, j, hb).lastInsertRowid))];
}

test('stok opname menyesuaikan batch dan menjurnal selisih kurang dan lebih', async () => {
  const { kuki, csrf } = await masuk();
  const [pid, b1, b2, b3] = produk('Opname Uji', [[10, '2030-01-01', 1000], [5, '2031-01-01', 2000], [7, '2032-01-01', 500]]);
  const b = new URLSearchParams({ _csrf: csrf, tanggal: '2026-11-10', saksi: 'Petugas Fiktif', lokasi: 'Rak A' });
  for (const [id, f] of [[b1, '8'], [b2, '6'], [b3, '']]) { b.append('batch_id[]', String(id)); b.append('fisik[]', f); }
  const r = await post('/admin/opname', kuki, b);
  assert.strictEqual(r.status, 303, await r.text());
  assert.deepStrictEqual([b1, b2, b3].map(i => db.prepare('SELECT jumlah FROM batch WHERE id = ?').get(i).jumlah), [8, 6, 7]);
  assert.strictEqual(saldo('5-206'), 0); // kurang 2000, lebih 2000
  const o = db.prepare("SELECT * FROM opname WHERE jenis = 'opname' ORDER BY id DESC").get();
  assert.strictEqual(o.nilai, 0); assert.match(o.nomor, /^SO\/202611\/\d{3}$/);
  const kartu = await (await minta(`/admin/produk/${pid}/kartu-stok`, { headers: { cookie: kuki } })).text();
  assert.match(kartu, /Stok opname SO\//); assert.match(kartu, /Saldo akhir sesuai stok sistem: 21/);
  const ba = await (await minta(`/admin/opname/${o.id}/cetak`, { headers: { cookie: kuki } })).text();
  assert.match(ba, /BERITA ACARA STOK OPNAME/); assert.doesNotMatch(ba, /—/);
});

test('pemusnahan hanya untuk batch kedaluwarsa milik apotek; jurnal beban kedaluwarsa', async () => {
  const { kuki, csrf } = await masuk();
  const [, lama, baru] = produk('ED Uji', [[4, '2020-01-01', 1500], [3, '2030-01-01', 1500]]);
  const [, titip] = produk('Titipan ED', [[2, '2020-01-01', 900]], 1);
  const awal = saldo('5-204');
  const tolak = await post('/admin/opname/musnah', kuki, new URLSearchParams({ _csrf: csrf, tanggal: '2026-11-10', cara: 'dibakar', lokasi: 'Halaman belakang', saksi: 'Saksi Fiktif', 'batch_id[]': String(baru) }));
  assert.strictEqual(tolak.status, 422);
  const tolak2 = await post('/admin/opname/musnah', kuki, new URLSearchParams({ _csrf: csrf, tanggal: '2026-11-10', cara: 'dibakar', lokasi: 'Halaman belakang', saksi: 'Saksi Fiktif', 'batch_id[]': String(titip) }));
  assert.strictEqual(tolak2.status, 422);
  const r = await post('/admin/opname/musnah', kuki, new URLSearchParams({ _csrf: csrf, tanggal: '2026-11-10', cara: 'dibakar', lokasi: 'Halaman belakang', saksi: 'Saksi Fiktif', 'batch_id[]': String(lama) }));
  assert.strictEqual(r.status, 303);
  assert.strictEqual(db.prepare('SELECT jumlah FROM batch WHERE id = ?').get(lama).jumlah, 0);
  assert.strictEqual(saldo('5-204') - awal, 6000);
  const t = db.prepare('SELECT SUM(debit) d, SUM(kredit) k FROM jurnal_baris').get(); assert.strictEqual(t.d, t.k);
  const o = db.prepare("SELECT id FROM opname WHERE jenis = 'musnah' ORDER BY id DESC").get();
  const ba = await (await minta(`/admin/opname/${o.id}/cetak`, { headers: { cookie: kuki } })).text();
  assert.match(ba, /BERITA ACARA PEMUSNAHAN/); assert.match(ba, /Saksi Fiktif/);
});
