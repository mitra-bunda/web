# AGENTS.md — Apotek Mitra Bunda

Dokumen konteks bersama untuk semua asisten AI (Claude, ChatGPT/Codex, dan lainnya). Baca berkas ini sebelum bekerja di repo ini dan perbarui bagian "Status" setiap kali menyelesaikan pekerjaan.

## Ringkasan proyek
Sistem internal Apotek Mitra Bunda (panel admin) ditambah situs publik satu halaman di `/` (hero, layanan, katalog produk, lokasi, WhatsApp).

## Cakupan tahap 1
1. Login admin: email + kata sandi, sesi di server, batas percobaan login, keluar.
2. Produk: CRUD, kategori, stok, harga beli/jual, batch & tanggal kedaluwarsa, penanda stok menipis dan hampir kedaluwarsa.
3. Pembelian: dari pemasok, nomor faktur, batch/ED; menambah stok dan mencatat pengeluaran; status lunas/utang + jatuh tempo.
4. Penjualan (kasir): keranjang, diskon, bayar tunai/transfer/QRIS, nota; mengurangi stok (FEFO, kedaluwarsa terdekat dulu) dan mencatat pemasukan; riwayat dan pembatalan.
5. Konsinyasi: data agen, penerimaan barang titipan (harga agen dan harga jual), stok titipan terpisah tetapi bisa dijual di kasir, laporan laku/kewajiban ke agen/margin, setoran ke agen, retur.
6. Keuangan: pemasukan/pengeluaran per kategori, ringkasan harian/bulanan, filter tanggal, ekspor Excel/CSV.
7. Akuntansi sederhana (usaha perorangan, SAK EMKM): daftar akun ringkas, jurnal otomatis dari setiap transaksi (stok awal, pembelian, penjualan + HPP, konsinyasi, biaya), buku besar, laba rugi, neraca, arus kas, prive dan modal pemilik.
8. Invoice/nota: otomatis dari penjualan, plus invoice manual oleh pemilik dengan templat; cetak dan unduh PDF.
9. Ekspor semua laporan ke Excel dan PDF.
10. Peringatan: stok menipis, ED dekat, jatuh tempo utang pemasok, jadwal setoran ke agen konsinyasi.
11. Rekap omzet bulanan untuk PPh final UMKM 0,5%.
12. Pindai barcode dengan kamera HP di kasir dan penerimaan barang.
13. Tutup kasir harian: hitung uang laci vs catatan sistem, catat selisih.
14. Stok opname dari HP per rak: selisih fisik vs sistem, penyesuaian + jurnal otomatis.
15. Saran pesanan ulang ke pemasok dari stok minimum dan rata-rata penjualan 30 hari.
16. Golongan obat (bebas, bebas terbatas, keras, prekursor); obat keras wajib resep di kasir.
17. Buku resep digital: foto resep, nama dokter, nama pasien per penjualan obat keras.
18. Pemusnahan obat kedaluwarsa: berita acara otomatis + jurnal beban kedaluwarsa.
19. Analisis margin per produk dan per kategori.
20. Laporan dead stock (tidak terjual 60–90 hari).
21. Cadangan database otomatis harian ke Google Drive (kredensial lewat variabel lingkungan).
22. Status pajak: apotek orang pribadi non-PKP. Tidak menerbitkan faktur pajak dan tidak memungut PPN; semua dokumen keluar berupa nota/invoice tanpa PPN. ("Faktur" di modul Pembelian = faktur dari pemasok.)
23. Dokumen otomatis (cetak/PDF dengan kop dan logo apotek):
    - Penjualan: nota kasir, invoice (otomatis + manual), kuitansi (termasuk cicilan), etiket obat (biru/putih), salinan resep, surat jalan/tanda terima.
    - Pembelian & persediaan: surat pesanan (SP) reguler serta SP prekursor/OOT dari saran pesanan ulang, kartu stok per produk per batch, berita acara stok opname, berita acara pemusnahan, nota retur ke pemasok.
    - Konsinyasi: tanda terima titipan, laporan penjualan + bukti setoran ke agen, nota retur titipan.
    - Keuangan: bukti kas masuk/keluar, buku kas harian, laporan tutup kasir, neraca, laba rugi, CALK (SAK EMKM).
    - Pajak: rekap peredaran bruto bulanan + perkiraan PPh final dan pengingat setor, bahan SPT Tahunan (peredaran bruto per bulan, harta & utang akhir tahun).
    - Kepatuhan: buku register resep, laporan pemakaian prekursor/OOT per periode.
    Prioritas: nota/invoice, kuitansi, SP, kartu stok, laporan keuangan + CALK, rekap PPh final.
Ditunda: kirim nota lewat WhatsApp (nomor pembeli umumnya tidak diketahui), akun kasir terpisah dengan hak akses terbatas.

## Stack
Node.js 22 tanpa dependensi npm: server `node:http` (src/http.js), HTML dirender server, JavaScript vanilla, database SQLite bawaan Node (`node:sqlite`) di volume Railway (`DB_PATH`, `FOTO_DIR`). Semua akses database lewat `src/db.js` agar bisa dipindah ke PostgreSQL bila skala menuntut.
- Jalankan: `npm start` (butuh `ADMIN_USERNAME`, `ADMIN_PASSWORD` saat pertama kali; lihat `.env.contoh`). Uji: `npm test`.
- Uang disimpan sebagai bilangan bulat rupiah. Setiap transaksi yang memengaruhi uang/stok wajib memanggil `catatJurnal` di dalam `transaksi()`; jurnal yang tidak seimbang akan ditolak.

## Aturan wajib
- Gaya tulis antarmuka (skill `gaya-tulis-profesional`): bahasa Indonesia profesional dengan istilah bisnis Inggris yang lazim, tanpa slang dan emoji. Judul, tombol, label, tab, chip, menu, dan navigasi memakai **Title Case** ("Tambah Produk", "Customer dan Agent"); kata tugas di tengah (dan, atau, di, ke, dari, untuk, yang) huruf kecil. Kalimat penjelasan, pemberitahuan, dan pesan galat memakai kapital kalimat biasa dan diakhiri titik. Istilah baku: Dashboard, Customer, Agent, Supplier, Invoice, Barcode, Login/Logout; tetap Indonesia: Produk, Pembelian, Penjualan, Kasir, Konsinyasi, Keuangan, Akuntansi, Stok, Resep, Nota, Kuitansi. Nama tabel/kolom database tetap (agen, pemasok, pelanggan); jangan ikut diganti.
- Gunakan tanda titik, koma, atau pemisah yang sesuai. Jangan gunakan em dash (U+2014) pada judul, teks, placeholder, pemberitahuan, dan dokumen yang tampil di situs publik maupun panel admin.
- Tanpa atribut `style`/`script` inline dan tanpa `<style>`/`<script>` inline. CSP: `style-src 'self'; script-src 'self'`.
- Perhitungan harga, stok, dan total hanya di server. Klien tidak dipercaya.
- Setiap keputusan penting (bayar, simpan transaksi, batalkan, hapus) memakai dialog konfirmasi.
- Mobile-first: tidak boleh ada teks tertimpa atau keluar kotak di lebar 320–1440 px; area sentuh minimal 44 px; hormati `env(safe-area-inset-*)`; beri jarak antarelemen.
- Animasi berkelanjutan di situs dan panel admin, dengan dukungan `prefers-reduced-motion` (keputusan pemilik 14 Nov 2026). Tombol Kembali ke Atas berupa tombol melayang global. Prompt induk untuk semua AI ada di `PROMPT.md`, panduan gaya kerja dan desain di `GAYA-WEB.md`.
- Hanya tema terang (keputusan pemilik 14 Nov 2026): tidak ada mode gelap maupun sakelar tema. Kontras minimal WCAG AA. Aturan `[data-tema="gelap"]` di CSS tidak dipakai.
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
- `src/server.js` rute dan middleware (sesi, CSRF, header keamanan); `src/auth.js` login scrypt, sesi di DB, batas 5 percobaan/15 menit; `src/rute/*` modul halaman; `src/views/*` tata letak dan ikon.
- `public/` aset statis yang dilayani di `/aset/` (CSS dari `desain/`, logo resmi di `public/img/`). Foto produk dilayani lewat `/foto/:nama` (wajib login).
- `aset-merek/` aset logo asli dari pemilik.
- `desain/` — draf desain statis (tokens, Beranda contoh, pratinjau 390/768/1280 px).
- `desain/admin-dasbor.html` + `css/admin.css` + `js/admin.js` — draf dasbor admin. Tata letak mengikuti video referensi pemilik (sidebar, bilah atas, kartu peringkat dengan tugas berprogres, 3 statistik, banner ilustrasi, daftar transaksi, tombol obrolan, transisi tema lingkaran), memakai palet Mitra Bunda. Ini acuan tata letak semua halaman admin.

## Status

- 2026-11-14: PR #29 mengintegrasikan perubahan main dan rangkaian perbaikan Customer, stok, jurnal, antarmuka, dan backup. Retur Supplier menggunakan kunci permintaan agar pengiriman ulang tidak mengubah stok dan jurnal dua kali. Seluruh 92 pengujian lokal lulus. Verifikasi browser, staging, dan backup Google Drive nyata masih terbuka.
- 2026-11-14: branch `chatgpt/audit-mode-ringkas` berbasis PR #9: validasi Customer wajib pada kasir, identitas Customer Online ditautkan ke member pesanan, dan nomor faktur Supplier menjadi opsional dengan nomor internal unik. PPN pembelian tetap opsional; penjualan non-PKP tetap tanpa pemungutan PPN. Belum diuji runtime/visual; PR #9 belum merge dan masih memiliki konflik. Audit lanjutan: referensi mutasi transfer unik, refund idempoten, penguncian stok, pemisahan penerimaan pembelian, dan integritas jurnal.
- 2026-11-14: draf design tokens dan Beranda dibuat dan diaudit (320–1280 px, terang/gelap). 
- 2026-11-14: draf dasbor admin dibuat dan diaudit di 320/390/768/1024/1280 px, terang/gelap (branch `desain-dasbor-admin`). Digabung ke `main`.
- 2026-11-14: branch `panel-admin`: fondasi aplikasi (login pemilik, sesi, CSRF, CSP), dasbor dengan data nyata, modul Produk lengkap (foto, kategori, harga, stok awal per batch + ED, penanda stok menipis/ED/titipan, cari & saring, ekspor CSV untuk Excel, hapus = arsip), akuntansi inti (daftar akun EMKM + jurnal otomatis stok awal). 7 uji otomatis lulus; tampilan diaudit 320/390/768/1280 px terang/gelap.
- 2026-11-14: modul Pembelian (branch `panel-admin`): pemasok (pilih atau buat baru), faktur multi-barang dengan batch/ED, cara bayar tunai/transfer/utang + jatuh tempo, stok batch & harga beli terbaru otomatis, jurnal otomatis (Persediaan vs Kas/Bank/Utang usaha), pelunasan utang bertahap + jurnal, faktur ganda ditolak, barang titipan ditolak, saran pesanan ulang, pindai barcode kamera (BarcodeDetector; tombol tersembunyi bila peramban tidak mendukung, mis. Safari iOS). 10 uji lulus.
- 2026-11-14: modul Penjualan (branch `claude/penjualan`, digabung ke `panel-admin`): kasir mobile-first (cari, pindai barcode, keranjang, tombol pintas keranjang di HP), FEFO lintas batch dan batch kedaluwarsa tidak bisa dijual, HPP per batch, diskon, tunai/transfer/QRIS + kembalian, golongan obat di produk (bebas, bebas terbatas, keras, prekursor, bukan obat) dan wajib data resep + foto untuk keras/prekursor, buku resep + ekspor CSV, nota/invoice/kuitansi (kop dari APOTEK_NAMA/ALAMAT/TELEPON/APOTEKER/SIPA, terbilang, catatan non-PKP) cetak/PDF lewat peramban, pembatalan hari yang sama dengan pengembalian stok + jurnal balik, tutup kasir harian dengan jurnal selisih (5-299 / 4-109). Jurnal penjualan: Kas/Bank vs Penjualan 4-101, Diskon 4-103, HPP 5-101 vs Persediaan 1-104; barang titipan: HPP 5-101 vs Utang konsinyasi 2-102. 16 uji lulus.
- 2026-11-14: rilis 1 (branch `claude/rilis`): login memakai nama pengguna (`ADMIN_USERNAME`), Pengaturan > Profil apotek (kop dokumen + unggah tanda tangan apoteker, disimpan di volume, bukan di repo) dan Kategori; tanda tangan tampil di invoice dan kuitansi. Dokumen legal (izin apotek, SIPA) dan tanda tangan TIDAK boleh di-commit karena repo publik.
- 2026-11-14: modul Konsinyasi + kontak (branch `claude/konsinyasi`): agen (jadwal setor), terima titipan multi-barang (batch/ED, harga agen ≤ harga jual, bukan persediaan, tanpa jurnal) + tanda terima cetak, kewajiban per agen dihitung dari penjualan titipan − setoran, setoran (jurnal Utang konsinyasi vs Kas/Bank) + bukti setor cetak, retur titipan, laporan penjualan per periode + margin + cetak, status jadwal setor (terlambat/segera). Pengaturan > Pelanggan & agen (pelanggan tetap perorangan/perusahaan, agen tetap). Invoice dan kuitansi wajib lawan transaksi sebelum terbit (pilih pelanggan tetap atau isi manual, bisa disimpan sebagai pelanggan tetap; nama terkunci setelah terbit). Bagian "Batasan dan aturan kerja AI" ditambahkan. 18 uji lulus.
- 2026-11-14: situs publik + katalog (branch `claude/situs`): halaman `/` (hero, layanan cek kolesterol/gula darah/asam urat/tensi/konsultasi gratis/tebus resep, katalog produk bertampil dengan cari + kategori + muat lebih banyak, lokasi, tombol WhatsApp 0881025491304, tema terang/gelap). Obat keras/prekursor tidak pernah tampil di situs (larangan iklan obat keras). Produk punya `tampil` (tombol Tampilkan/Sembunyikan di admin) dan `bentuk` (gambar ilustrasi bawaan latar putih di `public/img/produk/*.svg`, buatan sendiri, bukan foto kemasan merek). Foto unggahan dibuka publik lewat `/gambar/produk/:id` hanya bila produk tampil. Tombol "Impor katalog umum" memuat `src/data/katalog-awal.json` (86 produk umum, harga = perkiraan pasar hasil riset web Nov 2026, wajib disesuaikan admin, stok 0). Profil apotek kini punya WhatsApp dan jam buka. 19 uji lulus.
- 2026-11-14: branch `claude/gaya-tulis`: gaya tulis antarmuka diseragamkan (Title Case untuk label/menu/tombol, istilah Customer/Agent/Supplier/Dashboard/Login/Logout, "dan"/"lewat"), aturan tulis ditambahkan di Aturan wajib; mode gelap dan sakelar tema dihapus (hanya tema terang); perbaikan `.gitignore` (`/data/`) karena `src/data/katalog-awal.json` sebelumnya ikut terabaikan sehingga tombol Impor katalog akan gagal di produksi. Sudah digabung ke `main`.
- 2026-11-14: branch `chatgpt/keuangan`: biaya operasional, setoran modal, prive, dan mutasi kas–bank dengan jurnal otomatis; buku kas dan bukti transaksi; jurnal umum, buku besar, laba rugi, neraca, arus kas, draf CALK SAK EMKM, serta rekap omzet dan perkiraan PPh final. Laporan mendukung filter, CSV, dan versi cetak. Interaksi tombol dan dialog memakai transisi singkat serta menghormati `prefers-reduced-motion`. Laporan tampil langsung saat dibuka atau disaring. Uji terintegrasi: 24/24 lulus. Verifikasi visual Chromium masih tertunda.
- 2026-11-14: tinjauan PR #1 (`chatgpt/keuangan` → `panel-admin`) oleh Claude: branch sudah memuat tip `panel-admin` (652279e); `npm test` 24/24 lulus. Alur Penjualan + Konsinyasi diuji dengan data fiktif sampai Jurnal Umum, Laba Rugi, Neraca (seimbang), Arus Kas, dan Rekap Peredaran Bruto: penjualan titipan tercatat sekali di 4-101, kolom titipan tambahan 0 (tidak dihitung ganda). Uji Chromium 320/390/768/1280 px tema terang: tidak ada elemen keluar kotak, area sentuh ≥ 44 px, dialog konfirmasi berfungsi, animasi dialog nonaktif saat `prefers-reduced-motion: reduce`, filter tanggal tidak valid ditolak (400), CSV ber-BOM dengan pemisah `;`, cetak/PDF tanpa menu. Perbaikan (berkas milik ChatGPT): sel tabel laporan tidak lagi pecah per huruf di layar sempit (`public/css/cetak.css`), label tombol/tab/judul laporan Keuangan dan Akuntansi diseragamkan ke Title Case. Uji tema gelap tidak dilakukan karena mode gelap sudah dihapus. Belum diuji: Safari iOS dan pencetak fisik.
- 2026-11-14: produksi aktif di https://apotekmitrabunda.up.railway.app (Railway, deploy otomatis dari `main`, volume `/data`).
- 2026-11-14: branch `claude/akun-sp`: Pengaturan > Akun Saya (ganti kata sandi, sesi lain diakhiri); Surat Pesanan ke PBF (reguler, prekursor, OOT; nomor otomatis per jenis/bulan, jumlah angka + huruf untuk prekursor/OOT, prekursor ditolak di SP reguler, isi otomatis dari saran pesanan ulang, cetak dengan tanda tangan + SIPA); Kartu Stok per produk (mutasi stok awal/pembelian/titipan/penjualan/batal/retur, saldo berjalan, cocok dengan stok sistem, cetak). 21 uji lulus.
- 2026-11-14: branch `claude/katalog-lengkap`: katalog umum diperluas dari 86 menjadi 331 produk (obat bebas/bebas terbatas, herbal, vitamin, alat kesehatan termasuk alat dan strip cek gula/asam urat/kolesterol serta tensimeter, ibu dan bayi, perawatan tubuh, minuman kesehatan, obat keras generik). Harga = perkiraan riset web Nov 2026 (K24Klik, Halodoc, Watsons, Medicastore, Tokopedia), wajib dicek admin. Semua produk hasil impor kini masuk dengan `tampil = 0` (tersembunyi dari situs) sampai admin menekan Tampilkan. Produk yang sudah ada tidak diubah. 24 uji lulus.
- 2026-11-14: hero situs publik memakai desain Apotek Keluarga dengan figur fiktif apoteker perempuan berhijab. Logo pada header situs diambil dari aset resmi `aset-merek/03_Logo_Profil_512.png` dan warna memakai palet resmi. Hero menyediakan pintasan WhatsApp dan layanan, serta animasi dekoratif berulang. Hero dashboard menampilkan grafik penjualan bersih 7 hari dari jurnal. Kedua hero menyediakan kontrol jeda dan mengikuti `prefers-reduced-motion`. Daftar Produk admin memiliki tombol Kembali ke Atas dan filter status tampil di situs.
- 2026-11-14: pencatatan PPN, diskon, ongkir dan rekonsiliasi faktur pembelian; saran harga dari target margin faktur; laporan margin aktual, tautan jurnal ke dokumen asal, dan saldo awal modal bulanan dengan jurnal koreksi. Kartu Dashboard memakai penjualan bersih.
- 2026-11-14: situs publik dengan navigasi Customer, enam ikon layanan, potret apoteker fiktif berhijab biru, dan animasi singkat mengikuti preferensi gerak perangkat. Tautan admin disembunyikan dari situs publik. Akun member memakai nomor WhatsApp dan kata sandi dengan sesi tersendiri serta pilihan jenis kelamin untuk sapaan. Admin dapat membuat kata sandi sementara dan membuka draf WhatsApp; sesi lama diakhiri dan Customer wajib mengganti kata sandi. Pengaturan Profil Apotek mendukung pengambilan, pemilihan, dan publikasi foto lokasi. Uji HTTP/SQLite yang tersedia lulus (21/21). Kamera HP dan verifikasi visual browser masih perlu diperiksa.
- 2026-11-14: identitas panel admin menggunakan aset resmi logo dan nama. Tanda em dash dihapus dari antarmuka dan dicatat dalam aturan penulisan.
- 2026-11-14: panel admin memakai satu gambar logo dan nama per area merek, dengan ukuran lebih besar di sidebar dan header HP. Header landing page dan halaman member memakai aset resmi yang sama. Bagian member memakai foto keluarga, Kunjungi Kami menampilkan data profil apotek dan foto unggahan, dan footer memuat tautan menu serta kontak. URL CSS diperbarui agar browser mengambil aturan ukuran terbaru.
- 2026-11-14: Dashboard Customer menampilkan transaksi kasir yang ditautkan admin, menerima bukti transfer privat, dan menampilkan hasil pemeriksaan tanpa mengubah pencatatan kasir.
- 2026-11-14: 23 uji otomatis lulus, termasuk penolakan, unggah ulang, dan penerimaan bukti. Uji visual empat lebar menunggu peramban yang dapat dijalankan.
- 2026-11-14: Customer dapat melihat dan menyimpan nota dari transaksi aktif miliknya. Admin wajib mengisi alasan penolakan bukti transfer, yang tampil hingga bukti dikirim ulang. 23 uji otomatis lulus.
- 2026-11-14: riwayat pembelian Customer mendukung pencarian nomor nota dan filter status tanpa mengubah ringkasan akun. 23 uji otomatis lulus.
- 2026-11-14: pesanan ambil untuk satu produk non-obat per pengajuan. Admin mengonfirmasi harga dan stok, meninjau bukti, lalu memakai pencatatan kasir dan jurnal yang sama saat transfer diverifikasi. 24 uji otomatis lulus; uji visual masih tertunda.
- 2026-11-14: indikator tindakan pesanan di menu Customer dan admin mengikuti status, termasuk pada menu admin HP. 24 uji otomatis lulus.
- 2026-11-14: panduan pesanan dan tautan bantuan WhatsApp dengan nomor referensi, serta draf admin untuk konfirmasi, penolakan, pembatalan, dan pengambilan. 24 uji otomatis lulus.
- 2026-11-14: antrean pesanan admin memiliki pencarian, filter status dan navigasi halaman. Uji otomatis 24 lulus.
- 2026-11-14: tenggat unggah bukti pesanan 24 jam sejak konfirmasi atau penolakan. Cadangan stok berakhir saat tenggat lewat; bukti dalam verifikasi tetap dicadangkan. 24 uji otomatis lulus.
- 2026-11-14: Pengembalian Dana Pesanan mencatat transfer penuh yang sudah dilakukan, merekonsiliasi jurnal serta stok jika sudah tercatat di kasir, dan menampilkan bukti privat kepada Customer. 24 uji otomatis lulus.
- 2026-11-14: navigasi admin mengutamakan Kasir dan Produk. Invoice dibuka dari riwayat penjualan. Petunjuk pada situs publik, formulir, Produk, Dashboard, dan Konsinyasi dibuat lebih ringkas dan langsung. Formulir admin yang mengubah data dan Logout meminta konfirmasi sebelum dikirim.
- Berikutnya: Invoice manual → stok opname & pemusnahan → analisis margin & dead stock → ekspor .xlsx/PDF → cadangan ke Google Drive.
- 2026-11-14: branch `claude/margin`: aturan harga (`src/harga.js`): harga pokok = harga PBF + PPN masukan (default 11%, apotek non-PKP sehingga PPN masuk ke harga pokok), harga jual otomatis = pokok × (1 + margin) dibulatkan ke atas (default margin 18%, pembulatan Rp100). Produk punya margin sendiri (kosong = default) dan pilihan "Hitung Harga Jual Otomatis" dengan kalkulator langsung di formulir; daftar produk menampilkan margin nyata. Pembelian punya centang "Harga di faktur belum termasuk PPN" (default aktif) dan otomatis memperbarui harga pokok serta harga jual produk otomatis. Pengaturan > Profil Apotek > Aturan Harga (margin default, PPN, pembulatan, hitung ulang massal). Produk hasil impor katalog tetap harga manual. 27 uji lulus.
- 2026-11-14: branch `claude/perbaikan`: fitur margin di-port ke `main` terbaru; Beranda baru (ilustrasi SVG beranimasi keluarga ayah, bunda, anak, dan apoteker fiktif berjas putih berlogo di dalam apotek), ikon layanan dan produk SVG beranimasi, tombol Kembali ke Atas global (situs, member, admin), semua aturan reduced-motion dihapus atas keputusan pemilik, perbaikan modul Keuangan/Akuntansi (Title Case, keadaan kosong), navigasi HP bergulir, profil nama Customer. `PROMPT.md` dibuat. 37 uji lulus; tampilan situs diaudit 320/390/1280 px. Belum: riwayat belanja Customer (perlu tautan penjualan ke member di Kasir), audit visual ulang seluruh halaman admin, uji Safari iOS.
- 2026-11-14: branch `claude/riwayat-customer`: kolom aditif `penjualan.member_id`; Kasir punya isian opsional Nomor WhatsApp Customer Terdaftar (nomor tidak terdaftar ditolak, stok tidak berkurang); halaman Akun Customer menampilkan Riwayat Belanja (30 terakhir, tanpa yang dibatalkan). 38 uji lulus. Belum diaudit visual di peramban.
- 2026-11-14: branch `claude/invoice-manual` (dari `claude/riwayat-customer`): Invoice Manual untuk jasa/biaya non-stok (`src/rute/invoice.js`, tabel `invoice_manual*`), wajib lawan transaksi (Customer tetap atau manual), hingga 6 baris rincian, nomor INV-M/YYYYMM/NNN, jurnal Piutang usaha 1-103 vs Pendapatan lain-lain 4-109, pelunasan bertahap (Kas/Bank vs Piutang), batal hanya bila belum dibayar dengan jurnal balik, cetak/PDF berkop + tanda tangan + catatan non-PKP; tab di Penjualan. 39 uji lulus; formulir dan daftar diaudit 320/1280 px.
- 2026-11-14: branch `claude/opname` (dari `claude/invoice-manual`): menu Stok Opname (`src/rute/opname.js`, tabel `opname`, `opname_baris`, akun baru 5-206 Selisih stok opname). Opname per kategori/rak atau pencarian, isi fisik per batch (kosong = tidak diubah), selisih kurang 5-206 vs 1-104 dan lebih 1-104 vs 5-206 pada harga pokok batch, berita acara SO/YYYYMM/NNN. Pemusnahan hanya batch kedaluwarsa berstok milik apotek (titipan ditolak), cara/lokasi/saksi wajib, jurnal 5-204 vs 1-104, berita acara BAP/YYYYMM/NNN dengan tanda tangan apoteker. Kartu Stok memuat mutasi opname/pemusnahan. Placeholder modul Invoice dihapus. 41 uji lulus; halaman diaudit 320/390/768/1280 px (tanpa data batch lokal).
- 2026-11-14: branch `claude/dead-stock` (dari `claude/opname`): laporan Dead Stock di Produk (`src/rute/dead-stock.js`): produk aktif berstok yang tidak terjual 30/60/90/180 hari (bawaan 60), produk yang baru ditambahkan dalam periode tidak dihitung, nilai pokok tertahan milik apotek terpisah dari titipan, tanggal terakhir terjual, ED terdekat, ekspor CSV ber-BOM. 42 uji lulus; diaudit 320/390/768/1280 px.
- 2026-11-14: branch `claude/xlsx` (dari `claude/dead-stock`): ekspor Excel .xlsx tanpa dependensi (`src/xlsx.js`: ZIP stored + CRC32 `node:zlib`, header tebal, baris atas dibekukan, angka sebagai angka, rumus selalu teks). Setiap rute `/admin/**.csv` otomatis tersedia sebagai `.xlsx` (konversi di `src/server.js`, tetap lewat login), dan `public/js/ekspor.js` menambah tombol Unduh Excel di samping setiap tombol CSV. PDF tetap lewat Cetak/Simpan PDF di peramban. 45 uji lulus; berkas dibuka ulang dengan openpyxl.
- 2026-11-14: branch `claude/cadangan` (dari `claude/xlsx`): Pengaturan > Cadangan Data. Salinan konsisten lewat `VACUUM INTO` (`src/cadangan.js`), unduh manual (wajib login, tercatat di log), unggah ke Google Drive dengan OAuth refresh token pemilik (`GDRIVE_CLIENT_ID`, `GDRIVE_CLIENT_SECRET`, `GDRIVE_REFRESH_TOKEN`, `GDRIVE_FOLDER_ID`, `CADANGAN_JAM` bawaan 2 WIB) tanpa dependensi, jadwal harian dalam proses, tombol Cadangkan Sekarang, status terakhir disimpan di pengaturan. Berkas lama di Drive tidak dihapus otomatis. 47 uji lulus (Google ditiru di uji); belum diuji ke Google Drive sungguhan karena kredensial belum ada.
- 2026-11-14: branch `claude/peringatan` (dari `claude/cadangan`): panel Perlu Tindakan di Dashboard (utang Supplier lewat/dekat jatuh tempo 7 hari, setoran Agent terlambat/segera, tagihan Invoice Manual, stok di bawah minimum dengan tautan ke saran pesanan, produk ED ≤ 90 hari, obat kedaluwarsa menunggu pemusnahan, Tutup Kasir hari ini yang belum dilakukan, cadangan gagal), yang lewat waktu diurutkan di atas. Akun Customer: ringkasan belanja (kali belanja, total, terakhir) dan aksi cepat (Tebus Resep lewat WhatsApp, Tanya Stok Produk, Katalog, Layanan). Analisis margin per kategori sudah tersedia di Akuntansi > Margin Penjualan. 48 uji lulus; Dashboard diaudit 320/390/768/1280 px.
- 2026-11-14: branch `claude/dokumen` (dari `claude/peringatan`): semua cetak dipaksa A4 portrait (`@page size: A4`), termasuk nota. Dokumen baru: etiket obat putih/biru beberapa per lembar A4 (`src/rute/dokumen-jual.js`, tabel `etiket`, aturan pakai diisi apoteker), salinan resep (p.c.c., det), surat jalan; kuitansi per cicilan Invoice Manual; retur ke Supplier per faktur (`src/rute/retur.js`, tabel `retur_pemasok*`, potong utang 2-101 atau pengembalian Kas/Bank vs 1-104, nota retur, masuk Kartu Stok); laporan pemakaian prekursor dan obat keras per periode dengan rincian penyerahan (`src/rute/kepatuhan.js`, ekspor Excel); Akuntansi > Bahan SPT Tahunan (peredaran bruto dan PPh final per bulan, harta dan utang usaha akhir tahun; berkas milik ChatGPT `src/rute/akuntansi.js` ditambah fungsi `bahanSpt` dan ekspor `peredaranBruto`); pengingat setor PPh final masa bulan lalu di Dashboard sampai beban 5-205 dijurnal. Penanda OOT belum ada di data produk (laporan memakai golongan prekursor dan keras). 51 uji lulus; laporan baru dan Dashboard diaudit 320/390/768/1280 px.
- 2026-11-14: branch `claude/layanan` (dari `claude/dokumen`): menu Layanan dan Harga (`src/rute/layanan.js`, tabel `layanan` dengan 6 layanan bawaan tanpa harga kecuali Konsultasi Obat gratis). Admin mengatur nama, deskripsi, harga (kosong = tidak ditampilkan, 0 = Gratis), ikon, tampil/sembunyi, dan menambah layanan baru; situs publik membaca dari tabel dan menampilkan harga. 52 uji lulus; diaudit 320/390/768/1280 px. Layanan belum bisa dijual lewat Kasir (perlu baris non-stok dan akun pendapatan jasa).
- 2026-11-14: branch `claude/jasa-kasir` (dari `claude/layanan`): jasa layanan berharga bisa dijual di Kasir (bagian Tambah Jasa Layanan, tabel `penjualan_jasa`, akun baru 4-104 Pendapatan jasa layanan, tanpa stok/HPP, boleh tanpa barang). Jasa tampil di nota/invoice/kuitansi, dihitung di Dashboard dan peredaran bruto PPh final (berkas ChatGPT `src/rute/akuntansi.js`: 4-104 ikut dijumlahkan). Layanan tanpa harga ditolak. Audit ulang Kasir, Pembelian (daftar dan baru), Konsinyasi (daftar dan terima), Produk baru di 320/390/768/1280 px: tidak ada elemen keluar kotak atau gulir samping; temuan tumpang tindih hanya dari isi details yang tertutup (positif palsu). 53 uji lulus.
- 2026-11-14: branch `claude/oot` (dari `claude/jasa-kasir`): kolom aditif `produk.oot`, centang Obat-Obat Tertentu di formulir Produk (hanya tersimpan untuk golongan obat keras), tanda "OOT, Wajib Resep" di daftar, laporan kepatuhan punya pilihan OOT. 54 uji lulus.
- 2026-11-14: produksi diperbarui ke commit 176ec83 (seluruh branch hari ini digabung ke `main`, deploy Railway SUCCESS). Deploy lama 502737ac (00397e0) masih NEEDS_APPROVAL dan tidak boleh disetujui.
- 2026-11-14: branch `claude/beranda-member` (dari `main`): Beranda mengikuti rancangan pemilik: banner Jadi Member dengan foto keluarga (`public/img/hero-member.webp`, dipotong dari rancangan pemilik) dan tiga manfaat yang benar-benar tersedia (riwayat belanja, tebus resep lewat WhatsApp, info kesehatan dan promo; poin/reward dan harga khusus belum ada sehingga tidak dijanjikan), bagian Kunjungi Kami (alamat, telepon, WhatsApp, apoteker, jam operasional, tombol Google Maps, foto apotek dari unggahan admin di Pengaturan > Profil Apotek atau gambar contoh `toko-contoh.webp` bila belum ada), kaki halaman navy empat kolom. Dashboard mengingatkan Unggah Foto Apotek bila belum ada. Semua data kontak dari Profil Apotek, bukan isi contoh di rancangan. 54 uji lulus; diaudit 320/390/768/1280 px.
- 2026-11-14: branch `claude/cache-aset`: laporan banner tanpa gaya di produksi disebabkan cache peramban (`/aset/` di-cache 1 jam, CSS di repo sudah lengkap). Semua URL `/aset/css|js` kini diberi `?v=` dari `RAILWAY_GIT_COMMIT_SHA` (fungsi `berversi` di `src/http.js`, dipakai `res.html` dan situs). Istilah tombol diseragamkan menjadi Masuk Member/Daftar Member, ukuran SVG ikon dikunci, kartu Jam Operasional hanya tampil bila diisi, Dashboard mengingatkan Lengkapi Profil Apotek (alamat, jam operasional). 54 uji lulus; diaudit 375 dan 1366 px.
- 2026-11-14: branch `claude/banner-lebar`: kolom foto keluarga di banner diperlebar (1,35fr, tinggi 460 px di desktop); tombol ganda dihapus (menu Member di navigasi dan kaki halaman, tombol Masuk di banner; Masuk/Daftar Member cukup di header, banner memakai Daftar Sekarang dan Lihat Layanan); jam buka bawaan Senin–Sabtu 07.00–17.00 WIB. Penyamaan menyeluruh dengan landing LAPERPAK belum dilakukan karena situs LAPERPAK belum bisa dibuka dari sesi ini.
- 2026-11-14: foto apoteker dari pemilik (`public/img/apoteker-foto.webp`) dipasang di bagian baru Konsultasi Obat Langsung dengan Apoteker di antara banner dan Layanan; panduan `GAYA-WEB.md` untuk AI lain; foto keluarga banner memakai versi diperbesar 3x.
- Berikutnya: pemilik mengisi kredensial Google Drive dan harga layanan; uji Safari iOS dan printer A4; penanda OOT pada produk bila diperlukan.
- 2026-11-14: branch `claude/mitra-bunda-final-release-nylctf` (PR #31 ke `ai-05/integrasi-teknisika-p0`): PR agent tersisa digabung (#28/#19, #27, #26, #17, #18, #20, #4); perbaikan dialog konfirmasi admin yang tidak menahan submit (P0), filter lipat ganda, menu Kasir ganda, laci HP tertutup yang masih dapat difokus; `scripts/pulihkan.js` dan `docs/PEMULIHAN-CADANGAN.md` (verifikasi/pemulihan cadangan tanpa menimpa, prosedur rollback). 102 uji lulus; QA Chromium 320/390/768/1280 px lulus. Terblokir: staging Railway dan kredensial Google Drive.
- 2026-11-14: PR #29 digabung ke `main` (commit 1687dd2) atas persetujuan pemilik; deployment Railway 09b17f32 menunggu persetujuan pemilik di dashboard. Lanjutan di branch yang sama: cadangan foto ke Google Drive (folder `Mitra Bunda Foto`, unggah bertahap, tabel `cadangan_foto`, tidak pernah dihapus), status foto di Pengaturan > Cadangan Data dan peringatan Cadangan Foto Gagal di Dashboard. Atas keinginan pemilik, tidak ada penghapusan otomatis cadangan. 104 uji lulus. Belum diuji ke Google Drive sungguhan.
- 2026-11-14: Mode Uji Coba (Pengaturan > Mode Uji Coba, `src/rute/uji.js`): admin berlatih di salinan database terpisah (`DB_UJI_PATH`), `db` di `src/db.js` kini proxy yang dialihkan lewat AsyncLocalStorage hanya untuk permintaan sesi uji; pita peringatan dan tanda Uji Coba di dokumen cetak. Dashboard Customer dirombak (`src/views/dasbor-member.js`, `public/css/dasbor-member.css`): bilah atas navy dengan info apotek bergulir, lonceng pesanan, menu samping berkelompok (laci di HP, bisa disembunyikan di desktop), kartu sambutan dengan foto apoteker, kartu Langkah Berikutnya dinamis, Butuh Apa Hari Ini, statistik, Aksi Cepat, tombol Chat Apotek melayang; halaman Pesanan dan Pembayaran memakai kerangka yang sama; Customer dapat Ganti Kata Sandi dengan kata sandi saat ini. 108 uji lulus; diaudit Chromium 320/390/768/1280 px.
- 2026-11-15: Produk admin: centang massal (Pilih Semua, Tampilkan, Sembunyikan; obat keras/prekursor selalu dilewati, rute `/admin/produk/tampil-massal`). Menu samping admin desktop kini bergulir sendiri (sebelumnya terpotong). Halaman publik `/kebijakan-privasi` (UU PDP 27/2022: data yang diproses, data kesehatan/resep, penerima termasuk Railway dan Google Drive, masa simpan resep 5 tahun dan pembukuan 10 tahun, hak subjek data, pemberitahuan kegagalan 3 x 24 jam), ditautkan dari kaki situs, formulir daftar member, dan menu Bantuan Customer. Isi perlu ditinjau pemilik. 110 uji lulus.
- 2026-11-15: Situs publik dipisah: Beranda berisi ajakan dan informasi kesehatan umum (hero keluarga dengan foto diperluas `hero-keluarga-luas.webp`, keunggulan, apoteker, cara tebus resep, tips kesehatan, jelajah halaman, FAQ, ajakan penutup) tanpa katalog dan tanpa fokus member; halaman `/produk`, `/layanan`, `/lokasi` terpisah (`src/rute/situs.js`, `public/css/beranda.css`); tautan lama `/?q=` dialihkan ke `/produk`. Header: Masuk dan Daftar (tanpa kata Member). Halaman Masuk terpadu: Nomor WhatsApp untuk Customer, nama pengguna untuk admin (`/masuk`, `/daftar`). Kata sandi Customer 8-64 karakter wajib huruf, angka, dan karakter spesial (`src/sandi.js`) dengan daftar syarat langsung di formulir. 113 uji lulus; diaudit 320/390/768/1280 px.
- 2026-11-15: Grafik Penjualan Bersih 7 Hari di Dashboard dibuat ulang (`src/views/grafik.js`, gaya di `public/css/dasbor-hero.css`): kurva monoton halus, area gradasi, sumbu Y rupiah ringkas, label hari, angka di setiap titik, garis rata-rata dan zona Di Atas Rata-rata, animasi berulang (garis tergambar, titik muncul berurutan, titik berjalan, denyut titik terakhir) yang berhenti saat `prefers-reduced-motion: reduce`. 116 uji lulus; diaudit 320 dan 1280 px.

## Batasan dan aturan kerja AI
Berlaku untuk semua asisten AI (Claude, ChatGPT/Codex, dan lainnya) yang mengerjakan repo ini. Bila ada konflik, bagian ini didahulukan di atas permintaan tugas yang lebih rinci, kecuali pemilik menyatakan lain secara tertulis di percakapan.

**Wewenang dan persetujuan pemilik**
- Wajib minta persetujuan eksplisit pemilik sebelum: deploy ke produksi, menggabungkan ke `main`, menghapus branch/berkas/data, mengubah skema yang menghapus atau mengganti nama kolom, membuat atau menghapus layanan berbayar (Railway, domain, API), mengubah izin akses repo, dan mengirim apa pun atas nama apotek (email, WhatsApp, unggahan publik).
- Jangan menjalankan migrasi atau perintah pada database produksi secara langsung. Perubahan skema hanya lewat `src/db.js` yang aditif (`CREATE TABLE IF NOT EXISTS`, `ALTER TABLE ... ADD COLUMN` dengan pemeriksaan).
- Jangan force-push, menulis ulang riwayat git, atau menonaktifkan uji untuk meloloskan perubahan.
- Bila ragu soal maksud pemilik, ajukan satu pertanyaan singkat; jangan menebak untuk keputusan yang sulit dibatalkan.

**Data pribadi, rahasia, dan dokumen legal**
- Repo bersifat publik sampai pemilik mengubahnya. Jangan pernah meng-commit: kata sandi, token, kunci API, isi `.env`, berkas database (`data/`, `*.db`), foto resep/produk unggahan, tanda tangan, salinan izin apotek, SIPA, STR, KTP, NPWP, atau dokumen legal lain.
- Data apotek (alamat, SIPA, NIB) hanya lewat variabel lingkungan atau halaman Pengaturan, tidak ditulis di kode.
- Data pasien (nama, resep, dokter) adalah data kesehatan: jangan dicetak ke log, jangan dikirim ke layanan pihak ketiga, jangan dipakai sebagai contoh di uji atau dokumentasi (pakai nama fiktif).
- Jangan menyalin data produksi ke lingkungan pengembangan tanpa izin pemilik.

**Keamanan aplikasi**
- Semua halaman `/admin` wajib login; setiap POST wajib token CSRF (`_csrf`). Jangan menambah rute yang melewati middleware ini.
- Semua keluaran HTML wajib melewati `esc()`; tanpa `innerHTML` dengan data pengguna di sisi klien.
- Kueri SQL wajib memakai parameter (`?`); dilarang merangkai input pengguna ke string SQL.
- Unggahan berkas hanya gambar yang diperiksa dari isi berkas (bukan ekstensi), maksimal 5 MB, disimpan dengan nama acak di `FOTO_DIR`.
- Jangan melonggarkan CSP, header keamanan, batas percobaan login, atau masa sesi tanpa persetujuan pemilik.
- Jangan menambah dependensi npm, CDN, font eksternal, analitik, atau skrip pihak ketiga tanpa persetujuan; stack sengaja tanpa dependensi.

**Integritas keuangan dan stok**
- Harga, total, diskon, HPP, dan stok hanya dihitung di server. Klien hanya mengirim ID dan jumlah.
- Setiap perubahan uang atau persediaan milik apotek wajib dijurnal lewat `catatJurnal()` di dalam `transaksi()`, dan jurnal wajib seimbang.
- Transaksi tidak dihapus. Koreksi dilakukan dengan pembatalan/jurnal balik yang tercatat di `log_aktivitas` beserta alasannya.
- Stok keluar mengikuti FEFO; batch kedaluwarsa tidak boleh terjual. Barang titipan bukan persediaan apotek.
- Jangan mengubah daftar akun atau kode akun yang sudah dipakai; tambah akun baru bila perlu.

**Kepatuhan farmasi dan pajak**
- Obat keras dan prekursor wajib disertai data resep; aturan ini tidak boleh dilonggarkan tanpa keputusan apoteker penanggung jawab.
- Apotek berstatus orang pribadi non-PKP: jangan menambahkan PPN, faktur pajak, atau istilah yang menyiratkan PKP pada dokumen keluar.
- AI tidak memberi nasihat medis, dosis, atau interaksi obat di dalam aplikasi; etiket hanya memuat aturan pakai yang diisi apoteker.
- Angka pajak (tarif PPh final, batas omzet) ditampilkan sebagai perkiraan dengan rujukan aturan, dan nilainya dapat diubah pemilik; jangan menganggap aturan pajak tidak pernah berubah. Verifikasi ke peraturan terbaru sebelum mengubah logika pajak.

**Kualitas dan cara kerja**
- Kerja di branch sendiri; `npm test` wajib lulus; tambah uji untuk setiap aturan bisnis baru (terutama uang, stok, akses).
- Periksa tampilan di 320/390/768/1280 px (tema terang), sebelum menyatakan selesai. Ikuti aturan desain dan token warna di atas.
- Jangan mengklaim sesuatu sudah diuji, di-deploy, atau berfungsi bila belum benar-benar dijalankan. Laporkan keterbatasan apa adanya.
- Jangan menghapus atau menulis ulang pekerjaan AI lain; bila perlu mengubah berkas milik pihak lain, jelaskan di pesan commit dan Status.
- Perbarui bagian Status setiap selesai bekerja, termasuk hal yang belum selesai.

## Pembagian tugas (target rilis 14 Nov 2026)
Branch integrasi: `panel-admin`. Setiap AI bekerja di branch sendiri yang dibuat dari `panel-admin`, lalu membuka pull request ke `panel-admin`. Jangan mengubah berkas milik pihak lain kecuali baris pendaftaran rute yang disebut di bawah.

**Claude** — branch `claude/penjualan`
- Penjualan/kasir (FEFO, diskon, tunai/transfer/QRIS, golongan obat + wajib resep, buku resep), nota/invoice/kuitansi cetak & PDF, pembatalan, tutup kasir harian. Berkas: `src/rute/penjualan.js`, `public/js/kasir.js`, tabel `penjualan*`, `resep`, `tutup_kasir`.
- Setelah semua PR masuk: integrasi akhir, uji tampilan, deploy Railway.

**ChatGPT** — branch `chatgpt/keuangan`
- Keuangan: catat biaya operasional (sewa, gaji, listrik, lain-lain), setoran modal, prive, mutasi kas↔bank, semuanya dengan jurnal otomatis lewat `catatJurnal()` di dalam `transaksi()`. Berkas: `src/rute/keuangan.js`, tabel `kas_manual` (atau nama sejenis).
- Akuntansi (hanya membaca `jurnal`/`jurnal_baris`/`akun`): jurnal umum, buku besar per akun, laba rugi, neraca, arus kas sederhana, CALK SAK EMKM, rekap peredaran bruto bulanan + perkiraan PPh final 0,5% (akun 4-101 dikurangi 4-103; omzet konsinyasi dihitung penuh). Berkas: `src/rute/akuntansi.js`.
- Ekspor CSV (pemisah `;`, BOM UTF-8) untuk setiap laporan; versi cetak memakai `@media print` di `public/css/cetak.css` (dipakai bersama, ChatGPT pemiliknya).
- Pendaftaran rute: tambahkan baris `r.get/r.post` untuk `/admin/keuangan*` dan `/admin/akuntansi*` di `src/server.js`, lalu hapus `keuangan` dan `akuntansi` dari objek `SEGERA`.

**Aturan bersama**
- Ikuti pola `src/rute/pembelian.js` (tata letak `halaman()`, `esc()`, `rupiah()`, CSRF `_csrf`, `data-konfirmasi` untuk aksi penting, keadaan kosong, `pemberitahuan`).
- Tambah tabel baru di `src/db.js` dengan `CREATE TABLE IF NOT EXISTS` tepat sebelum `CREATE TABLE IF NOT EXISTS log_aktivitas`, di blok berkomentar nama modul.
- Tambah uji di berkas sendiri: `test/penjualan.test.js` / `test/keuangan.test.js`. `npm test` wajib lulus sebelum PR.
- Perbarui bagian Status di berkas ini pada PR masing-masing.

## Pertanyaan terbuka
- Maskot resmi Mitra Bunda (draf memakai maskot sementara "Bu Bunda").

