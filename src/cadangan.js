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
  let f = null;
  try {
    // Kegagalan membuat salinan juga dicatat, agar halaman Cadangan Data tidak menampilkan "belum ada cadangan".
    f = buatSalinan();
    const isi = fs.readFileSync(f);
    const checksum = crypto.createHash('sha256').update(isi).digest('hex');
    const nama = `mitra-bunda-${stempel()}.db`;
    const meta = { name: nama, mimeType: 'application/x-sqlite3', description: `sha256:${checksum}; bytes:${isi.length}`, appProperties: { jenis: 'db', sha256: checksum, bytes: String(isi.length), tanggalWib }, ...(env('GDRIVE_FOLDER_ID') ? { parents: [env('GDRIVE_FOLDER_ID')] } : {}) };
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
  } catch (e) { try { catat('gagal', e.message); } catch {} throw e; } finally { if (f) try { fs.unlinkSync(f); } catch {} }
}

// Foto (produk, resep, tanda tangan, bukti transfer, foto apotek) diunggah bertahap ke folder
// "Mitra Bunda Foto" di Drive. Setiap foto diunggah sekali dan tidak pernah dihapus dari Drive,
// termasuk bila fotonya dihapus dari aplikasi.
const DIR_FOTO = () => process.env.FOTO_DIR || path.join(__dirname, '..', 'data', 'foto');
const POLA_FOTO = /^[a-f0-9]{24}\.(png|jpg|webp)$/;
const MIME_FOTO = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };
const BATAS_FOTO_PER_JALAN = 300;

async function mintaDrive(token, url, opsi = {}) {
  const r = await fetch(url, { ...opsi, signal: AbortSignal.timeout(60_000), headers: { Authorization: 'Bearer ' + token, ...(opsi.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, j };
}

async function folderFoto(token) {
  const tersimpan = pengaturan('cadangan.folder_foto', '');
  if (tersimpan) {
    const r = await mintaDrive(token, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(tersimpan)}?fields=id,trashed`);
    if (r.ok && r.j.id === tersimpan && !r.j.trashed) return tersimpan;
  }
  const meta = { name: 'Mitra Bunda Foto', mimeType: 'application/vnd.google-apps.folder', appProperties: { jenis: 'folder-foto' },
    ...(env('GDRIVE_FOLDER_ID') ? { parents: [env('GDRIVE_FOLDER_ID')] } : {}) };
  const r = await mintaDrive(token, 'https://www.googleapis.com/drive/v3/files?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(meta) });
  if (!r.ok || typeof r.j.id !== 'string' || !r.j.id) throw new Error(`Folder foto di Google Drive gagal dibuat (${r.status}).`);
  setelPengaturan('cadangan.folder_foto', r.j.id);
  return r.j.id;
}

async function unggahFoto({ token } = {}) {
  if (!aktif()) throw new Error('Kredensial Google Drive belum diatur di variabel lingkungan.');
  let lokal = [];
  try { lokal = fs.readdirSync(DIR_FOTO()).filter(n => POLA_FOTO.test(n)).sort(); } catch {}
  const sudah = new Set(db.prepare('SELECT nama FROM cadangan_foto').all().map(r => r.nama));
  const antre = lokal.filter(n => !sudah.has(n));
  const hasil = { baru: 0, sisa: 0, total: lokal.length };
  try {
    if (antre.length) {
      token = token || await tokenAkses();
      const folder = await folderFoto(token);
      const simpan = db.prepare('INSERT OR IGNORE INTO cadangan_foto (nama, drive_id, bytes, sha256) VALUES (?, ?, ?, ?)');
      for (const nama of antre.slice(0, BATAS_FOTO_PER_JALAN)) {
        let isi;
        try { isi = fs.readFileSync(path.join(DIR_FOTO(), nama)); } catch { continue; } // terhapus saat proses berjalan
        const checksum = crypto.createHash('sha256').update(isi).digest('hex');
        const meta = { name: nama, parents: [folder], appProperties: { jenis: 'foto', sha256: checksum } };
        const batas = 'mbf' + crypto.randomBytes(8).toString('hex');
        const tubuh = Buffer.concat([
          Buffer.from(`--${batas}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${batas}\r\nContent-Type: ${MIME_FOTO[nama.split('.').pop()]}\r\n\r\n`),
          isi, Buffer.from(`\r\n--${batas}--`),
        ]);
        const r = await mintaDrive(token, 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size',
          { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${batas}` }, body: tubuh });
        if (!r.ok || typeof r.j.id !== 'string' || !r.j.id) throw new Error(`Unggah foto ${nama} ke Google Drive gagal (${r.status}).`);
        if (r.j.size !== undefined && Number(r.j.size) !== isi.length) throw new Error(`Ukuran foto ${nama} di Google Drive tidak cocok.`);
        simpan.run(nama, r.j.id, isi.length, checksum);
        hasil.baru++;
      }
    }
    hasil.sisa = Math.max(0, antre.length - hasil.baru);
    catatFoto('berhasil', `${hasil.baru} foto baru diunggah${hasil.sisa ? `, ${hasil.sisa} menunggu jadwal berikutnya` : ''}. Total foto tercadang ${sudah.size + hasil.baru}.`);
    return hasil;
  } catch (e) {
    hasil.sisa = antre.length - hasil.baru;
    try { catatFoto('gagal', `${e.message} ${hasil.baru} foto sempat terunggah.`); } catch {}
    throw e;
  }
}

function catatFoto(status, pesan) {
  setelPengaturan('cadangan.foto_terakhir', JSON.stringify({ waktu: new Date().toISOString(), status, pesan: String(pesan).slice(0, 300) }));
}
function fotoTerakhir() { try { return JSON.parse(pengaturan('cadangan.foto_terakhir', 'null')); } catch { return null; } }

// Database lebih dulu (paling penting), lalu foto. Kegagalan foto tidak membatalkan cadangan database
// dan dicatat terpisah; foto yang belum terunggah dicoba lagi pada jadwal berikutnya.
async function cadangkanSemua(tanggalWib) {
  const hasil = await unggahDrive(tanggalWib);
  try { hasil.foto = await unggahFoto(); } catch (e) { hasil.foto = { galat: e.message }; }
  return hasil;
}

function catat(status, pesan) {
  setelPengaturan('cadangan.terakhir', JSON.stringify({ waktu: new Date().toISOString(), status, pesan: String(pesan).slice(0, 300) }));
}
// Jadwal berikutnya (ISO UTC) untuk ditampilkan di halaman Cadangan Data.
function jadwalBerikutnya(kini = Date.now()) {
  const nilai = Number(env('CADANGAN_JAM') || 2);
  const jam = Number.isFinite(nilai) ? Math.min(23, Math.max(0, Math.floor(nilai))) : 2;
  const wib = new Date(kini + 7 * 3600e3);
  const hari = wib.toISOString().slice(0, 10);
  const sudah = pengaturan('cadangan.tanggal', '') === hari;
  let t = Date.parse(`${hari}T${String(jam).padStart(2, '0')}:00:00Z`) - 7 * 3600e3;
  if (sudah || t <= kini) t += 864e5;
  return new Date(t).toISOString();
}
function terakhir() { try { return JSON.parse(pengaturan('cadangan.terakhir', 'null')); } catch { return null; } }

// Pemeriksa terinjeksi agar retry, pergantian WIB dan overlap dapat diuji deterministik.
function buatPemeriksaJadwal({ sekarang = () => Date.now(), baca = pengaturan, tulis = setelPengaturan, unggah = cadangkanSemua, jam = 2 } = {}) {
  let sedangBerjalan = false;
  return async function cek() {
    const wib = new Date(sekarang() + 7 * 3600e3);
    const tanggal = wib.toISOString().slice(0, 10);
    // Cadangan pertama tidak menunggu jam terjadwal; berikutnya mengikuti jam CADANGAN_JAM (WIB).
    const pernah = baca('cadangan.tanda_terima', 'null') !== 'null' || baca('cadangan.tanggal', '') !== '';
    if (sedangBerjalan || (pernah && wib.getUTCHours() < jam) || baca('cadangan.tanggal', '') === tanggal) return false;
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

module.exports = { jadwalBerikutnya, aktif, buatSalinan, unggahDrive, unggahFoto, cadangkanSemua, terakhir, fotoTerakhir, mulaiJadwal, buatPemeriksaJadwal };
