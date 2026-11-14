'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { siap, tutup, minta, form, masuk } = require('./bantu');
before(siap); after(tutup);
const { db } = require('../src/db');

test('impor katalog, situs publik menampilkan produk bebas saja, toggle tampil', async () => {
  const { kuki, csrf } = await masuk();
  const r = await minta('/admin/produk/impor-katalog', { method: 'POST', body: form({ _csrf: csrf }), headers: { cookie: kuki } });
  assert.strictEqual(r.status, 303);
  const n = db.prepare('SELECT COUNT(*) n FROM produk').get().n;
  assert.ok(n >= 300);
  assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM produk WHERE tampil = 1').get().n, 0); // hasil impor tersembunyi
  assert.doesNotMatch(await (await minta('/?q=Panadol')).text(), /Panadol Biru/);
  db.prepare('UPDATE produk SET tampil = 1').run(); // admin menampilkan
  await minta('/admin/produk/impor-katalog', { method: 'POST', body: form({ _csrf: csrf }), headers: { cookie: kuki } });
  assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM produk').get().n, n); // tidak dobel
  const h = await (await minta('/?q=Panadol')).text(); const awal = await (await minta('/')).text(); assert.match(awal, /Cek Kolesterol Total/);
  assert.match(h, /Panadol Biru/); assert.match(h, /Cek Kolesterol Total/); assert.match(h, /wa\.me\/62881025491304/);
  assert.doesNotMatch(h, /Amoksisilin/); // obat keras tidak diiklankan
  assert.doesNotMatch(h, /\sstyle=|<style|<script>/);
  const id = db.prepare("SELECT id FROM produk WHERE nama LIKE 'Panadol Biru%'").get().id;
  await minta(`/admin/produk/${id}/tampil`, { method: 'POST', body: form({ _csrf: csrf }), headers: { cookie: kuki } });
  assert.doesNotMatch(await (await minta('/?q=Panadol')).text(), /Panadol Biru/);
  // obat keras dipaksa tampil tetap tidak muncul
  db.prepare("UPDATE produk SET tampil = 1 WHERE golongan = 'keras'").run();
  assert.doesNotMatch(await (await minta('/?q=Amoksisilin')).text(), /Amoksisilin 500/);
  // foto produk tersembunyi tidak bisa diakses publik
  assert.strictEqual((await minta(`/gambar/produk/${id}`)).status, 404);
});

test('hero publik memakai logo resmi dan kontrol jeda animasi', async () => {
  const h = await (await minta('/')).text();
  assert.match(h, /Apotek untuk Kebutuhan Kesehatan Keluarga/);
  assert.match(h, /logo-hero-resmi\.png/);
  assert.match(h, /hero-apoteker\.webp/);
  assert.match(h, /data-jeda-gerak/);
  assert.match(h, /href="#layanan">Lihat Layanan/);
});
