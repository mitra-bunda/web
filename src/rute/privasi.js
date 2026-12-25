'use strict';
// Kebijakan Privasi Apotek Mitra Bunda. Isi mengikuti data yang benar-benar diproses aplikasi ini
// dan UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi (UU PDP). Identitas dan kontak dibaca
// dari Pengaturan > Profil Apotek agar tidak ditulis di kode.
const { esc } = require('../views/util');
const { profil } = require('./pengaturan');

const BERLAKU = '25 Desember 2026';

function halaman(req, res) {
  const P = profil();
  const nama = esc(P.nama || 'Apotek Mitra Bunda');
  const kontak = [
    P.alamat ? `Alamat: ${esc(P.alamat)}` : '',
    P.whatsapp ? `WhatsApp: ${esc(P.whatsapp)}` : '',
    P.telepon ? `Telepon: ${esc(P.telepon)}` : '',
    P.jam_buka ? `Jam layanan: ${esc(P.jam_buka)}` : '',
  ].filter(Boolean).map(t => `<li>${t}</li>`).join('');
  const isi = `
<p class="kp-berlaku">Berlaku sejak ${BERLAKU}</p>
<p>${nama} ("kami") menghormati privasi Anda. Kebijakan ini menjelaskan data pribadi apa yang kami kumpulkan melalui situs, akun member, dan layanan apotek, untuk apa data itu dipakai, bagaimana kami melindunginya, serta hak Anda sesuai Undang-Undang Nomor 27 Tahun 2022 tentang Pelindungan Data Pribadi (UU PDP).</p>

<nav class="kp-daftar" aria-label="Daftar isi"><b>Daftar Isi</b><ol>
<li><a href="#pengendali">Pengendali Data</a></li><li><a href="#data">Data yang Kami Kumpulkan</a></li><li><a href="#tujuan">Tujuan dan Dasar Pemrosesan</a></li>
<li><a href="#kesehatan">Data Kesehatan dan Resep</a></li><li><a href="#berbagi">Pihak yang Menerima Data</a></li><li><a href="#simpan">Lama Penyimpanan</a></li>
<li><a href="#aman">Keamanan Data</a></li><li><a href="#kuki">Cookie</a></li><li><a href="#hak">Hak Anda</a></li><li><a href="#anak">Data Anak</a></li>
<li><a href="#ubah">Perubahan Kebijakan</a></li><li><a href="#kontak">Hubungi Kami</a></li></ol></nav>

<h2 id="pengendali">1. Pengendali Data</h2>
<p>Pengendali data pribadi adalah ${nama}${P.apoteker ? `, dengan apoteker penanggung jawab ${esc(P.apoteker)}` : ''}. Kontak kami tercantum di bagian <a href="#kontak">Hubungi Kami</a>.</p>

<h2 id="data">2. Data yang Kami Kumpulkan</h2>
<ul>
<li><b>Akun member:</b> nomor WhatsApp, jenis kelamin (untuk sapaan Bapak atau Ibu), nama lengkap bila Anda mengisinya, dan kata sandi yang disimpan dalam bentuk hash, sehingga kami tidak dapat membacanya.</li>
<li><b>Transaksi:</b> nomor nota, tanggal, barang atau jasa, jumlah, harga, cara bayar, serta nama atau alamat pada invoice bila Anda memintanya.</li>
<li><b>Pesanan dan pembayaran:</b> produk yang dipesan, status pesanan, foto bukti transfer yang Anda unggah, dan catatan verifikasi pembayaran atau pengembalian dana.</li>
<li><b>Resep:</b> untuk obat keras, obat-obat tertentu, dan prekursor, kami mencatat nama pasien, nama dokter, tanggal resep, dan foto resep. Lihat <a href="#kesehatan">bagian 4</a>.</li>
<li><b>Penilaian kepuasan:</b> nama, nomor WhatsApp, jawaban penilaian, dan saran yang Anda kirim lewat formulir penilaian.</li>
<li><b>Komunikasi:</b> pesan yang Anda kirim lewat WhatsApp kepada apotek, misalnya foto resep atau pertanyaan stok. Pesan itu diproses melalui layanan WhatsApp dan tidak disimpan otomatis di situs ini.</li>
<li><b>Data teknis:</b> alamat IP dan waktu akses yang dipakai sementara untuk membatasi percobaan login, pendaftaran, dan pengiriman penilaian, serta cookie sesi. Kami tidak memakai analitik, iklan, atau pelacak pihak ketiga.</li>
</ul>

<h2 id="tujuan">3. Tujuan dan Dasar Pemrosesan</h2>
<ul>
<li>Membuat dan mengelola akun member, menampilkan riwayat belanja, nota, dan invoice. Dasar: persetujuan Anda saat mendaftar dan pelaksanaan transaksi jual beli.</li>
<li>Memproses pesanan untuk diambil, memverifikasi bukti transfer, dan mencatat pengembalian dana. Dasar: pelaksanaan perjanjian.</li>
<li>Menyerahkan obat sesuai resep dan memenuhi pencatatan kefarmasian, termasuk buku register resep dan laporan pemakaian prekursor atau obat-obat tertentu. Dasar: kewajiban hukum.</li>
<li>Mengevaluasi pelayanan dan memastikan penilaian berasal dari Customer. Admin dapat menghubungi Anda untuk menindaklanjuti penilaian. Hasil rata-rata ditampilkan di situs tanpa identitas. Saran hanya ditampilkan bila Anda mengizinkannya, dengan nama yang disingkat dan tanpa nomor WhatsApp. Dasar: persetujuan Anda.</li>
<li>Pembukuan dan perpajakan usaha. Dasar: kewajiban hukum.</li>
<li>Menjaga keamanan layanan, misalnya membatasi percobaan login. Dasar: kepentingan yang sah.</li>
</ul>
<p>Kami tidak menjual data pribadi Anda dan tidak memakainya untuk iklan.</p>

<h2 id="kesehatan">4. Data Kesehatan dan Resep</h2>
<p>Data resep dan obat yang Anda terima termasuk data kesehatan, yaitu data pribadi yang bersifat spesifik menurut UU PDP. Data ini hanya dapat diakses oleh pemilik dan apoteker di panel admin yang dilindungi kata sandi. Foto resep dan bukti transfer tidak pernah ditampilkan di situs publik. Apoteker dapat menghubungi Anda bila diperlukan untuk keamanan penggunaan obat.</p>

<h2 id="berbagi">5. Pihak yang Menerima Data</h2>
<ul>
<li><b>Penyedia hosting (Railway):</b> menjalankan aplikasi dan menyimpan database. Server penyedia dapat berada di luar Indonesia. Kami memilih penyedia dengan perlindungan keamanan yang memadai dan hanya untuk keperluan operasional.</li>
<li><b>Google Drive milik apotek:</b> menyimpan salinan cadangan database dan foto agar data tidak hilang bila terjadi gangguan. Cadangan hanya dapat dibuka oleh akun pemilik apotek.</li>
<li><b>Instansi berwenang:</b> bila diwajibkan peraturan, misalnya pengawasan kefarmasian, perpajakan, atau permintaan resmi aparat penegak hukum.</li>
</ul>
<p>Tautan WhatsApp di situs membuka aplikasi WhatsApp di perangkat Anda. Pesan yang Anda kirim lewat WhatsApp tunduk pada kebijakan privasi WhatsApp.</p>

<h2 id="simpan">6. Lama Penyimpanan</h2>
<ul>
<li>Data akun disimpan selama akun Anda aktif. Bila Anda meminta penghapusan akun, data akun dihapus atau dianonimkan, kecuali data yang wajib kami simpan menurut peraturan.</li>
<li>Resep dan catatan penyerahan obat disimpan sekurang-kurangnya 5 (lima) tahun sesuai standar pelayanan kefarmasian di apotek, lalu dapat dimusnahkan sesuai ketentuan.</li>
<li>Catatan transaksi dan pembukuan disimpan selama 10 (sepuluh) tahun sesuai ketentuan perpajakan.</li>
<li>Data penilaian kepuasan disimpan sampai dihapus oleh admin atau sampai Anda meminta penghapusannya.</li>
<li>Data teknis untuk pembatasan percobaan login dihapus otomatis setelah masa pembatasan berakhir.</li>
</ul>

<h2 id="aman">7. Keamanan Data</h2>
<ul>
<li>Seluruh koneksi memakai HTTPS. Kata sandi disimpan dengan hash scrypt.</li>
<li>Panel admin wajib login, dilindungi token formulir, dan membatasi percobaan login. Sesi member terpisah dari sesi admin.</li>
<li>Foto unggahan disimpan dengan nama acak dan hanya dapat dibuka oleh pemiliknya atau admin yang berwenang.</li>
<li>Cadangan dibuat setiap hari agar data dapat dipulihkan.</li>
</ul>
<p>Bila terjadi kegagalan pelindungan data pribadi, kami akan memberi tahu Anda dan lembaga yang berwenang paling lambat 3 x 24 jam sesuai UU PDP, beserta langkah penanganannya.</p>

<h2 id="kuki">8. Cookie</h2>
<p>Situs ini hanya memakai cookie yang diperlukan agar layanan berfungsi: cookie sesi login member dan admin, serta cookie pengaman formulir. Cookie tersebut tidak dipakai untuk pelacakan atau iklan dan berakhir saat Anda keluar atau masa sesinya habis.</p>

<h2 id="hak">9. Hak Anda</h2>
<p>Sesuai UU PDP, Anda berhak:</p>
<ul>
<li>mendapatkan informasi tentang pemrosesan data Anda dan meminta salinannya;</li>
<li>memperbaiki data yang tidak akurat, misalnya nama di menu Profil pada Dashboard Customer;</li>
<li>menarik persetujuan dan meminta penghapusan akun;</li>
<li>membatasi atau menunda pemrosesan tertentu;</li>
<li>mengajukan keberatan atau pengaduan atas pemrosesan data Anda.</li>
</ul>
<p>Ajukan permintaan melalui kontak di bawah. Untuk melindungi Anda, kami akan memverifikasi identitas melalui nomor WhatsApp yang terdaftar. Permintaan akan kami tanggapi paling lambat 3 x 24 jam sejak diterima. Data yang wajib disimpan menurut peraturan, seperti resep dan pembukuan, tidak dapat dihapus sebelum masa simpannya berakhir.</p>

<h2 id="anak">10. Data Anak</h2>
<p>Akun member ditujukan bagi pengguna dewasa. Data anak, misalnya nama pasien anak pada resep, diproses atas permintaan dan persetujuan orang tua atau wali yang menebus resep.</p>

<h2 id="ubah">11. Perubahan Kebijakan</h2>
<p>Kami dapat memperbarui kebijakan ini bila layanan atau peraturan berubah. Tanggal berlaku di bagian atas halaman ini akan diperbarui, dan perubahan penting akan kami sampaikan melalui situs atau WhatsApp.</p>

<h2 id="kontak">12. Hubungi Kami</h2>
<p>Untuk pertanyaan, permintaan, atau pengaduan terkait data pribadi, hubungi ${nama}:</p>
<ul>${kontak}</ul>`;
  res.html(`<!doctype html><html lang="id"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0B3D91"><meta name="color-scheme" content="light">
<title>Kebijakan Privasi | ${nama}</title>
<meta name="description" content="Kebijakan privasi ${nama}: data yang dikumpulkan, tujuan, keamanan, dan hak Anda sesuai UU Pelindungan Data Pribadi.">
<link rel="icon" href="/aset/img/favicon-32.png">
<link rel="stylesheet" href="/aset/css/tokens.css"><link rel="stylesheet" href="/aset/css/situs.css"><link rel="stylesheet" href="/aset/css/member.css">
<script src="/aset/js/ke-atas.js" defer></script><script src="/aset/js/validasi.js" defer></script></head>
<body><header class="s-atas"><div class="s-wadah s-atas__isi">
<a class="s-merek" href="/"><img src="/aset/img/logo-dan-nama.webp" alt="${nama}" width="242" height="230"></a>
<a class="s-tombol s-tombol--sekunder s-tombol--kembali m-beranda" href="/">Kembali ke Beranda</a></div></header>
<main class="m-wadah"><article class="m-panel kp"><h1>Kebijakan Privasi</h1>${isi}</article></main></body></html>`);
}

module.exports = { halaman };
