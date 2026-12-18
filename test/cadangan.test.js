'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { siap, tutup, minta, masuk } = require('./bantu');
before(siap); after(tutup);

test('unduh salinan database wajib login dan menghasilkan berkas SQLite', { skip: !!process.env.UJI_CF && 'tidak berlaku di Cloudflare: salinan berupa .json.gz, diuji di pulihkan.test.js' }, async () => {
  assert.strictEqual((await minta('/admin/pengaturan/cadangan/unduh')).status, 303);
  const { kuki } = await masuk();
  const r = await minta('/admin/pengaturan/cadangan/unduh', { headers: { cookie: kuki } });
  assert.strictEqual(r.status, 200);
  const b = Buffer.from(await r.arrayBuffer());
  assert.strictEqual(b.subarray(0, 15).toString(), 'SQLite format 3');
  const h = await (await minta('/admin/pengaturan/cadangan', { headers: { cookie: kuki } })).text();
  assert.match(h, /Cadangan otomatis belum aktif/);
});

test('unggah Drive: token diminta lalu berkas dikirim multipart ke folder; status dicatat', { skip: !!process.env.UJI_CF && 'tidak berlaku di Cloudflare: salinan berupa .json.gz' }, async () => {
  const cadangan = require('../src/cadangan');
  const asli = global.fetch; const panggil = [];
  Object.assign(process.env, { GDRIVE_CLIENT_ID: 'id', GDRIVE_CLIENT_SECRET: 'rahasia', GDRIVE_REFRESH_TOKEN: 'rt', GDRIVE_FOLDER_ID: 'folder1' });
  global.fetch = async (url, o) => {
    panggil.push([url, o]);
    if (url.includes('oauth2')) return new Response(JSON.stringify({ access_token: 'tok' }), { status: 200 });
    return new Response(JSON.stringify({ id: 'f1', name: 'x.db' }), { status: 200 });
  };
  try {
    await cadangan.unggahDrive();
    assert.strictEqual(panggil.length, 2);
    const [url, o] = panggil[1];
    assert.match(url, /upload\/drive\/v3\/files\?uploadType=multipart/);
    assert.strictEqual(o.headers.Authorization, 'Bearer tok');
    const tubuh = o.body.toString('latin1');
    assert.match(tubuh, /"parents":\["folder1"\]/); assert.match(tubuh, /SQLite format 3/);
    assert.strictEqual(cadangan.terakhir().status, 'berhasil');
    global.fetch = async () => new Response('{"error":"invalid_grant"}', { status: 400 });
    await assert.rejects(cadangan.unggahDrive(), /Token Google ditolak/);
    assert.strictEqual(cadangan.terakhir().status, 'gagal');
  } finally {
    global.fetch = asli;
    for (const k of ['GDRIVE_CLIENT_ID', 'GDRIVE_CLIENT_SECRET', 'GDRIVE_REFRESH_TOKEN', 'GDRIVE_FOLDER_ID']) delete process.env[k];
  }
});
