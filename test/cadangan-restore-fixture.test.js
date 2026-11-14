'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

// Seluruh fixture dibuat dalam proses terisolasi. Tidak memakai DB_PATH produksi.
test('fixture transaksi sintetis tetap identik setelah VACUUM INTO dan restore', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mb-fixture-'));
  const sumber = path.join(folder, 'source.db');
  const backup = path.join(folder, 'backup.db');
  const restore = path.join(folder, 'restored.db');
  const db = new DatabaseSync(sumber);
  try {
    db.exec(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE produk (id INTEGER PRIMARY KEY, nama TEXT NOT NULL);
      CREATE TABLE batch (id INTEGER PRIMARY KEY, produk_id INTEGER REFERENCES produk(id), jumlah INTEGER NOT NULL CHECK(jumlah >= 0));
      CREATE TABLE pemasok (id INTEGER PRIMARY KEY, nama TEXT NOT NULL);
      CREATE TABLE pembelian (id INTEGER PRIMARY KEY, pemasok_id INTEGER REFERENCES pemasok(id), total INTEGER NOT NULL);
      CREATE TABLE pembelian_baris (id INTEGER PRIMARY KEY, pembelian_id INTEGER REFERENCES pembelian(id), batch_id INTEGER REFERENCES batch(id), jumlah INTEGER NOT NULL);
      CREATE TABLE member (id INTEGER PRIMARY KEY, nama TEXT NOT NULL);
      CREATE TABLE pesanan (id INTEGER PRIMARY KEY, member_id INTEGER REFERENCES member(id), status TEXT NOT NULL);
      CREATE TABLE penjualan (id INTEGER PRIMARY KEY, member_id INTEGER REFERENCES member(id), total INTEGER NOT NULL);
      CREATE TABLE penjualan_baris (id INTEGER PRIMARY KEY, penjualan_id INTEGER REFERENCES penjualan(id), batch_id INTEGER REFERENCES batch(id), jumlah INTEGER NOT NULL);
      CREATE TABLE agen (id INTEGER PRIMARY KEY, nama TEXT NOT NULL);
      CREATE TABLE titipan_terima (id INTEGER PRIMARY KEY, agen_id INTEGER REFERENCES agen(id));
      CREATE TABLE titipan_terima_baris (id INTEGER PRIMARY KEY, terima_id INTEGER REFERENCES titipan_terima(id), batch_id INTEGER REFERENCES batch(id), jumlah INTEGER NOT NULL);
      CREATE TABLE jurnal (id INTEGER PRIMARY KEY, sumber TEXT NOT NULL);
      CREATE TABLE jurnal_baris (id INTEGER PRIMARY KEY, jurnal_id INTEGER REFERENCES jurnal(id), debit INTEGER NOT NULL, kredit INTEGER NOT NULL);
      INSERT INTO produk VALUES (1, 'Produk Sintetis');
      INSERT INTO batch VALUES (1, 1, 8);
      INSERT INTO pemasok VALUES (1, 'Supplier Sintetis');
      INSERT INTO pembelian VALUES (1, 1, 100000);
      INSERT INTO pembelian_baris VALUES (1, 1, 1, 10);
      INSERT INTO member VALUES (1, 'Customer Sintetis');
      INSERT INTO pesanan VALUES (1, 1, 'dicadangkan');
      INSERT INTO penjualan VALUES (1, 1, 20000);
      INSERT INTO penjualan_baris VALUES (1, 1, 1, 2);
      INSERT INTO agen VALUES (1, 'Agen Sintetis');
      INSERT INTO titipan_terima VALUES (1, 1);
      INSERT INTO titipan_terima_baris VALUES (1, 1, 1, 3);
      INSERT INTO jurnal VALUES (1, 'penjualan');
      INSERT INTO jurnal_baris VALUES (1, 1, 20000, 0);
      INSERT INTO jurnal_baris VALUES (2, 1, 0, 20000);
    `);
    const tables = ['produk','batch','pemasok','pembelian','pembelian_baris','member','pesanan','penjualan','penjualan_baris','agen','titipan_terima','titipan_terima_baris','jurnal','jurnal_baris'];
    const dump = d => Object.fromEntries(tables.map(t => [t, d.prepare('SELECT * FROM "' + t + '" ORDER BY id').all()]));
    const sebelum = dump(db);
    db.prepare('VACUUM INTO ?').run(backup);
    const checksum = crypto.createHash('sha256').update(fs.readFileSync(backup)).digest('hex');
    fs.copyFileSync(backup, restore);
    const restored = new DatabaseSync(restore);
    try {
      assert.deepEqual(restored.prepare('PRAGMA integrity_check').all().map(row => row.integrity_check), ['ok']);
      assert.deepEqual(restored.prepare('PRAGMA foreign_key_check').all(), []);
      assert.equal(crypto.createHash('sha256').update(fs.readFileSync(restore)).digest('hex'), checksum);
      assert.deepEqual(dump(restored), sebelum);
      assert.equal(restored.prepare('SELECT jumlah FROM batch WHERE id = 1').get().jumlah, 8);
      assert.equal(restored.prepare('SELECT SUM(debit)-SUM(kredit) AS selisih FROM jurnal_baris').get().selisih, 0);
      assert.equal(restored.prepare('SELECT jumlah FROM pembelian_baris').get().jumlah - restored.prepare('SELECT jumlah FROM penjualan_baris').get().jumlah, 8);
    } finally { restored.close(); }
  } finally { db.close(); fs.rmSync(folder, { recursive: true, force: true }); }
});
