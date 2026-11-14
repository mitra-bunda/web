'use strict';
// Halaman publik: hero, layanan, katalog produk yang ditampilkan, lokasi & kontak.
const { db } = require('../db');
const { esc, rupiah } = require('../views/util');
const { profil } = require('./pengaturan');
const { WAJIB_RESEP, BENTUK, kirimFoto } = require('./produk');
const gambarProduk = (p) => (p.foto ? `/gambar/produk/${p.id}` : `/aset/img/produk/${BENTUK[p.bentuk] ? p.bentuk : 'tablet'}.svg`);

const LAYANAN = [
  ['Cek kolesterol total', 'Pemeriksaan kadar kolesterol total dengan alat tes cepat, hasil dalam beberapa menit.', 'tetes'],
  ['Cek gula darah', 'Pemantauan gula darah sewaktu atau puasa untuk membantu mengontrol diabetes.', 'tetes'],
  ['Cek asam urat', 'Pemeriksaan kadar asam urat bagi yang sering nyeri sendi atau ingin memantau.', 'tetes'],
  ['Cek tekanan darah', 'Pengukuran tensi dengan tensimeter digital, kapan saja selama apotek buka.', 'alat'],
  ['Konsultasi obat gratis', 'Tanya apoteker soal pilihan obat, cara pakai, dan swamedikasi untuk keluhan ringan.', 'kapsul'],
  ['Tebus resep dokter', 'Resep disiapkan dan diperiksa langsung oleh apoteker penanggung jawab.', 'botol'],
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
  // beranda menampilkan 12 produk (yang tersedia lebih dulu); sisanya lewat tombol "Muat lebih banyak"
  const PER = 12, hal = Math.max(1, Number(req.query.get('hal')) || 1);
  cocok.sort((a, b) => (b.stok > 0) - (a.stok > 0));
  const produk = cocok.slice(0, PER * hal);
  const lagi = cocok.length > produk.length;
  const urlLagi = '/?' + new URLSearchParams({ ...(q ? { q } : {}), ...(kat ? { kategori: kat } : {}), hal: hal + 1 }) + '#produk';
  const wa = waLink(P.whatsapp, 'Halo Apotek Mitra Bunda, saya ingin bertanya.');
  const tanyaProduk = (n) => waLink(P.whatsapp, `Halo Apotek Mitra Bunda, apakah ${n} tersedia?`);

  const isi = `<!doctype html>
<html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0B3D91">
<title>${esc(P.nama)} — Apotek terpercaya di Jembatan Lima, Tambora</title>
<meta name="description" content="${esc(P.nama)}: obat, vitamin, alat kesehatan, cek kolesterol, gula darah, asam urat, tensi, dan konsultasi apoteker gratis.">
<link rel="icon" href="/aset/img/favicon-32.png" type="image/png"><link rel="apple-touch-icon" href="/aset/img/apple-touch-icon.png">
<link rel="stylesheet" href="/aset/css/tokens.css"><link rel="stylesheet" href="/aset/css/situs.css">
<script src="/aset/js/tema.js"></script><script src="/aset/js/situs.js" defer></script></head>
<body>
<a class="sr" href="#isi">Langsung ke konten</a>
<header class="s-atas"><div class="s-wadah s-atas__isi">
  <a class="s-merek" href="/"><img src="/aset/img/logo-96.png" alt="" width="40" height="40"><span><small>Apotek</small>Mitra Bunda</span></a>
  <nav class="s-nav" aria-label="Navigasi"><a href="#layanan">Layanan</a><a href="#produk">Produk</a><a href="#lokasi">Lokasi</a></nav>
  <button class="s-ikon" type="button" id="sakelar-tema" aria-label="Ganti ke tema gelap"><svg class="ikon-matahari" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg><svg class="ikon-bulan" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/></svg></button>
</div></header>

<main id="isi">
<section class="s-hero" aria-labelledby="judul-hero">
  <div class="s-wadah s-hero__isi">
    <div class="s-hero__teks">
      <span class="s-chip">Apoteker penanggung jawab siap melayani</span>
      <h1 id="judul-hero">Sehat sekeluarga dimulai dari <em>apotek yang peduli</em></h1>
      <p>Obat, vitamin, dan alat kesehatan lengkap, ditambah cek kolesterol, gula darah, asam urat, tensi, dan konsultasi obat gratis di ${esc(P.nama)}.</p>
      <div class="s-aksi">
        ${wa ? `<a class="s-tombol s-tombol--primer" href="${esc(wa)}" rel="noopener" target="_blank">Hubungi via WhatsApp</a>` : ''}
        <a class="s-tombol s-tombol--sekunder" href="#produk">Lihat produk</a>
      </div>
      <ul class="s-poin"><li>Obat asli dari distributor resmi</li><li>Konsultasi gratis</li><li>Pasar Jembatan Lima, Tambora</li></ul>
    </div>
    <div class="s-hero__seni" aria-hidden="true">
      <div class="s-hero__lingkar"></div>
      <img class="s-hero__logo" src="/aset/img/logo-512.png" alt="" width="240" height="240">
      <div class="s-kartu-melayang s-kartu-melayang--a"><b>Cek gula darah</b><span>Hasil dalam menit</span></div>
      <div class="s-kartu-melayang s-kartu-melayang--b"><b>Tanya apoteker</b><span>Gratis</span></div>
    </div>
  </div>
</section>

<section class="s-bagian" id="layanan" aria-labelledby="judul-layanan">
  <div class="s-wadah">
    <h2 id="judul-layanan">Layanan kami</h2>
    <p class="s-lead">Pemeriksaan kesehatan sederhana dan pendampingan obat langsung oleh apoteker.</p>
    <ul class="s-layanan">${LAYANAN.map(([j, t, g]) => `<li><img src="/aset/img/produk/${g}.svg" alt="" width="64" height="64" loading="lazy"><h3>${esc(j)}</h3><p>${esc(t)}</p></li>`).join('')}</ul>
    <p class="s-catatan">Hasil cek kesehatan bersifat skrining, bukan diagnosis. Untuk hasil di luar batas normal, apoteker akan menyarankan pemeriksaan ke dokter.</p>
  </div>
</section>

<section class="s-bagian s-bagian--lembut" id="produk" aria-labelledby="judul-produk">
  <div class="s-wadah">
    <h2 id="judul-produk">Produk tersedia</h2>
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
          ${P.whatsapp ? `<a class="s-tanya" href="${esc(tanyaProduk(p.nama))}" rel="noopener" target="_blank">Tanya via WhatsApp</a>` : ''}
        </div>
      </li>`).join('')}</ul>
    <p class="s-jumlah">Menampilkan ${produk.length} dari ${cocok.length} produk</p>
    ${lagi ? `<div class="s-lagi"><a class="s-tombol s-tombol--sekunder" href="${esc(urlLagi)}">Muat lebih banyak</a></div>` : ''}` : `<p class="s-kosong">${q || kat ? 'Produk tidak ditemukan. Coba kata lain atau tanyakan langsung lewat WhatsApp.' : 'Katalog sedang disiapkan.'}</p>`}
    <p class="s-catatan">Harga dapat berubah sewaktu-waktu. Gambar adalah ilustrasi, bukan foto kemasan asli.</p>
  </div>
</section>

<section class="s-bagian" id="lokasi" aria-labelledby="judul-lokasi">
  <div class="s-wadah s-lokasi">
    <div>
      <h2 id="judul-lokasi">Kunjungi kami</h2>
      ${P.alamat ? `<p class="s-alamat">${esc(P.alamat)}</p>` : ''}
      ${P.jam_buka ? `<p><b>Jam buka:</b> ${esc(P.jam_buka)}</p>` : ''}
      ${P.whatsapp ? `<p><b>WhatsApp:</b> <a href="${esc(wa)}" rel="noopener" target="_blank">${esc(P.whatsapp)}</a></p>` : ''}
      ${P.apoteker ? `<p><b>Apoteker penanggung jawab:</b> ${esc(P.apoteker)}${P.sipa ? `<br><small>SIPA ${esc(P.sipa)}</small>` : ''}</p>` : ''}
      <div class="s-aksi">${wa ? `<a class="s-tombol s-tombol--primer" href="${esc(wa)}" rel="noopener" target="_blank">Chat WhatsApp</a>` : ''}${P.alamat ? `<a class="s-tombol s-tombol--sekunder" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(P.nama + ' ' + P.alamat)}" rel="noopener" target="_blank">Buka peta</a>` : ''}</div>
    </div>
  </div>
</section>
</main>

<footer class="s-kaki"><div class="s-wadah"><p>© ${new Date().getFullYear()} ${esc(P.nama)}${P.nib ? ` · NIB ${esc(P.nib)}` : ''}</p><a href="/admin/masuk">Masuk admin</a></div></footer>
${wa ? `<a class="s-wa-melayang" href="${esc(wa)}" rel="noopener" target="_blank" aria-label="Chat WhatsApp"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 00-8.6 15.1L2 22l5-1.3A10 10 0 1012 2zm0 18.2a8.2 8.2 0 01-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1112 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 01-3.3-2.9c-.3-.4.2-.4.7-1.4a.5.5 0 000-.4l-.8-1.9c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 00-.7.3 3 3 0 00-.9 2.2 5.2 5.2 0 001.1 2.8 11.9 11.9 0 004.6 4c1.7.7 2.4.8 3.2.7a2.8 2.8 0 001.8-1.3 2.3 2.3 0 00.2-1.3c-.1-.1-.3-.2-.5-.3z"/></svg></a>` : ''}
</body></html>`;
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300', ...require('../http').HEADER_AMAN });
  res.end(isi);
}

// Foto unggahan hanya dibuka ke publik bila produknya memang ditampilkan di situs.
function gambar(req, res, id) {
  const p = db.prepare('SELECT foto, golongan, tampil, aktif, bentuk FROM produk WHERE id = ?').get(id);
  if (!p || !p.foto || !p.tampil || !p.aktif || WAJIB_RESEP.has(p.golongan)) { res.writeHead(404); return res.end(); }
  kirimFoto(req, res, p.foto);
}

module.exports = { beranda, gambar };
