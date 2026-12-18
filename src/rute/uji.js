'use strict';
// Mode Uji Coba: admin berlatih dengan salinan data apotek. Semua transaksi selama mode ini aktif
// (penjualan, pembelian, bayar utang, stok, jurnal) hanya tersimpan di salinan uji dan dibuang saat
// data uji diatur ulang atau aplikasi dinyalakan ulang. Data asli tidak berubah.
const { halaman } = require('../views/tata-letak');
const { esc } = require('../views/util');
const { db, log, buatDataUji } = require('../db');

function halamanUji(req, res, sesi) {
  const pesan = req.query.get('pesan');
  const isi = `
    <div class="adm-judul"><h1>Mode Uji Coba</h1></div>
    ${pesan ? `<p class="pemberitahuan" role="status">${esc(pesan)}</p>` : ''}
    <section class="adm-panel formulir">
      <h2>${sesi.uji ? 'Uji Coba Sedang Aktif' : 'Latihan Tanpa Mengubah Data Apotek'}</h2>
      <p>Mode Uji Coba memakai salinan data apotek (produk, stok, Supplier, Customer, dan Agent). Transaksi yang dicatat selama mode ini aktif, seperti penjualan, pembelian, bayar utang, retur, dan stok opname, tidak masuk ke data apotek, laporan keuangan, maupun cadangan Google Drive.</p>
      <ul class="petunjuk">
        <li>Dokumen yang dicetak selama uji coba diberi tanda Uji Coba dan tidak berlaku.</li>
        <li>Data uji dibuang saat Anda menekan Atur Ulang Data Uji atau saat aplikasi diperbarui.</li>
        <li>Keluar, Akun Saya, dan Cadangan Data tetap bekerja pada data asli.</li>
      </ul>
      <div class="baris-aksi">
      ${sesi.uji
        ? `<form method="post" action="/admin/uji/selesai" data-konfirmasi="Keluar dari Mode Uji Coba? Anda kembali bekerja dengan data apotek yang sebenarnya."><input type="hidden" name="_csrf" value="${esc(sesi.csrf)}"><button class="tombol tombol--primer" type="submit">Selesai Uji Coba</button></form>
           <form method="post" action="/admin/uji/atur-ulang" data-konfirmasi="Buang semua transaksi uji dan salin ulang data apotek terbaru?"><input type="hidden" name="_csrf" value="${esc(sesi.csrf)}"><button class="tombol tombol--sekunder" type="submit">Atur Ulang Data Uji</button></form>`
        : `<form method="post" action="/admin/uji/mulai" data-konfirmasi="Mulai Mode Uji Coba? Transaksi berikutnya hanya tersimpan di data uji sampai Anda menekan Selesai Uji Coba."><input type="hidden" name="_csrf" value="${esc(sesi.csrf)}"><button class="tombol tombol--primer" type="submit">Mulai Uji Coba</button></form>`}
      </div>
    </section>`;
  res.html(halaman({ judul: 'Mode Uji Coba', kini: '/admin/uji', sesi, isi }));
}

function setel(sesi, nilai) { db.prepare('UPDATE sesi SET uji = ? WHERE id = ?').run(nilai, sesi.id); }

function mulai(req, res, sesi) {
  if (require('../platform').cloudflare) return res.alih('/admin/uji?pesan=' + encodeURIComponent('Mode Uji Coba belum tersedia di server Cloudflare.'));
  // Salin data apotek terbaru, kecuali ada sesi lain yang sedang uji coba (data ujinya tidak dibuang).
  const lain = db.prepare('SELECT COUNT(*) n FROM sesi WHERE uji = 1 AND id <> ? AND kedaluwarsa > ?').get(sesi.id, Date.now()).n;
  if (!lain) buatDataUji();
  setel(sesi, 1);
  log(sesi.pengguna.id, 'uji.mulai', null);
  res.alih('/admin?uji=mulai');
}

function selesai(req, res, sesi) {
  setel(sesi, 0);
  log(sesi.pengguna.id, 'uji.selesai', null);
  res.alih('/admin/uji?pesan=' + encodeURIComponent('Mode Uji Coba selesai. Anda kembali bekerja dengan data apotek.'));
}

function aturUlang(req, res, sesi) {
  if (!sesi.uji) return res.alih('/admin/uji');
  buatDataUji();
  log(sesi.pengguna.id, 'uji.atur_ulang', null);
  res.alih('/admin/uji?pesan=' + encodeURIComponent('Data uji sudah diatur ulang dari data apotek terbaru.'));
}

module.exports = { halamanUji, mulai, selesai, aturUlang };
