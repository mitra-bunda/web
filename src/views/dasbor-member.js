'use strict';
// Kerangka Dashboard Customer: bilah atas (info apotek bergulir, notifikasi, Logout), menu samping
// berkelompok (menjadi laci di HP), kartu sambutan, dan tombol chat WhatsApp melayang.
const { esc } = require('./util');
const { ikon } = require('./ikon');

const tautanWa = (wa, teks) => (wa ? `https://wa.me/${wa.replace(/\D/g, '')}?text=${encodeURIComponent(teks)}` : '/lokasi');
const inisial = (n) => String(n || '').trim().split(/\s+/).slice(0, 2).map(s => s[0] || '').join('').toUpperCase() || 'MB';

function menu({ kini, wa, tindakan }) {
  const aktif = (h) => (h === kini ? ' aria-current="page"' : '');
  const luar = (h) => (h.startsWith('https://') ? ' target="_blank" rel="noopener noreferrer"' : '');
  const grup = (judul, isi, buka = false) => `<details class="md-grup"${buka ? ' open' : ''}><summary>${judul}${ikon('down')}</summary><div>${isi
    .map(([h, t, lencana]) => `<a href="${esc(h)}"${aktif(h)}${luar(h)}>${t}${lencana ? `<span class="pesanan-badge" aria-label="${lencana} pesanan menunggu tindakan">${lencana}</span>` : ''}</a>`).join('')}</div></details>`;
  return `<a class="md-utama" href="/member/akun"${aktif('/member/akun')}>${ikon('home')}Beranda</a>
${grup('Belanja', [['/produk', 'Katalog Produk'], ['/member/pesanan#ajukan', 'Pesan untuk Diambil']], kini === '/member/pesanan')}
${grup('Transaksi', [['/member/pesanan', 'Pesanan dan Pembayaran', tindakan], ['/member/akun#transaksi', 'Riwayat Belanja dan Nota']], true)}
${grup('Kesehatan', [[tautanWa(wa, 'Halo Apotek Mitra Bunda, saya ingin menebus resep dokter. Boleh saya kirim foto resepnya?'), 'Tebus Resep'], ['/layanan', 'Layanan Cek Kesehatan'], [tautanWa(wa, 'Halo Apotek Mitra Bunda, saya ingin berkonsultasi dengan apoteker.'), 'Konsultasi Apoteker']])}
${grup('Bantuan', [[tautanWa(wa, 'Halo Apotek Mitra Bunda, saya membutuhkan bantuan.'), 'Chat dengan Apotek'], ['/lokasi', 'Lokasi dan Jam Buka'], ['/kebijakan-privasi', 'Kebijakan Privasi']])}
<a class="md-utama" href="/member/akun#profil">${ikon('gear')}Akun</a>`;
}

function kerangka({ judul, kini, isi, data, nama, apotek, tindakan = 0 }) {
  const wa = String(apotek.whatsapp || '');
  const info = [
    apotek.jam_buka ? `Jam buka: ${apotek.jam_buka}` : '',
    'Tebus resep dokter cukup kirim foto resep lewat WhatsApp.',
    'Cek gula darah, kolesterol, asam urat, dan tensi di apotek.',
    'Konsultasi obat dengan apoteker tanpa biaya.',
  ].filter(Boolean);
  const keluar = `<form method="post" action="/member/keluar"><input type="hidden" name="_csrf" value="${esc(data.csrf)}"><button class="md-keluar" type="submit">${ikon('out')}Keluar</button></form>`;
  return `<!doctype html><html lang="id"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0B3D91"><meta name="color-scheme" content="light">
<title>${esc(judul)} | Apotek Mitra Bunda</title>
<link rel="icon" href="/aset/img/favicon-32.png">
<link rel="stylesheet" href="/aset/css/tokens.css"><link rel="stylesheet" href="/aset/css/situs.css">
<link rel="stylesheet" href="/aset/css/member.css"><link rel="stylesheet" href="/aset/css/dasbor-member.css">
<script src="/aset/js/member.js" defer></script><script src="/aset/js/ke-atas.js" defer></script><script src="/aset/js/validasi.js" defer></script></head>
<body class="md-body">
<a class="sr" href="#isi">Langsung ke konten</a>
<header class="md-atas">
  <button class="md-kotak md-buka-menu" type="button" aria-controls="md-sisi" aria-expanded="false" aria-label="Buka menu" hidden>${ikon('menu')}</button>
  <a class="md-merek" href="/"><img src="/aset/img/logo-dan-nama.webp" alt="Apotek Mitra Bunda" width="242" height="230"></a>
  <div class="md-info" role="region" aria-label="Info apotek"><span class="md-info__label">Info Apotek</span>
    <div class="md-info__jendela"><p class="md-info__isi">${info.map(t => `<span>${esc(t)}</span>`).join('')}${info.map(t => `<span aria-hidden="true">${esc(t)}</span>`).join('')}</p></div></div>
  <a class="md-kotak md-lonceng" href="/member/pesanan" aria-label="${tindakan ? `${tindakan} pesanan menunggu tindakan` : 'Pesanan dan Pembayaran'}">${ikon('bell')}${tindakan ? `<span class="md-titik">${tindakan}</span>` : ''}</a>
  <div class="md-atas-keluar">${keluar}</div>
</header>
<div class="md-tata">
  <nav class="md-sisi" id="md-sisi" aria-label="Menu Customer">
    <button class="md-ciutkan" type="button" aria-expanded="true" hidden>Sembunyikan Menu</button>
    <div class="md-menu">${menu({ kini, wa, tindakan })}</div>
    <div class="md-sisi__kaki"><span>${esc(nama || data.whatsapp)}</span>${keluar}</div>
  </nav>
  <div class="md-tirai" data-tutup-menu hidden></div>
  <main class="md-isi" id="isi">${isi}</main>
</div>
${wa ? `<a class="md-chat" href="${esc(tautanWa(wa, 'Halo Apotek Mitra Bunda, saya membutuhkan bantuan.'))}" target="_blank" rel="noopener noreferrer">${ikon('chat')}Chat Apotek</a>` : ''}
</body></html>`;
}

module.exports = { kerangka, tautanWa, inisial };
