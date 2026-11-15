'use strict';
// Panduan bergambar: Panduan Admin (wajib login, ditautkan dari Dashboard) dan Panduan Customer (publik, di Beranda).
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { siap, tutup, minta, masuk } = require('./bantu');
const { ADMIN, CUSTOMER } = require('../src/views/panduan');
before(siap); after(tutup);

test('setiap langkah panduan punya gambar yang tersedia', () => {
  for (const b of [...ADMIN, ...CUSTOMER]) for (const l of b.langkah) {
    assert.ok(fs.existsSync(path.join(__dirname, '..', 'public/img/panduan', l.gambar + '.webp')), l.gambar);
    assert.ok(!/—/.test(l.teks + l.judul), 'tanpa em dash');
  }
});

test('Panduan Customer publik dan ditautkan dari Beranda', async () => {
  const h = await (await minta('/panduan')).text();
  assert.match(h, /<h1>Panduan Customer<\/h1>/);
  assert.match(h, /customer-07-bayar\.webp/);
  assert.match(h, /panduan\.css/);
  const b = await (await minta('/')).text();
  assert.match(b, /Cara Belanja di Apotek Kami/);
  assert.match(b, /href="\/panduan"/);
});

test('Panduan Admin wajib login dan ditautkan dari Dashboard', async () => {
  assert.strictEqual((await minta('/admin/panduan')).status, 303);
  const { kuki } = await masuk();
  const h = await (await minta('/admin/panduan', { headers: { cookie: kuki } })).text();
  assert.match(h, /<h1>Panduan Admin<\/h1>/);
  assert.match(h, /admin-06-kasir\.webp/);
  assert.match(await (await minta('/admin', { headers: { cookie: kuki } })).text(), /href="\/admin\/panduan"/);
});
