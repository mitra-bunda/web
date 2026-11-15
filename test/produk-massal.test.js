'use strict';
// Tampilkan/Sembunyikan banyak produk sekaligus; obat keras dan prekursor tidak pernah tampil.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { siap, tutup, minta, masuk } = require('./bantu');
before(siap); after(tutup);

test('produk yang dicentang ditampilkan atau disembunyikan sekaligus', async () => {
  const { kuki, csrf } = await masuk();
  const { db } = require('../src/db');
  const buat = (nama, golongan, tampil) => Number(db.prepare('INSERT INTO produk (nama, golongan, tampil, harga_jual) VALUES (?, ?, ?, 1000)').run(nama, golongan, tampil).lastInsertRowid);
  const a = buat('Massal A', 'bebas', 0), b = buat('Massal B', 'non_obat', 0), keras = buat('Massal Keras', 'keras', 0);
  const tampil = (id) => db.prepare('SELECT tampil FROM produk WHERE id = ?').get(id).tampil;

  const h = await (await minta('/admin/produk?q=Massal', { headers: { cookie: kuki } })).text();
  assert.match(h, /id="pilih-semua"/);
  assert.match(h, /Pilih Semua \(2 dari 3\)/, 'obat keras tidak bisa dicentang');
  assert.match(h, new RegExp(`name="id\\[\\]" value="${a}" form="form-massal"`));
  assert.doesNotMatch(h, new RegExp(`value="${keras}" form="form-massal"`));

  const kirim = (aksi, ids, extra = {}) => {
    const body = new URLSearchParams({ _csrf: csrf, aksi, filter: 'q=Massal', ...extra });
    for (const id of ids) body.append('id[]', String(id));
    return minta('/admin/produk/tampil-massal', { method: 'POST', body, headers: { cookie: kuki } });
  };
  // keras dikirim paksa tetap dilewati
  const r = await kirim('tampilkan', [a, b, keras]);
  assert.strictEqual(r.status, 303);
  const url = new URL(r.headers.get('location'), 'http://x');
  const lokasi = url.searchParams.toString() + ' ' + url.searchParams.get('pesan');
  assert.match(lokasi, /q=Massal/);
  assert.match(lokasi, /2 produk ditampilkan/);
  assert.match(lokasi, /1 obat keras atau prekursor dilewati/);
  assert.deepStrictEqual([tampil(a), tampil(b), tampil(keras)], [1, 1, 0]);

  await kirim('sembunyikan', [a, b]);
  assert.deepStrictEqual([tampil(a), tampil(b)], [0, 0]);

  // input tidak sah tidak mengubah apa pun
  await kirim('tampilkan', ['1 OR 1=1']);
  await kirim('hapus', [a]);
  await kirim('tampilkan', []);
  assert.deepStrictEqual([tampil(a), tampil(b)], [0, 0]);
  // tanpa token CSRF ditolak
  const tanpa = new URLSearchParams({ aksi: 'tampilkan', 'id[]': String(a) });
  assert.strictEqual((await minta('/admin/produk/tampil-massal', { method: 'POST', body: tanpa, headers: { cookie: kuki } })).status, 403);
  assert.strictEqual(tampil(a), 0);
});
