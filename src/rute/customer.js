'use strict';
// Daftar Customer yang mendaftar akun di situs: identitas, ringkasan belanja dari penjualan yang ditautkan,
// pesanan aktif, pencarian, ekspor Excel, dan pintasan reset kata sandi.
const { db } = require('../db');
const { halaman } = require('../views/tata-letak');
const { esc, rupiah, tgl } = require('../views/util');
const { hariIni } = require('./produk');
const { csv } = require('./laporan-keuangan');

const PER = 50;
const tanggalDaftar = (ms) => new Date(Number(ms) + 7 * 3600e3).toISOString().slice(0, 10);

function data(q) {
  const cari = String(q || '').trim().slice(0, 60);
  const digit = cari.replace(/\D/g, '');
  return db.prepare(`
    SELECT m.id, m.nama, m.whatsapp, m.jenis_kelamin, m.terdaftar,
      COUNT(p.id) belanja, COALESCE(SUM(p.total), 0) total, MAX(p.tanggal) terakhir,
      (SELECT COUNT(*) FROM pesanan_ambil a WHERE a.member_id = m.id AND a.status IN ('baru','periksa','bayar','siap')) pesanan
    FROM member m LEFT JOIN penjualan p ON p.member_id = m.id AND p.batal = 0
    WHERE (? = '' OR m.nama LIKE '%' || ? || '%' OR (? <> '' AND m.whatsapp LIKE '%' || ? || '%'))
    GROUP BY m.id ORDER BY m.terdaftar DESC`).all(cari, cari, digit, digit);
}

function daftar(req, res, sesi) {
  const q = String(req.query.get('q') || '').trim().slice(0, 60);
  const semua = data(q);
  const total = db.prepare('SELECT COUNT(*) n FROM member').get().n;
  const hal = Math.max(1, Number(req.query.get('hal')) || 1);
  const tampil = semua.slice(0, PER * hal);
  const sapa = (m) => m.nama || (m.jenis_kelamin === 'perempuan' ? 'Ibu' : 'Bapak') + ' (nama belum diisi)';
  const isi = `
    <div class="adm-judul"><h1>Customer Terdaftar</h1>
      <div class="baris-aksi"><a class="tombol tombol--sekunder" href="/admin/customer.csv${q ? `?q=${encodeURIComponent(q)}` : ''}">Ekspor CSV</a></div></div>
    <section class="adm-panel adm-stat"><span>Jumlah Customer Terdaftar</span><b>${total}</b><small>Akun yang dibuat lewat menu Daftar di situs.</small></section>
    <form class="adm-panel formulir" method="get" action="/admin/customer" role="search">
      <label class="medan"><span>Cari Nama atau Nomor WhatsApp</span><input type="search" name="q" value="${esc(q)}" maxlength="60"></label>
      <div class="baris-aksi"><button class="tombol tombol--primer" type="submit">Cari</button>${q ? '<a class="tombol tombol--sekunder" href="/admin/customer">Hapus Pencarian</a>' : ''}</div>
    </form>
    <section class="adm-panel">
      ${tampil.length ? `<ul class="daftar-produk">${tampil.map(m => `
        <li class="produk produk--tanpa-foto"><span class="produk__teks"><b>${esc(sapa(m))}</b>
          <small>WhatsApp ${esc(m.whatsapp)} · ${m.jenis_kelamin === 'perempuan' ? 'Perempuan' : 'Laki-laki'} · Terdaftar ${tgl(tanggalDaftar(m.terdaftar))}</small>
          <small>${m.belanja ? `Terakhir belanja ${tgl(m.terakhir)}` : 'Belum ada belanja tercatat'}${m.pesanan ? ` · ${m.pesanan} pesanan aktif` : ''}</small>
          <span class="baris-aksi"><a class="tautan-kecil" href="https://wa.me/${esc(m.whatsapp.replace(/\D/g, ''))}" target="_blank" rel="noopener noreferrer">Chat WhatsApp</a><a class="tautan-kecil" href="/admin/pengaturan/member?whatsapp=${encodeURIComponent(m.whatsapp)}">Reset Kata Sandi</a></span></span>
          <span class="produk__angka"><strong>${m.belanja} kali</strong><small>${rupiah(m.total)}</small></span></li>`).join('')}</ul>
      <p class="petunjuk">Menampilkan ${tampil.length} dari ${semua.length} Customer.</p>
      ${semua.length > tampil.length ? `<a class="tombol tombol--sekunder" href="/admin/customer?${new URLSearchParams({ ...(q ? { q } : {}), hal: hal + 1 })}">Muat Lebih Banyak</a>` : ''}`
        : `<div class="kosong"><img src="/aset/img/logo-96.png" alt=""><h3>${q ? 'Customer Tidak Ditemukan' : 'Belum Ada Customer Terdaftar'}</h3><p>${q ? 'Coba nama atau nomor lain.' : 'Customer yang mendaftar lewat situs akan tampil di sini.'}</p></div>`}
    </section>`;
  res.html(halaman({ judul: 'Customer Terdaftar', kini: '/admin/pengaturan', sesi, isi }));
}

function eksporCsv(req, res) {
  const baris = data(req.query.get('q'));
  csv(res, `customer-terdaftar-${hariIni()}`, [['Nama'], ['WhatsApp'], ['Jenis Kelamin'], ['Terdaftar'], ['Jumlah Belanja'], ['Total Belanja'], ['Terakhir Belanja'], ['Pesanan Aktif']],
    baris.map(m => [m.nama || '', m.whatsapp, m.jenis_kelamin === 'perempuan' ? 'Perempuan' : 'Laki-laki', tanggalDaftar(m.terdaftar), m.belanja, m.total, m.terakhir || '', m.pesanan]));
}

module.exports = { daftar, eksporCsv };
