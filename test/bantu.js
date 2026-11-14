'use strict';
// Penyiapan server uji bersama. Pakai: const { siap, minta, form, masuk } = require('./bantu');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const assert = require('node:assert');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mb-'));
process.env.DB_PATH = path.join(tmp, 'uji.db'); process.env.FOTO_DIR = path.join(tmp, 'foto');
process.env.ADMIN_EMAIL = 'pemilik@uji.id'; process.env.ADMIN_PASSWORD = 'sandi-uji-panjang'; process.env.ADMIN_NAMA = 'Rina Lestari';
process.env.PORT = '0';
let server, dasar;
async function siap() { server = require('../src/server'); await new Promise(r => server.listening ? r() : server.on('listening', r)); dasar = `http://127.0.0.1:${server.address().port}`; }
function tutup() { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
const minta = (p, o = {}) => fetch(dasar + p, { redirect: 'manual', ...o });
const form = (o) => new URLSearchParams(o);
async function masuk() {
  const r = await minta('/admin/masuk', { method: 'POST', body: form({ email: 'pemilik@uji.id', sandi: 'sandi-uji-panjang' }) });
  assert.strictEqual(r.status, 303);
  const kuki = r.headers.get('set-cookie').split(';')[0];
  const h = await (await minta('/admin', { headers: { cookie: kuki } })).text();
  return { kuki, csrf: /name="csrf" content="([^"]+)"/.exec(h)[1] };
}
module.exports = { siap, tutup, minta, form, masuk };
