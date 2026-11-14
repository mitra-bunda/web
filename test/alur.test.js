'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mb-'));
process.env.DB_PATH = path.join(tmp, 'uji.db'); process.env.FOTO_DIR = path.join(tmp, 'foto');
process.env.ADMIN_EMAIL = 'pemilik@uji.id'; process.env.ADMIN_PASSWORD = 'sandi-uji-panjang'; process.env.ADMIN_NAMA = 'Rina Lestari';
process.env.PORT = '0';
let server, dasar;
before(async () => { server = require('../src/server'); await new Promise(r => server.listening ? r() : server.on('listening', r)); dasar = `http://127.0.0.1:${server.address().port}`; });
after(() => { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

const minta = (p, o = {}) => fetch(dasar + p, { redirect: 'manual', ...o });
const form = (o) => new URLSearchParams(o);
async function masuk() {
  const r = await minta('/admin/masuk', { method: 'POST', body: form({ email: 'pemilik@uji.id', sandi: 'sandi-uji-panjang' }) });
  assert.strictEqual(r.status, 303);
  const kuki = r.headers.get('set-cookie').split(';')[0];
  const h = await (await minta('/admin', { headers: { cookie: kuki } })).text();
  return { kuki, csrf: /name="csrf" content="([^"]+)"/.exec(h)[1] };
}

test('halaman admin wajib login', async () => {
  const r = await minta('/admin/produk'); assert.strictEqual(r.status, 303); assert.strictEqual(r.headers.get('location'), '/admin/masuk');
});
test('header CSP ketat dan tanpa inline', async () => {
  const r = await minta('/admin/masuk'); const h = await r.text();
  assert.match(r.headers.get('content-security-policy'), /script-src 'self'/);
  assert.doesNotMatch(h, /\sstyle=|<style|<script>|\son[a-z]+=/);
});
test('sandi salah ditolak dan dibatasi', async () => {
  for (let i = 0; i < 5; i++) { const r = await minta('/admin/masuk', { method: 'POST', body: form({ email: 'lain@uji.id', sandi: 'salah-sekali-x' }) }); assert.strictEqual(r.status, 401); }
  const t = await (await minta('/admin/masuk', { method: 'POST', body: form({ email: 'lain@uji.id', sandi: 'salah-sekali-x' }) })).text();
  assert.match(t, /Terlalu banyak percobaan/);
});
test('tambah produk dengan foto dan stok awal membuat jurnal seimbang', async () => {
  const { kuki, csrf } = await masuk();
  const fd = new FormData();
  Object.entries({ _csrf: csrf, nama: 'Parasetamol 500 mg', kode: '899100', harga_beli: '1.500', harga_jual: '2.500', stok_minimum: '10', stok_awal: '100', no_batch: 'B1', kedaluwarsa: '2027-01-01', satuan: 'tablet' }).forEach(([k, v]) => fd.append(k, v));
  const png = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
  fd.append('foto', new Blob([png], { type: 'image/png' }), 'a.png');
  const r = await minta('/admin/produk/baru', { method: 'POST', body: fd, headers: { cookie: kuki } });
  assert.strictEqual(r.status, 303);
  const daftar = await (await minta('/admin/produk', { headers: { cookie: kuki } })).text();
  assert.match(daftar, /Parasetamol 500 mg/); assert.match(daftar, /Rp2\.500/); assert.match(daftar, /\/foto\/[a-f0-9]{24}\.png/);
  const { db } = require('../src/db');
  const j = db.prepare("SELECT SUM(debit) d, SUM(kredit) k FROM jurnal_baris").get();
  assert.strictEqual(j.d, 150000); assert.strictEqual(j.k, 150000);
});
test('POST tanpa token CSRF ditolak', async () => {
  const { kuki } = await masuk();
  const r = await minta('/admin/produk/baru', { method: 'POST', body: form({ nama: 'X' }), headers: { cookie: kuki } });
  assert.strictEqual(r.status, 403);
});
test('berkas non-gambar ditolak sebagai foto', async () => {
  const { kuki, csrf } = await masuk();
  const fd = new FormData(); fd.append('_csrf', csrf); fd.append('nama', 'Uji'); fd.append('harga_beli', '1'); fd.append('harga_jual', '2');
  fd.append('foto', new Blob(['<script>'], { type: 'image/png' }), 'x.png');
  const r = await minta('/admin/produk/baru', { method: 'POST', body: fd, headers: { cookie: kuki } });
  assert.strictEqual(r.status, 422); assert.match(await r.text(), /JPG, PNG, atau WEBP/);
});
test('ekspor CSV berisi produk', async () => {
  const { kuki } = await masuk();
  const t = await (await minta('/admin/produk/ekspor.csv', { headers: { cookie: kuki } })).text();
  assert.match(t, /Parasetamol 500 mg;/);
});
