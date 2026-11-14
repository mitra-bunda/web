'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { siap, tutup, minta } = require('./bantu');

before(siap);
after(tutup);

test('invoice Customer memerlukan sesi dan tidak dapat diakses secara anonim', async () => {
  for (const jalur of ['/member/nota?id=1&jenis=invoice', '/member/nota?id=999999&jenis=invoice']) {
    const res = await minta(jalur);
    assert.equal(res.status, 303);
    assert.equal(res.headers.get('location'), '/member/masuk');
  }
});

test('invoice Customer tidak dapat diakses dengan sesi admin saja', async () => {
  const { masuk } = require('./bantu');
  const admin = await masuk();
  const res = await minta('/member/nota?id=1&jenis=invoice', { headers: { cookie: admin.kuki } });
  assert.equal(res.status, 303);
  assert.equal(res.headers.get('location'), '/member/masuk');
});
