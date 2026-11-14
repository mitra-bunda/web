'use strict';
// Halaman publik: hero, layanan, katalog produk yang ditampilkan, lokasi & kontak.
const { ikonSitus } = require('../views/ikon-situs');
const { db } = require('../db');
const { esc, rupiah } = require('../views/util');
const { profil } = require('./pengaturan');
const { WAJIB_RESEP, BENTUK, kirimFoto } = require('./produk');
const gambarProduk = (p) => (p.foto ? `/gambar/produk/${p.id}` : `/aset/img/produk/${BENTUK[p.bentuk] ? p.bentuk : 'tablet'}.svg`);

const LAYANAN = [
  ['Cek Kolesterol Total', 'Pemeriksaan kadar kolesterol total dengan alat tes cepat, hasil dalam beberapa menit.', 'kolesterol'],
  ['Cek Gula Darah', 'Pemantauan gula darah sewaktu atau puasa untuk membantu mengontrol diabetes.', 'glukosa'],
  ['Cek Asam Urat', 'Pemeriksaan kadar asam urat bagi yang sering nyeri sendi atau ingin memantau.', 'urat'],
  ['Cek Tekanan Darah', 'Pengukuran tensi dengan tensimeter digital, kapan saja selama apotek buka.', 'tensi'],
  ['Konsultasi Obat Gratis', 'Tanya apoteker soal pilihan obat, cara pakai, dan swamedikasi untuk keluhan ringan.', 'konsultasi'],
  ['Tebus Resep Dokter', 'Resep disiapkan dan diperiksa langsung oleh apoteker penanggung jawab.', 'resep'],
];

const waLink = (no, teks) => {
  const d = String(no || '').replace(/\D/g, '').replace(/^0/, '62');
  return d ? `https://wa.me/${d}?text=${encodeURIComponent(teks)}` : '';
};

function beranda(req, res) {
  const P = profil();
  const q = String(req.query.get('q') || '').trim().slice(0, 60);
  const kat = Number(req.query.get('kategori')) || 0;
  const semua = db.prepare(`SELECT p.*, k.nama kategori, COALESCE((SELECT SUM(jumlah) FROM batch b WHERE b.produk_id = p.id AND (b.kedaluwarsa IS NULL OR b.kedaluwarsa >= date('now'))), 0) stok
                            FROM produk p LEFT JOIN kategori k ON k.id = p.kategori_id
                            WHERE p.aktif = 1 AND p.tampil = 1 ORDER BY k.nama, p.nama COLLATE NOCASE`).all()
    .filter(p => !WAJIB_RESEP.has(p.golongan));
  const kategori = [...new Map(semua.filter(p => p.kategori_id).map(p => [p.kategori_id, p.kategori])).entries()];
  const cocok = semua.filter(p => (!kat || p.kategori_id === kat) && (!q || p.nama.toLowerCase().includes(q.toLowerCase())));
  // beranda menampilkan 12 produk (yang tersedia lebih dulu); sisanya lewat tombol "Muat Lebih Banyak"
  const PER = 12, hal = Math.max(1, Number(req.query.get('hal')) || 1);
  cocok.sort((a, b) => (b.stok > 0) - (a.stok > 0));
  const produk = cocok.slice(0, PER * hal);
  const lagi = cocok.length > produk.length;
  const urlLagi = '/?' + new URLSearchParams({ ...(q ? { q } : {}), ...(kat ? { kategori: kat } : {}), hal: hal + 1 }) + '#produk';
  const wa = waLink(P.whatsapp, 'Halo Apotek Mitra Bunda, saya ingin bertanya.');
  const peta = P.alamat ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(P.nama + ' ' + P.alamat) : '';
  const tanyaProduk = (n) => waLink(P.whatsapp, `Halo Apotek Mitra Bunda, apakah ${n} tersedia?`);

  const isi = `<!doctype html>
<html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0B3D91">
<meta name="color-scheme" content="light">
<title>${esc(P.nama)} | Apotek terpercaya di Jembatan Lima, Tambora</title>
<meta name="description" content="${esc(P.nama)}: obat, vitamin, alat kesehatan, cek kolesterol, gula darah, asam urat, tensi, dan konsultasi apoteker gratis.">
<link rel="icon" href="/aset/img/favicon-32.png" type="image/png"><link rel="apple-touch-icon" href="/aset/img/apple-touch-icon.png">
<link rel="stylesheet" href="/aset/css/tokens.css"><link rel="stylesheet" href="/aset/css/situs.css?v=logo-2">
<script src="/aset/js/situs.js" defer></script></head>
<body>
<a class="sr" href="#isi">Langsung ke konten</a>
<header class="s-atas" id="beranda"><div class="s-wadah s-atas__isi">
  <a class="s-merek" href="/"><img src="/aset/img/logo-dan-nama.webp" alt="Apotek Mitra Bunda" width="242" height="230"></a>
  <nav class="s-nav" aria-label="Navigasi"><a href="#beranda">Beranda</a><a href="#layanan">Layanan</a><a href="#produk">Produk</a><a href="#lokasi">Lokasi</a></nav>
  <div class="s-akun">
    <a class="s-tombol s-tombol--sekunder" href="/member/masuk">${ikonSitus('user')} Masuk Customer</a>
    <a class="s-tombol s-tombol--primer" href="/member/daftar">${ikonSitus('daftar')} Daftar Member</a>
  </div>
</div></header>

<main id="isi">
<section class="s-hero" aria-labelledby="judul-hero">
  <div class="s-wadah s-hero__isi">
    <div class="s-hero__teks">
      <h1 id="judul-hero">Apotek untuk Kebutuhan Kesehatan Keluarga</h1>
      <p>Tebus resep, cek kesehatan, dan konsultasi obat dengan apoteker.</p>
      <div class="s-aksi">
        ${wa ? `<a class="s-tombol s-tombol--primer" href="${esc(wa)}" rel="noopener" target="_blank">Hubungi Lewat WhatsApp</a>` : ''}
        <a class="s-tombol s-tombol--sekunder" href="#layanan">Lihat Layanan</a>
      </div>
    </div>
    <figure class="s-hero__foto">
      <img src="/aset/img/hero-apoteker.webp" alt="" width="800" height="800" fetchpriority="high">
    </figure>
  </div>
</section>

<section class="s-bagian" id="layanan" aria-labelledby="judul-layanan">
  <div class="s-wadah">
    <h2 id="judul-layanan">Layanan Kami</h2>
    <p class="s-lead">Pemeriksaan kesehatan sederhana dan pendampingan obat langsung oleh apoteker.</p>
    <ul class="s-layanan">${LAYANAN.map(([j, t, g]) => `<li><span class="s-layanan__ikon">${ikonSitus(g)}</span><div><h3>${esc(j)}</h3><p>${esc(t)}</p></div></li>`).join('')}</ul>
    <p class="s-catatan">Hasil cek kesehatan bersifat skrining, bukan diagnosis. Untuk hasil di luar batas normal, apoteker akan menyarankan pemeriksaan ke dokter.</p>
  </div>
</section>

<section class="s-bagian s-bagian--lembut" id="produk" aria-labelledby="judul-produk">
  <div class="s-wadah">
    <h2 id="judul-produk">Produk Tersedia</h2>
    <p class="s-lead">Obat bebas, vitamin, herbal, perawatan ibu dan bayi, serta alat kesehatan. Obat keras hanya dilayani dengan resep dokter.</p>
    <form class="s-cari" method="get" action="/#produk" role="search">
      <label class="sr" for="cari">Cari produk</label><input id="cari" type="search" name="q" value="${esc(q)}" placeholder="Cari produk, misalnya vitamin C">
      ${kat ? `<input type="hidden" name="kategori" value="${kat}">` : ''}<button class="s-tombol s-tombol--primer" type="submit">Cari</button>
    </form>
    <nav class="s-kategori" aria-label="Kategori produk">
      <a href="/#produk"${kat ? '' : ' aria-current="page"'}>Semua</a>
      ${kategori.map(([id, n]) => `<a href="/?kategori=${id}#produk"${kat === id ? ' aria-current="page"' : ''}>${esc(n)}</a>`).join('')}
    </nav>
    ${produk.length ? `<ul class="s-produk">${produk.map(p => `
      <li class="s-produk__kartu">
        <img src="${esc(gambarProduk(p))}" alt="" loading="lazy" width="400" height="400">
        <div class="s-produk__teks">
          <span class="s-produk__kat">${esc(p.kategori || 'Lainnya')}</span>
          <h3>${esc(p.nama)}</h3>
          <div class="s-produk__bawah"><strong>${rupiah(p.harga_jual)}</strong><span class="s-stok ${p.stok > 0 ? 's-stok--ada' : ''}">${p.stok > 0 ? 'Tersedia' : 'Tanyakan stok'}</span></div>
          ${p.golongan === 'non_obat' && p.stok > 0 && p.harga_jual > 0 ? `<a class="s-tanya" href="/member/pesanan?produk=${p.id}">Pesan untuk Diambil</a>` : ''}
          ${P.whatsapp ? `<a class="s-tanya" href="${esc(tanyaProduk(p.nama))}" rel="noopener" target="_blank">Tanya Lewat WhatsApp</a>` : ''}
        </div>
      </li>`).join('')}</ul>
    <p class="s-jumlah">Menampilkan ${produk.length} dari ${cocok.length} produk</p>
    ${lagi ? `<div class="s-lagi"><a class="s-tombol s-tombol--sekunder" href="${esc(urlLagi)}">Muat Lebih Banyak</a></div>` : ''}` : `<p class="s-kosong">${q || kat ? 'Produk tidak ditemukan. Coba kata lain atau tanyakan langsung lewat WhatsApp.' : 'Katalog sedang disiapkan.'}</p>`}
    <p class="s-catatan">Harga dapat berubah sewaktu-waktu.</p>
  </div>
</section>

<section class="s-bagian" id="member" aria-labelledby="judul-member">
  <div class="s-wadah"><div class="s-member" data-muncul>
    <img class="s-member__foto" src="/aset/img/keluarga-member.webp" alt="" width="960" height="720" loading="lazy">
    <div class="s-member__teks">
      <h2 id="judul-member">Jadi Member Apotek Mitra Bunda</h2>
      <p class="s-lead">Daftar dengan nomor WhatsApp dan buat kata sandi untuk mengakses akun Anda.</p>
      <div class="s-aksi">
        <a class="s-tombol s-tombol--primer" href="/member/daftar">${ikonSitus('daftar')} Daftar Member</a>
        <a class="s-tombol s-tombol--sekunder" href="/member/masuk">${ikonSitus('user')} Masuk Customer</a>
      </div>
    </div>
  </div></div>
</section>

<section class="s-bagian s-bagian--lokasi" id="lokasi" aria-labelledby="judul-lokasi">
  <div class="s-wadah s-lokasi${P.foto_lokasi ? ' s-lokasi--foto' : ''}">
    <div>
      <h2 id="judul-lokasi">${ikonSitus('lokasi')} Kunjungi Kami</h2>
      <p class="s-lead">Kunjungi apotek untuk menebus resep, cek kesehatan, atau berkonsultasi dengan apoteker.</p>
      ${P.apoteker ? `<p><b>Apoteker Penanggung Jawab</b><br>${esc(P.apoteker)}${P.sipa ? `<br><small>SIPA ${esc(P.sipa)}</small>` : ''}</p>` : ''}
    </div>
    <div class="s-lokasi__kontak">
      ${P.alamat ? `<p><b>Alamat</b><br>${esc(P.alamat)}</p>` : ''}
      ${P.jam_buka ? `<div class="s-jam"><h3>Jam Operasional</h3><p>${esc(P.jam_buka)}</p></div>` : ''}
      ${wa || peta ? `<div class="s-aksi">
        ${wa ? `<a class="s-tombol s-tombol--primer" href="${esc(wa)}" rel="noopener" target="_blank">Hubungi Lewat WhatsApp</a>` : ''}
        ${peta ? `<a class="s-tombol s-tombol--sekunder" href="${esc(peta)}" rel="noopener" target="_blank">${ikonSitus('lokasi')} Buka Google Maps</a>` : ''}
      </div>` : ''}
    </div>
    ${P.foto_lokasi ? `<img class="s-foto-lokasi" src="/gambar/lokasi/${esc(P.foto_lokasi)}" alt="Tampak depan Apotek Mitra Bunda" width="720" height="540" loading="lazy">` : ''}
  </div>
</section>
</main>

<footer class="s-kaki"><div class="s-wadah s-kaki__isi">
  <div class="s-kaki__merek"><img src="/aset/img/logo-dan-nama.webp" alt="Apotek Mitra Bunda" width="242" height="230" loading="lazy"></div>
  <nav aria-label="Menu footer"><h2>Menu</h2><a href="#beranda">Beranda</a><a href="#layanan">Layanan</a><a href="#produk">Produk</a><a href="#member">Akun Member</a></nav>
  <div><h2>Hubungi Kami</h2>
    ${P.alamat ? `<p>${esc(P.alamat)}</p>` : ''}
    ${wa ? `<a href="${esc(wa)}" rel="noopener" target="_blank">WhatsApp ${esc(P.whatsapp)}</a>` : ''}
    ${peta ? `<a href="${esc(peta)}" rel="noopener" target="_blank">Lihat Lokasi</a>` : ''}
  </div>
  <div class="s-kaki__bawah"><p>© ${new Date().getFullYear()} ${esc(P.nama)}${P.nib ? ` · NIB ${esc(P.nib)}` : ''}</p><a href="#beranda">Kembali ke Atas</a></div>
</div></footer>
${wa ? `<a class="s-wa-melayang" href="${esc(wa)}" rel="noopener" target="_blank" aria-label="Kirim pesan WhatsApp"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 00-8.6 15.1L2 22l5-1.3A10 10 0 1012 2zm0 18.2a8.2 8.2 0 01-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1112 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 01-3.3-2.9c-.3-.4.2-.4.7-1.4a.5.5 0 000-.4l-.8-1.9c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 00-.7.3 3 3 0 00-.9 2.2 5.2 5.2 0 001.1 2.8 11.9 11.9 0 004.6 4c1.7.7 2.4.8 3.2.7a2.8 2.8 0 001.8-1.3 2.3 2.3 0 00.2-1.3c-.1-.1-.3-.2-.5-.3z"/></svg></a>` : ''}
</body></html>`;
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', ...require('../http').HEADER_AMAN });
  res.end(isi.replace(/[—]|&mdash;|&#(?:8212|x2014);/gi, '-'));
}

// Foto unggahan hanya dibuka ke publik bila produknya memang ditampilkan di situs.
function gambar(req, res, id) {
  const p = db.prepare('SELECT foto, golongan, tampil, aktif, bentuk FROM produk WHERE id = ?').get(id);
  if (!p || !p.foto || !p.tampil || !p.aktif || WAJIB_RESEP.has(p.golongan)) { res.writeHead(404); return res.end(); }
  kirimFoto(req, res, p.foto);
}

function gambarLokasi(req, res, nama) {
  if (nama !== profil().foto_lokasi) { res.writeHead(404); return res.end(); }
  kirimFoto(req, res, nama);
}

module.exports = { beranda, gambar, gambarLokasi };

