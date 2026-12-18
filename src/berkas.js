'use strict';
// Penyimpanan foto (produk, resep, bukti transfer, tanda tangan, QRIS, foto apotek).
// Node: berkas di FOTO_DIR (volume). Cloudflare: tabel berkas_foto (BLOB) di SQLite Durable Object.
const path = require('node:path');
const fs = require('node:fs');
const platform = require('./platform');

const POLA = /^[a-f0-9]{24}\.(png|jpg|webp)$/;
const dir = () => process.env.FOTO_DIR || path.join(__dirname, '..', 'data', 'foto');

let siap = false;
function sql() {
  const { db } = platform.cf();
  if (!siap) {
    db.exec(`CREATE TABLE IF NOT EXISTS berkas_foto (
      nama TEXT PRIMARY KEY, isi BLOB NOT NULL, bytes INTEGER NOT NULL, dibuat TEXT NOT NULL DEFAULT (datetime('now')))`);
    siap = true;
  }
  return db;
}

function tulis(nama, data) {
  if (!POLA.test(nama)) throw new Error('Nama berkas tidak sah.');
  if (platform.cloudflare) {
    sql().prepare('INSERT INTO berkas_foto (nama, isi, bytes) VALUES (?, ?, ?) ON CONFLICT(nama) DO UPDATE SET isi = excluded.isi, bytes = excluded.bytes').run(nama, data, data.length);
    return;
  }
  fs.mkdirSync(dir(), { recursive: true });
  fs.writeFileSync(path.join(dir(), nama), data);
}
function baca(nama) {
  if (!POLA.test(nama)) return null;
  if (platform.cloudflare) return sql().prepare('SELECT isi FROM berkas_foto WHERE nama = ?').get(nama)?.isi || null;
  try { return fs.readFileSync(path.join(dir(), nama)); } catch { return null; }
}
function hapus(nama) {
  if (!nama || !POLA.test(nama)) return;
  if (platform.cloudflare) { sql().prepare('DELETE FROM berkas_foto WHERE nama = ?').run(nama); return; }
  fs.rmSync(path.join(dir(), nama), { force: true });
}
function ada(nama) {
  if (!POLA.test(nama)) return false;
  if (platform.cloudflare) return !!sql().prepare('SELECT 1 FROM berkas_foto WHERE nama = ?').get(nama);
  return fs.existsSync(path.join(dir(), nama));
}
function daftar() {
  if (platform.cloudflare) return sql().prepare('SELECT nama FROM berkas_foto ORDER BY nama').all().map(r => r.nama);
  try { return fs.readdirSync(dir()).filter(n => POLA.test(n)).sort(); } catch { return []; }
}

module.exports = { POLA, tulis, baca, hapus, ada, daftar };
