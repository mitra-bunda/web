'use strict';
// Halaman publik: hero, layanan, katalog produk yang ditampilkan, lokasi & kontak.
const { ikonSitus } = require('../views/ikon-situs');
const { db } = require('../db');
const { esc, rupiah } = require('../views/util');
const { profil } = require('./pengaturan');
const { WAJIB_RESEP, BENTUK, kirimFoto } = require('./produk');
const gambarProduk = (p) => (p.foto ? `/gambar/produk/${p.id}` : `/aset/img/produk/${BENTUK[p.bentuk] ? p.bentuk : 'tablet'}.svg`);

const LAYANAN = () => db.prepare('SELECT * FROM layanan WHERE tampil = 1 ORDER BY urutan, id').all();
const hargaLayanan = (h) => (h === null ? '' : h === 0 ? '<span class="s-layanan__harga s-layanan__harga--gratis">Gratis</span>' : `<span class="s-layanan__harga">Rp${Number(h).toLocaleString('id-ID')}</span>`);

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
<link rel="stylesheet" href="/aset/css/tokens.css"><link rel="stylesheet" href="/aset/css/situs.css">
<script src="/aset/js/situs.js" defer></script><script src="/aset/js/ke-atas.js" defer></script></head>
<body>
<a class="sr" href="#isi">Langsung ke konten</a>
<header class="s-atas" id="beranda"><div class="s-wadah s-atas__isi">
  <a class="s-merek" href="/"><img src="/aset/img/logo-dan-nama.webp" alt="Apotek Mitra Bunda" width="242" height="230"></a>
  <nav class="s-nav" aria-label="Navigasi"><a href="#beranda">Beranda</a><a href="#layanan">Layanan</a><a href="#produk">Produk</a><a href="#lokasi">Lokasi</a><a href="/kebijakan-privasi">Kebijakan Privasi</a></nav>
  <div class="s-akun">
    <a class="s-tombol s-tombol--sekunder" href="/member/masuk">${ikonSitus('user')} Masuk Member</a>
    <a class="s-tombol s-tombol--primer" href="/member/daftar">${ikonSitus('daftar')} Daftar Member</a>
  </div>
</div></header>

<main id="isi">
<section class="s-hero s-hero--member" aria-labelledby="judul-hero">
  <div class="s-wadah"><div class="s-banner">
    <figure class="s-banner__foto"><span class="s-banner__lingkar" aria-hidden="true"></span><img src="/aset/img/hero-member.webp" alt="Keluarga bahagia: ayah, bunda, dan anak" width="1284" height="990" fetchpriority="high"></figure>
    <div class="s-banner__teks">
      <span class="s-chip-hero">Member ${esc(P.nama)}</span>
      <h1 id="judul-hero">Jadi Member, Banyak Keuntungannya!</h1>
      <p>Daftar gratis sebagai member ${esc(P.nama)} dan nikmati kemudahan berbelanja, riwayat belanja, serta informasi kesehatan untuk Anda dan keluarga.</p>
      <div class="s-aksi"><a class="s-tombol s-tombol--primer" href="/member/daftar">${ikonSitus('daftar')} Daftar Sekarang</a><a class="s-tombol s-tombol--sekunder" href="#layanan">Lihat Layanan</a></div>
    </div>
    <ul class="s-banner__manfaat">
      <li><span class="s-banner__ikon" aria-hidden="true"><svg viewBox="0 0 24 24" width="28" height="28"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M3 12V4h8l10 10-8 8L3 12z"/><circle cx="7.5" cy="7.5" r="1.5" fill="currentColor"/></svg></span><div><b>Riwayat Belanja</b><small>Semua nota tercatat rapi di akun Anda.</small></div></li>
      <li><span class="s-banner__ikon" aria-hidden="true"><svg viewBox="0 0 24 24" width="28" height="28"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M4 9h16v12H4zM2 5h20v4H2zM12 5v16M12 5S10 1 7.5 2 9 5 12 5zm0 0s2-4 4.5-3S15 5 12 5z"/></svg></span><div><b>Tebus Resep Lebih Cepat</b><small>Kirim foto resep lewat WhatsApp, obat disiapkan apoteker.</small></div></li>
      <li><span class="s-banner__ikon" aria-hidden="true"><svg viewBox="0 0 24 24" width="28" height="28"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M6 16V11a6 6 0 1112 0v5l2 2H4l2-2zM10 21h4"/></svg></span><div><b>Info Kesehatan dan Promo</b><small>Tips kesehatan dan info promo terbaru dari apotek.</small></div></li>
    </ul>
  </div></div>
  <div class="s-pita" aria-hidden="true"><div class="s-pita__isi">${Array(2).fill('<span>Obat Bebas</span><span>Vitamin dan Suplemen</span><span>Perawatan Ibu dan Bayi</span><span>Alat Kesehatan</span><span>Herbal</span><span>Cek Kesehatan</span><span>Tebus Resep</span><span>Konsultasi Gratis</span>').join('')}</div></div>
</section>

<section class="s-bagian s-apoteker" aria-labelledby="judul-apoteker">
  <div class="s-wadah s-apoteker__isi">
    <img class="s-apoteker__foto" src="/aset/img/apoteker-foto.webp" alt="Apoteker Apotek Mitra Bunda berjas putih di meja layanan apotek" width="900" height="900" loading="lazy">
    <div class="s-apoteker__teks">
      <span class="s-chip-hero">Apoteker Siap Membantu</span>
      <h2 id="judul-apoteker">Konsultasi Obat Langsung dengan Apoteker</h2>
      <p>Setiap obat disiapkan dan diperiksa oleh apoteker. Tanyakan pilihan obat, cara pakai, atau keluhan ringan Anda, gratis di apotek maupun lewat WhatsApp.</p>
      <ul class="s-poin"><li>Obat Resmi dari PBF</li><li>Resep Diperiksa Apoteker</li><li>Konsultasi Gratis</li></ul>
      <div class="s-aksi">${wa ? `<a class="s-tombol s-tombol--primer" href="${esc(wa)}" rel="noopener" target="_blank">Tanya Apoteker</a>` : ''}<a class="s-tombol s-tombol--sekunder" href="#produk">Lihat Produk</a></div>
    </div>
  </div>
</section>

<section class="s-bagian" id="layanan" aria-labelledby="judul-layanan">
  <div class="s-wadah">
    <h2 id="judul-layanan">Layanan Kami</h2>
    <p class="s-lead">Pemeriksaan kesehatan sederhana dan pendampingan obat langsung oleh apoteker.</p>
    <ul class="s-layanan">${LAYANAN().map(l => `<li><img class="s-layanan__gambar" src="/aset/img/layanan/${esc(l.ikon)}.svg" alt="" width="96" height="96" loading="lazy"><div><h3>${esc(l.nama)}</h3><p>${esc(l.deskripsi)}</p>${hargaLayanan(l.harga)}</div></li>`).join('')}</ul>
    <p class="s-catatan">Hasil cek kesehatan bersifat skrining, bukan diagnosis. Untuk hasil di luar batas normal, apoteker akan menyarankan pemeriksaan ke dokter.</p>
  </div>
</section>

<section class="s-bagian s-bagian--lembut" id="produk" aria-labelledby="judul-produk">
  <div class="s-wadah">
    <h2 id="judul-produk">Katalog Produk</h2>
    <p class="s-lead">Obat bebas, vitamin, herbal, perawatan ibu dan bayi, serta alat kesehatan. Obat keras hanya dilayani dengan resep dokter.</p>
    <details class="s-produk-filter"${q || kat ? ' open' : ''}>
      <summary>Filter produk</summary>
    <form class="s-cari" method="get" action="/#produk" role="search">
      <label class="sr" for="cari">Cari produk</label><input id="cari" type="search" name="q" value="${esc(q)}" placeholder="Cari produk, misalnya vitamin C">
      ${kat ? `<input type="hidden" name="kategori" value="${kat}">` : ''}<button class="s-tombol s-tombol--primer" type="submit">Cari</button>
    </form>
    <nav class="s-kategori" aria-label="Kategori produk">
      <a href="/#produk"${kat ? '' : ' aria-current="page"'}>Semua</a>
      ${kategori.map(([id, n]) => `<a href="/?kategori=${id}#produk"${kat === id ? ' aria-current="page"' : ''}>${esc(n)}</a>`).join('')}
    </nav>
    </details>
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
  <div class="s-wadah s-kunjungi">
    <div class="s-kunjungi__judul">
      <span class="s-chip-hero">${ikonSitus('lokasi')} Kunjungi Kami</span>
      <h2 id="judul-lokasi">${esc(P.nama)} Siap Melayani Anda</h2>
      <p>Datang langsung ke apotek kami untuk mendapatkan obat, vitamin, kebutuhan kesehatan, dan konsultasi singkat bersama apoteker kami.</p>
    </div>
    <ul class="s-kontak">
      ${P.alamat ? `<li><b>Alamat</b><span>${esc(P.alamat)}</span></li>` : ''}
      ${P.telepon ? `<li><b>Telepon</b><a href="tel:${esc(P.telepon.replace(/[^\d+]/g, ''))}">${esc(P.telepon)}</a></li>` : ''}
      ${P.whatsapp ? `<li><b>WhatsApp</b><a href="${esc(wa)}" rel="noopener" target="_blank">${esc(P.whatsapp)}</a></li>` : ''}
      ${P.apoteker ? `<li><b>Apoteker Penanggung Jawab</b><span>${esc(P.apoteker)}${P.sipa ? ` · SIPA ${esc(P.sipa)}` : ''}</span></li>` : ''}
    </ul>
    <div class="s-jam">
      ${P.jam_buka ? `<div class="s-jam__kartu"><b>Jam Operasional</b><p>${esc(P.jam_buka)}</p></div>` : ''}
      ${P.alamat ? `<a class="s-tombol s-tombol--sekunder" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(P.nama + ' ' + P.alamat)}" rel="noopener" target="_blank">${ikonSitus('lokasi')} Lihat Lokasi di Google Maps</a>` : ''}
    </div>
    <img class="s-foto-lokasi" src="${P.foto_lokasi ? `/gambar/lokasi/${esc(P.foto_lokasi)}` : '/aset/img/toko-contoh.webp'}" alt="Tampak depan ${esc(P.nama)}" width="640" height="520" loading="lazy">
  </div>
</section>
</main>

<footer class="s-kaki s-kaki--navy"><div class="s-wadah">
  <div class="s-kaki__kolom">
    <div><a class="s-merek s-merek--putih" href="/"><img src="/aset/img/logo-hero-resmi.png" alt="" width="44" height="44"><span><small>Apotek</small>Mitra Bunda</span></a><p>Apotek keluarga dengan layanan ramah, lengkap, dan terpercaya untuk kesehatan Anda dan keluarga.</p></div>
    <nav aria-label="Menu kaki"><b>Menu</b><a href="/">Beranda</a><a href="#layanan">Layanan</a><a href="#produk">Produk</a><a href="#lokasi">Lokasi</a><a href="/kebijakan-privasi">Kebijakan Privasi</a></nav>
    <div><b>Layanan Kami</b>${LAYANAN().slice(0, 5).map(l => `<span>${esc(l.nama)}</span>`).join('')}</div>
    <div><b>Hubungi Kami</b>${P.alamat ? `<span>${esc(P.alamat)}</span>` : ''}${P.telepon ? `<span>Telp. ${esc(P.telepon)}</span>` : ''}${P.whatsapp ? `<a href="${esc(wa)}" rel="noopener" target="_blank">WhatsApp ${esc(P.whatsapp)}</a>` : ''}</div>
  </div>
  <p class="s-kaki__hak">© ${new Date().getFullYear()} ${esc(P.nama)}. Seluruh hak cipta dilindungi.${P.nib ? ` NIB ${esc(P.nib)}.` : ''}</p>
</div></footer>
${wa ? `<a class="s-wa-melayang" href="${esc(wa)}" rel="noopener" target="_blank" aria-label="Kirim pesan WhatsApp"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 00-8.6 15.1L2 22l5-1.3A10 10 0 1012 2zm0 18.2a8.2 8.2 0 01-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1112 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 01-3.3-2.9c-.3-.4.2-.4.7-1.4a.5.5 0 000-.4l-.8-1.9c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 00-.7.3 3 3 0 00-.9 2.2 5.2 5.2 0 001.1 2.8 11.9 11.9 0 004.6 4c1.7.7 2.4.8 3.2.7a2.8 2.8 0 001.8-1.3 2.3 2.3 0 00.2-1.3c-.1-.1-.3-.2-.5-.3z"/></svg></a>` : ''}
</body></html>`;
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', ...require('../http').HEADER_AMAN });
  res.end(require('../http').berversi(isi.replace(/[—]|&mdash;|&#(?:8212|x2014);/gi, '-')));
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

