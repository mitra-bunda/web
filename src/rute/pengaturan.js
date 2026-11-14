'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { db, pengaturan, setelPengaturan, log } = require('../db');
const { halaman } = require('../views/tata-letak');
const { esc } = require('../views/util');
const { simpanFoto, hapusFoto } = require('./produk');

const DIR_FOTO = process.env.FOTO_DIR || path.join(__dirname, '..', '..', 'data', 'foto');
const MEDAN = [
  ['nama', 'Nama apotek', 'APOTEK_NAMA', 'Apotek Mitra Bunda'],
  ['alamat', 'Alamat apotek', 'APOTEK_ALAMAT', ''],
  ['telepon', 'Telepon', 'APOTEK_TELEPON', '0881-0254-91304'],
  ['whatsapp', 'Nomor WhatsApp (untuk tombol di situs)', 'APOTEK_WHATSAPP', '0881025491304'],
  ['jam_buka', 'Jam buka', 'APOTEK_JAM', ''],
  ['apoteker', 'Apoteker penanggung jawab', 'APOTEK_APOTEKER', ''],
  ['sipa', 'Nomor SIPA', 'APOTEK_SIPA', ''],
  ['nib', 'NIB', 'APOTEK_NIB', ''],
];

// Profil dibaca saat dokumen dibuat: isian di halaman Pengaturan menimpa nilai bawaan dari variabel lingkungan.
function profil() {
  const p = {};
  for (const [k, , env, bawaan] of MEDAN) p[k] = pengaturan('apotek.' + k, process.env[env] || bawaan);
  p.ttd = pengaturan('apotek.ttd', '');
  return p;
}

// Tanda tangan awal dapat dipasok sekali lewat TTD_PNG_BASE64 (tidak disimpan di repo).
function siapkanTtd() {
  if (pengaturan('apotek.ttd') || !process.env.TTD_PNG_BASE64) return;
  try {
    const nama = simpanFoto({ data: Buffer.from(process.env.TTD_PNG_BASE64, 'base64') });
    setelPengaturan('apotek.ttd', nama);
    console.log('Tanda tangan apoteker dipasang dari TTD_PNG_BASE64.');
  } catch (e) { console.warn('TTD_PNG_BASE64 tidak valid:', e.message); }
}

function halamanProfil(req, res, sesi, galat = '') {
  const p = profil();
  const pesan = req.query.get('pesan');
  const isi = `
    <div class="adm-judul"><h1>Profil apotek</h1></div>
    ${pesan ? `<p class="pemberitahuan" role="status">${esc(pesan)}</p>` : ''}${galat ? `<p class="pemberitahuan pemberitahuan--galat" role="alert">${esc(galat)}</p>` : ''}
    <form class="adm-panel formulir" method="post" action="/admin/pengaturan/apotek" enctype="multipart/form-data" data-konfirmasi="Simpan profil apotek? Kop semua dokumen akan ikut berubah.">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      <p class="petunjuk">Data ini tampil di kop nota, invoice, kuitansi, dan surat pesanan.</p>
      <div class="formulir__grid">
        ${MEDAN.map(([k, label]) => `<label class="medan${k === 'alamat' || k === 'sipa' ? ' medan--lebar' : ''}"><span>${label}</span><input name="${k}" maxlength="200" value="${esc(p[k])}"></label>`).join('')}
      </div>
      <div class="medan--lebar">
        <h2 class="sub-judul">Tanda tangan apoteker</h2>
        <div class="formulir__foto">
          <span class="pratinjau-foto pratinjau-ttd" id="pratinjau-foto">${p.ttd ? `<img src="/foto/${esc(p.ttd)}" alt="Tanda tangan saat ini">` : '<small>Belum ada</small>'}</span>
          <label class="tombol tombol--sekunder">Ganti tanda tangan<input class="sr" type="file" name="ttd" accept="image/png,image/jpeg,image/webp" id="masukan-foto"></label>
          <small>Gunakan PNG berlatar transparan agar rapi di dokumen.</small>
        </div>
      </div>
      <div class="formulir__aksi"><button class="tombol tombol--primer" type="submit">Simpan profil</button></div>
    </form>`;
  res.html(halaman({ judul: 'Profil apotek', kini: '/admin/pengaturan', sesi, isi }), galat ? 422 : 200);
}

function simpanProfil(req, res, sesi) {
  const { kolom: k, berkas } = req.form;
  let baru = null;
  try {
    baru = simpanFoto(berkas.ttd);
    for (const [kunci] of MEDAN) setelPengaturan('apotek.' + kunci, String(k[kunci] || '').trim().slice(0, 200));
    if (baru) { hapusFoto(pengaturan('apotek.ttd')); setelPengaturan('apotek.ttd', baru); }
    log(sesi.pengguna.id, 'pengaturan.apotek', null);
    res.alih('/admin/pengaturan/apotek?pesan=' + encodeURIComponent('Profil apotek tersimpan.'));
  } catch (e) { hapusFoto(baru); halamanProfil(req, res, sesi, e.message); }
}

function halamanKategori(req, res, sesi) {
  const daftar = db.prepare('SELECT k.*, (SELECT COUNT(*) FROM produk WHERE kategori_id = k.id AND aktif = 1) n FROM kategori k ORDER BY nama').all();
  const isi = `
    <div class="adm-judul"><h1>Kategori produk</h1></div>
    <form class="adm-panel saringan saringan--tanggal" method="post" action="/admin/pengaturan/kategori">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      <label class="medan"><span>Kategori baru</span><input name="nama" required maxlength="60"></label>
      <button class="tombol tombol--primer" type="submit">Tambah</button>
    </form>
    <section class="adm-panel"><ul class="daftar-batch">${daftar.map(d => `<li><b>${esc(d.nama)}</b><span>${d.n} produk</span></li>`).join('')}</ul></section>`;
  res.html(halaman({ judul: 'Kategori', kini: '/admin/pengaturan', sesi, isi }));
}
function tambahKategori(req, res) {
  const nama = String(req.form.kolom.nama || '').trim().slice(0, 60);
  if (nama) db.prepare('INSERT OR IGNORE INTO kategori (nama) VALUES (?)').run(nama);
  res.alih('/admin/pengaturan/kategori');
}

module.exports = { profil, siapkanTtd, halamanProfil, simpanProfil, halamanKategori, tambahKategori };
