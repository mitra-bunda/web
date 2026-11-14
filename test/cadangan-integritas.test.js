'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const cadangan = require('../src/cadangan');

test('VACUUM INTO menghasilkan snapshot SQLite valid dan dapat dipulihkan', () => {
  const file = cadangan.buatSalinan();
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mitra-restore-'));
  const restored = path.join(folder, 'restore.db');
  try {
    const bytes = fs.readFileSync(file);
    const sha = crypto.createHash('sha256').update(bytes).digest('hex');
    fs.copyFileSync(file, restored);
    const db = new DatabaseSync(restored);
    try {
      assert.deepEqual(db.prepare('PRAGMA integrity_check').all().map(row => row.integrity_check), ['ok']);
      assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
      const tabel = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(x => x.name));
      for (const nama of ['produk','batch','pembelian','penjualan','member','agen','jurnal','jurnal_baris']) assert.ok(tabel.has(nama), nama);
      assert.equal(crypto.createHash('sha256').update(fs.readFileSync(restored)).digest('hex'), sha);
    } finally { db.close(); }
  } finally { fs.rmSync(folder, { recursive: true, force: true }); fs.rmSync(file, { force: true }); }
});

test('Google Drive wajib mengembalikan ID dan nama objek sebelum unggahan dianggap berhasil', async () => {
  const awal = global.fetch;
  const keys = ['GDRIVE_CLIENT_ID','GDRIVE_CLIENT_SECRET','GDRIVE_REFRESH_TOKEN'];
  const saved = Object.fromEntries(keys.map(k => [k, process.env[k]]));
  for (const k of keys) process.env[k] = 'fixture';
  let unggahan = 0;
  global.fetch = async url => {
    if (String(url).includes('oauth2')) return new Response(JSON.stringify({ access_token: 'fixture' }), { status: 200 });
    unggahan++;
    return new Response(JSON.stringify({ name: 'tanpa-id.db' }), { status: 200 });
  };
  try {
    await assert.rejects(cadangan.unggahDrive(), /Konfirmasi unggah Google Drive tidak sah/);
    assert.equal(unggahan, 1);
    assert.equal(cadangan.terakhir().status, 'gagal');
  } finally {
    global.fetch = awal;
    for (const k of keys) saved[k] === undefined ? delete process.env[k] : process.env[k] = saved[k];
  }
});

test('Google Drive menolak konfirmasi ukuran yang tidak cocok', async () => {
  const awal = global.fetch;
  const keys = ['GDRIVE_CLIENT_ID','GDRIVE_CLIENT_SECRET','GDRIVE_REFRESH_TOKEN'];
  const saved = Object.fromEntries(keys.map(k => [k, process.env[k]]));
  for (const k of keys) process.env[k] = 'fixture';
  global.fetch = async url => String(url).includes('oauth2')
    ? new Response(JSON.stringify({ access_token: 'fixture' }), { status: 200 })
    : new Response(JSON.stringify({ id: 'file', name: 'backup.db', size: '1' }), { status: 200 });
  try {
    await assert.rejects(cadangan.unggahDrive(), /Ukuran unggahan Google Drive tidak cocok/);
  } finally {
    global.fetch = awal;
    for (const k of keys) saved[k] === undefined ? delete process.env[k] : process.env[k] = saved[k];
  }
});
