'use strict';
const { jumlahTindakanPesanan, sedangUji } = require('../db');
const { esc } = require('./util');
const { ikon } = require('./ikon');

const MENU = [
  ['/admin', 'home', 'Dashboard'],
  ['/admin/penjualan', 'cart', 'Kasir'],
  ['/admin/produk', 'box', 'Produk'],
  ['/admin/pembelian', 'truck', 'Pembelian'],
  ['/admin/pesanan', 'doc', 'Pesanan Customer'],
  ['/admin/karantina', 'box', 'Karantina Retur'],
  ['/admin/konsinyasi', 'hand', 'Konsinyasi'],
  ['/admin/invoice', 'doc', 'Invoice Manual'],
  ['/admin/opname', 'edit', 'Stok Opname'],
  ['/admin/layanan', 'pill', 'Layanan dan Harga'],
  ['/admin/kepuasan', 'chat', 'Kepuasan Customer'],
  ['/admin/keuangan', 'wallet', 'Keuangan'],
  ['/admin/akuntansi', 'book', 'Akuntansi'],
];
const BAWAH = [['/admin', 'home', 'Dashboard'], ['/admin/produk', 'box', 'Produk'], ['/admin/penjualan', 'cart', 'Kasir'], ['/admin/konsinyasi', 'hand', 'Konsinyasi'], ['/admin/keuangan', 'wallet', 'Keuangan']];

const aktif = (href, kini) => (href === '/admin' ? kini === '/admin' : kini.startsWith(href)) ? ' aria-current="page"' : '';
const inisial = (n) => String(n || '?').split(/\s+/).slice(0, 2).map(s => s[0]).join('').toUpperCase();

function sisi(kini, sub, csrf, tindakanPesanan) {
  return `<aside class="adm-sisi" aria-label="Menu admin">
  <a class="adm-merek" href="/admin" aria-label="Dashboard Apotek Mitra Bunda"><img class="adm-logo-nama" src="/aset/img/logo-dan-nama.webp" alt="Apotek Mitra Bunda" width="242" height="230"></a>
  <nav class="adm-menu" aria-label="Navigasi admin">
    <span class="adm-menu__sorot" aria-hidden="true"></span>
    ${MENU.map(([h, i, t]) => `<a href="${h}"${aktif(h, kini)}>${ikon(i)}${t}${h === '/admin/pesanan' && tindakanPesanan ? `<span class="pesanan-badge" aria-label="${tindakanPesanan} pesanan menunggu tindakan">${tindakanPesanan}</span>` : ''}</a>`).join('\n    ')}
    <button type="button" class="sakelar-sub" aria-expanded="false" aria-controls="${sub}">${ikon('gear')}Pengaturan${ikon('down', 'panah')}</button>
    <div class="adm-sub" id="${sub}" hidden><a href="/admin/pengaturan/apotek">Profil Apotek</a><a href="/admin/pengaturan/akun">Akun Saya</a><a href="/admin/pengaturan/pembayaran">Metode Pembayaran</a><a href="/admin/customer">Customer Terdaftar</a><a href="/admin/pengaturan/member">Reset Kata Sandi Customer</a><a href="/admin/kontak">Customer dan Agent</a><a href="/admin/pengaturan/kategori">Kategori Produk</a><a href="/admin/pengaturan/cadangan">Cadangan Data</a><a href="/admin/uji">Mode Uji Coba</a><a href="/admin/kosongkan">Kosongkan Transaksi</a><a href="/admin/panduan">Panduan Admin</a></div>
  </nav>
  <form class="adm-menu adm-keluar" method="post" action="/admin/keluar" data-konfirmasi="keluar">
    <input type="hidden" name="_csrf" value="${esc(csrf)}">
    <button type="submit">${ikon('out')}Keluar</button>
  </form>
</aside>`;
}

function halaman({ judul, kini, sesi, isi, kepala = '' }) {
  const p = sesi.pengguna;
  const tindakanPesanan = jumlahTindakanPesanan();
  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0B3D91">
<meta name="color-scheme" content="light">
<meta name="csrf" content="${esc(sesi.csrf)}">
<title>${esc(judul)} | Admin Apotek Mitra Bunda</title>
<link rel="icon" href="/aset/img/favicon-32.png" type="image/png">
<link rel="apple-touch-icon" href="/aset/img/apple-touch-icon.png">
<link rel="manifest" href="/aset/manifest.webmanifest">
<link rel="stylesheet" href="/aset/css/tokens.css">
<link rel="stylesheet" href="/aset/css/app.css">
<link rel="stylesheet" href="/aset/css/admin.css">
<link rel="stylesheet" href="/aset/css/halaman.css">
<link rel="stylesheet" href="/aset/css/pilih-cari.css">
<script src="/aset/js/tema.js"></script>
<script src="/aset/js/admin.js" defer></script>
<script src="/aset/js/ekspor.js" defer></script>
<script src="/aset/js/ke-atas.js" defer></script><script src="/aset/js/validasi.js" defer></script><script src="/aset/js/pilih-cari.js" defer></script>
${kepala}
</head>
<body class="adm-body">
<a class="sr" href="#isi">Langsung ke konten</a>
<div class="adm">
${sisi(kini, 'sub-pengaturan', sesi.csrf, tindakanPesanan)}
<div class="adm-kanan">
  <header class="adm-atas">
    <button class="adm-kotak" type="button" id="buka-laci" aria-label="Buka menu" aria-controls="laci" aria-expanded="false">${ikon('menu')}</button>
    <button class="adm-kotak" type="button" id="ciutkan" aria-label="Ringkas menu">${ikon('menu')}</button>
    <a class="adm-merek-hp" href="/admin" aria-label="Dashboard Apotek Mitra Bunda"><img class="adm-logo-nama" src="/aset/img/logo-dan-nama.webp" alt="Apotek Mitra Bunda" width="242" height="230"></a>
    <div class="adm-kanan-atas">
      <a class="adm-kotak" href="/admin#perlu-tindakan" aria-label="Notifikasi: lihat Perlu Tindakan di Dashboard">${ikon('bell')}</a>
      <a class="adm-pengguna" href="/admin/pengaturan/akun"><span>${esc(p.nama)}</span><span class="adm-foto"><b>${esc(inisial(p.nama))}</b></span></a>
    </div>
  </header>
  <main class="adm-isi masuk" id="isi">
${sesi.uji || sedangUji() ? `<div class="pita-uji" role="status"><p><b>Mode Uji Coba Aktif.</b> Transaksi tidak masuk ke data apotek.</p><a class="tombol tombol--sekunder tombol--kecil" href="/admin/uji">Selesai Uji Coba</a></div>` : ''}
${isi}
  </main>
</div>
</div>
<div class="laci" id="laci" aria-hidden="true"><div class="laci__tirai" data-tutup></div>
${sisi(kini, 'sub-pengaturan-hp', sesi.csrf, tindakanPesanan)}
</div>
<nav class="menu-bawah adm-bawah" aria-label="Menu bawah"><div class="menu-bawah__isi"><span class="menu-bawah__sorot" aria-hidden="true"></span>
${BAWAH.map(([h, i, t]) => `<a href="${h}"${aktif(h, kini)}>${ikon(i)}${t}</a>`).join('')}
</div></nav>
<div class="toast" role="status" aria-live="polite"></div>
<dialog class="dialog" id="dialog-konfirmasi" aria-labelledby="judul-konfirmasi" aria-describedby="teks-konfirmasi">
  <h2 id="judul-konfirmasi">Konfirmasi</h2><p id="teks-konfirmasi"></p>
  <form method="dialog" class="dialog__aksi"><button class="tombol tombol--sekunder" value="batal" autofocus>Tidak Jadi</button><button class="tombol tombol--primer" value="ya" id="ya-konfirmasi">Lanjutkan</button></form>
</dialog>
</body>
</html>`;
}

function halamanPolos({ judul, isi, kepala = '' }) {
  return `<!doctype html>
<html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0B3D91">
<meta name="color-scheme" content="light"><title>${esc(judul)} | Apotek Mitra Bunda</title>
<link rel="icon" href="/aset/img/favicon-32.png" type="image/png"><link rel="apple-touch-icon" href="/aset/img/apple-touch-icon.png">
<link rel="stylesheet" href="/aset/css/tokens.css"><link rel="stylesheet" href="/aset/css/app.css"><link rel="stylesheet" href="/aset/css/admin.css"><link rel="stylesheet" href="/aset/css/halaman.css">
<script src="/aset/js/tema.js"></script>${kepala}</head>
<body class="adm-body${sedangUji() ? ' dok-uji' : ''}">${sedangUji() ? '<p class="tanda-uji" role="note">UJI COBA. Dokumen ini tidak berlaku dan tidak tercatat di data apotek.</p><div class="tanda-uji__air" aria-hidden="true"><span>UJI COBA</span><span>UJI COBA</span><span>UJI COBA</span></div>' : ''}${isi}</body></html>`;
}

module.exports = { halaman, halamanPolos };

