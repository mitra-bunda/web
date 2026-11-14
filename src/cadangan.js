'use strict';
// Cadangan database: salinan konsisten lewat VACUUM INTO, unduh manual oleh admin,
// dan unggah otomatis harian ke Google Drive (OAuth refresh token pemilik, tanpa dependensi).
// Variabel lingkungan: GDRIVE_CLIENT_ID, GDRIVE_CLIENT_SECRET, GDRIVE_REFRESH_TOKEN, GDRIVE_FOLDER_ID (opsional),
// CADANGAN_JAM (jam WIB, bawaan 2). Berkas lama di Drive tidak dihapus otomatis.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { db, pengaturan, setelPengaturan } = require('./db');

const env = (k) => String(process.env[k] || '').trim();
const aktif = () => !!(env('GDRIVE_CLIENT_ID') && env('GDRIVE_CLIENT_SECRET') && env('GDRIVE_REFRESH_TOKEN'));
const stempel = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-');

function buatSalinan() {
  const f = path.join(os.tmpdir(), `mitra-bunda-${stempel()}-${process.pid}.db`);
  try { fs.unlinkSync(f); } catch {}
  db.prepare('VACUUM INTO ?').run(f);
  return f;
}

async function tokenAkses() {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env('GDRIVE_CLIENT_ID'), client_secret: env('GDRIVE_CLIENT_SECRET'), refresh_token: env('GDRIVE_REFRESH_TOKEN'), grant_type: 'refresh_token' }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(`Token Google ditolak (${r.status}${j.error ? ' ' + j.error : ''}).`);
  return j.access_token;
}

async function unggahDrive() {
  if (!aktif()) throw new Error('Kredensial Google Drive belum diatur di variabel lingkungan.');
  const f = buatSalinan();
  try {
    const isi = fs.readFileSync(f);
    const nama = path.basename(f).replace(`-${process.pid}`, '');
    const meta = { name: nama, mimeType: 'application/x-sqlite3', ...(env('GDRIVE_FOLDER_ID') ? { parents: [env('GDRIVE_FOLDER_ID')] } : {}) };
    const batas = 'mb' + Date.now().toString(36);
    const tubuh = Buffer.concat([
      Buffer.from(`--${batas}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${batas}\r\nContent-Type: application/octet-stream\r\n\r\n`),
      isi, Buffer.from(`\r\n--${batas}--`),
    ]);
    const r = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size', {
      method: 'POST', headers: { Authorization: 'Bearer ' + await tokenAkses(), 'Content-Type': `multipart/related; boundary=${batas}` }, body: tubuh,
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`Unggah ke Google Drive gagal (${r.status}${j.error?.message ? ': ' + j.error.message : ''}).`);
    catat('berhasil', `${j.name} (${Math.round(isi.length / 1024)} KB)`);
    return j;
  } catch (e) { catat('gagal', e.message); throw e; } finally { try { fs.unlinkSync(f); } catch {} }
}

function catat(status, pesan) {
  setelPengaturan('cadangan.terakhir', JSON.stringify({ waktu: new Date().toISOString(), status, pesan: String(pesan).slice(0, 300) }));
}
function terakhir() { try { return JSON.parse(pengaturan('cadangan.terakhir', 'null')); } catch { return null; } }

// Penjadwal harian dalam proses: periksa tiap 10 menit, jalankan sekali per tanggal WIB pada/after jam yang ditentukan.
function mulaiJadwal() {
  if (!aktif() || process.env.NODE_ENV === 'test') return;
  const jam = Math.min(23, Math.max(0, Number(env('CADANGAN_JAM') || 2)));
  let sedangBerjalan = false;
  const cek = async () => {
    const wib = new Date(Date.now() + 7 * 3600e3); const tgl = wib.toISOString().slice(0, 10);
    if (sedangBerjalan || wib.getUTCHours() < jam || pengaturan('cadangan.tanggal', '') === tgl) return;
    sedangBerjalan = true;
    try {
      await unggahDrive();
      // Catat tanggal hanya setelah unggah berhasil. Kegagalan akan dicoba kembali pada pemeriksaan berikutnya.
      setelPengaturan('cadangan.tanggal', tgl);
    } catch {
      // Status kegagalan sudah dicatat oleh unggahDrive; jangan tampilkan secret ke log.
    } finally {
      sedangBerjalan = false;
    }
  };
  setTimeout(cek, 60e3).unref();
  setInterval(cek, 10 * 60e3).unref();
}

module.exports = { aktif, buatSalinan, unggahDrive, terakhir, mulaiJadwal };
