'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { siap, tutup, minta } = require('./bantu');
before(siap); after(tutup);

test('Kebijakan Privasi publik, tanpa login, tanpa inline, dan ditautkan dari situs serta pendaftaran', async () => {
  const r = await minta('/kebijakan-privasi');
  assert.strictEqual(r.status, 200);
  const h = await r.text();
  for (const t of ['Kebijakan Privasi', 'Undang-Undang Nomor 27 Tahun 2022', 'Data Kesehatan dan Resep', 'Hak Anda', '3 x 24 jam', 'Hubungi Kami']) assert.ok(h.includes(t), t);
  assert.doesNotMatch(h, /\sstyle=|<style|<script>|\son[a-z]+=/);
  assert.doesNotMatch(h, /—/);
  assert.match(await (await minta('/')).text(), /href="\/kebijakan-privasi"/);
  assert.match(await (await minta('/member/daftar')).text(), /href="\/kebijakan-privasi"/);
});
