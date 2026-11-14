'use strict';
const crypto = require('node:crypto');
const { db, log } = require('./db');

const UMUR_SESI = 12 * 60 * 60 * 1000;          // 12 jam
const BATAS_COBA = 5;                            // percobaan gagal
const JENDELA_COBA = 15 * 60 * 1000;             // per 15 menit

function hashSandi(sandi) {
  const garam = crypto.randomBytes(16);
  const h = crypto.scryptSync(sandi, garam, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${garam.toString('hex')}$${h.toString('hex')}`;
}
function cocokSandi(sandi, simpan) {
  const [, g, h] = String(simpan).split('$');
  if (!g || !h) return false;
  const uji = crypto.scryptSync(sandi, Buffer.from(g, 'hex'), 64, { N: 16384, r: 8, p: 1 });
  return crypto.timingSafeEqual(uji, Buffer.from(h, 'hex'));
}

// Pemilik pertama dibuat dari variabel lingkungan; tidak pernah ada kata sandi bawaan di kode.
function siapkanPemilik() {
  const ada = db.prepare('SELECT COUNT(*) n FROM pengguna').get().n;
  if (ada) return;
  // kolom `email` menyimpan nama pengguna login (boleh berupa email atau username biasa)
  const email = (process.env.ADMIN_USERNAME || process.env.ADMIN_EMAIL || '').trim(), sandi = process.env.ADMIN_PASSWORD;
  if (!email || !sandi) { console.warn('Belum ada pengguna. Setel ADMIN_USERNAME dan ADMIN_PASSWORD lalu mulai ulang.'); return; }
  if (sandi.length < 10) throw new Error('ADMIN_PASSWORD minimal 10 karakter.');
  db.prepare("INSERT INTO pengguna (nama, email, hash, peran) VALUES (?, ?, ?, 'pemilik')")
    .run(process.env.ADMIN_NAMA || 'Pemilik', email, hashSandi(sandi));
  console.log(`Akun pemilik dibuat untuk ${email}.`);
}

function terkunci(kunci) {
  const r = db.prepare('SELECT jumlah, mulai FROM percobaan_masuk WHERE kunci = ?').get(kunci);
  if (!r) return 0;
  if (Date.now() - r.mulai > JENDELA_COBA) { db.prepare('DELETE FROM percobaan_masuk WHERE kunci = ?').run(kunci); return 0; }
  return r.jumlah >= BATAS_COBA ? Math.ceil((r.mulai + JENDELA_COBA - Date.now()) / 60000) : 0;
}
function catatGagal(kunci) {
  db.prepare(`INSERT INTO percobaan_masuk (kunci, jumlah, mulai) VALUES (?, 1, ?)
              ON CONFLICT(kunci) DO UPDATE SET jumlah = jumlah + 1`).run(kunci, Date.now());
}

function masuk(email, sandi, ip) {
  const kunci = `${String(email).toLowerCase()}|${ip}`;
  const menit = terkunci(kunci);
  if (menit) return { galat: `Terlalu banyak percobaan. Coba lagi dalam ${menit} menit.` };
  const p = db.prepare('SELECT * FROM pengguna WHERE email = ? AND aktif = 1').get(String(email).trim());
  // tetap jalankan scrypt agar waktu respons sama saat email tidak terdaftar
  const ok = p ? cocokSandi(String(sandi), p.hash) : (cocokSandi('x', hashSandi('y')), false);
  if (!ok) { catatGagal(kunci); return { galat: 'Nama pengguna atau kata sandi salah.' }; }
  db.prepare('DELETE FROM percobaan_masuk WHERE kunci = ?').run(kunci);
  const id = crypto.randomBytes(32).toString('base64url');
  const csrf = crypto.randomBytes(24).toString('base64url');
  db.prepare('INSERT INTO sesi (id, pengguna_id, csrf, kedaluwarsa) VALUES (?, ?, ?, ?)').run(id, p.id, csrf, Date.now() + UMUR_SESI);
  db.prepare('DELETE FROM sesi WHERE kedaluwarsa < ?').run(Date.now());
  log(p.id, 'masuk', { ip });
  return { sesiId: id };
}

function ambilSesi(id) {
  if (!id) return null;
  const s = db.prepare(`SELECT s.id, s.csrf, s.kedaluwarsa, s.uji, p.id pid, p.nama, p.email, p.peran
                        FROM sesi s JOIN pengguna p ON p.id = s.pengguna_id WHERE s.id = ? AND p.aktif = 1`).get(id);
  if (!s || s.kedaluwarsa < Date.now()) return null;
  return { id: s.id, csrf: s.csrf, uji: s.uji === 1, pengguna: { id: s.pid, nama: s.nama, email: s.email, peran: s.peran } };
}
function keluar(id) { db.prepare('DELETE FROM sesi WHERE id = ?').run(id); }

module.exports = { hashSandi, cocokSandi, siapkanPemilik, masuk, ambilSesi, keluar, UMUR_SESI };
