'use strict';
// Laporan pemakaian obat prekursor dan obat keras per periode (bahan pelaporan kepatuhan).
// Stok awal/akhir direkonstruksi dari stok sistem saat ini dikurangi mutasi setelah tanggal acuan.
const { db } = require('../db');
const { halaman } = require('../views/tata-letak');
const { esc, tgl } = require('../views/util');
const { hariIni } = require('./produk');
const { csv } = require('./laporan-keuangan');

const GOL = { prekursor: 'Prekursor', oot: 'Obat-Obat Tertentu (OOT)', keras: 'Obat Keras' };
const SYARAT = (gol) => (gol === 'oot' ? 'p.oot = 1' : 'p.golongan = ?');
const NILAI = (gol) => (gol === 'oot' ? [] : [gol]);
const MUTASI = `
  SELECT pb.produk_id, p.tanggal t, 'masuk' jenis, pb.jumlah n FROM pembelian_baris pb JOIN pembelian p ON p.id = pb.pembelian_id
  UNION ALL SELECT x.produk_id, t.tanggal, 'masuk', x.jumlah FROM titipan_terima_baris x JOIN titipan_terima t ON t.id = x.terima_id
  UNION ALL SELECT pb.produk_id, p.tanggal, 'jual', -pb.jumlah FROM penjualan_baris pb JOIN penjualan p ON p.id = pb.penjualan_id WHERE p.batal = 0
  UNION ALL SELECT x.produk_id, o.tanggal, CASE WHEN x.selisih > 0 THEN 'masuk' ELSE 'lain' END, x.selisih FROM opname_baris x JOIN opname o ON o.id = x.opname_id WHERE x.selisih <> 0
  UNION ALL SELECT x.produk_id, r.tanggal, 'lain', -x.jumlah FROM retur_pemasok_baris x JOIN retur_pemasok r ON r.id = x.retur_id
  UNION ALL SELECT produk_id, tanggal, 'lain', -jumlah FROM titipan_retur`;

function periode(req) {
  const sah = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : null);
  const akhir = sah(req.query.get('akhir')) || hariIni();
  const awal = sah(req.query.get('awal')) || akhir.slice(0, 8) + '01';
  const gol = GOL[req.query.get('golongan')] ? req.query.get('golongan') : 'prekursor';
  return { awal: awal <= akhir ? awal : akhir, akhir, gol };
}

function data({ awal, akhir, gol }) {
  const ringkas = db.prepare(`WITH m AS (${MUTASI})
    SELECT p.id, p.nama, p.satuan,
      COALESCE((SELECT SUM(jumlah) FROM batch WHERE produk_id = p.id), 0) kini,
      COALESCE((SELECT SUM(n) FROM m WHERE m.produk_id = p.id AND m.t > ?), 0) setelah_akhir,
      COALESCE((SELECT SUM(n) FROM m WHERE m.produk_id = p.id AND m.t >= ?), 0) sejak_awal,
      COALESCE((SELECT SUM(n) FROM m WHERE m.produk_id = p.id AND m.t BETWEEN ? AND ? AND m.jenis = 'masuk'), 0) masuk,
      COALESCE((SELECT -SUM(n) FROM m WHERE m.produk_id = p.id AND m.t BETWEEN ? AND ? AND m.jenis = 'jual'), 0) jual,
      COALESCE((SELECT -SUM(n) FROM m WHERE m.produk_id = p.id AND m.t BETWEEN ? AND ? AND m.jenis = 'lain'), 0) lain
    FROM produk p WHERE ${SYARAT(gol)} ORDER BY p.nama`).all(akhir, awal, awal, akhir, awal, akhir, awal, akhir, ...NILAI(gol))
    .map(r => ({ ...r, awal: r.kini - r.sejak_awal, akhir: r.kini - r.setelah_akhir }))
    .filter(r => r.awal || r.akhir || r.masuk || r.jual || r.lain);
  const rinci = db.prepare(`SELECT p.tanggal, p.nomor, pr.nama, SUM(pb.jumlah) jumlah, pr.satuan, r.dokter, r.pasien
    FROM penjualan p JOIN penjualan_baris pb ON pb.penjualan_id = p.id JOIN produk pr ON pr.id = pb.produk_id LEFT JOIN resep r ON r.penjualan_id = p.id
    WHERE p.batal = 0 AND ${SYARAT(gol).replace('p.', 'pr.')} AND p.tanggal BETWEEN ? AND ? GROUP BY p.id, pr.id ORDER BY p.tanggal, p.id`).all(...NILAI(gol), awal, akhir);
  return { ringkas, rinci };
}

function laporan(req, res, sesi) {
  const p = periode(req); const { ringkas, rinci } = data(p);
  const q = `awal=${p.awal}&amp;akhir=${p.akhir}&amp;golongan=${p.gol}`;
  const isi = `
    <div class="adm-judul"><h1>Laporan Pemakaian ${GOL[p.gol]}</h1><a class="tombol tombol--sekunder" href="/admin/penjualan/kepatuhan.csv?${q}">Ekspor Excel</a></div>
    <nav class="tab" aria-label="Penjualan"><a href="/admin/penjualan/riwayat">Transaksi</a><a href="/admin/penjualan/resep">Buku Resep</a><a href="/admin/penjualan/kepatuhan" aria-current="page">Prekursor, OOT, dan Obat Keras</a><a href="/admin/invoice">Invoice Manual</a></nav>
    <form method="get" class="adm-panel formulir"><div class="baris-2">
      <label class="medan"><span>Dari</span><input type="date" name="awal" value="${p.awal}"></label>
      <label class="medan"><span>Sampai</span><input type="date" name="akhir" value="${p.akhir}"></label></div>
      <label class="medan"><span>Golongan</span><select name="golongan">${Object.entries(GOL).map(([k, v]) => `<option value="${k}"${k === p.gol ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
      <div class="baris-aksi"><button class="tombol tombol--primer" type="submit">Tampilkan</button><button class="tombol tombol--sekunder" type="button" id="cetak">Cetak / Simpan PDF</button></div></form>
    <section class="adm-panel"><h2>Ringkasan Stok ${tgl(p.awal)} sampai ${tgl(p.akhir)}</h2>
      ${ringkas.length ? `<div class="laporan-gulir" role="region" tabindex="0" aria-label="Ringkasan stok"><table class="laporan-tabel"><thead><tr><th>Produk</th><th>Stok Awal</th><th>Masuk</th><th>Keluar (Resep)</th><th>Keluar Lain</th><th>Stok Akhir</th></tr></thead><tbody>
        ${ringkas.map(r => `<tr><td>${esc(r.nama)}</td><td>${r.awal} ${esc(r.satuan)}</td><td>${r.masuk}</td><td>${r.jual}</td><td>${r.lain}</td><td>${r.akhir} ${esc(r.satuan)}</td></tr>`).join('')}</tbody></table></div>`
        : '<p class="petunjuk">Tidak ada mutasi atau stok pada periode ini.</p>'}
      <p class="petunjuk">Keluar lain mencakup pemusnahan, selisih opname, dan retur. Stok awal dan akhir dihitung dari stok sistem dan mutasi tercatat.</p></section>
    <section class="adm-panel"><h2>Rincian Penyerahan</h2>
      ${rinci.length ? `<div class="laporan-gulir" role="region" tabindex="0" aria-label="Rincian penyerahan"><table class="laporan-tabel"><thead><tr><th>Tanggal</th><th>Nota</th><th>Produk</th><th>Jumlah</th><th>Dokter</th><th>Pasien</th></tr></thead><tbody>
        ${rinci.map(r => `<tr><td>${tgl(r.tanggal)}</td><td>${esc(r.nomor)}</td><td>${esc(r.nama)}</td><td>${r.jumlah} ${esc(r.satuan)}</td><td>${esc(r.dokter || '-')}</td><td>${esc(r.pasien || '-')}</td></tr>`).join('')}</tbody></table></div>`
        : '<p class="petunjuk">Tidak ada penyerahan pada periode ini.</p>'}</section>`;
  res.html(halaman({ judul: 'Laporan Prekursor dan Obat Keras', kini: '/admin/penjualan', sesi, isi, kepala: '<link rel="stylesheet" href="/aset/css/cetak.css"><script src="/aset/js/cetak.js" defer></script>' }));
}

function eksporCsv(req, res) {
  const p = periode(req); const { ringkas, rinci } = data(p);
  const baris = ringkas.map(r => ['Ringkasan', r.nama, r.satuan, r.awal, r.masuk, r.jual, r.lain, r.akhir, '', '', '', ''])
    .concat(rinci.map(r => ['Penyerahan', r.nama, r.satuan, '', '', r.jumlah, '', '', r.tanggal, r.nomor, r.dokter || '', r.pasien || '']));
  csv(res, `pemakaian-${p.gol}-${p.awal}-${p.akhir}`, [['Bagian'], ['Produk'], ['Satuan'], ['Stok Awal'], ['Masuk'], ['Keluar Resep'], ['Keluar Lain'], ['Stok Akhir'], ['Tanggal'], ['Nota'], ['Dokter'], ['Pasien']], baris);
}

module.exports = { laporan, eksporCsv };
