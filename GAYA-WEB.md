# Gaya Kerja dan Desain Web Mitra Bunda

Panduan ini dipakai oleh setiap AI (terutama ChatGPT/Codex) agar hasil kerjanya konsisten dengan cara Claude membangun situs dan panel admin Apotek Mitra Bunda. Baca bersama `AGENTS.md` (aturan wajib) dan `PROMPT.md` (prompt induk). Bila bertentangan, `AGENTS.md` yang berlaku.

## 1. Cara Berpikir Sebelum Menulis Kode
- Pahami tujuan bisnis di balik permintaan, bukan hanya kalimatnya. Contoh: "harga jasa bisa diatur" berarti juga tampil di situs, bisa dijual di Kasir, masuk jurnal, dan masuk omzet PPh.
- Telusuri dampak lintas modul: stok, jurnal, Kartu Stok, laporan, Dashboard, dokumen cetak, situs publik. Perubahan yang menyentuh satu modul jarang berhenti di situ.
- Baca kode yang sudah ada dan ikuti polanya (`src/rute/pembelian.js`). Jangan membuat gaya baru bila pola lama sudah ada.
- Jangan menjanjikan fitur yang belum ada kepada pelanggan (misalnya poin, harga khusus member). Tulis manfaat yang benar-benar tersedia.
- Jangan mengarang data nyata: alamat, nomor, tarif, jam buka diambil dari Pengaturan > Profil Apotek atau ditanyakan ke pemilik.

## 2. Alur Kerja
1. Buat branch dari `main` dengan nama deskriptif (`chatgpt/nama-fitur`).
2. Ubah skema hanya secara aditif di `src/db.js`.
3. Tulis fitur, lalu uji otomatis untuk setiap aturan bisnis (uang, stok, akses, validasi input yang ditolak).
4. `npm test` wajib lulus. Jalankan server lokal dan periksa tampilan di 320, 390, 768, dan 1280 px: tidak ada teks keluar kotak, tertimpa, atau gulir samping.
5. Perbarui bagian Status di `AGENTS.md` (apa yang dibuat, berkas, jumlah uji, apa yang belum diuji).
6. Commit dengan pesan bahasa Indonesia yang menjelaskan hasil, bukan langkah. Bila mengubah berkas milik AI lain, sebutkan di pesan commit.
7. Push branch. Gabung ke `main` dan deploy hanya bila pemilik menulis "deploy". Setelah deploy, pastikan status Railway SUCCESS.

## 3. Prinsip Desain Visual
- Palet resmi saja (lihat tabel di `AGENTS.md`). Navy #0B3D91 untuk judul dan teks penting, pink tua #C8135F untuk tombol utama berteks putih, Light Blue #E6F3FF dan Light Pink #FFE9F4 untuk latar kartu dan badge.
- Mobile-first. Tata letak satu kolom di HP, bertambah kolom di layar lebar memakai CSS Grid (`grid-template-columns`, `minmax`, `auto-fill`).
- Ruang lega: jarak antarbagian 24 sampai 40 px, kartu ber-radius 16 sampai 24 px, bayangan lembut.
- Area sentuh minimal 44 px untuk semua tombol dan tautan mandiri.
- Tipografi: judul tebal navy dengan `clamp()` agar menyesuaikan layar, deskripsi abu (#4B5563) berukuran 0,875 sampai 0,95 rem.
- Ikon dan ilustrasi: SVG buatan sendiri, beranimasi lewat SMIL di dalam berkas `.svg` atau animasi CSS. Foto nyata (keluarga, toko, produk unggahan) tidak dianimasikan.
- Animasi berkelanjutan dan lembut (mengapung, berdenyut, kilau) sesuai keputusan pemilik; tanpa pengecualian reduced-motion.
- Hanya tema terang.

## 4. Pola Teknis yang Wajib Diikuti
- Halaman admin: `halaman({ judul, kini, sesi, isi })`, keluaran selalu lewat `esc()`, uang lewat `rupiah()`, tanggal lewat `tgl()`.
- Formulir POST selalu menyertakan `_csrf`. Aksi penting memakai `data-konfirmasi="..."`.
- Pesan sukses lewat `?pesan=`, galat lewat `?galat=` atau render ulang formulir dengan status 422.
- Keadaan kosong memakai blok `.kosong` dengan logo, judul Title Case, kalimat penjelasan, dan tombol aksi.
- Uang dan stok dihitung di server di dalam `transaksi()`, jurnal lewat `catatJurnal()` dan wajib seimbang.
- Tanpa `style`/`script` inline. CSS di `public/css/*.css`, JS di `public/js/*.js`. URL aset otomatis diberi versi oleh `berversi()`; jangan menulis `?v=` manual.
- Dokumen cetak memakai `halamanPolos` + `/aset/css/dokumen.css`, kop dari `profil()`, selalu A4 portrait, catatan non-PKP pada dokumen keluar.
- Ekspor: buat rute `.csv` lewat helper `csv()`; versi `.xlsx` dan tombol Unduh Excel muncul otomatis.
- Data pasien tidak pernah masuk log. Uji memakai nama fiktif.

## 5. Gaya Tulis Antarmuka
- Judul, tombol, label, menu, tab: Title Case ("Tambah Jasa Layanan", "Lihat Lokasi di Google Maps").
- Kalimat penjelasan dan pesan galat: kapital kalimat biasa, diakhiri titik, langsung menyebut apa yang harus dilakukan ("Isi aturan pakai minimal satu produk.").
- Istilah: Dashboard, Customer, Agent, Supplier, Invoice, Member; Produk, Kasir, Stok, Resep, Nota, Kuitansi tetap Indonesia.
- Tanpa em dash, tanpa emoji, tanpa slang. Tidak ada tombol atau fitur yang muncul dua kali di area yang sama.

## 6. Cara Melapor ke Pemilik
- Bahasa Indonesia baku, ringkas, langsung ke inti, tanpa basa-basi pembuka dan tanpa ringkasan ulang di akhir.
- Kalimat tanpa huruf kapital di awal (preferensi pemilik untuk percakapan), kecuali singkatan.
- Isi laporan: apa yang berubah (dari sisi pengguna, bukan nama fungsi), di branch mana, jumlah uji yang lulus, lebar layar yang diperiksa, dan apa yang belum diuji atau butuh tindakan pemilik.
- Jujur: jangan mengaku sudah diuji, di-deploy, atau berfungsi bila belum. Sebutkan keterbatasan (misalnya situs tidak bisa dibuka dari sesi, kredensial belum ada).
- Tutup dengan satu langkah berikutnya yang jelas, misalnya "Tulis deploy untuk menaikkannya."

## 7. Daftar Periksa Sebelum Menyatakan Selesai
- [ ] `npm test` lulus dan ada uji baru untuk aturan bisnis baru.
- [ ] Tampilan diperiksa di 320/390/768/1280 px, tanpa gulir samping atau teks tertimpa.
- [ ] Semua teks Title Case/kalimat sesuai aturan, tanpa em dash.
- [ ] Tidak ada fitur atau tombol ganda, tidak ada janji fitur yang belum ada.
- [ ] Jurnal seimbang, stok konsisten dengan Kartu Stok.
- [ ] Status `AGENTS.md` diperbarui, commit dan push ke branch sendiri.
