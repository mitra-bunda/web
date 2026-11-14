'use strict';
const { db } = require('../db');
const { halaman } = require('../views/tata-letak');
const { esc, rupiah, tgl } = require('../views/util');
const { ikon } = require('../views/ikon');
const { status, SQL_DAFTAR, hariIni } = require('./produk');

const TARGET_BULANAN = Number(process.env.TARGET_PENJUALAN_BULANAN) || 0;

function saldo(akun, dari, sampai) {
  const r = db.prepare(`SELECT COALESCE(SUM(jb.debit),0) d, COALESCE(SUM(jb.kredit),0) k FROM jurnal_baris jb JOIN jurnal j ON j.id = jb.jurnal_id
                        WHERE jb.akun_kode = ? AND j.tanggal BETWEEN ? AND ?`).get(akun, dari, sampai);
  return { d: r.d, k: r.k };
}

function dasbor(req, res, sesi) {
  const hari = hariIni();
  const awalBulan = hari.slice(0, 8) + '01';
  const penjualanHari = saldo('4-101', hari, hari).k;
  const penjualanBulan = saldo('4-101', awalBulan, hari).k;
  const hpp = saldo('5-101', awalBulan, hari).d;
  const diskon = saldo('4-103', awalBulan, hari).d;
  const labaKotor = penjualanBulan - diskon - hpp;
  const pembelianBulan = db.prepare(`SELECT COALESCE(SUM(jb.debit),0) n FROM jurnal_baris jb JOIN jurnal j ON j.id = jb.jurnal_id
                                     WHERE jb.akun_kode = '1-104' AND j.sumber = 'pembelian' AND j.tanggal BETWEEN ? AND ?`).get(awalBulan, hari).n;

  const produk = db.prepare(SQL_DAFTAR).all();
  const tipis = produk.filter(p => p.stok <= p.stok_minimum).length;
  const ed = produk.filter(p => status(p).some(t => t[0] === 'ed' || t[1] === 'Ada batch kedaluwarsa')).length;
  const total = produk.length || 1;
  const persenStok = Math.round(100 * (1 - tipis / total));
  const persenEd = Math.round(100 * (1 - ed / total));
  const persenTarget = TARGET_BULANAN ? Math.min(100, Math.round(100 * penjualanBulan / TARGET_BULANAN)) : 0;
  const kelasPersen = (n) => 'p' + Math.min(100, Math.max(0, Math.round(n / 10) * 10));

  const terbaru = db.prepare(`SELECT j.*, (SELECT SUM(debit) FROM jurnal_baris WHERE jurnal_id = j.id) nilai FROM jurnal j ORDER BY j.id DESC LIMIT 5`).all();
  const ikonSumber = { penjualan: ['cart', 'pink'], pembelian: ['truck', ''], konsinyasi: ['hand', 'pink'], stok_awal: ['box', ''] };

  const isi = `
    <div class="adm-judul">
      <h1>Selamat datang, <span>${esc(sesi.pengguna.nama.split(' ')[0])}</span></h1>
      <span class="adm-periode"><i aria-hidden="true"></i>${tgl(hari)}</span>
    </div>
    <div class="adm-grid">
      <section class="adm-panel peringkat" aria-labelledby="judul-target">
        <h2 class="sr" id="judul-target">Kesehatan apotek</h2>
        <div class="medali">
          <div class="medali__cincin cincin-${kelasPersen(persenTarget || persenStok)}" role="img" aria-label="Pencapaian ${persenTarget || persenStok} persen"><div class="medali__dalam"><img src="/aset/img/medali.svg" alt=""></div></div>
          <span class="medali__pita">${TARGET_BULANAN ? `${persenTarget}% TARGET` : 'KONDISI STOK'}</span>
        </div>
        <p class="peringkat__info">${TARGET_BULANAN ? `Penjualan bulan ini <b>${rupiah(penjualanBulan)}</b> dari ${rupiah(TARGET_BULANAN)}` : `Total produk aktif: <b>${produk.length}</b>`}</p>
        <ul class="tugas">
          <li class="${kelasPersen(persenStok)}"><span class="tugas__ikon">${ikon('box')}</span><span><b>Stok aman</b><small>${tipis ? `${tipis} produk perlu diisi ulang` : 'Semua stok di atas minimum'}</small></span><em>${persenStok}%</em></li>
          <li class="${kelasPersen(persenEd)}"><span class="tugas__ikon">${ikon('clock')}</span><span><b>Bebas kedaluwarsa dekat</b><small>${ed ? `${ed} produk ED ≤ 90 hari` : 'Tidak ada ED dekat'}</small></span><em>${persenEd}%</em></li>
        </ul>
        <div class="baris-aksi"><a class="tombol tombol--sekunder tombol--penuh" href="/admin/produk?saring=tipis">Lihat stok menipis</a></div>
      </section>
      <div class="kolom-kanan">
        <div class="stat3">
          <section class="adm-panel adm-stat"><span class="adm-stat__ikon">${ikon('cart')}</span><span>Penjualan hari ini</span><b>${rupiah(penjualanHari)}</b></section>
          <section class="adm-panel adm-stat"><span class="adm-stat__ikon">${ikon('truck')}</span><span>Pembelian bulan ini</span><b>${rupiah(pembelianBulan)}</b></section>
          <section class="adm-panel adm-stat"><span class="adm-stat__ikon">${ikon('cash')}</span><span>Laba kotor bulan ini</span><b>${rupiah(labaKotor)}</b></section>
        </div>
        <section class="adm-panel">
          <div class="banner">
            <svg class="banner__seni" viewBox="0 0 600 220" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
              <defs><radialGradient id="bola1" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#FFB8D9"/><stop offset=".45" stop-color="#FF5BA7"/><stop offset="1" stop-color="#5A2FB8"/></radialGradient>
              <radialGradient id="bola2" cx=".3" cy=".3" r=".8"><stop offset="0" stop-color="#9CC8FF"/><stop offset=".5" stop-color="#0D6EFD"/><stop offset="1" stop-color="#2A1F7A"/></radialGradient>
              <linearGradient id="kapsul" x1="0" x2="1"><stop offset="0" stop-color="#FF5BA7"/><stop offset=".5" stop-color="#FF5BA7"/><stop offset=".5" stop-color="#E6F3FF"/><stop offset="1" stop-color="#9CC8FF"/></linearGradient></defs>
              <circle cx="105" cy="150" r="78" fill="url(#bola2)"/><path d="M-40 175 A150 26 -14 0 0 260 110" fill="none" stroke="#E6F3FF" stroke-opacity=".8" stroke-width="10"/>
              <circle cx="530" cy="70" r="90" fill="url(#bola1)"/><g transform="rotate(-35 460 180)"><rect x="420" y="166" width="90" height="30" rx="15" fill="url(#kapsul)"/></g>
              <path d="M360 20l-60 60M385 30l-45 45M410 18l-35 35" stroke="#fff" stroke-opacity=".5" stroke-width="2" stroke-linecap="round"/>
            </svg>
            <div class="banner__isi"><h2>Kelola produk apotek</h2><p>Foto, harga, stok, dan tanggal kedaluwarsa di satu tempat.</p><a class="banner__tombol" href="/admin/produk/baru">Tambah produk</a></div>
          </div>
        </section>
        <section class="adm-panel" aria-labelledby="judul-transaksi">
          <div class="kartu__kepala"><h2 id="judul-transaksi">Jurnal terbaru</h2><a class="tautan-kecil" href="/admin/akuntansi">Lihat semua</a></div>
          ${terbaru.length ? `<ul class="transaksi">${terbaru.map(j => { const [ik, kl] = ikonSumber[j.sumber] || ['book', '']; return `<li><span class="transaksi__gbr ${kl}">${ikon(ik)}</span><span><b>${esc(j.keterangan)}</b><small>${tgl(j.tanggal)}</small></span><strong>${rupiah(j.nilai)}</strong></li>`; }).join('')}</ul>`
            : '<p class="petunjuk">Belum ada transaksi. Jurnal terisi otomatis saat Anda menambah stok, membeli, atau menjual.</p>'}
        </section>
      </div>
    </div>`;
  res.html(halaman({ judul: 'Dasbor', kini: '/admin', sesi, isi }));
}

module.exports = { dasbor };
