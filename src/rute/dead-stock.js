'use strict';
// Laporan dead stock: produk berstok yang tidak terjual dalam N hari (bawaan 60, pilihan 30/60/90/180).
const { db } = require('../db');
const { halaman } = require('../views/tata-letak');
const { esc, rupiah, tgl } = require('../views/util');
const { hariIni } = require('./produk');
const { csv } = require('./laporan-keuangan');

const PILIHAN = [30, 60, 90, 180];

function data(hari) {
  const batas = new Date(new Date(hariIni() + 'T00:00:00Z').getTime() - hari * 864e5).toISOString().slice(0, 10);
  return db.prepare(`
    SELECT p.id, p.nama, p.satuan, p.konsinyasi, k.nama kategori,
      SUM(b.jumlah) stok, SUM(b.jumlah * b.harga_beli) nilai, MIN(b.kedaluwarsa) ed_terdekat,
      (SELECT MAX(pj.tanggal) FROM penjualan_baris x JOIN penjualan pj ON pj.id = x.penjualan_id WHERE x.produk_id = p.id AND pj.batal = 0) terakhir
    FROM produk p JOIN batch b ON b.produk_id = p.id LEFT JOIN kategori k ON k.id = p.kategori_id
    WHERE p.aktif = 1 AND b.jumlah > 0 AND date(p.dibuat) <= ?
    GROUP BY p.id
    HAVING terakhir IS NULL OR terakhir < ?
    ORDER BY nilai DESC, p.nama`).all(batas, batas);
}

function hariDari(req) {
  const h = Number(req.query.get('hari'));
  return PILIHAN.includes(h) ? h : 60;
}

function laporan(req, res, sesi) {
  const hari = hariDari(req);
  const baris = data(hari);
  const milik = baris.filter(x => !x.konsinyasi);
  const total = milik.reduce((s, x) => s + x.nilai, 0);
  const isi = `
    <div class="adm-judul"><h1>Dead Stock</h1>
      <div class="baris-aksi"><a class="tombol tombol--sekunder tombol--kembali" href="/admin/produk">Kembali ke Produk</a>
      <a class="tombol tombol--primer" href="/admin/produk/dead-stock.csv?hari=${hari}">Ekspor Excel</a></div></div>
    <nav class="tab" aria-label="Periode tidak terjual">${PILIHAN.map(h => `<a href="/admin/produk/dead-stock?hari=${h}"${h === hari ? ' aria-current="page"' : ''}>${h} Hari</a>`).join('')}</nav>
    <section class="adm-panel adm-stat"><span>Nilai Pokok Tertahan (Milik Apotek)</span><b>${rupiah(total)}</b><small>${milik.length} produk tidak terjual ${hari} hari terakhir${baris.length > milik.length ? `, ditambah ${baris.length - milik.length} produk titipan` : ''}</small></section>
    <section class="adm-panel">
      <p class="petunjuk">Produk yang baru ditambahkan kurang dari ${hari} hari tidak dihitung. Pertimbangkan promo, retur ke Supplier atau Agent, atau kurangi pesanan ulang.</p>
      ${baris.length ? `<ul class="daftar-produk">${baris.map(x => `
        <li class="produk produk--tanpa-foto"><span class="produk__teks"><a class="tautan-judul" href="/admin/produk/${x.id}"><b>${esc(x.nama)}</b></a>
          <small>${esc(x.kategori || 'Tanpa kategori')} · Terakhir terjual ${x.terakhir ? tgl(x.terakhir) : 'belum pernah'} · ED terdekat ${tgl(x.ed_terdekat)}</small>
          ${x.konsinyasi ? '<span class="produk__tanda"><span class="tanda tanda--titip">Titipan</span></span>' : ''}</span>
          <span class="produk__angka"><strong>${x.stok} ${esc(x.satuan)}</strong><small>${rupiah(x.nilai)}</small></span></li>`).join('')}</ul>`
        : `<div class="kosong"><img src="/aset/img/logo-96.png" alt=""><h3>Tidak Ada Dead Stock</h3><p>Semua produk berstok terjual dalam ${hari} hari terakhir.</p></div>`}
    </section>`;
  res.html(halaman({ judul: 'Dead Stock', kini: '/admin/produk', sesi, isi }));
}

function eksporCsv(req, res) {
  const hari = hariDari(req);
  const baris = data(hari);
  csv(res, `dead-stock-${hari}-hari-${hariIni()}`, [['Produk'], ['Kategori'], ['Titipan'], ['Stok'], ['Satuan'], ['Nilai Pokok'], ['Terakhir Terjual'], ['ED Terdekat']],
    baris.map(x => [x.nama, x.kategori || '', x.konsinyasi ? 'Ya' : 'Tidak', x.stok, x.satuan, x.nilai, x.terakhir || 'Belum pernah', x.ed_terdekat || '']));
}

module.exports = { laporan, eksporCsv };
