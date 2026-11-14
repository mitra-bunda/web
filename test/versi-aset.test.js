'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { siap, tutup, minta, masuk } = require('./bantu');
const { berversi, VERSI_ASET } = require('../src/http');
before(siap); after(tutup);

test('semua CSS dan JS memakai penanda versi deploy, termasuk yang sudah punya ?v= lama', async () => {
  assert.strictEqual(berversi('<link href="/aset/css/admin.css?v=pesanan-1">'), `<link href="/aset/css/admin.css?v=${VERSI_ASET}">`);
  const { kuki } = await masuk();
  for (const jalur of ['/admin', '/admin/pembelian', '/', '/member/masuk']) {
    const h = await (await minta(jalur, { headers: { cookie: kuki } })).text();
    const aset = [...h.matchAll(/(\/aset\/(?:css|js)\/[\w.-]+\.(?:css|js))(\?v=[\w.-]*)?/g)];
    assert.ok(aset.length, jalur);
    for (const [, url, v] of aset) assert.strictEqual(v, `?v=${VERSI_ASET}`, `${jalur}: ${url} tanpa versi deploy`);
  }
});
