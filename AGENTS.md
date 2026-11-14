# AGENTS.md — Apotek Mitra Bunda

Dokumen konteks bersama untuk semua asisten AI (Claude, ChatGPT/Codex, dan lainnya). Baca berkas ini sebelum bekerja di repo ini dan perbarui bagian "Status" setiap kali menyelesaikan pekerjaan.

## Ringkasan proyek
Sistem internal Apotek Mitra Bunda. Tahap 1 hanya panel admin (login sebagai admin). Halaman pelanggan menyusul.

## Cakupan tahap 1
1. Login admin: email + kata sandi, sesi di server, batas percobaan login, keluar.
2. Produk: CRUD, kategori, stok, harga beli/jual, batch & tanggal kedaluwarsa, penanda stok menipis dan hampir kedaluwarsa.
3. Pembelian: dari pemasok, nomor faktur, batch/ED; menambah stok dan mencatat pengeluaran; status lunas/utang + jatuh tempo.
4. Penjualan (kasir): keranjang, diskon, bayar tunai/transfer/QRIS, nota; mengurangi stok (FEFO, kedaluwarsa terdekat dulu) dan mencatat pemasukan; riwayat dan pembatalan.
5. Konsinyasi: data agen, penerimaan barang titipan (harga agen dan harga jual), stok titipan terpisah tetapi bisa dijual di kasir, laporan laku/kewajiban ke agen/margin, setoran ke agen, retur.
6. Keuangan: pemasukan/pengeluaran per kategori, ringkasan harian/bulanan, filter tanggal, ekspor Excel/CSV.

## Stack (usulan, menunggu konfirmasi pemilik)
Node.js + Express, HTML dirender server, JavaScript vanilla, PostgreSQL, deploy di Railway.

## Aturan wajib
- Semua teks antarmuka berbahasa Indonesia baku.
- Tanpa atribut `style`/`script` inline dan tanpa `<style>`/`<script>` inline. CSP: `style-src 'self'; script-src 'self'`.
- Perhitungan harga, stok, dan total hanya di server. Klien tidak dipercaya.
- Setiap keputusan penting (bayar, simpan transaksi, batalkan, hapus) memakai dialog konfirmasi.
- Mobile-first: tidak boleh ada teks tertimpa atau keluar kotak di lebar 320–1440 px; area sentuh minimal 44 px; hormati `env(safe-area-inset-*)` dan `prefers-reduced-motion`.
- Tema terang dan gelap dari token yang sama (`:root` dan `[data-tema="gelap"]`), kontras minimal WCAG AA.
- Standar mutu: Apple Human Interface Guidelines (aksesibilitas, tata letak, tipografi, gerak), bukan meniru tampilannya.
- Kerja di branch fitur, bukan langsung di `main`. Jangan menyimpan rahasia (kata sandi, kunci API) di repo; pakai variabel lingkungan.

## Identitas visual
Token resmi ada di `desain/css/tokens.css`. Jangan mengarang warna baru.

| Peran | Hex |
|---|---|
| Primary Blue | #0D6EFD |
| Primary Pink | #FF5BA7 |
| Light Blue | #E6F3FF |
| Light Pink | #FFE9F4 |
| Navy | #0B3D91 |
| Neutral Gray | #6B7280 |
| White | #FFFFFF |

Catatan: tombol berteks putih di tema terang memakai pink tua #C8135F (turunan Primary Pink) agar lolos WCAG AA. Tidak ada kuning stabilo; penanda memakai Light Pink + pink.

Komponen yang sudah ada di draf: header, menu bawah dengan sorotan meluncur, kartu, tombol primer/sekunder, chip, lencana member (Free/Premium/VIP/Admin), daftar, progres, keadaan kosong dengan maskot, skeleton, toast.

## Struktur
- `desain/` — draf desain statis (tokens, Beranda contoh, pratinjau 390/768/1280 px).
- `desain/admin-dasbor.html` + `css/admin.css` + `js/admin.js` — draf dasbor admin. Tata letak mengikuti video referensi pemilik (sidebar, bilah atas, kartu peringkat dengan tugas berprogres, 3 statistik, banner ilustrasi, daftar transaksi, tombol obrolan, transisi tema lingkaran), memakai palet Mitra Bunda. Ini acuan tata letak semua halaman admin.

## Status
- 2026-11-14: draf design tokens dan Beranda dibuat dan diaudit (320–1280 px, terang/gelap). 
- 2026-11-14: draf dasbor admin dibuat dan diaudit di 320/390/768/1024/1280 px, terang/gelap (branch `desain-dasbor-admin`). Panel admin fungsional belum dibangun; menunggu konfirmasi stack.

## Pertanyaan terbuka
- Konfirmasi stack.
- Maskot resmi Mitra Bunda (draf memakai maskot sementara "Bu Bunda").
