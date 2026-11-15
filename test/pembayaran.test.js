'use strict';
// Metode Pembayaran: admin mengisi rekening dan QRIS, Customer melihatnya saat pesanan menunggu pembayaran.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { siap, tutup, minta, form, masuk } = require('./bantu');
before(siap); after(tutup);

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

test('admin mengisi rekening dan QRIS; validasi baris tidak lengkap', async () => {
  const { kuki, csrf } = await masuk();
  const kirim = (jalur, body) => minta(jalur, { method: 'POST', body, headers: { cookie: kuki } });
  assert.strictEqual((await minta('/admin/pengaturan/pembayaran')).status, 303, 'wajib login');
  let h = await (await minta('/admin/pengaturan/pembayaran', { headers: { cookie: kuki } })).text();
  assert.match(h, /<h1>Metode Pembayaran<\/h1>/);
  assert.match(await (await minta('/admin', { headers: { cookie: kuki } })).text(), /Isi Rekening dan QRIS/);

  const salah = new URLSearchParams({ _csrf: csrf, catatan: '' });
  salah.append('bank[]', 'BRI'); salah.append('nomor[]', ''); salah.append('nama[]', 'Apotek Fiktif');
  assert.strictEqual((await kirim('/admin/pengaturan/pembayaran', salah)).status, 400);
  const huruf = new URLSearchParams({ _csrf: csrf });
  huruf.append('bank[]', 'BRI'); huruf.append('nomor[]', 'abc123'); huruf.append('nama[]', 'Apotek Fiktif');
  assert.strictEqual((await kirim('/admin/pengaturan/pembayaran', huruf)).status, 400);

  const b = new URLSearchParams({ _csrf: csrf, catatan: 'Transfer sesuai total.' });
  for (const [bank, no, nama] of [['BRI', '0123 4567 8901', 'Apotek Fiktif'], ['', '', ''], ['BCA', '9876543210', 'Pemilik Fiktif']]) { b.append('bank[]', bank); b.append('nomor[]', no); b.append('nama[]', nama); }
  assert.strictEqual((await kirim('/admin/pengaturan/pembayaran', b)).status, 303);
  const { metodeBayar } = require('../src/rute/pembayaran');
  assert.deepStrictEqual(metodeBayar().rekening.map(r => r.bank), ['BRI', 'BCA']);

  const fd = new FormData();
  fd.append('_csrf', csrf); fd.append('qris_nama', 'Apotek Fiktif'); fd.append('qris', new Blob([PNG], { type: 'image/png' }), 'qris.png');
  assert.strictEqual((await minta('/admin/pengaturan/pembayaran/qris', { method: 'POST', body: fd, headers: { cookie: kuki } })).status, 303);
  const q = metodeBayar().qris;
  assert.match(q, /^[a-f0-9]{24}\.png$/);
  assert.strictEqual((await minta('/gambar/qris/' + q)).status, 200, 'QRIS aktif dapat dibuka Customer');
  assert.strictEqual((await minta('/gambar/qris/aaaaaaaaaaaaaaaaaaaaaaaa.png')).status, 404);
  h = await (await minta('/admin/pengaturan/pembayaran', { headers: { cookie: kuki } })).text();
  assert.match(h, /value="0123 4567 8901"/);
  assert.doesNotMatch(await (await minta('/admin', { headers: { cookie: kuki } })).text(), /Isi Rekening dan QRIS/);
});

test('Customer melihat rekening dan QRIS pada pesanan menunggu pembayaran', async () => {
  const { db } = require('../src/db');
  const { infoBayar } = require('../src/rute/pembayaran');
  const html = infoBayar({ total: 35000, nomor: 'AMB-9' });
  assert.match(html, /Rp35\.000/);
  assert.match(html, /0123 4567 8901/);
  assert.match(html, /data-salin="012345678901"/);
  assert.match(html, /\/gambar\/qris\//);
  assert.match(html, /AMB-9/);

  // admin mengonfirmasi tanpa menulis instruksi: instruksi bawaan dipakai
  const { kuki, csrf } = await masuk();
  const pid = Number(db.prepare("INSERT INTO produk (nama, golongan, tampil, harga_jual) VALUES ('Termometer Bayar', 'non_obat', 1, 35000)").run().lastInsertRowid);
  db.prepare("INSERT INTO batch (produk_id, kedaluwarsa, jumlah, harga_beli, sumber) VALUES (?, '2030-01-01', 5, 20000, 'awal')").run(pid);
  const mid = Number(db.prepare("INSERT INTO member (whatsapp, jenis_kelamin, hash, terdaftar) VALUES ('+6281200009999', 'perempuan', 'x', ?)").run(Date.now()).lastInsertRowid);
  const oid = Number(db.prepare("INSERT INTO pesanan_ambil (token, member_id, produk_id, jumlah, dibuat, status) VALUES (?, ?, ?, 2, ?, 'baru')").run('z'.repeat(48), mid, pid, Date.now()).lastInsertRowid);
  const r = await minta('/admin/pesanan', { method: 'POST', body: form({ _csrf: csrf, id: String(oid), aksi: 'konfirmasi', instruksi: '', alasan: '' }), headers: { cookie: kuki } });
  assert.strictEqual(r.status, 303);
  const o = db.prepare('SELECT status, instruksi FROM pesanan_ambil WHERE id = ?').get(oid);
  assert.strictEqual(o.status, 'bayar');
  assert.match(o.instruksi, /Rp70\.000/);
});
