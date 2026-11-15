'use strict';
// Halaman Panduan Admin (/admin/panduan, wajib login) dan Panduan Customer (/panduan, publik).
const { halaman } = require('../views/tata-letak');
const { ADMIN, CUSTOMER, render } = require('../views/panduan');
const CSS = '<link rel="stylesheet" href="/aset/css/panduan.css">';

function admin(req, res, sesi) {
  const isi = `<div class="adm-judul"><h1>Panduan Admin</h1></div>
  <p class="pd-pengantar">Langkah kerja harian di panel admin, dari Masuk sampai laporan dan cadangan data. Ingin mencoba tanpa mengubah data? Gunakan <a href="/admin/uji">Mode Uji Coba</a>.</p>
  <div class="pd">${render(ADMIN, { awalan: 'pa-' })}</div>`;
  res.html(halaman({ judul: 'Panduan Admin', kini: '/admin', sesi, isi, kepala: CSS }));
}

function publik(req, res) {
  const situs = require('./situs');
  situs.halamanPanduan(req, res, `<div class="pd">${render(CUSTOMER, { awalan: 'pc-' })}</div>`, CSS);
}

module.exports = { admin, publik };
