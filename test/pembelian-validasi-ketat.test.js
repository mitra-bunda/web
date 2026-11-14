'use strict';
// Regresi PR #28/#19: input pembelian yang tidak sah ditolak utuh, bukan diam-diam dibuang atau dinormalisasi.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { siap, tutup, minta, form, masuk } = require('./bantu');
before(siap); after(tutup);

const jumlahPembelian = (db) => db.prepare('SELECT COUNT(*) n FROM pembelian').get().n;

function faktur(csrf, ubah = {}, baris = [['', '1', '1000']]) {
  const b = new URLSearchParams({ _csrf: csrf, pemasok_baru: 'PBF Validasi', no_faktur: '', tanggal: '2026-11-01', cara_bayar: 'tunai', ...ubah });
  for (const [pid, jml, hrg, ed] of baris) {
    b.append('produk_id[]', pid); b.append('jumlah[]', jml); b.append('harga[]', hrg); b.append('kedaluwarsa[]', ed || '');
  }
  return b;
}

test('pembelian menolak tanggal kalender tidak sah, ID produk rusak, dan baris kosong', async () => {
  const { kuki, csrf } = await masuk();
  const { db } = require('../src/db');
  const pid = String(db.prepare("INSERT INTO produk (nama, harga_jual) VALUES ('Validasi Ketat', 2000)").run().lastInsertRowid);
  const kirim = (body) => minta('/admin/pembelian/baru', { method: 'POST', body, headers: { cookie: kuki } });
  const awal = jumlahPembelian(db);

  assert.strictEqual((await kirim(faktur(csrf, { tanggal: '2026-02-30' }, [[pid, '1', '1000']]))).status, 422);
  assert.strictEqual((await kirim(faktur(csrf, {}, [[pid + 'abc', '1', '1000']]))).status, 422);
  assert.strictEqual((await kirim(faktur(csrf, {}, [['-1', '1', '1000']]))).status, 422);
  // baris kedua tanpa produk tidak boleh dibuang diam-diam
  assert.strictEqual((await kirim(faktur(csrf, {}, [[pid, '1', '1000'], ['', '2', '500']]))).status, 422);
  // nilai per baris melebihi batas bilangan aman ditolak
  assert.strictEqual((await kirim(faktur(csrf, {}, [[pid, '9007199254740991', '2']]))).status, 422);
  assert.strictEqual(jumlahPembelian(db), awal);

  // input sah tanpa nomor faktur tetap diterima dengan nomor internal
  const ok = await kirim(faktur(csrf, {}, [[pid, '2', '1000', '2028-01-31']]));
  assert.strictEqual(ok.status, 303, await ok.text());
  assert.strictEqual(jumlahPembelian(db), awal + 1);
  assert.match(db.prepare('SELECT no_faktur FROM pembelian ORDER BY id DESC LIMIT 1').get().no_faktur, /^INT-/);
});

test('pelunasan utang menolak nominal yang tidak berbentuk rupiah bulat', async () => {
  const { kuki, csrf } = await masuk();
  const { db } = require('../src/db');
  const pid = String(db.prepare("INSERT INTO produk (nama, harga_jual) VALUES ('Validasi Utang', 2000)").run().lastInsertRowid);
  const r = await minta('/admin/pembelian/baru', { method: 'POST', headers: { cookie: kuki },
    body: faktur(csrf, { no_faktur: 'VU-1', cara_bayar: 'utang', jatuh_tempo: '2026-12-01' }, [[pid, '10', '1000']]) });
  assert.strictEqual(r.status, 303);
  const bid = Number(r.headers.get('location').match(/pembelian\/(\d+)/)[1]);
  const utang = () => db.prepare('SELECT total - terbayar n FROM pembelian WHERE id = ?').get(bid).n;
  for (const jumlah of ['-1000', 'Rp1000', '1e3', '1,5']) {
    await minta(`/admin/pembelian/${bid}/bayar`, { method: 'POST', headers: { cookie: kuki }, body: form({ _csrf: csrf, jumlah, tanggal: '2026-11-10', cara: 'tunai' }) });
    assert.strictEqual(utang(), 10000, `nominal ${jumlah} seharusnya ditolak`);
  }
  await minta(`/admin/pembelian/${bid}/bayar`, { method: 'POST', headers: { cookie: kuki }, body: form({ _csrf: csrf, jumlah: '10000', tanggal: '2026-02-31', cara: 'tunai' }) });
  assert.strictEqual(utang(), 10000, 'tanggal tidak sah seharusnya ditolak');
  await minta(`/admin/pembelian/${bid}/bayar`, { method: 'POST', headers: { cookie: kuki }, body: form({ _csrf: csrf, jumlah: '10.000', tanggal: '2026-11-10', cara: 'tunai' }) });
  assert.strictEqual(utang(), 0);
});
