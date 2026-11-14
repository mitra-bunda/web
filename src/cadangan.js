'use strict';
// Cadangan database: salinan konsisten lewat VACUUM INTO, unduh manual oleh admin,
// dan unggah otomatis harian ke Google Drive (OAuth refresh token pemilik, tanpa dependensi).
// Variabel lingkungan: GDRIVE_CLIENT_ID, GDRIVE_CLIENT_SECRET, GDRIVE_REFRESH_TOKEN, GDRIVE_FOLDER_ID (opsional),
// CADANGAN_JAM (jam WIB, bawaan 2). Berkas lama di Drive tidak dihapus otomatis.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { db, pengaturan, setelPengaturan } = require('./db');

const env = (k) => String(process.env[k] || '').trim();
const aktif = () => !!(env('GDRIVE_CLIENT_ID') && env('GDRIVE_CLIENT_SECRET') && env('GDRIVE_REFRESH_TOKEN'));
const stempel = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-');

function buatSalinan() {
  const f = path.join(os.tmpdir(), `mitra-bunda-${stempel()}-${process.pid}-${crypto.randomUUID()}.db`);
  try { fs.unlinkSync(f); } catch {}
  db.prepare('VACUUM INTO ?').run(f);
  try {
    const salinan = new DatabaseSync(f);
    try {
      const hasil = salinan.prepare('PRAGMA integrity_check').all();
      const fk = salinan.prepare('PRAGMA foreign_key_check').all();
      if (hasil.length !== 1 || hasil[0].integrity_check !== 'ok' || fk.length) throw new Error('Integritas salinan SQLite gagal.');
    } finally { salinan.close(); }
    return f;
  } catch (e) { try { fs.unlinkSync(f); } catch {} throw e; }
}

async function tokenAkses() {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', signal: AbortSignal.timeout(60_000), headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env('GDRIVE_CLIENT_ID'), client_secret: env('GDRIVE_CLIENT_SECRET'), refresh_token: env('GDRIVE_REFRESH_TOKEN'), grant_type: 'refresh_token' }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(`Token Google ditolak (${r.status}${j.error ? ' ' + j.error : ''}).`);
  return j.access_token;
}

async function unggahDrive(tanggalWib = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10)) {
  if (!aktif()) throw new Error('Kredensial Google Drive belum diatur di variabel lingkungan.');
  const f = buatSalinan();
  try {
    const isi = fs.readFileSync(f);
    const checksum = crypto.createHash('sha256').update(isi).digest('hex');
    const nama = `mitra-bunda-${stempel()}.db`;
    const meta = { name: nama, mimeType: 'application/x-sqlite3', description: `sha256:${checksum}; bytes:${isi.length}`, appProperties: { sha256: checksum, bytes: String(isi.length), tanggalWib }, ...(env('GDRIVE_FOLDER_ID') ? { parents: [env('GDRIVE_FOLDER_ID')] } : {}) };
    const batas = 'mb' + Date.now().toString(36);
    const tubuh = Buffer.concat([
      Buffer.from(`--${batas}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${batas}\r\nContent-Type: application/octet-stream\r\n\r\n`),
      isi, Buffer.from(`\r\n--${batas}--`),
    ]);
    const r = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size', {
      method: 'POST', signal: AbortSignal.timeout(60_000), headers: { Authorization: 'Bearer ' + await tokenAkses(), 'Content-Type': `multipart/related; boundary=${batas}` }, body: tubuh,
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || typeof j.id !== 'string' || !j.id.trim() || typeof j.name !== 'string' || !j.name.trim()) throw new Error(`Konfirmasi unggah Google Drive tidak sah (${r.status}).`);
    if (j.size !== undefined && Number(j.size) !== isi.length) throw new Error('Ukuran unggahan Google Drive tidak cocok.');
    // Simpan tanda terima sebelum status: kegagalan metadata lokal tidak membatalkan objek yang sudah diterima Drive.
    const hasil = { id: j.id, name: j.name, bytes: isi.length, sha256: checksum, tanggalWib, waktu: new Date().toISOString() };
    setelPengaturan('cadangan.tanda_terima', JSON.stringify(hasil));
    catat('berhasil', `${j.name} (${Math.round(isi.length / 1024)} KB)`);
    return hasil;
  } catch (e) { try { catat('gagal', e.message); } catch {} throw e; } finally { try { fs.unlinkSync(f); } catch {} }
}

function catat(status, pesan) {
  setelPengaturan('cadangan.terakhir', JSON.stringify({ waktu: new Date().toISOString(), status, pesan: String(pesan).slice(0, 300) }));
}
function terakhir() { try { return JSON.parse(pengaturan('cadangan.terakhir', 'null')); } catch { return null; } }

// Pemeriksa terinjeksi agar retry, pergantian WIB dan overlap dapat diuji deterministik.
function buatPemeriksaJadwal({ sekarang = () => Date.now(), baca = pengaturan, tulis = setelPengaturan, unggah = unggahDrive, jam = 2 } = {}) {
  let sedangBerjalan = false;
  return async function cek() {
    const wib = new Date(sekarang() + 7 * 3600e3);
    const tanggal = wib.toISOString().slice(0, 10);
    if (sedangBerjalan || wib.getUTCHours() < jam || baca('cadangan.tanggal', '') === tanggal) return false;
    sedangBerjalan = true;
    try {
      let tandaTerima = null;
      try { tandaTerima = JSON.parse(baca('cadangan.tanda_terima', 'null')); } catch {}
      if (!tandaTerima || tandaTerima.tanggalWib !== tanggal || !tandaTerima.id || !tandaTerima.sha256) {
        await unggah(tanggal);
      }
      // Jika penulisan tanggal gagal, receipt yang tersimpan mencegah unggah ulang.
      tulis('cadangan.tanggal', tanggal);
      return true;
    } catch {
      // Kesalahan dicatat di modul unggah; interval berikutnya mencoba kembali.
      return false;
    } finally {
      sedangBerjalan = false;
    }
  };
}

function mulaiJadwal() {
  if (!aktif() || process.env.NODE_ENV === 'test') return;
  const nilai = Number(env('CADANGAN_JAM') || 2);
  const jam = Number.isFinite(nilai) ? Math.min(23, Math.max(0, Math.floor(nilai))) : 2;
  const cek = buatPemeriksaJadwal({ jam });
  setTimeout(cek, 60e3).unref();
  setInterval(cek, 10 * 60e3).unref();
}

module.exports = { aktif, buatSalinan, unggahDrive, terakhir, mulaiJadwal, buatPemeriksaJadwal };
