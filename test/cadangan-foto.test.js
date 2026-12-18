'use strict';
// Cadangan foto: unggah bertahap ke folder Drive, tidak mengunggah ulang, tidak pernah menghapus,
// dan kegagalan foto tidak membatalkan cadangan database.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { siap, tutup, minta, masuk } = require('./bantu');
before(siap); after(tutup);

const ENV = { GDRIVE_CLIENT_ID: 'id', GDRIVE_CLIENT_SECRET: 'rahasia', GDRIVE_REFRESH_TOKEN: 'rt' };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+yP6sAAAAASUVORK5CYII=', 'base64');

function tiruDrive({ gagalFoto = false } = {}) {
  const panggil = []; let n = 0;
  global.fetch = async (url, o = {}) => {
    panggil.push({ url, metode: o.method || 'GET', body: o.body });
    if (url.includes('oauth2')) return new Response(JSON.stringify({ access_token: 'tok' }), { status: 200 });
    if (o.method === 'DELETE' || /trashed.*true/.test(String(o.body || ''))) throw new Error('Penghapusan tidak boleh terjadi.');
    if (url.includes('/drive/v3/files?fields=id') && o.method === 'POST') return new Response(JSON.stringify({ id: 'folder-foto' }), { status: 200 });
    if (url.includes('/drive/v3/files/folder-foto')) return new Response(JSON.stringify({ id: 'folder-foto', trashed: false }), { status: 200 });
    if (url.includes('upload/drive')) {
      const teks = Buffer.from(o.body).toString('latin1');
      if (gagalFoto && teks.includes('"jenis":"foto"')) return new Response('{"error":"rate"}', { status: 429 });
      return new Response(JSON.stringify({ id: 'berkas-' + (++n), name: 'x' }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };
  return panggil;
}

test('foto diunggah sekali ke folder Mitra Bunda Foto dan tidak pernah dihapus', { skip: !!process.env.UJI_CF && 'tidak berlaku di Cloudflare: uji menulis foto langsung ke FOTO_DIR' }, async () => {
  const asli = global.fetch; Object.assign(process.env, ENV);
  const cadangan = require('../src/cadangan');
  const { db } = require('../src/db');
  const dir = process.env.FOTO_DIR; fs.mkdirSync(dir, { recursive: true });
  const a = 'a'.repeat(24) + '.png', b = 'b'.repeat(24) + '.png';
  fs.writeFileSync(path.join(dir, a), PNG); fs.writeFileSync(path.join(dir, b), PNG);
  fs.writeFileSync(path.join(dir, 'bukan-foto.txt'), 'abaikan');
  try {
    let panggil = tiruDrive();
    const hasil = await cadangan.cadangkanSemua('2026-11-15');
    assert.strictEqual(hasil.foto.baru, 2);
    const unggahFoto = panggil.filter(p => p.url.includes('upload/drive') && Buffer.from(p.body).toString('latin1').includes('"jenis":"foto"'));
    assert.strictEqual(unggahFoto.length, 2);
    assert.ok(unggahFoto.every(p => Buffer.from(p.body).toString('latin1').includes('"parents":["folder-foto"]')));
    const unggahDb = panggil.filter(p => p.url.includes('upload/drive') && Buffer.from(p.body).toString('latin1').includes('"jenis":"db"'));
    assert.strictEqual(unggahDb.length, 1);
    assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM cadangan_foto').get().n, 2);

    // foto yang dihapus dari aplikasi tetap tercatat; jalan berikutnya hanya mengunggah foto baru
    fs.rmSync(path.join(dir, a));
    const c = 'c'.repeat(24) + '.webp'; fs.writeFileSync(path.join(dir, c), PNG);
    panggil = tiruDrive();
    const kedua = await cadangan.unggahFoto();
    assert.strictEqual(kedua.baru, 1);
    assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM cadangan_foto').get().n, 3);
    assert.ok(!panggil.some(p => p.metode === 'DELETE'));
    assert.strictEqual(cadangan.fotoTerakhir().status, 'berhasil');

    // tanpa foto baru: tidak ada permintaan ke Drive sama sekali
    panggil = tiruDrive();
    assert.strictEqual((await cadangan.unggahFoto()).baru, 0);
    assert.strictEqual(panggil.length, 0);
  } finally { global.fetch = asli; for (const k of Object.keys(ENV)) delete process.env[k]; }
});

test('kegagalan foto tidak membatalkan cadangan database dan tampil sebagai peringatan', { skip: !!process.env.UJI_CF && 'tidak berlaku di Cloudflare: uji menulis foto langsung ke FOTO_DIR' }, async () => {
  const asli = global.fetch; Object.assign(process.env, ENV);
  const cadangan = require('../src/cadangan');
  const { db } = require('../src/db');
  const d = 'd'.repeat(24) + '.jpg'; fs.writeFileSync(path.join(process.env.FOTO_DIR, d), PNG);
  try {
    tiruDrive({ gagalFoto: true });
    const hasil = await cadangan.cadangkanSemua('2026-11-16');
    assert.ok(hasil.id, 'database tetap terunggah');
    assert.match(hasil.foto.galat, /gagal \(429\)/);
    assert.strictEqual(cadangan.terakhir().status, 'berhasil');
    assert.strictEqual(cadangan.fotoTerakhir().status, 'gagal');
    assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM cadangan_foto WHERE nama = ?').get(d).n, 0);

    global.fetch = asli;
    const { kuki } = await masuk();
    const dasbor = await (await minta('/admin', { headers: { cookie: kuki } })).text();
    assert.match(dasbor, /Cadangan Foto Gagal/);
    const halaman = await (await minta('/admin/pengaturan/cadangan', { headers: { cookie: kuki } })).text();
    assert.match(halaman, /tanpa dihapus otomatis/);

    // percobaan berikutnya berhasil dan menutup peringatan
    tiruDrive();
    assert.strictEqual((await cadangan.unggahFoto()).baru, 1);
    assert.strictEqual(cadangan.fotoTerakhir().status, 'berhasil');
  } finally { global.fetch = asli; for (const k of Object.keys(ENV)) delete process.env[k]; }
});
