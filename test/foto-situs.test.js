'use strict';
// Foto situs publik: picture WebP + JPG, width/height wajib, hanya hero yang dimuat prioritas.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { siap, tutup, minta } = require('./bantu');
const { UKURAN } = require('../src/views/foto');
before(siap); after(tutup);

test('semua berkas foto tersedia dalam WebP dan JPG, WebP maksimal 200 KB', () => {
  for (const nama of Object.keys(UKURAN)) {
    const lebar = UKURAN[nama][0] === 1600 ? [1600, 800] : [800, 400];
    for (const w of lebar) for (const ext of ['webp', 'jpg']) {
      const f = path.join(__dirname, '..', 'public/img/foto', `${nama}-${w}.${ext}`);
      assert.ok(fs.existsSync(f), f);
      if (ext === 'webp') assert.ok(fs.statSync(f).size <= 200 * 1024, `${f} melebihi 200 KB`);
    }
  }
});

test('gambar halaman publik punya width/height; hanya hero yang prioritas', async () => {
  for (const jalur of ['/', '/produk', '/layanan', '/lokasi', '/member/masuk', '/member/daftar']) {
    const h = await (await minta(jalur)).text();
    for (const img of h.match(/<img [^>]+>/g)) {
      assert.match(img, /width="\d+" height="\d+"/, `${jalur}: ${img}`);
      assert.match(img, /alt="/, `${jalur}: ${img}`);
    }
    const prioritas = (h.match(/fetchpriority="high"/g) || []).length;
    assert.strictEqual(prioritas, jalur === '/' ? 1 : 0, jalur);
    if (jalur === '/') {
      assert.match(h, /<source media="\(max-width: 767px\)" type="image\/webp" srcset="[^"]*hero-keluarga-hp-800\.webp 800w/);
      for (const img of h.match(/<img [^>]+>/g).filter(i => i.includes('/aset/img/foto/') && !i.includes('fetchpriority'))) assert.match(img, /loading="lazy" decoding="async"/);
    }
  }
});
