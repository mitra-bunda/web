'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { db, transaksi, pengaturan, setelPengaturan, log } = require('../db');
const { halaman } = require('../views/tata-letak');
const { esc } = require('../views/util');
const { simpanFoto, hapusFoto } = require('./produk');
const harga = require('../harga');

const DIR_FOTO = process.env.FOTO_DIR || path.join(__dirname, '..', '..', 'data', 'foto');
const MEDAN = [
  ['nama', 'Nama apotek', 'APOTEK_NAMA', 'Apotek Mitra Bunda'],
  ['alamat', 'Alamat apotek', 'APOTEK_ALAMAT', ''],
  ['telepon', 'Telepon', 'APOTEK_TELEPON', '0881-0254-91304'],
  ['whatsapp', 'Nomor WhatsApp (untuk tombol di situs)', 'APOTEK_WHATSAPP', '0881025491304'],
  ['jam_buka', 'Jam buka', 'APOTEK_JAM', 'Senin–Sabtu 07.00–17.00 WIB'],
  ['apoteker', 'Apoteker penanggung jawab', 'APOTEK_APOTEKER', ''],
  ['sipa', 'Nomor SIPA', 'APOTEK_SIPA', ''],
  ['nib', 'NIB', 'APOTEK_NIB', ''],
];

// Profil dibaca saat dokumen dibuat: isian di halaman Pengaturan menimpa nilai bawaan dari variabel lingkungan.
function profil() {
  const p = {};
  for (const [k, , env, bawaan] of MEDAN) p[k] = pengaturan('apotek.' + k, process.env[env] || bawaan);
  p.ttd = pengaturan('apotek.ttd', '');
  p.foto_lokasi = pengaturan('apotek.foto_lokasi', '');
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
    <div class="adm-judul"><h1>Profil Apotek</h1></div>
    ${pesan ? `<p class="pemberitahuan" role="status">${esc(pesan)}</p>` : ''}${galat ? `<p class="pemberitahuan pemberitahuan--galat" role="alert">${esc(galat)}</p>` : ''}
    <form class="adm-panel formulir" method="post" action="/admin/pengaturan/apotek" enctype="multipart/form-data" data-konfirmasi="Simpan profil apotek? Kop semua dokumen akan ikut berubah.">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      <p class="petunjuk">Data ini tampil di kop nota, invoice, kuitansi, dan surat pesanan.</p>
      <div class="formulir__grid">
        ${MEDAN.map(([k, label]) => `<label class="medan${k === 'alamat' || k === 'sipa' ? ' medan--lebar' : ''}"><span>${label}</span><input name="${k}" maxlength="200" value="${esc(p[k])}"></label>`).join('')}
      </div>
      <div class="medan--lebar">
        <h2 class="sub-judul">Tanda Tangan Apoteker</h2>
        <div class="formulir__foto">
          <span class="pratinjau-foto pratinjau-ttd" id="pratinjau-foto">${p.ttd ? `<img src="/foto/${esc(p.ttd)}" alt="Tanda tangan saat ini">` : '<small>Belum ada</small>'}</span>
          <label class="tombol tombol--sekunder">Ganti Tanda Tangan<input class="sr" type="file" name="ttd" accept="image/png,image/jpeg,image/webp" id="masukan-foto"></label>
          <small>Gunakan PNG berlatar transparan agar rapi di dokumen.</small>
        </div>
      </div>
      <div class="formulir__aksi"><button class="tombol tombol--primer" type="submit">Simpan Profil</button></div>
    </form>
    <form class="adm-panel formulir" id="foto-lokasi" method="post" action="/admin/pengaturan/apotek/foto-lokasi" enctype="multipart/form-data" data-konfirmasi="Publikasikan foto ini di bagian Kunjungi Kami?">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      <h2 class="sub-judul">Foto Lokasi Apotek</h2>
      <p class="petunjuk">Ambil foto terbaru saat berada di apotek atau pilih foto dari perangkat. Foto yang disimpan akan tampil untuk pengunjung situs. Gunakan JPG, PNG, atau WebP hingga 5 MB.</p>
      ${p.foto_lokasi ? `<span class="pratinjau-foto"><img src="/foto/${esc(p.foto_lokasi)}" alt="Foto lokasi yang sedang tampil"></span>` : ''}
      <label class="medan"><span>Ambil Foto Lokasi</span><input type="file" name="kamera" accept="image/jpeg,image/png,image/webp" capture="environment"></label>
      <label class="medan"><span>Pilih Foto dari Perangkat</span><input type="file" name="galeri" accept="image/jpeg,image/png,image/webp"></label>
      <div class="formulir__aksi"><button class="tombol tombol--primer" type="submit">Publikasikan Foto Lokasi</button></div>
    </form>
    <form class="adm-panel formulir" method="post" action="/admin/pengaturan/harga" data-konfirmasi="Simpan aturan harga dan hitung ulang harga jual semua produk yang memakai hitung otomatis?">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      <h2 class="sub-judul">Aturan Harga</h2>
      <p class="petunjuk">Harga jual otomatis = harga pokok × (1 + margin), dibulatkan ke atas. Harga pokok sudah termasuk PPN dari PBF karena apotek bukan PKP.</p>
      <div class="formulir__grid">
        <label class="medan"><span>Margin Default (%)</span><input name="margin" inputmode="decimal" value="${esc(harga.marginDefault())}"></label>
        <label class="medan"><span>PPN dari PBF (%)</span><input name="ppn" inputmode="decimal" value="${esc(harga.tarifPpn())}"></label>
        <label class="medan"><span>Pembulatan Harga Jual (Rp)</span><select name="bulat">${[1, 50, 100, 500, 1000].map(n => `<option value="${n}"${harga.pembulatan() === n ? ' selected' : ''}>${n === 1 ? 'Tanpa pembulatan' : 'Ke atas per Rp' + n.toLocaleString('id-ID')}</option>`).join('')}</select></label>
      </div>
      <div class="formulir__aksi"><button class="tombol tombol--primer" type="submit">Simpan dan Hitung Ulang</button></div>
    </form>`;
  res.html(halaman({ judul: 'Profil Apotek', kini: '/admin/pengaturan', sesi, isi }), galat ? 422 : 200);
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

function simpanFotoLokasi(req, res, sesi) {
  const { kamera, galeri } = req.form.berkas;
  if (kamera?.data.length && galeri?.data.length) {
    return halamanProfil(req, res, sesi, 'Pilih satu foto lokasi untuk dipublikasikan.');
  }
  let baru;
  const lama = pengaturan('apotek.foto_lokasi', '');
  try {
    baru = simpanFoto(kamera?.data.length ? kamera : galeri);
    if (!baru) return halamanProfil(req, res, sesi, 'Ambil atau pilih foto lokasi terlebih dahulu.');
    transaksi(() => {
      setelPengaturan('apotek.foto_lokasi', baru);
      log(sesi.pengguna.id, 'pengaturan.foto_lokasi', null);
    });
  } catch (e) {
    hapusFoto(baru);
    return halamanProfil(req, res, sesi, e.message);
  }
  try { hapusFoto(lama); } catch { console.warn('Foto lokasi lama tidak dapat dibersihkan.'); }
  res.alih('/admin/pengaturan/apotek?pesan=' + encodeURIComponent('Foto lokasi dipublikasikan.'));
}

function halamanKategori(req, res, sesi) {
  const daftar = db.prepare('SELECT k.*, (SELECT COUNT(*) FROM produk WHERE kategori_id = k.id AND aktif = 1) n FROM kategori k ORDER BY nama').all();
  const isi = `
    <div class="adm-judul"><h1>Kategori Produk</h1></div>
    <form class="adm-panel saringan saringan--tanggal" method="post" action="/admin/pengaturan/kategori">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      <label class="medan"><span>Kategori Baru</span><input name="nama" required maxlength="60"></label>
      <button class="tombol tombol--primer" type="submit">Tambah</button>
    </form>
    <section class="adm-panel"><ul class="daftar-batch">${daftar.map(d => `<li><b>${esc(d.nama)}</b><span>${d.n} produk</span></li>`).join('')}</ul></section>`;
  res.html(halaman({ judul: 'Kategori Produk', kini: '/admin/pengaturan', sesi, isi }));
}
function tambahKategori(req, res) {
  const nama = String(req.form.kolom.nama || '').trim().slice(0, 60);
  if (nama) db.prepare('INSERT OR IGNORE INTO kategori (nama) VALUES (?)').run(nama);
  res.alih('/admin/pengaturan/kategori');
}

function halamanAkun(req, res, sesi, galat = '') {
  const pesan = req.query.get('pesan');
  const isi = `
    <div class="adm-judul"><h1>Akun Saya</h1></div>
    ${pesan ? `<p class="pemberitahuan" role="status">${esc(pesan)}</p>` : ''}${galat ? `<p class="pemberitahuan pemberitahuan--galat" role="alert">${esc(galat)}</p>` : ''}
    <form class="adm-panel formulir" method="post" action="/admin/pengaturan/akun" data-konfirmasi="Ganti kata sandi? Sesi di perangkat lain akan diakhiri.">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      <p class="petunjuk">Masuk sebagai <b>${esc(sesi.pengguna.email)}</b>. Kata sandi minimal 10 karakter.</p>
      <div class="formulir__grid">
        <label class="medan medan--lebar"><span>Kata Sandi Saat Ini</span><input type="password" name="lama" required autocomplete="current-password"></label>
        <label class="medan"><span>Kata Sandi Baru</span><input type="password" name="baru" required minlength="10" autocomplete="new-password"></label>
        <label class="medan"><span>Ulangi Kata Sandi Baru</span><input type="password" name="ulang" required minlength="10" autocomplete="new-password"></label>
      </div>
      <div class="formulir__aksi"><button class="tombol tombol--primer" type="submit">Ganti Kata Sandi</button></div>
    </form>`;
  res.html(halaman({ judul: 'Akun Saya', kini: '/admin/pengaturan', sesi, isi }), galat ? 422 : 200);
}

function gantiSandi(req, res, sesi) {
  const { cocokSandi, hashSandi } = require('../auth');
  const k = req.form.kolom;
  const p = db.prepare('SELECT hash FROM pengguna WHERE id = ?').get(sesi.pengguna.id);
  if (!p || !cocokSandi(String(k.lama || ''), p.hash)) return halamanAkun(req, res, sesi, 'Kata sandi saat ini salah.');
  const baru = String(k.baru || '');
  if (baru.length < 10) return halamanAkun(req, res, sesi, 'Kata sandi baru minimal 10 karakter.');
  if (baru !== String(k.ulang || '')) return halamanAkun(req, res, sesi, 'Ulangan kata sandi baru tidak sama.');
  db.prepare('UPDATE pengguna SET hash = ? WHERE id = ?').run(hashSandi(baru), sesi.pengguna.id);
  db.prepare('DELETE FROM sesi WHERE pengguna_id = ? AND id != ?').run(sesi.pengguna.id, sesi.id);
  log(sesi.pengguna.id, 'akun.ganti_sandi', null);
  res.alih('/admin/pengaturan/akun?pesan=' + encodeURIComponent('Kata sandi berhasil diganti. Sesi di perangkat lain sudah diakhiri.'));
}

function simpanHarga(req, res, sesi) {
  const k = req.form.kolom;
  const num = (v, min, max, def) => { const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def; };
  setelPengaturan('harga.margin', String(num(k.margin, 0, 500, 18)));
  setelPengaturan('harga.ppn', String(num(k.ppn, 0, 50, 11)));
  setelPengaturan('harga.pembulatan', String([1, 50, 100, 500, 1000].includes(Number(k.bulat)) ? Number(k.bulat) : 100));
  let n = 0;
  for (const p of db.prepare('SELECT id, harga_beli, margin FROM produk WHERE aktif = 1 AND harga_otomatis = 1').all()) {
    db.prepare('UPDATE produk SET harga_jual = ? WHERE id = ?').run(harga.hargaJual(p.harga_beli, p.margin), p.id); n++;
  }
  log(sesi.pengguna.id, 'pengaturan.harga', { n });
  res.alih('/admin/pengaturan/apotek?pesan=' + encodeURIComponent(`Aturan harga tersimpan. ${n} produk dihitung ulang.`));
}

module.exports = { simpanHarga, simpanFotoLokasi, halamanAkun, gantiSandi, profil, siapkanTtd, halamanProfil, simpanProfil, halamanKategori, tambahKategori };
