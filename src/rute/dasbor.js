'use strict';
const { db } = require('../db');
const { halaman } = require('../views/tata-letak');
const { esc, rupiah, tgl } = require('../views/util');
const { grafikGaris } = require('../views/grafik');
const { ikon } = require('../views/ikon');
const { status, SQL_DAFTAR, hariIni } = require('./produk');

const tambahHari = (t, n) => new Date(new Date(t + 'T00:00:00Z').getTime() + n * 864e5).toISOString().slice(0, 10);

// Daftar hal yang perlu ditindaklanjuti: utang Supplier, setoran Agent, piutang Invoice Manual, obat kedaluwarsa, cadangan.
function perluTindakan(hari) {
  const batas = tambahHari(hari, 7); const item = [];
  for (const b of db.prepare(`SELECT p.id, p.no_faktur, p.jatuh_tempo, p.total - p.terbayar sisa, s.nama FROM pembelian p JOIN pemasok s ON s.id = p.pemasok_id
      WHERE p.terbayar < p.total AND p.jatuh_tempo IS NOT NULL AND p.jatuh_tempo <= ? ORDER BY p.jatuh_tempo LIMIT 8`).all(batas))
    item.push({ telat: b.jatuh_tempo < hari, href: `/admin/pembelian/${b.id}`, judul: `Utang ${b.nama}`, ket: `Faktur ${b.no_faktur} · ${b.jatuh_tempo < hari ? 'lewat jatuh tempo' : 'jatuh tempo'} ${tgl(b.jatuh_tempo)}`, nilai: b.sisa, ikon: 'truck' });
  const kons = require('./konsinyasi');
  for (const a of db.prepare('SELECT * FROM agen WHERE aktif = 1').all()) {
    const r = kons.ringkasAgen(a.id); const st = kons.statusSetor(a, r);
    if (st && st[0] !== 'tipis') item.push({ telat: st[0] === 'habis', href: `/admin/konsinyasi/agen/${a.id}`, judul: `Setoran ${a.nama}`, ket: st[1], nilai: r.sisa, ikon: 'hand' });
  }
  for (const v of db.prepare(`SELECT id, nomor, pihak, jatuh_tempo, total - terbayar sisa FROM invoice_manual WHERE batal = 0 AND terbayar < total AND jatuh_tempo IS NOT NULL AND jatuh_tempo <= ? ORDER BY jatuh_tempo LIMIT 8`).all(batas))
    item.push({ telat: v.jatuh_tempo < hari, href: `/admin/invoice/${v.id}`, judul: `Tagihan ${v.pihak}`, ket: `${v.nomor} · jatuh tempo ${tgl(v.jatuh_tempo)}`, nilai: v.sisa, ikon: 'doc' });
  const tipis = db.prepare(`SELECT p.id, p.nama, p.satuan, p.stok_minimum, COALESCE((SELECT SUM(jumlah) FROM batch WHERE produk_id = p.id AND (kedaluwarsa IS NULL OR kedaluwarsa >= ?)),0) stok
    FROM produk p WHERE p.aktif = 1 AND p.konsinyasi = 0 AND p.stok_minimum > 0 AND stok <= p.stok_minimum ORDER BY stok - p.stok_minimum LIMIT 5`).all(hari);
  for (const t of tipis) item.push({ telat: t.stok === 0, href: '/admin/pembelian/saran', judul: `Stok ${t.nama}`, ket: `Sisa ${t.stok} ${t.satuan}, minimum ${t.stok_minimum}. Buat Surat Pesanan.`, nilai: null, ikon: 'box' });
  const edDekat = db.prepare(`SELECT COUNT(DISTINCT b.produk_id) c FROM batch b JOIN produk p ON p.id = b.produk_id WHERE p.aktif = 1 AND b.jumlah > 0 AND b.kedaluwarsa BETWEEN ? AND ?`).get(hari, tambahHari(hari, 90)).c;
  if (edDekat) item.push({ telat: false, href: '/admin/produk?saring=ed', judul: 'Kedaluwarsa dalam 90 Hari', ket: `${edDekat} produk. Prioritaskan penjualan atau retur ke Supplier.`, nilai: null, ikon: 'clock' });
  const jual = db.prepare('SELECT COUNT(*) c FROM penjualan WHERE tanggal = ? AND batal = 0').get(hari).c;
  if (jual && !db.prepare('SELECT 1 FROM tutup_kasir WHERE tanggal = ?').get(hari)) item.push({ telat: false, href: '/admin/penjualan/tutup', judul: 'Tutup Kasir Hari Ini', ket: `${jual} transaksi hari ini belum direkap. Hitung uang laci sebelum pulang.`, nilai: null, ikon: 'cash' });
  const ed = db.prepare(`SELECT COUNT(*) c, COALESCE(SUM(b.jumlah * b.harga_beli),0) n FROM batch b JOIN produk p ON p.id = b.produk_id
    WHERE p.konsinyasi = 0 AND b.jumlah > 0 AND b.kedaluwarsa IS NOT NULL AND b.kedaluwarsa < ?`).get(hari);
  if (ed.c) item.push({ telat: true, href: '/admin/opname/musnah', judul: 'Obat Kedaluwarsa', ket: `${ed.c} batch menunggu pemusnahan`, nilai: ed.n, ikon: 'clock' });
  // Pengingat setor PPh final masa bulan lalu (batas tanggal 15). Selesai bila beban 5-205 sudah dijurnal bulan ini.
  const lalu = new Date(Date.parse(hari.slice(0, 8) + '01T00:00:00Z') - 864e5).toISOString().slice(0, 7);
  const pph = require('./akuntansi').peredaranBruto({ tahun: lalu.slice(0, 4) }).baris.find(r => r[0] === lalu)?.[7] || 0;
  const sudah = db.prepare(`SELECT 1 FROM jurnal_baris jb JOIN jurnal j ON j.id = jb.jurnal_id WHERE jb.akun_kode = '5-205' AND jb.debit > 0 AND substr(j.tanggal, 1, 7) = ?`).get(hari.slice(0, 7));
  if (pph > 0 && !sudah) item.push({ telat: hari.slice(8) > '15', href: '/admin/keuangan/baru', judul: `Setor PPh Final Masa ${lalu}`, ket: `Perkiraan PPh final 0,5%, batas setor tanggal 15. Catat sebagai biaya Beban pajak setelah disetor.`, nilai: pph, ikon: 'wallet' });
  { const pr = require('./pengaturan').profil(); const kurang = ['alamat', 'jam_buka'].filter(k => !pr[k]).map(k => ({ alamat: 'alamat', jam_buka: 'jam operasional' })[k]);
    if (kurang.length) item.push({ telat: false, href: '/admin/pengaturan/apotek', judul: 'Lengkapi Profil Apotek', ket: `Isi ${kurang.join(' dan ')} agar tampil di bagian Kunjungi Kami pada situs.`, nilai: null, ikon: 'gear' }); }
  if (!require('./pengaturan').profil().foto_lokasi) item.push({ telat: false, href: '/admin/pengaturan/apotek#foto-lokasi', judul: 'Unggah Foto Apotek', ket: 'Foto tampak depan apotek tampil di bagian Kunjungi Kami pada situs. Saat ini memakai gambar contoh.', nilai: null, ikon: 'img' });
  if (!require('./pembayaran').adaMetode()) item.push({ telat: false, href: '/admin/pengaturan/pembayaran', judul: 'Isi Rekening dan QRIS', ket: 'Customer membutuhkan nomor rekening atau QRIS untuk membayar pesanan lewat situs.', nilai: null, ikon: 'cash' });
  const c = require('../cadangan').terakhir();
  const cad = require('../cadangan');
  if (cad.aktif() && (!c || (c.status === 'berhasil' && Date.now() - Date.parse(c.waktu) > 48 * 3600e3))) {
    item.push({ telat: true, href: '/admin/pengaturan/cadangan', judul: c ? 'Cadangan Terlambat' : 'Cadangan Belum Berjalan', ket: c ? 'Cadangan terakhir lebih dari 2 hari lalu. Periksa Cadangan Data.' : 'Belum ada cadangan ke Google Drive. Buka Cadangan Data lalu tekan Cadangkan Sekarang.', nilai: null, ikon: 'gear' });
  }
  if (c && c.status === 'gagal') item.push({ telat: true, href: '/admin/pengaturan/cadangan', judul: 'Cadangan Gagal', ket: 'Periksa pengaturan Google Drive.', nilai: null, ikon: 'gear' });
  const cf = require('../cadangan').fotoTerakhir();
  if (cf && cf.status === 'gagal') item.push({ telat: true, href: '/admin/pengaturan/cadangan', judul: 'Cadangan Foto Gagal', ket: 'Foto yang belum tercadang dicoba lagi pada jadwal berikutnya.', nilai: null, ikon: 'gear' });
  return item.sort((a, b) => b.telat - a.telat);
}

const TARGET_BULANAN = Number(process.env.TARGET_PENJUALAN_BULANAN) || 0;

function saldo(akun, dari, sampai) {
  const r = db.prepare(`SELECT COALESCE(SUM(jb.debit),0) d, COALESCE(SUM(jb.kredit),0) k FROM jurnal_baris jb JOIN jurnal j ON j.id = jb.jurnal_id
                        WHERE jb.akun_kode = ? AND substr(j.tanggal, 1, 10) BETWEEN ? AND ?`).get(akun, dari, sampai);
  return { d: r.d, k: r.k };
}

function dasbor(req, res, sesi) {
  const hari = hariIni();
  const awalBulan = hari.slice(0, 8) + '01';
  const neto = (kode, dari) => {
    const { d, k } = saldo(kode, dari, hari);
    return k - d;
  };
  const penjualanHari = neto('4-101', hari) + neto('4-104', hari) + neto('4-103', hari);
  const penjualanBulan = neto('4-101', awalBulan) + neto('4-104', awalBulan) + neto('4-103', awalBulan);
  const labaKotor = penjualanBulan + neto('5-101', awalBulan);
  const pembelianBulan = db.prepare(`SELECT COALESCE(SUM(jb.debit),0) n FROM jurnal_baris jb JOIN jurnal j ON j.id = jb.jurnal_id
                                     WHERE jb.akun_kode = '1-104' AND j.sumber = 'pembelian' AND substr(j.tanggal, 1, 10) BETWEEN ? AND ?`).get(awalBulan, hari).n;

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

  const hariGrafik = Array.from({ length: 7 }, (_, i) =>
    new Date(Date.parse(hari + 'T00:00:00Z') - (6 - i) * 86400000).toISOString().slice(0, 10));
  const penjualanGrafik = db.prepare(`SELECT substr(j.tanggal, 1, 10) tanggal,
      SUM(jb.kredit - jb.debit) nilai
    FROM jurnal_baris jb JOIN jurnal j ON j.id = jb.jurnal_id
    WHERE jb.akun_kode IN ('4-101', '4-104', '4-103') AND substr(j.tanggal, 1, 10) BETWEEN ? AND ?
    GROUP BY substr(j.tanggal, 1, 10)`).all(hariGrafik[0], hari);
  const perHari = new Map(penjualanGrafik.map(({ tanggal, nilai }) => [tanggal, nilai]));
  const nilaiGrafik = hariGrafik.map(tanggal => perHari.get(tanggal) ?? 0);
  const kosong = nilaiGrafik.every(nilai => nilai === 0);
  const hariPendek = (t) => { const d = new Date(t + 'T00:00:00Z'); return `${['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'][d.getUTCDay()]} ${d.getUTCDate()}`; };

  const tindakan = perluTindakan(hari);
  const isi = `
    <section class="dasbor-hero" data-hero-gerak aria-labelledby="judul-dasbor">
      <span class="hero-ornamen" aria-hidden="true"></span>
      <div class="dasbor-hero__teks">
        <div class="dasbor-hero__meta">
          <time datetime="${hari}">${tgl(hari)}</time>
        </div>
        <h1 id="judul-dasbor">Selamat Datang, ${esc(sesi.pengguna.nama.split(' ')[0])}</h1>
        <p>Mulai penjualan atau periksa stok apotek.</p>
        <div class="baris-aksi">
          <a class="tombol tombol--primer" href="/admin/penjualan">Buka Kasir</a>
          <a class="tombol tombol--sekunder" href="/admin/produk">Kelola Produk</a>
          <a class="tombol tombol--sekunder" href="/admin/panduan">Panduan Admin</a>
        </div>
      </div>
      <figure class="dasbor-grafik">
        <figcaption>Penjualan Bersih 7 Hari Terakhir</figcaption>
        ${grafikGaris(hariGrafik.map((t, i) => ({ label: hariPendek(t), nilai: nilaiGrafik[i] })), { id: 'grafik-penjualan', judul: 'Penjualan bersih 7 hari terakhir' })}
        ${kosong ? '<p>Belum ada penjualan bersih pada periode ini.</p>' : ''}
        <details><summary>Lihat Angka Harian</summary><dl>
          ${hariGrafik.map((tanggal, i) => `<dt>${tgl(tanggal)}</dt><dd>${rupiah(nilaiGrafik[i])}</dd>`).join('')}
        </dl></details>
      </figure>
    </section>
    <div class="adm-grid">
      <section class="adm-panel peringkat" aria-labelledby="judul-target">
        <h2 class="sr" id="judul-target">Kesehatan Apotek</h2>
        <div class="medali">
          <div class="medali__cincin cincin-${kelasPersen(persenTarget || persenStok)}" role="img" aria-label="Pencapaian ${persenTarget || persenStok} persen"><div class="medali__dalam"><img src="/aset/img/medali.svg" alt=""></div></div>
          <span class="medali__pita">${TARGET_BULANAN ? `${persenTarget}% TARGET` : 'KONDISI STOK'}</span>
        </div>
        <p class="peringkat__info">${TARGET_BULANAN ? `Penjualan bulan ini <b>${rupiah(penjualanBulan)}</b> dari ${rupiah(TARGET_BULANAN)}` : `Total produk aktif: <b>${produk.length}</b>`}</p>
        <ul class="tugas">
          <li class="${kelasPersen(persenStok)}"><span class="tugas__ikon">${ikon('box')}</span><span><b>Stok Aman</b><small>${tipis ? `${tipis} produk perlu diisi ulang` : 'Semua stok di atas minimum'}</small></span><em>${persenStok}%</em></li>
          <li class="${kelasPersen(persenEd)}"><span class="tugas__ikon">${ikon('clock')}</span><span><b>Stok dengan Masa Simpan Aman</b><small>${ed ? `${ed} produk mendekati kedaluwarsa` : 'Tidak ada produk mendekati kedaluwarsa'}</small></span><em>${persenEd}%</em></li>
        </ul>
        <div class="baris-aksi"><a class="tombol tombol--sekunder tombol--penuh" href="/admin/produk?saring=tipis">Lihat Stok Menipis</a></div>
      </section>
      <div class="kolom-kanan">
        <div class="stat3">
          <section class="adm-panel adm-stat"><span class="adm-stat__ikon">${ikon('cart')}</span><span>Penjualan Hari Ini</span><b>${rupiah(penjualanHari)}</b></section>
          <section class="adm-panel adm-stat"><span class="adm-stat__ikon">${ikon('truck')}</span><span>Pembelian Bulan Ini</span><b>${rupiah(pembelianBulan)}</b></section>
          <section class="adm-panel adm-stat"><span class="adm-stat__ikon">${ikon('cash')}</span><span>Laba Kotor Bulan Ini</span><b>${rupiah(labaKotor)}</b></section>
        </div>
        <section class="adm-panel" id="perlu-tindakan" aria-labelledby="judul-tindakan">
          <div class="kartu__kepala"><h2 id="judul-tindakan">Perlu Tindakan</h2></div>
          ${tindakan.length ? `<ul class="transaksi">${tindakan.map(t => `<li><span class="transaksi__gbr ${t.telat ? 'pink' : ''}">${ikon(t.ikon)}</span><span class="tindakan__teks"><a class="tautan-judul" href="${t.href}"><b>${esc(t.judul)}</b></a><small>${esc(t.ket)}</small></span>${t.nilai !== null ? `<strong>${rupiah(t.nilai)}</strong>` : ''}</li>`).join('')}</ul>`
            : '<p class="petunjuk">Tidak ada utang, setoran, tagihan, atau obat kedaluwarsa yang perlu ditindaklanjuti dalam 7 hari.</p>'}
        </section>
        ${require('./kepuasan').panelDashboard()}
        <section class="adm-panel" aria-labelledby="judul-transaksi">
          <div class="kartu__kepala"><h2 id="judul-transaksi">Jurnal Terbaru</h2><a class="tautan-kecil" href="/admin/akuntansi">Lihat Semua</a></div>
          ${terbaru.length ? `<ul class="transaksi">${terbaru.map(j => { const [ik, kl] = ikonSumber[j.sumber] || ['book', '']; return `<li><span class="transaksi__gbr ${kl}">${ikon(ik)}</span><span><b>${esc(j.keterangan)}</b><small>${tgl(j.tanggal)}</small></span><strong>${rupiah(j.nilai)}</strong></li>`; }).join('')}</ul>`
            : '<p class="petunjuk">Jurnal akan terisi setelah Anda mencatat stok, pembelian, atau penjualan.</p>'}
        </section>
      </div>
    </div>`;
  res.html(halaman({ judul: 'Dashboard', kini: '/admin', sesi, isi, kepala: '<link rel="stylesheet" href="/aset/css/gerak-hero.css"><link rel="stylesheet" href="/aset/css/dasbor-hero.css"><script src="/aset/js/gerak-hero.js" defer></script>' }));
}

module.exports = { dasbor };
