'use strict';
// Tips Kesehatan Keluarga: daftar dengan filter kategori (/tips) dan halaman detail (/tips/:slug).
// Data di src/data/tips.js; gambar di public/img/tips/.
const { esc } = require('../views/util');
const { KATEGORI, TIPS, PILIHAN_BERANDA, namaKategori } = require('../data/tips');

const IKON = {
  air: '<path d="M12 3s-6 7-6 11a6 6 0 0012 0c0-4-6-11-6-11z"/><path d="M9 14a3 3 0 003 3"/>',
  tangan: '<path d="M8 13V5a1.5 1.5 0 013 0v6M11 11V4a1.5 1.5 0 013 0v7M14 11V5.5a1.5 1.5 0 013 0V14c0 4-2.5 7-6.5 7S5 18.5 4 15l-1.2-3a1.4 1.4 0 012.5-1.2L8 14"/><path d="M19 3v2M21 6h-2"/>',
};

// Gambar kartu atau detail: <picture> WebP + cadangan JPG; tips tanpa foto memakai ilustrasi ikon.
function gambarTips(t, { besar = false } = {}) {
  if (!t.gambar) {
    return `<div class="tp-ilustrasi" role="img" aria-label="Ilustrasi ${esc(t.judul)}"><svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${IKON[t.ikon] || IKON.air}</g></svg></div>`;
  }
  const dasar = `/aset/img/tips/${t.gambar}`;
  const sizes = besar ? '(min-width: 1000px) 960px, 100vw' : '(min-width: 1100px) 360px, (min-width: 700px) 50vw, 100vw';
  const muat = besar ? 'fetchpriority="high" decoding="async"' : 'loading="lazy" decoding="async"';
  return `<picture class="tp-gambar"><source type="image/webp" srcset="${dasar}-600.webp 600w, ${dasar}-1024.webp 1024w" sizes="${sizes}">
  <img src="${dasar}-${besar ? 1024 : 600}.jpg" srcset="${dasar}-600.jpg 600w, ${dasar}-1024.jpg 1024w" sizes="${sizes}" alt="${esc(t.alt)}" width="${besar ? 1024 : 600}" height="${besar ? 683 : 400}" ${muat}></picture>`;
}

const kartu = (t, tingkat = 'h2') => `<li class="tp-kartu" data-muncul><a href="/tips/${esc(t.slug)}">${gambarTips(t)}
  <div class="tp-kartu__teks"><span class="tp-label">${esc(namaKategori(t.kategori))}</span><${tingkat}>${esc(t.judul)}</${tingkat}><p>${esc(t.ringkasan)}</p><span class="tp-baca">Baca Tips</span></div></a></li>`;

// Bagian Beranda: tiga tips pilihan dan tombol ke halaman semua tips.
function bagianBeranda() {
  const pilih = PILIHAN_BERANDA.map(n => TIPS.find(t => t.no === n)).filter(Boolean);
  return `<ul class="tp-grid tp-grid--beranda">${pilih.map(t => kartu(t, 'h3')).join('')}</ul>
    <div class="s-aksi b-tengah"><a class="s-tombol s-tombol--primer" href="/tips">Lihat Semua Tips</a></div>`;
}

function daftar(req, res) {
  const situs = require('./situs');
  const P = require('./pengaturan').profil();
  const pilih = KATEGORI.some(k => k.slug === req.query.get('kategori')) ? req.query.get('kategori') : '';
  const isi = TIPS.filter(t => !pilih || t.kategori === pilih);
  const tab = [{ slug: '', nama: 'Semua' }, ...KATEGORI];
  const html = `${situs.judulHalaman(P, '<h1>Tips Kesehatan Keluarga</h1><p class="s-lead">Kebiasaan sederhana untuk menjaga kesehatan Anda dan keluarga setiap hari.</p>')}
<section class="s-bagian" aria-label="Daftar tips">
  <div class="s-wadah">
    <nav class="tp-tab" aria-label="Kategori tips">${tab.map(k => `<a href="/tips${k.slug ? `?kategori=${k.slug}` : ''}"${k.slug === pilih ? ' aria-current="page"' : ''}>${esc(k.nama)}</a>`).join('')}</nav>
    <p class="tp-jumlah">${isi.length} tips${pilih ? ` dalam kategori ${esc(namaKategori(pilih))}` : ''}</p>
    <ul class="tp-grid">${isi.map(t => kartu(t)).join('')}</ul>
    <p class="s-catatan">Informasi ini bersifat umum dan tidak menggantikan saran dokter.</p>
  </div>
</section>`;
  situs.kirim(res, { P, kini: '/tips', judul: `Tips Kesehatan Keluarga | ${P.nama}`, deskripsi: 'Tips kesehatan keluarga dari apoteker: gaya hidup sehat, penggunaan obat, anak dan keluarga, serta pemeriksaan berkala.', isi: html,
    kepala: '<link rel="stylesheet" href="/aset/css/tips.css">' });
}

function detail(req, res, slug) {
  const situs = require('./situs');
  const P = require('./pengaturan').profil();
  const t = TIPS.find(x => x.slug === slug);
  if (!t) {
    return situs.kirim(res, { P, kini: '/tips', status: 404, judul: `Tips Tidak Ditemukan | ${P.nama}`, deskripsi: 'Tips tidak ditemukan.', kepala: '<link rel="stylesheet" href="/aset/css/tips.css">',
      isi: `${situs.judulHalaman(P, '<h1>Tips Tidak Ditemukan</h1><p class="s-lead">Tips yang Anda cari tidak tersedia.</p>')}<section class="s-bagian"><div class="s-wadah"><a class="s-tombol s-tombol--sekunder s-tombol--kembali" href="/tips">Kembali ke Semua Tips</a></div></section>` });
  }
  const terkait = [...TIPS.filter(x => x.kategori === t.kategori && x.slug !== t.slug), ...TIPS.filter(x => x.kategori !== t.kategori)].slice(0, 3);
  const wa = situs.waLink(P.whatsapp, `Halo Apotek Mitra Bunda, saya ingin bertanya tentang ${t.judul.toLowerCase()}.`);
  const asal = `https://${String(req.headers.host || 'localhost').replace(/[^a-zA-Z0-9.:-]/g, '')}`;
  const gambarOg = t.gambar ? `${asal}/aset/img/tips/${t.gambar}-1024.jpg` : `${asal}/aset/img/logo-hero-resmi.png`;
  const kepala = `<link rel="stylesheet" href="/aset/css/tips.css">
<link rel="canonical" href="${esc(asal)}/tips/${esc(t.slug)}">
<meta property="og:type" content="article"><meta property="og:title" content="${esc(t.judul)}"><meta property="og:description" content="${esc(t.ringkasan)}">
<meta property="og:url" content="${esc(asal)}/tips/${esc(t.slug)}"><meta property="og:image" content="${esc(gambarOg)}"><meta property="og:site_name" content="${esc(P.nama)}"><meta property="og:locale" content="id_ID">`;
  // Data terstruktur Article memakai microdata (schema.org) karena CSP melarang <script> sebaris.
  const html = `<article class="s-bagian tp-detail" itemscope itemtype="https://schema.org/Article">
  <div class="s-wadah tp-detail__wadah">
    <a class="s-tombol s-tombol--sekunder s-tombol--kembali tp-kembali" href="/tips">Semua Tips</a>
    <span class="tp-label">${esc(namaKategori(t.kategori))}</span>
    <h1 itemprop="headline">${esc(t.judul)}</h1>
    <p class="s-lead" itemprop="description">${esc(t.ringkasan)}</p>
    <figure class="tp-detail__gambar">${gambarTips(t, { besar: true })}</figure>
    <meta itemprop="image" content="${esc(gambarOg)}"><meta itemprop="inLanguage" content="id">
    <span itemprop="publisher" itemscope itemtype="https://schema.org/Organization"><meta itemprop="name" content="${esc(P.nama)}"></span>
    <span itemprop="author" itemscope itemtype="https://schema.org/Organization"><meta itemprop="name" content="${esc(P.nama)}"></span>
    <div itemprop="articleBody">
      <ul class="tp-poin">${t.poin.map(p => `<li>${esc(p)}</li>`).join('')}</ul>
      <div class="tp-penutup"><p><b>Ragu? Tanyakan apoteker kami, gratis.</b></p>${wa ? `<a class="s-tombol s-tombol--primer" href="${esc(wa)}" rel="noopener" target="_blank">Chat Apoteker</a>` : ''}</div>
    </div>
    <p class="s-catatan">Informasi ini bersifat umum dan tidak menggantikan saran dokter.</p>
  </div>
</article>
<section class="s-bagian s-bagian--lembut" aria-labelledby="judul-terkait">
  <div class="s-wadah">
    <h2 id="judul-terkait">Tips Terkait</h2>
    <ul class="tp-grid">${terkait.map(x => kartu(x, 'h3')).join('')}</ul>
    <div class="s-aksi b-tengah"><a class="s-tombol s-tombol--sekunder" href="/tips">Lihat Semua Tips</a></div>
  </div>
</section>`;
  situs.kirim(res, { P, kini: '/tips', judul: `${t.judul} | Tips Kesehatan ${P.nama}`, deskripsi: t.ringkasan, isi: html, kepala });
}

module.exports = { daftar, detail, bagianBeranda, gambarTips };
