'use strict';
// Situs publik: Beranda (ajakan dan informasi kesehatan), Produk, Layanan, dan Lokasi sebagai halaman terpisah.
const { ikonSitus } = require('../views/ikon-situs');
const { db } = require('../db');
const { esc, rupiah } = require('../views/util');
const { profil } = require('./pengaturan');
const { SQL_BOLEH_PUBLIK, BENTUK, kirimFoto } = require('./produk');
const { foto } = require('../views/foto');
const gambarProduk = (p) => (p.foto ? `/gambar/produk/${p.id}` : `/aset/img/produk/${BENTUK[p.bentuk] ? p.bentuk : 'tablet'}.svg`);

const LAYANAN = () => db.prepare('SELECT * FROM layanan WHERE tampil = 1 ORDER BY urutan, id').all();
const hargaLayanan = (h) => (h === null ? '' : h === 0 ? '<span class="s-layanan__harga s-layanan__harga--gratis">Gratis</span>' : `<span class="s-layanan__harga">Rp${Number(h).toLocaleString('id-ID')}</span>`);

const waLink = (no, teks) => {
  const d = String(no || '').replace(/\D/g, '').replace(/^0/, '62');
  return d ? `https://wa.me/${d}?text=${encodeURIComponent(teks)}` : '';
};
const IKON_WA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 00-8.6 15.1L2 22l5-1.3A10 10 0 1012 2zm0 18.2a8.2 8.2 0 01-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1112 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 01-3.3-2.9c-.3-.4.2-.4.7-1.4a.5.5 0 000-.4l-.8-1.9c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 00-.7.3 3 3 0 00-.9 2.2 5.2 5.2 0 001.1 2.8 11.9 11.9 0 004.6 4c1.7.7 2.4.8 3.2.7a2.8 2.8 0 001.8-1.3 2.3 2.3 0 00.2-1.3c-.1-.1-.3-.2-.5-.3z"/></svg>';
const svg = (d) => `<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="${d}"/></svg>`;

// Kategori Populer di Beranda: gambar ilustrasi dan tautan ke filter kategori di halaman Produk.
const KATEGORI_POPULER = [
  ['kategori-vitamin', 'Vitamin dan Suplemen', 'Botol vitamin dan suplemen di rak apotek'],
  ['kategori-bayi', 'Ibu dan Bayi', 'Perlengkapan perawatan ibu dan bayi'],
  ['kategori-alkes', 'Alat Kesehatan', 'Alat kesehatan seperti tensimeter dan termometer'],
  ['kategori-herbal', 'Herbal', 'Produk herbal dan bahan alami'],
];
const POLA_KATEGORI = { 'Vitamin dan Suplemen': /vitamin|suplemen/i, 'Ibu dan Bayi': /bayi|ibu/i, 'Alat Kesehatan': /alat kesehatan|alkes/i, Herbal: /herbal|jamu/i };
function tautanKategori(judul) {
  const k = db.prepare('SELECT id, nama FROM kategori').all().find(x => POLA_KATEGORI[judul].test(x.nama));
  return k ? `/produk?kategori=${k.id}` : `/produk?q=${encodeURIComponent(judul.split(' ')[0].toLowerCase())}`;
}

const PANDUAN_SINGKAT = [
  ['customer-02-daftar', 'Daftar Akun', 'Cukup nomor WhatsApp dan kata sandi.'],
  ['customer-05-produk', 'Pilih Produk', 'Tekan Pesan untuk Diambil pada produk yang tersedia.'],
  ['customer-07-bayar', 'Transfer dan Unggah Bukti', 'Setelah apotek mengonfirmasi, unggah bukti transfer.'],
  ['customer-09-resep', 'Tebus Resep', 'Kirim foto resep dokter lewat WhatsApp.'],
];

const MENU = [['/', 'Beranda'], ['/produk', 'Produk'], ['/layanan', 'Layanan'], ['/lokasi', 'Lokasi']];

// Kerangka bersama: header (menu, Masuk, Daftar), isi halaman, kaki halaman, tombol WhatsApp melayang.
function kirim(res, { P, kini, judul, deskripsi, isi, kepala = '' }) {
  const wa = waLink(P.whatsapp, 'Halo Apotek Mitra Bunda, saya ingin bertanya.');
  const html = `<!doctype html>
<html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0B3D91">
<meta name="color-scheme" content="light">
<title>${esc(judul)}</title>
<meta name="description" content="${esc(deskripsi)}">
<link rel="icon" href="/aset/img/favicon-32.png" type="image/png"><link rel="apple-touch-icon" href="/aset/img/apple-touch-icon.png">
<link rel="stylesheet" href="/aset/css/tokens.css"><link rel="stylesheet" href="/aset/css/situs.css"><link rel="stylesheet" href="/aset/css/beranda.css">${kepala}
<script src="/aset/js/situs.js" defer></script><script src="/aset/js/ke-atas.js" defer></script><script src="/aset/js/validasi.js" defer></script></head>
<body>
<a class="sr" href="#isi">Langsung ke konten</a>
<header class="s-atas"><div class="s-wadah s-atas__isi">
  <a class="s-merek" href="/"><img src="/aset/img/logo-dan-nama.webp" alt="Apotek Mitra Bunda" width="242" height="230"></a>
  <nav class="s-nav" aria-label="Navigasi">${MENU.map(([h, t]) => `<a href="${h}"${h === kini ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>
  <div class="s-akun">
    <a class="s-tombol s-tombol--sekunder" href="/masuk">${ikonSitus('user')} Masuk</a>
    <a class="s-tombol s-tombol--primer" href="/daftar">${ikonSitus('daftar')} Daftar</a>
  </div>
</div></header>
<main id="isi">${isi}</main>
<footer class="s-kaki s-kaki--navy"><div class="s-wadah">
  <div class="s-kaki__kolom">
    <div><a class="s-merek s-merek--putih" href="/"><img src="/aset/img/logo-hero-resmi.png" alt="" width="44" height="44"><span><small>Apotek</small>Mitra Bunda</span></a><p>Apotek keluarga dengan layanan ramah, lengkap, dan terpercaya untuk kesehatan Anda dan keluarga.</p></div>
    <nav aria-label="Menu kaki"><b>Menu</b>${MENU.map(([h, t]) => `<a href="${h}">${t}</a>`).join('')}<a href="/panduan">Panduan Customer</a><a href="/kebijakan-privasi">Kebijakan Privasi</a></nav>
    <div><b>Layanan Kami</b>${LAYANAN().slice(0, 5).map(l => `<a href="/layanan">${esc(l.nama)}</a>`).join('')}</div>
    <div><b>Hubungi Kami</b>${P.alamat ? `<span>${esc(P.alamat)}</span>` : ''}${P.telepon ? `<span>Telp. ${esc(P.telepon)}</span>` : ''}${P.whatsapp ? `<a href="${esc(wa)}" rel="noopener" target="_blank">WhatsApp ${esc(P.whatsapp)}</a>` : ''}${P.jam_buka ? `<span>${esc(P.jam_buka)}</span>` : ''}</div>
  </div>
  <p class="s-kaki__hak">© ${new Date().getFullYear()} ${esc(P.nama)}. Seluruh hak cipta dilindungi.${P.nib ? ` NIB ${esc(P.nib)}.` : ''}</p>
</div></footer>
${wa ? `<a class="s-wa-melayang" href="${esc(wa)}" rel="noopener" target="_blank" aria-label="Kirim pesan WhatsApp">${IKON_WA}</a>` : ''}
</body></html>`;
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', ...require('../http').HEADER_AMAN });
  res.end(require('../http').berversi(html.replace(/[—]|&mdash;|&#(?:8212|x2014);/gi, '-')));
}

const judulHalaman = (P, isi) => `<section class="s-judul-hal"><div class="s-wadah">${isi}</div></section>`;

function beranda(req, res) {
  // Tautan lama katalog di Beranda (/?q=...) diarahkan ke halaman Produk.
  if (req.query.get('q') || req.query.get('kategori') || req.query.get('hal')) return res.alih('/produk?' + req.query.toString());
  const P = profil();
  const wa = waLink(P.whatsapp, 'Halo Apotek Mitra Bunda, saya ingin berkonsultasi dengan apoteker.');
  const waResep = waLink(P.whatsapp, 'Halo Apotek Mitra Bunda, saya ingin menebus resep dokter. Boleh saya kirim foto resepnya?');
  const tombolWa = (href, teks, kelas = 's-tombol--primer') => (href ? `<a class="s-tombol ${kelas}" href="${esc(href)}" rel="noopener" target="_blank">${teks}</a>` : '');
  const layanan = LAYANAN();
  const isi = `
<section class="s-hero s-hero--beranda" aria-labelledby="judul-hero">
  <div class="s-wadah b-hero">
    <div class="b-hero__teks">
      <span class="s-chip-hero"><i aria-hidden="true"></i>Apotek Keluarga Terpercaya</span>
      <h1 id="judul-hero">Sehat Bersama Keluarga, <em>Mulai dari Apotek Terdekat</em></h1>
      <p>Obat asli, harga jujur, dan apoteker yang siap mendengar keluhan Anda. Datang langsung atau cukup kirim pesan, kami bantu sepenuh hati.</p>
      <div class="s-aksi">${tombolWa(wa, `${IKON_WA}Konsultasi Gratis`)}<a class="s-tombol s-tombol--sekunder" href="/layanan">Lihat Layanan</a></div>
      <ul class="b-percaya" aria-label="Keunggulan singkat"><li><b>Gratis</b><span>Konsultasi Apoteker</span></li><li><b>100%</b><span>Obat Resmi dari PBF</span></li><li><b>Cepat</b><span>Cek Kesehatan</span></li></ul>
    </div>
    <figure class="b-hero__foto">${foto('hero-keluarga-desktop', { hp: 'hero-keluarga-hp', prioritas: true, alt: 'Ayah, bunda, dan anak perempuan tersenyum bersama di ruang keluarga', sizes: '(min-width: 900px) 50vw, 100vw' })}</figure>
  </div>
  <div class="s-pita" aria-hidden="true"><div class="s-pita__isi">${Array(2).fill('<span>Obat Bebas</span><span>Vitamin dan Suplemen</span><span>Perawatan Ibu dan Bayi</span><span>Alat Kesehatan</span><span>Herbal</span><span>Cek Kesehatan</span><span>Tebus Resep</span><span>Konsultasi Gratis</span>').join('')}</div></div>
</section>

<section class="s-bagian" aria-labelledby="judul-alasan">
  <div class="s-wadah">
    <h2 id="judul-alasan">Kenapa Keluarga Memilih Kami</h2>
    <p class="s-lead">Kesehatan keluarga Anda terlalu berharga untuk ditebak-tebak. Kami memastikan setiap obat tepat, aman, dan terjangkau.</p>
    <div class="b-alasan">
    ${foto('kenapa-memilih', { kelas: 'b-alasan__foto', alt: 'Apoteker melayani keluarga di meja layanan apotek', sizes: '(min-width: 1000px) 380px, 100vw' })}
    <ul class="b-kartu4">
      <li data-muncul><span class="b-ikon">${svg('M12 3l7 4v5c0 4.5-3 7.7-7 9-4-1.3-7-4.5-7-9V7l7-4zM9 12l2 2 4-4')}</span><h3>Obat Asli dan Resmi</h3><p>Semua obat berasal dari distributor resmi (PBF) dan disimpan sesuai standar.</p></li>
      <li data-muncul><span class="b-ikon">${svg('M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0')}</span><h3>Apoteker Siap Membantu</h3><p>Tanya cara pakai, efek samping, atau pilihan obat. Konsultasinya gratis.</p></li>
      <li data-muncul><span class="b-ikon">${svg('M3 7h18v10H3zM7 12h.01M12 12a2 2 0 100-.01M17 12h.01')}</span><h3>Harga Jujur</h3><p>Harga jelas sejak awal, tanpa biaya tersembunyi. Nota resmi untuk setiap pembelian.</p></li>
      <li data-muncul><span class="b-ikon">${svg('M12 21s-7-4.5-7-11a4 4 0 017-2.6A4 4 0 0119 10c0 6.5-7 11-7 11z')}</span><h3>Ramah untuk Keluarga</h3><p>Dari kebutuhan bayi hingga lansia, kami layani dengan sabar dan penuh perhatian.</p></li>
    </ul>
    </div>
  </div>
</section>

<section class="s-bagian s-apoteker" aria-labelledby="judul-apoteker">
  <div class="s-wadah s-apoteker__isi">
    <img class="s-apoteker__foto" src="/aset/img/apoteker-foto.webp" alt="Apoteker Apotek Mitra Bunda berjas putih di meja layanan apotek" width="900" height="900" loading="lazy">
    <div class="s-apoteker__teks">
      <span class="s-chip-hero">Apoteker Siap Membantu</span>
      <h2 id="judul-apoteker">Ragu Soal Obat? Tanyakan Dulu, Gratis</h2>
      <p>Setiap obat disiapkan dan diperiksa oleh apoteker. Ceritakan keluhan ringan Anda, tanyakan aturan pakai, atau pastikan obat yang Anda minum aman digunakan bersama.</p>
      <ul class="s-poin"><li>Obat Resmi dari PBF</li><li>Resep Diperiksa Apoteker</li><li>Konsultasi Gratis</li></ul>
      <div class="s-aksi">${tombolWa(wa, 'Tanya Apoteker')}<a class="s-tombol s-tombol--sekunder" href="/lokasi">Datang ke Apotek</a></div>
    </div>
  </div>
</section>

<section class="s-bagian s-bagian--lembut" aria-labelledby="judul-resep">
  <div class="s-wadah">
    <h2 id="judul-resep">Tebus Resep Tanpa Antre Lama</h2>
    <p class="s-lead">Hemat waktu Anda. Obat sudah disiapkan apoteker sebelum Anda tiba.</p>
    ${foto('tebus-resep', { kelas: 'b-resep__foto', alt: 'Tangan memotret resep dokter dengan HP untuk dikirim lewat WhatsApp', sizes: '(min-width: 1000px) 960px, 100vw' })}
    <ol class="b-langkah">
      <li data-muncul><span class="b-langkah__no">1</span><h3>Foto Resep Dokter</h3><p>Pastikan tulisan resep terbaca jelas dan lengkap.</p></li>
      <li data-muncul><span class="b-langkah__no">2</span><h3>Kirim lewat WhatsApp</h3><p>Apoteker memeriksa resep dan menginformasikan ketersediaan serta total biaya.</p></li>
      <li data-muncul><span class="b-langkah__no">3</span><h3>Ambil di Apotek</h3><p>Tunjukkan resep asli saat pengambilan. Apoteker menjelaskan cara pakainya.</p></li>
    </ol>
    <div class="s-aksi b-tengah">${tombolWa(waResep, `${IKON_WA}Kirim Foto Resep`)}</div>
  </div>
</section>

<section class="s-bagian" aria-labelledby="judul-tips">
  <div class="s-wadah">
    <h2 id="judul-tips">Jaga Kesehatan dari Langkah Kecil</h2>
    <p class="s-lead">Kebiasaan sederhana yang membantu keluarga tetap sehat setiap hari.</p>
    <ul class="b-tips">
      <li data-muncul>${foto('tips-1', { alt: '' , sizes: '(min-width: 900px) 33vw, 100vw' })}<div><b>Makan Buah dan Sayur Setiap Hari</b><p>Sajikan buah dan sayur beragam warna di meja makan agar kebutuhan vitamin keluarga tercukupi.</p></div></li>
      <li data-muncul>${foto('tips-2', { alt: '', sizes: '(min-width: 900px) 33vw, 100vw' })}<div><b>Pantau Suhu Tubuh Anak</b><p>Sediakan termometer di rumah. Bila demam tidak turun atau anak tampak lemas, segera periksakan ke dokter.</p></div></li>
      <li data-muncul>${foto('tips-3', { alt: '', sizes: '(min-width: 900px) 33vw, 100vw' })}<div><b>Tetap Aktif Bergerak</b><p>Jalan santai bersama keluarga setiap hari membantu menjaga kebugaran di segala usia.</p></div></li>
    </ul>
    <ul class="b-tips b-tips--teks">
      <li data-muncul><b>Pahami Aturan Pakai Obat</b><p>Minum obat sesuai petunjuk dan tanyakan kepada apoteker bila ada yang belum jelas.</p></li>
      <li data-muncul><b>Simpan dan Cek Obat di Rumah</b><p>Jauhkan obat dari panas, lembap, dan jangkauan anak. Periksa tanggal kedaluwarsa secara berkala.</p></li>
    </ul>
  </div>
</section>

<section class="s-bagian s-bagian--lembut" aria-labelledby="judul-kategori">
  <div class="s-wadah">
    <h2 id="judul-kategori">Kategori Populer</h2>
    <p class="s-lead">Temukan kebutuhan kesehatan keluarga berdasarkan kategori.</p>
    <ul class="b-kategori">${KATEGORI_POPULER.map(([nama, judul, alt]) => `<li data-muncul><a href="${esc(tautanKategori(judul))}">${foto(nama, { alt, sizes: '(min-width: 900px) 25vw, 50vw' })}<b>${judul}</b></a></li>`).join('')}</ul>
  </div>
</section>

<section class="s-bagian" aria-labelledby="judul-jelajah">
  <div class="s-wadah">
    <h2 id="judul-jelajah">Semua Kebutuhan Kesehatan dalam Satu Tempat</h2>
    <div class="b-jelajah">
      <a href="/produk" data-muncul><span class="b-ikon">${svg('M4 7h16l-1.5 12h-13L4 7zM9 7V5a3 3 0 016 0v2')}</span><b>Produk</b><small>Obat bebas, vitamin, herbal, perawatan ibu dan bayi, serta alat kesehatan.</small><span class="b-jelajah__panah">Lihat Produk</span></a>
      <a href="/layanan" data-muncul><span class="b-ikon">${svg('M9 3h6v6h6v6h-6v6H9v-6H3V9h6z')}</span><b>Layanan</b><small>${layanan.length ? esc(layanan.slice(0, 3).map(l => l.nama).join(', ')) + ', dan lainnya.' : 'Cek kesehatan dan konsultasi apoteker.'}</small><span class="b-jelajah__panah">Lihat Layanan</span></a>
      <a href="/lokasi" data-muncul><span class="b-ikon">${svg('M12 21s-7-6-7-11a7 7 0 0114 0c0 5-7 11-7 11zM12 12a2 2 0 100-4 2 2 0 000 4z')}</span><b>Lokasi</b><small>${P.jam_buka ? esc(P.jam_buka) : 'Alamat, jam buka, dan petunjuk arah.'}</small><span class="b-jelajah__panah">Lihat Lokasi</span></a>
    </div>
  </div>
</section>

<section class="s-bagian" aria-labelledby="judul-panduan">
  <div class="s-wadah">
    <h2 id="judul-panduan">Cara Belanja di Apotek Kami</h2>
    <p class="s-lead">Empat langkah mudah dari HP Anda. Lihat panduan bergambar lengkap bila butuh bantuan.</p>
    <ol class="b-panduan">${PANDUAN_SINGKAT.map(([g, j, t], i) => `<li data-muncul><figure><img src="/aset/img/panduan/${g}.webp" alt="Tangkapan layar: ${j}" width="780" height="1440" loading="lazy" decoding="async"></figure><span class="b-panduan__no">${i + 1}</span><h3>${j}</h3><p>${t}</p></li>`).join('')}</ol>
    <div class="s-aksi b-tengah"><a class="s-tombol s-tombol--primer" href="/panduan">Lihat Panduan Lengkap</a></div>
  </div>
</section>

<section class="s-bagian s-bagian--lembut" aria-labelledby="judul-tanya">
  <div class="s-wadah">
    <h2 id="judul-tanya">Pertanyaan yang Sering Diajukan</h2>
    <div class="b-faq">
      <details><summary>Apakah konsultasi dengan apoteker berbayar?</summary><p>Tidak. Konsultasi obat dengan apoteker gratis, baik langsung di apotek maupun lewat WhatsApp.</p></details>
      <details><summary>Bisakah saya menebus resep lewat WhatsApp?</summary><p>Bisa. Kirim foto resep, apoteker akan memeriksa dan menyiapkan obat. Resep asli tetap ditunjukkan saat pengambilan.</p></details>
      <details><summary>Apakah obat keras bisa dibeli tanpa resep?</summary><p>Tidak. Sesuai peraturan, obat keras hanya diserahkan dengan resep dokter.</p></details>
      <details><summary>Apa manfaat membuat akun?</summary><p>Riwayat belanja, nota, invoice, dan status pesanan Anda tersimpan rapi dan bisa dibuka kapan saja dari HP.</p></details>
      ${P.jam_buka ? `<details><summary>Kapan apotek buka?</summary><p>${esc(P.jam_buka)}.</p></details>` : ''}
    </div>
  </div>
</section>

<section class="b-ajak" aria-labelledby="judul-ajak">
  ${foto('lokasi-apotek', { kelas: 'b-ajak__latar', alt: '', sizes: '100vw' })}
  <div class="s-wadah b-ajak__isi">
    <div><h2 id="judul-ajak">Keluarga Sehat, Hati Tenang</h2><p>Ada keluhan atau pertanyaan seputar obat? Hubungi apoteker kami sekarang, atau mampir langsung ke apotek.</p></div>
    <div class="s-aksi">${tombolWa(wa, `${IKON_WA}Chat Apoteker`, 'b-tombol-putih')}<a class="s-tombol b-tombol-garis" href="/lokasi">Kunjungi Apotek</a></div>
  </div>
</section>`;
  kirim(res, { P, kini: '/', judul: `${P.nama} | Apotek keluarga, konsultasi apoteker gratis`, deskripsi: `${P.nama}: obat asli, vitamin, alat kesehatan, cek kesehatan, tebus resep lewat WhatsApp, dan konsultasi apoteker gratis.`, isi });
}

function halamanProduk(req, res) {
  const P = profil();
  const q = String(req.query.get('q') || '').trim().slice(0, 60);
  const kat = Number(req.query.get('kategori')) || 0;
  const semua = db.prepare(`SELECT p.*, k.nama kategori, COALESCE((SELECT SUM(jumlah) FROM batch b WHERE b.produk_id = p.id AND (b.kedaluwarsa IS NULL OR b.kedaluwarsa >= date('now'))), 0) stok
                            FROM produk p LEFT JOIN kategori k ON k.id = p.kategori_id
                            WHERE p.aktif = 1 AND p.tampil = 1 AND ${SQL_BOLEH_PUBLIK} ORDER BY k.nama, p.nama COLLATE NOCASE`).all();
  const kategori = [...new Map(semua.filter(p => p.kategori_id).map(p => [p.kategori_id, p.kategori])).entries()];
  const cocok = semua.filter(p => (!kat || p.kategori_id === kat) && (!q || p.nama.toLowerCase().includes(q.toLowerCase())));
  const PER = 12, hal = Math.max(1, Number(req.query.get('hal')) || 1);
  cocok.sort((a, b) => (b.stok > 0) - (a.stok > 0));
  const produk = cocok.slice(0, PER * hal);
  const lagi = cocok.length > produk.length;
  const urlLagi = '/produk?' + new URLSearchParams({ ...(q ? { q } : {}), ...(kat ? { kategori: kat } : {}), hal: hal + 1 });
  const tanyaProduk = (n) => waLink(P.whatsapp, `Halo Apotek Mitra Bunda, apakah ${n} tersedia?`);
  const isi = `${judulHalaman(P, `${foto('produk-banner', { kelas: 's-judul-hal__foto', alt: 'Rak apotek berisi obat, vitamin, dan produk kesehatan', sizes: '(min-width: 1200px) 1200px, 100vw' })}<h1>Produk</h1><p class="s-lead">Obat bebas, vitamin, herbal, perawatan ibu dan bayi, serta alat kesehatan. Obat keras hanya dilayani dengan resep dokter.</p>`)}
<section class="s-bagian s-bagian--lembut" aria-label="Katalog produk">
  <div class="s-wadah">
    <details class="s-produk-filter"${q || kat ? ' open' : ''}>
      <summary>Filter Produk</summary>
    <form class="s-cari" method="get" action="/produk" role="search">
      <label class="sr" for="cari">Cari produk</label><input id="cari" type="search" name="q" value="${esc(q)}" placeholder="Cari produk, misalnya vitamin C">
      ${kat ? `<input type="hidden" name="kategori" value="${kat}">` : ''}<button class="s-tombol s-tombol--primer" type="submit">Cari</button>
    </form>
    <nav class="s-kategori" aria-label="Kategori produk">
      <a href="/produk"${kat ? '' : ' aria-current="page"'}>Semua</a>
      ${kategori.map(([id, n]) => `<a href="/produk?kategori=${id}"${kat === id ? ' aria-current="page"' : ''}>${esc(n)}</a>`).join('')}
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
    <p class="s-catatan">Harga dapat berubah sewaktu-waktu. Gambar produk berupa ilustrasi.</p>
  </div>
</section>`;
  kirim(res, { P, kini: '/produk', judul: `Produk | ${P.nama}`, deskripsi: `Katalog obat bebas, vitamin, herbal, perawatan ibu dan bayi, dan alat kesehatan di ${P.nama}.`, isi });
}

function halamanLayanan(req, res) {
  const P = profil();
  const wa = waLink(P.whatsapp, 'Halo Apotek Mitra Bunda, saya ingin bertanya tentang layanan cek kesehatan.');
  const isi = `${judulHalaman(P, `${foto('layanan-cek-kesehatan', { kelas: 's-judul-hal__foto s-judul-hal__foto--kecil', alt: 'Apoteker memeriksa tekanan darah pengunjung apotek', sizes: '(min-width: 900px) 420px, 100vw' })}<h1>Layanan</h1><p class="s-lead">Pemeriksaan kesehatan sederhana dan pendampingan obat langsung oleh apoteker.</p>`)}
<section class="s-bagian" aria-label="Daftar layanan">
  <div class="s-wadah">
    <ul class="s-layanan">${LAYANAN().map(l => `<li><img class="s-layanan__gambar" src="/aset/img/layanan/${esc(l.ikon)}.svg" alt="" width="96" height="96" loading="lazy"><div><h3>${esc(l.nama)}</h3><p>${esc(l.deskripsi)}</p>${hargaLayanan(l.harga)}</div></li>`).join('')}</ul>
    <p class="s-catatan">Hasil cek kesehatan bersifat skrining, bukan diagnosis. Untuk hasil di luar batas normal, apoteker akan menyarankan pemeriksaan ke dokter.</p>
    <div class="s-aksi b-tengah">${wa ? `<a class="s-tombol s-tombol--primer" href="${esc(wa)}" rel="noopener" target="_blank">${IKON_WA}Tanya Layanan</a>` : ''}<a class="s-tombol s-tombol--sekunder" href="/lokasi">Lihat Lokasi Apotek</a></div>
  </div>
</section>`;
  kirim(res, { P, kini: '/layanan', judul: `Layanan | ${P.nama}`, deskripsi: `Cek kolesterol, gula darah, asam urat, tensi, tebus resep, dan konsultasi apoteker di ${P.nama}.`, isi });
}

function halamanLokasi(req, res) {
  const P = profil();
  const wa = waLink(P.whatsapp, 'Halo Apotek Mitra Bunda, saya ingin bertanya.');
  const isi = `${judulHalaman(P, `<h1>Lokasi</h1><p class="s-lead">Datang langsung ke apotek untuk obat, vitamin, kebutuhan kesehatan, dan konsultasi bersama apoteker.</p>`)}
<section class="s-bagian s-bagian--lokasi" aria-labelledby="judul-lokasi">
  <div class="s-wadah s-kunjungi">
    <div class="s-kunjungi__judul">
      <span class="s-chip-hero">${ikonSitus('lokasi')} Kunjungi Kami</span>
      <h2 id="judul-lokasi">${esc(P.nama)} Siap Melayani Anda</h2>
      <p>Kami menanti kedatangan Anda dan keluarga. Bila ingin memastikan stok lebih dulu, hubungi kami lewat WhatsApp.</p>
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
    ${P.foto_lokasi ? `<img class="s-foto-lokasi" src="/gambar/lokasi/${esc(P.foto_lokasi)}" alt="Tampak depan ${esc(P.nama)}" width="640" height="520" loading="lazy" decoding="async">` : foto('lokasi-apotek', { kelas: 's-foto-lokasi', alt: 'Ilustrasi suasana depan apotek', sizes: '(min-width: 900px) 50vw, 100vw' })}
  </div>
</section>`;
  kirim(res, { P, kini: '/lokasi', judul: `Lokasi | ${P.nama}`, deskripsi: `Alamat, jam buka, dan kontak ${P.nama}.`, isi });
}

// Foto unggahan hanya dibuka ke publik bila produknya memang ditampilkan di situs.
function halamanPanduan(req, res, isi, kepala) {
  const P = profil();
  kirim(res, { P, kini: '/panduan', judul: `Panduan Customer | ${P.nama}`, deskripsi: `Panduan bergambar membuat akun, memesan produk, membayar, dan menebus resep di ${P.nama}.`, kepala,
    isi: `${judulHalaman(P, '<h1>Panduan Customer</h1><p class="s-lead">Langkah bergambar untuk membuat akun, memesan produk untuk diambil, membayar, dan menebus resep.</p>')}
<section class="s-bagian" aria-label="Isi panduan"><div class="s-wadah">${isi}</div></section>` });
}

function gambar(req, res, id) {
  const p = db.prepare(`SELECT p.foto FROM produk p WHERE p.id = ? AND p.tampil = 1 AND p.aktif = 1 AND ${SQL_BOLEH_PUBLIK}`).get(id);
  if (!p || !p.foto) { res.writeHead(404); return res.end(); }
  kirimFoto(req, res, p.foto);
}

function gambarLokasi(req, res, nama) {
  if (nama !== profil().foto_lokasi) { res.writeHead(404); return res.end(); }
  kirimFoto(req, res, nama);
}

module.exports = { halamanPanduan, beranda, halamanProduk, halamanLayanan, halamanLokasi, gambar, gambarLokasi };
