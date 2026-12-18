'use strict';
// Pemulihan seluruh data dari cadangan: berkas .db (SQLite, mis. dari Railway) atau .json.gz (cadangan
// server Cloudflare), diunggah langsung atau diambil dari Google Drive. Semua tabel aplikasi dikosongkan lalu
// diisi ulang dalam satu transaksi; bila ada galat, data lama tetap utuh. Sesi login ikut dihapus.
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const { db, transaksi } = require('./db');
const { bukaSqlite } = require('./sqlite-baca');
const simpanBerkas = require('./berkas');
const cadangan = require('./cadangan');

const TABEL_LUAR = /^(sqlite_|_cf_|berkas_foto$)/i;
const kutip = (n) => '"' + String(n).replace(/"/g, '""') + '"';

// Mengubah isi berkas menjadi daftar { nama, kolom, baris (iterable array) }.
function bacaSumber(buf) {
  if (buf.length >= 16 && buf.subarray(0, 15).toString('latin1') === 'SQLite format 3') {
    const s = bukaSqlite(buf);
    return { jenis: 'db', tabel: s.tabel.map(t => ({ nama: t.nama, kolom: t.kolom, baris: s.baris(t.nama) })) };
  }
  let teks = buf;
  if (buf[0] === 0x1f && buf[1] === 0x8b) teks = zlib.gunzipSync(buf);
  let j;
  try { j = JSON.parse(teks.toString('utf8')); } catch { throw new Error('Berkas bukan cadangan Mitra Bunda (.db atau .json.gz).'); }
  if (j.format !== 'mitra-bunda-cadangan' || !Array.isArray(j.tabel)) throw new Error('Format cadangan tidak dikenal.');
  return {
    jenis: 'json',
    tabel: j.tabel.map(t => ({ nama: t.nama, kolom: t.kolom, baris: t.baris.map(r => r.map(v => (v && typeof v === 'object' && v.$b64 !== undefined ? Buffer.from(v.$b64, 'base64') : v))) })),
  };
}

function pulihkanDariBuffer(buf) {
  const sumber = bacaSumber(buf);
  const target = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map(r => r.name).filter(n => !TABEL_LUAR.test(n));
  const kolomTarget = Object.fromEntries(target.map(t => [t, new Set(db.prepare(`SELECT name FROM pragma_table_info('${t.replace(/'/g, "''")}')`).all().map(r => r.name))]));
  const ringkas = { jenis: sumber.jenis, tabel: 0, baris: 0, dilewati: [] };
  transaksi(() => {
    db.exec('PRAGMA defer_foreign_keys = ON');
    for (const t of target) db.prepare(`DELETE FROM ${kutip(t)}`).run();
    for (const t of sumber.tabel) {
      if (TABEL_LUAR.test(t.nama)) continue;
      if (!kolomTarget[t.nama]) { ringkas.dilewati.push(t.nama); continue; }
      const cache = new Map();
      for (const r of t.baris) {
        const idx = [];
        for (let i = 0; i < Math.min(r.length, t.kolom.length); i++) if (kolomTarget[t.nama].has(t.kolom[i])) idx.push(i);
        const kunci = idx.join(',');
        let st = cache.get(kunci);
        if (!st) { st = db.prepare(`INSERT INTO ${kutip(t.nama)} (${idx.map(i => kutip(t.kolom[i])).join(', ')}) VALUES (${idx.map(() => '?').join(', ')})`); cache.set(kunci, st); }
        st.run(...idx.map(i => r[i]));
        ringkas.baris++;
      }
      ringkas.tabel++;
    }
    // Sesi lama tidak berlaku di server baru: semua pengguna masuk ulang.
    for (const t of ['sesi', 'sesi_member']) if (kolomTarget[t]) db.prepare(`DELETE FROM ${t}`).run();
    const fk = db.prepare('PRAGMA foreign_key_check').all();
    if (fk.length) throw new Error(`Cadangan tidak konsisten: ${fk.length} rujukan data tidak cocok (contoh tabel ${fk[0].table}).`);
  });
  return ringkas;
}

// Cadangan database terbaru di Google Drive (dibuat aplikasi ini, baik dari Railway maupun Cloudflare).
async function daftarCadanganDrive(token) {
  const q = "name contains 'mitra-bunda-' and trashed = false and mimeType != 'application/vnd.google-apps.folder'";
  const r = await cadangan.mintaDrive(token, 'https://www.googleapis.com/drive/v3/files?pageSize=20&orderBy=createdTime desc&fields=files(id,name,size,createdTime,appProperties)&q=' + encodeURIComponent(q));
  if (!r.ok) throw new Error(`Daftar cadangan Google Drive gagal dibaca (${r.status}).`);
  return (r.j.files || []).filter(f => /^mitra-bunda-\d{8}-\d{4}\.(db|json\.gz)$/.test(f.name));
}

async function unduhDrive(token, id) {
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media`, { signal: AbortSignal.timeout(60_000), headers: { Authorization: 'Bearer ' + token } });
  if (!r.ok) throw new Error(`Unduh dari Google Drive gagal (${r.status}).`);
  return Buffer.from(await r.arrayBuffer());
}

async function pulihkanDariDrive() {
  if (!cadangan.aktif()) throw new Error('Kredensial Google Drive belum diatur.');
  const token = await cadangan.tokenAkses();
  const [f] = await daftarCadanganDrive(token);
  if (!f) throw new Error('Belum ada cadangan database di Google Drive.');
  const isi = await unduhDrive(token, f.id);
  const sha = f.appProperties && f.appProperties.sha256;
  if (sha && crypto.createHash('sha256').update(isi).digest('hex') !== sha) throw new Error(`Checksum ${f.name} tidak cocok.`);
  return { berkas: f.name, ...pulihkanDariBuffer(isi) };
}

// Foto yang tercatat di cadangan_foto tetapi belum ada di server diunduh dari Google Drive, bertahap.
async function pulihkanFotoDrive(batas = 40) {
  if (!cadangan.aktif()) throw new Error('Kredensial Google Drive belum diatur.');
  const kurang = db.prepare('SELECT nama, drive_id, sha256 FROM cadangan_foto ORDER BY nama').all().filter(f => !simpanBerkas.ada(f.nama));
  const hasil = { baru: 0, sisa: kurang.length, gagal: [] };
  if (!kurang.length) return hasil;
  const token = await cadangan.tokenAkses();
  for (const f of kurang.slice(0, batas)) {
    try {
      const isi = await unduhDrive(token, f.drive_id);
      if (f.sha256 && crypto.createHash('sha256').update(isi).digest('hex') !== f.sha256) throw new Error('checksum tidak cocok');
      simpanBerkas.tulis(f.nama, isi);
      hasil.baru++;
    } catch (e) { hasil.gagal.push(`${f.nama}: ${e.message}`); }
  }
  hasil.sisa = kurang.length - hasil.baru;
  return hasil;
}

function hitungFotoKurang() {
  return db.prepare('SELECT nama FROM cadangan_foto').all().filter(f => !simpanBerkas.ada(f.nama)).length;
}

module.exports = { hitungFotoKurang, bacaSumber, pulihkanDariBuffer, pulihkanDariDrive, pulihkanFotoDrive, daftarCadanganDrive };
