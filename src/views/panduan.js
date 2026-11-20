'use strict';
// Panduan bergambar: Panduan Admin (/admin/panduan) dan Panduan Customer (/panduan). Gambar berupa tangkapan
// layar aplikasi dengan data fiktif (public/img/panduan/*.webp, 780 x 1440, lebar HP 390 px pada kepadatan 2x).
// Lingkaran bernomor pada gambar menunjukkan bagian yang dimaksud langkah.
const { esc } = require('./util');

const ADMIN = [
  { id: 'mulai', judul: 'Mulai Bekerja', langkah: [
    { gambar: 'admin-01-masuk', judul: 'Masuk ke Panel Admin', teks: 'Buka menu Masuk di situs, isi nama pengguna admin dan kata sandi, lalu tekan Masuk. Customer memakai halaman yang sama dengan nomor WhatsApp.' },
    { gambar: 'admin-02-dashboard', judul: 'Periksa Perlu Tindakan di Dashboard', teks: 'Setiap pagi, buka Dashboard dan selesaikan daftar Perlu Tindakan: utang Supplier jatuh tempo, stok di bawah minimum, obat mendekati kedaluwarsa, pesanan Customer, dan Tutup Kasir yang belum dilakukan.' },
  ] },
  { id: 'produk', judul: 'Produk dan Stok', langkah: [
    { gambar: 'admin-03-produk-baru', judul: 'Tambah Produk', teks: 'Buka Produk, tekan Tambah Produk. Isi nama, kategori, golongan obat, harga, stok minimum, serta stok awal per batch dengan tanggal kedaluwarsa. Obat keras dan prekursor otomatis wajib resep di Kasir. Tekan Pindai di kolom Kode atau Barcode untuk mengisi barcode kemasan agar produk bisa dipindai di Kasir.' },
    { gambar: 'admin-04-produk', judul: 'Atur Produk yang Tampil di Situs', teks: 'Di daftar Produk, centang produk lalu tekan Tampilkan atau Sembunyikan. Obat keras, prekursor, dan OOT tidak pernah tampil di situs walau dicentang.' },
    { gambar: 'admin-05-pembelian', judul: 'Catat Pembelian dari Supplier', teks: 'Buka Pembelian, tekan Catat Pembelian. Isi berurutan: 1. tanggal dan Supplier, 2. barang (ketik nama untuk mencari), jumlah, harga, batch, dan kedaluwarsa, 3. cara bayar. Nomor faktur, PPN, diskon, ongkir, dan catatan ada di Rincian Lain. Stok dan jurnal bertambah otomatis, dan faktur bisa diedit dari halaman rinciannya.' },
  ] },
  { id: 'kasir', judul: 'Penjualan di Kasir', langkah: [
    { gambar: 'admin-06-kasir', judul: 'Layani Pembeli di Kasir', teks: 'Buka Kasir, ketuk produk atau pindai barcode untuk memasukkan ke keranjang (1). Isi diskon bila ada, pilih tunai, transfer, atau QRIS, isi uang diterima, lalu tekan Bayar di bilah bawah (2). Stok berkurang dari batch dengan kedaluwarsa terdekat. Bila kamera sulit membaca, gunakan Ambil Foto Barcode atau ketik angka di bawah barcode.' },
    { gambar: 'admin-07-nota', judul: 'Cetak Nota, Invoice, atau Kuitansi', teks: 'Setelah bayar, halaman rincian penjualan terbuka. Pilih Nota, Invoice, atau Kuitansi untuk dicetak atau disimpan sebagai PDF. Etiket obat dan salinan resep juga tersedia di halaman ini.' },
    { gambar: 'admin-08-tutup-kasir', judul: 'Tutup Kasir Setiap Hari', teks: 'Di akhir hari, buka Kasir lalu Tutup Kasir. Hitung uang di laci dan isi jumlahnya. Sistem membandingkan dengan catatan penjualan tunai dan mencatat selisih bila ada.' },
    { gambar: 'admin-09-pesanan', judul: 'Proses Pesanan Customer', teks: 'Buka Pesanan Customer. Konfirmasi harga dan stok, kirim instruksi transfer, periksa bukti transfer yang diunggah Customer, lalu tandai pesanan siap diambil. Penjualan tercatat otomatis saat transfer diverifikasi. Rekening dan QRIS yang tampil kepada Customer diisi di Pengaturan, Metode Pembayaran.' },
  ] },
  { id: 'lainnya', judul: 'Konsinyasi, Opname, dan Keuangan', langkah: [
    { gambar: 'admin-10-konsinyasi', judul: 'Terima Barang Titipan Agent', teks: 'Buka Konsinyasi, tekan Terima Titipan. Pilih Agent, isi barang, harga Agent, dan harga jual. Barang titipan bisa dijual di Kasir, dan kewajiban setoran ke Agent dihitung otomatis.' },
    { gambar: 'admin-11-opname', judul: 'Stok Opname per Rak', teks: 'Buka Stok Opname, pilih kategori atau cari produk, lalu isi jumlah fisik per batch. Kosongkan bila tidak dihitung. Selisih dijurnal otomatis dan berita acara bisa dicetak.' },
    { gambar: 'admin-12-keuangan', judul: 'Catat Biaya dan Kas', teks: 'Buka Keuangan, tekan Catat Transaksi. Pilih jenis seperti biaya operasional, setoran modal, prive, atau mutasi kas ke bank, lalu isi nominal dan keterangan.' },
    { gambar: 'admin-13-akuntansi', judul: 'Lihat Laporan Keuangan', teks: 'Buka Akuntansi untuk Laba Rugi, Neraca, Arus Kas, Buku Besar, Margin, dan rekap PPh final. Setiap laporan bisa disaring per tanggal, dicetak, atau diunduh ke Excel. Tambah Jurnal untuk transaksi tanpa formulir sendiri, Saldo Awal Bulan untuk mengoreksi saldo awal, dan Tutup Bulan setelah laporan bulan itu diperiksa.' },
  ] },
  { id: 'pengaturan', judul: 'Pengaturan dan Keamanan Data', langkah: [
    { gambar: 'admin-14-cadangan', judul: 'Pastikan Cadangan Data Berjalan', teks: 'Buka Pengaturan, Cadangan Data. Database dicadangkan otomatis setiap hari ke Google Drive. Tekan Cadangkan Sekarang sebelum perubahan besar, dan periksa status cadangan terakhir.' },
    { gambar: 'admin-15-uji', judul: 'Berlatih dengan Mode Uji Coba', teks: 'Buka Pengaturan, Mode Uji Coba, lalu tekan Mulai Uji Coba. Selama mode ini aktif, transaksi hanya tersimpan di data latihan dan dokumen diberi tanda Uji Coba. Tekan Selesai Uji Coba untuk kembali ke data asli.' },
    { gambar: 'admin-16-customer', judul: 'Kelola Customer Terdaftar', teks: 'Buka Pengaturan, Customer Terdaftar untuk melihat akun Customer, riwayat belanja, dan pesanan aktif. Bila Customer lupa kata sandi, cocokkan nomor pengirim di WhatsApp lalu tekan Reset Kata Sandi.' },
  ] },
];

const CUSTOMER = [
  { id: 'akun', judul: 'Membuat dan Memakai Akun', langkah: [
    { gambar: 'customer-01-beranda', judul: 'Buka Situs Apotek', teks: 'Dari Beranda, Anda bisa melihat Produk, Layanan, dan Lokasi tanpa akun. Untuk memesan dan menyimpan riwayat belanja, tekan Daftar di bagian atas.' },
    { gambar: 'customer-02-daftar', judul: 'Daftar dengan Nomor WhatsApp', teks: 'Isi nomor WhatsApp aktif, pilih sapaan, dan buat kata sandi 8 sampai 64 karakter yang memuat huruf, angka, dan karakter spesial. Centang persetujuan Kebijakan Privasi, lalu tekan Daftar.' },
    { gambar: 'customer-03-masuk', judul: 'Masuk ke Akun', teks: 'Tekan Masuk, isi nomor WhatsApp dan kata sandi (1). Bila lupa kata sandi, tekan Lupa Kata Sandi untuk menghubungi admin lewat WhatsApp (2).' },
    { gambar: 'customer-04-dashboard', judul: 'Dashboard Customer', teks: 'Setelah masuk, Dashboard menampilkan langkah berikutnya, pesanan yang perlu tindakan, dan aksi cepat seperti Tebus Resep dan Chat Apotek.' },
  ] },
  { id: 'pesan', judul: 'Memesan dan Mengambil Produk', langkah: [
    { gambar: 'customer-05-produk', judul: 'Pilih Produk', teks: 'Buka Produk, cari atau pilih kategori. Pada produk yang tersedia, tekan Pesan untuk Diambil. Untuk menanyakan stok, tekan Tanya Lewat WhatsApp.' },
    { gambar: 'customer-06-pesan', judul: 'Ajukan Pesanan', teks: 'Periksa produk dan jumlah, lalu ajukan pesanan. Apotek akan mengonfirmasi stok, total, dan instruksi transfer.' },
    { gambar: 'customer-07-bayar', judul: 'Transfer dan Unggah Bukti', teks: 'Buka Pesanan dan Pembayaran. Setelah pesanan dikonfirmasi, transfer sesuai instruksi lalu unggah foto bukti transfer paling lambat 24 jam. Ambil pesanan di apotek setelah statusnya Siap Diambil.' },
    { gambar: 'customer-08-riwayat', judul: 'Lihat Riwayat Belanja dan Nota', teks: 'Bagian Riwayat Belanja menampilkan transaksi yang tercatat atas akun Anda. Tekan Nota untuk melihat atau menyimpan nota pembelian.' },
  ] },
  { id: 'layanan', judul: 'Resep dan Kunjungan', langkah: [
    { gambar: 'customer-09-resep', judul: 'Tebus Resep lewat WhatsApp', teks: 'Tekan Kirim Foto Resep, lalu kirim foto resep dokter yang terbaca jelas. Apoteker memeriksa ketersediaan dan biaya. Tunjukkan resep asli saat mengambil obat.' },
    { gambar: 'customer-10-lokasi', judul: 'Datang ke Apotek', teks: 'Buka Lokasi untuk alamat, jam operasional, dan nomor WhatsApp. Tekan Lihat Lokasi di Google Maps untuk petunjuk arah.' },
  ] },
];

const ukuran = 'width="780" height="1440"';

function render(bagian, { awalan = '' } = {}) {
  let no = 0;
  return `<nav class="pd-isi" aria-label="Daftar isi panduan">${bagian.map(b => `<a href="#${awalan}${b.id}">${esc(b.judul)}</a>`).join('')}</nav>
${bagian.map(b => `<section class="pd-bagian" id="${awalan}${b.id}" aria-labelledby="${awalan}${b.id}-judul">
  <h2 id="${awalan}${b.id}-judul">${esc(b.judul)}</h2>
  <ol class="pd-langkah">${b.langkah.map(l => `
    <li class="pd-kartu"><figure class="pd-gambar"><img src="/aset/img/panduan/${l.gambar}.webp" alt="Tangkapan layar: ${esc(l.judul)}" ${ukuran} loading="lazy" decoding="async"></figure>
      <div class="pd-teks"><span class="pd-no">Langkah ${++no}</span><h3>${esc(l.judul)}</h3><p>${esc(l.teks)}</p></div></li>`).join('')}</ol>
</section>`).join('')}
<p class="pd-catatan">Gambar memakai data contoh fiktif. Lingkaran bernomor menunjukkan bagian yang dimaksud.</p>`;
}

module.exports = { ADMIN, CUSTOMER, render };
