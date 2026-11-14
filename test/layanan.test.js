'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { siap, tutup, minta, masuk } = require('./bantu');
before(siap); after(tutup);
const { db } = require('../src/db');

test('harga layanan diatur admin dan tampil di situs publik; sembunyikan berlaku; harga tidak valid ditolak', async () => {
  const { kuki, csrf } = await masuk();
  assert.strictEqual((await minta('/admin/layanan')).status, 303);
  const semua = db.prepare('SELECT * FROM layanan ORDER BY urutan, id').all();
  assert.ok(semua.length >= 6);
  const b = new URLSearchParams({ _csrf: csrf });
  semua.forEach((l, i) => { b.append('id[]', l.id); b.append('nama[]', l.nama); b.append('deskripsi[]', l.deskripsi); b.append('ikon[]', l.ikon);
    b.append('harga[]', i === 0 ? '25.000' : i === 1 ? '0' : ''); b.append('tampil[]', i === 2 ? '0' : '1'); });
  const r = await minta('/admin/layanan', { method: 'POST', body: b, headers: { cookie: kuki } });
  assert.strictEqual(r.status, 303);
  const h = await (await minta('/')).text();
  assert.match(h, /Rp25\.000/); assert.match(h, /Gratis/); assert.doesNotMatch(h, new RegExp(semua[2].nama));
  const b2 = new URLSearchParams({ _csrf: csrf, 'id[]': String(semua[0].id), 'nama[]': semua[0].nama, 'harga[]': '1e99x', 'ikon[]': 'tensi', 'tampil[]': '1' });
  assert.strictEqual((await minta('/admin/layanan', { method: 'POST', body: b2, headers: { cookie: kuki } })).status, 422);
  const t = await minta('/admin/layanan/baru', { method: 'POST', body: new URLSearchParams({ _csrf: csrf, nama: 'Cek Saturasi Oksigen', harga: '10000', ikon: 'tensi' }), headers: { cookie: kuki } });
  assert.strictEqual(t.status, 303);
  assert.match(await (await minta('/')).text(), /Cek Saturasi Oksigen/);
});
