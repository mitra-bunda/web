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
  assert.doesNotMatch(await (await minta('/produk?q=Panadol')).text(), /Panadol Biru/);
  db.prepare('UPDATE produk SET tampil = 1').run(); // admin menampilkan
  await minta('/admin/produk/impor-katalog', { method: 'POST', body: form({ _csrf: csrf }), headers: { cookie: kuki } });
  assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM produk').get().n, n); // tidak dobel
  const h = await (await minta('/produk?q=Panadol')).text(); const awal = await (await minta('/layanan')).text(); assert.match(awal, /Cek Kolesterol Total/);
  assert.match(h, /Panadol Biru/); assert.match(h, /wa\.me\/62881025491304/);
  assert.doesNotMatch(h, /Amoksisilin/); // obat keras tidak diiklankan
  assert.doesNotMatch(h, /\sstyle=|<style|<script>/);
  const id = db.prepare("SELECT id FROM produk WHERE nama LIKE 'Panadol Biru%'").get().id;
  await minta(`/admin/produk/${id}/tampil`, { method: 'POST', body: form({ _csrf: csrf }), headers: { cookie: kuki } });
  assert.doesNotMatch(await (await minta('/produk?q=Panadol')).text(), /Panadol Biru/);
  // obat keras dipaksa tampil tetap tidak muncul
  db.prepare("UPDATE produk SET tampil = 1 WHERE golongan = 'keras'").run();
  assert.doesNotMatch(await (await minta('/produk?q=Amoksisilin')).text(), /Amoksisilin 500/);
  // foto produk tersembunyi tidak bisa diakses publik
  assert.strictEqual((await minta(`/gambar/produk/${id}`)).status, 404);
});

test('Beranda berisi ajakan kesehatan; Produk, Layanan, Lokasi di halaman terpisah', async () => {
  const h = await (await minta('/')).text();
  assert.match(h, /Sehat Bersama Keluarga/);
  assert.match(h, /Kenapa Keluarga Memilih Kami/);
  assert.match(h, /Tebus Resep Tanpa Antre Lama/);
  assert.match(h, /Pertanyaan yang Sering Diajukan/);
  assert.match(h, /hero-keluarga-desktop-1600\.webp/);
  assert.match(h, /fetchpriority="high"/);
  assert.match(h, /apoteker-foto\.webp/);
  assert.doesNotMatch(h, /class="s-produk"|Katalog Produk|Jadi Member|Daftar Member|Masuk Member/, 'Beranda tanpa katalog dan tanpa ajakan member');
  for (const [jalur, nama] of [['/produk', 'Produk'], ['/layanan', 'Layanan'], ['/lokasi', 'Lokasi']]) {
    assert.match(h, new RegExp(`href="${jalur}"`));
    const hal = await (await minta(jalur)).text();
    assert.match(hal, new RegExp(`<h1>${nama}</h1>`));
    assert.match(hal, new RegExp(`href="${jalur}" aria-current="page"`));
  }
  assert.match(await (await minta('/lokasi')).text(), /Siap Melayani Anda/);
  assert.equal((await minta('/?q=vitamin')).headers.get('location'), '/produk?q=vitamin');
  for (const html of [h, await (await minta('/member/daftar')).text(), await (await minta('/member/masuk')).text()]) {
    const merek = /<a class="s-merek"[^>]*>(.*?)<\/a>/.exec(html)?.[1];
    assert.match(merek, /logo-dan-nama\.webp/);
    assert.equal(merek.match(/<img\b/g).length, 1);
    assert.match(html, /situs\.css\?v=\w+/);
  }
  assert.match(h, /href="\/masuk">.*Masuk<\/a>/);
  assert.match(h, /href="\/daftar">.*Daftar<\/a>/);
  assert.match(h, /Hubungi Kami/);
  assert.doesNotMatch(h, /Harga Spesial Member|Poin & Reward|mailto:/);
  assert.doesNotMatch(h, /—|&mdash;/);
  assert.doesNotMatch(h, /\sstyle=|<style|<script>/);
  assert.match(h, /ke-atas\.js/);
  assert.doesNotMatch(h, /data-jeda-gerak|<figcaption>|Masuk Admin/);
});

test('daftar Produk menyaring visibilitas publik dan mempertahankan filter setelah perubahan', async () => {
  const { kuki, csrf } = await masuk();
  const headers = { cookie: kuki };
  const buat = db.prepare('INSERT INTO produk (nama, golongan, tampil) VALUES (?, ?, ?)');
  const id = buat.run('Visibilitas Uji A', 'bebas', 1).lastInsertRowid;
  buat.run('Visibilitas Uji B', 'bebas', 0);
  buat.run('Visibilitas Uji C', 'keras', 1);
  const query = 'q=Visibilitas+Uji&saring=tipis&visibilitas=';
  const ambil = async (status) => (await minta('/admin/produk?' + query + status, { headers })).text();
  const publik = await ambil('ditampilkan');
  assert.match(publik, /Visibilitas Uji A/);
  assert.doesNotMatch(publik, /Visibilitas Uji [BC]/);
  const tersembunyi = await ambil('disembunyikan');
  assert.match(tersembunyi, /Visibilitas Uji B/);
  assert.match(tersembunyi, /Visibilitas Uji C/);
  assert.doesNotMatch(tersembunyi, /Visibilitas Uji A/);
  const respons = await minta(`/admin/produk/${id}/tampil`, {
    method: 'POST', headers, body: form({ _csrf: csrf, filter: query + 'ditampilkan' }),
  });
  assert.strictEqual(respons.status, 303);
  const kembali = new URL(respons.headers.get('location'), 'http://localhost');
  assert.strictEqual(kembali.searchParams.get('visibilitas'), 'ditampilkan');
  assert.strictEqual(kembali.searchParams.get('saring'), 'tipis');
  assert.strictEqual(kembali.searchParams.get('q'), 'Visibilitas Uji');
  assert.match(await ambil('ditampilkan'), /Produk tidak ditemukan/);
});


test('panel admin memakai aset logo dan nama resmi', async () => {
  const { kuki } = await masuk();
  const res = await minta('/admin', { headers: { cookie: kuki } });
  assert.equal(res.status, 200);
  const html = await res.text();
  const merekSidebar = /<a class="adm-merek"[^>]*>(.*?)<\/a>/.exec(html)?.[1];
  assert.match(merekSidebar, /logo-dan-nama\.webp/);
  assert.equal(merekSidebar.match(/<img\b/g).length, 1);
  assert.match(html, new RegExp('admin\\.css\\?v=' + require('../src/http').VERSI_ASET));
  assert.doesNotMatch(html, /<small>Panel Admin|—|&mdash;/);
  assert.equal((await minta('/aset/img/logo-dan-nama.webp')).headers.get('content-type'), 'image/webp');
});

