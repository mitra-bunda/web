#!/usr/bin/env node
'use strict';
// Verifikasi dan pemulihan berkas cadangan SQLite Apotek Mitra Bunda.
//
//   node scripts/pulihkan.js periksa <berkas.db> [--sha256 <hex>]
//   node scripts/pulihkan.js pulihkan <berkas.db> <tujuan.db> [--sha256 <hex>]
//
// "periksa" hanya membaca (database dibuka read-only). "pulihkan" memeriksa lebih dulu,
// lalu menyalin ke <tujuan.db> HANYA bila tujuan belum ada: alat ini tidak pernah menimpa
// database yang sudah ada, termasuk volume produksi. Untuk memakai hasil pulihan, arahkan
// DB_PATH ke berkas tujuan dan jalankan ulang aplikasi (lihat docs/PEMULIHAN-CADANGAN.md).
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const TABEL_WAJIB = ['pengguna', 'akun', 'produk', 'batch', 'jurnal', 'jurnal_baris', 'penjualan', 'pembelian', 'member'];

function periksa(berkas, { sha256 } = {}) {
  const temuan = [];
  if (!fs.existsSync(berkas)) throw new Error(`Berkas tidak ditemukan: ${berkas}`);
  const isi = fs.readFileSync(berkas);
  const checksum = crypto.createHash('sha256').update(isi).digest('hex');
  if (sha256 && sha256.toLowerCase() !== checksum) temuan.push(`SHA-256 tidak cocok (diharapkan ${sha256}, didapat ${checksum}).`);
  if (isi.subarray(0, 16).toString('latin1') !== 'SQLite format 3\u0000') {
    temuan.push('Berkas bukan database SQLite.');
    return { ok: false, checksum, bytes: isi.length, temuan, ringkas: {} };
  }
  const db = new DatabaseSync(berkas, { readOnly: true });
  const ringkas = {};
  try {
    const ic = db.prepare('PRAGMA integrity_check').all();
    if (ic.length !== 1 || ic[0].integrity_check !== 'ok') temuan.push('PRAGMA integrity_check gagal.');
    const fk = db.prepare('PRAGMA foreign_key_check').all();
    if (fk.length) temuan.push(`PRAGMA foreign_key_check menemukan ${fk.length} relasi rusak.`);
    const ada = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map(r => r.name));
    for (const t of TABEL_WAJIB) {
      if (!ada.has(t)) { temuan.push(`Tabel wajib tidak ada: ${t}.`); continue; }
      ringkas[t] = Number(db.prepare(`SELECT COUNT(*) n FROM "${t}"`).get().n);
    }
    if (ada.has('jurnal_baris')) {
      const total = db.prepare('SELECT COALESCE(SUM(debit),0) d, COALESCE(SUM(kredit),0) k FROM jurnal_baris').get();
      ringkas.total_debit = Number(total.d); ringkas.total_kredit = Number(total.k);
      if (total.d !== total.k) temuan.push(`Jurnal tidak seimbang secara total (debit ${total.d}, kredit ${total.k}).`);
      const timpang = db.prepare('SELECT jurnal_id FROM jurnal_baris GROUP BY jurnal_id HAVING SUM(debit) <> SUM(kredit) LIMIT 5').all();
      if (timpang.length) temuan.push(`Jurnal tidak seimbang: id ${timpang.map(r => r.jurnal_id).join(', ')}.`);
    }
    if (ada.has('batch')) {
      const negatif = Number(db.prepare('SELECT COUNT(*) n FROM batch WHERE jumlah < 0').get().n);
      if (negatif) temuan.push(`${negatif} batch berstok negatif.`);
      ringkas.stok_total = Number(db.prepare('SELECT COALESCE(SUM(jumlah),0) n FROM batch').get().n);
    }
  } finally { db.close(); }
  return { ok: temuan.length === 0, checksum, bytes: isi.length, temuan, ringkas };
}

function pulihkan(sumber, tujuan, opsi = {}) {
  const hasil = periksa(sumber, opsi);
  if (!hasil.ok) return { ...hasil, dipulihkan: false };
  const target = path.resolve(tujuan);
  if (path.resolve(sumber) === target) throw new Error('Tujuan sama dengan sumber.');
  for (const f of [target, target + '-wal', target + '-shm']) {
    if (fs.existsSync(f)) throw new Error(`Tujuan sudah ada dan tidak akan ditimpa: ${f}`);
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(sumber, target, fs.constants.COPYFILE_EXCL);
  const ulang = periksa(target, { sha256: hasil.checksum });
  if (!ulang.ok) { fs.unlinkSync(target); throw new Error('Salinan hasil pulihan gagal diperiksa ulang: ' + ulang.temuan.join(' ')); }
  return { ...ulang, dipulihkan: true, tujuan: target };
}

module.exports = { periksa, pulihkan };

if (require.main === module) {
  const argv = process.argv.slice(2);
  const i = argv.indexOf('--sha256');
  const sha256 = i >= 0 ? argv.splice(i, 2)[1] : undefined;
  const [perintah, a, b] = argv;
  try {
    let hasil;
    if (perintah === 'periksa' && a) hasil = periksa(a, { sha256 });
    else if (perintah === 'pulihkan' && a && b) hasil = pulihkan(a, b, { sha256 });
    else { console.error('Pakai: node scripts/pulihkan.js periksa <berkas.db> [--sha256 hex]\n      node scripts/pulihkan.js pulihkan <berkas.db> <tujuan.db> [--sha256 hex]'); process.exit(2); }
    console.log(JSON.stringify(hasil, null, 2));
    process.exit(hasil.ok ? 0 : 1);
  } catch (e) { console.error('Gagal: ' + e.message); process.exit(1); }
}
