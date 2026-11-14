# Pemulihan Cadangan dan Rollback

Prosedur ini berlaku untuk database SQLite Apotek Mitra Bunda di volume Railway (`DB_PATH=/data/mitra-bunda.db`). Setiap tindakan di produksi wajib disetujui Owner lebih dulu.

## 1. Sumber cadangan

- **Unduh manual**: Pengaturan > Cadangan Data > Unduh Cadangan (wajib login, tercatat di log). Simpan berkas di perangkat yang aman, bukan di repo.
- **Google Drive harian**: aktif bila `GDRIVE_CLIENT_ID`, `GDRIVE_CLIENT_SECRET`, `GDRIVE_REFRESH_TOKEN` diisi di Railway. Setiap berkas membawa `sha256` dan `bytes` di metadata Drive (appProperties).
- **Foto di Google Drive**: setiap foto di `FOTO_DIR` (produk, resep, tanda tangan, bukti transfer, foto apotek) diunggah sekali ke folder `Mitra Bunda Foto`, maksimal 300 foto per jalan, sisanya pada jadwal berikutnya. Foto tidak pernah dihapus dari Drive, termasuk bila dihapus dari aplikasi. Daftar foto yang sudah tercadang ada di tabel `cadangan_foto`.
- **Retensi**: tidak ada penghapusan otomatis. Semua salinan database dan foto tetap tersimpan sampai pemilik menghapusnya sendiri di Drive.

## 2. Verifikasi berkas cadangan (hanya baca)

```
node scripts/pulihkan.js periksa mitra-bunda-20261115-0200.db --sha256 <nilai dari metadata Drive>
```

Hasil `"ok": true` berarti: header SQLite sah, `PRAGMA integrity_check` dan `foreign_key_check` lulus, tabel wajib ada, setiap jurnal seimbang, tidak ada batch berstok negatif, dan checksum cocok bila diberikan. Ringkasan jumlah baris dan total debit/kredit ditampilkan untuk dibandingkan dengan laporan terakhir yang diketahui.

## 3. Pulihkan ke berkas baru

```
node scripts/pulihkan.js pulihkan <cadangan.db> <tujuan-baru.db> --sha256 <nilai>
```

Alat ini menolak menimpa berkas tujuan yang sudah ada (termasuk `-wal`/`-shm`), lalu memeriksa ulang salinan. Database produksi tidak pernah ditimpa oleh alat ini.

## 4. Mengaktifkan hasil pulihan di Railway (butuh persetujuan Owner)

1. Unduh cadangan terbaru dari database yang sedang berjalan (langkah 1) sebagai titik kembali.
2. Unggah berkas pulihan ke volume `/data` dengan nama baru, misalnya `/data/pulihan-20261115.db` (lewat `railway ssh` atau shell layanan).
3. Ubah variabel `DB_PATH` ke berkas baru. Railway melakukan redeploy otomatis.
4. Periksa `/sehat` mengembalikan `{"ok":true}`, login admin, Dashboard, Jurnal Umum, Neraca (seimbang), dan stok beberapa produk.
5. Bila gagal, kembalikan `DB_PATH` ke berkas lama. Berkas lama tidak dihapus sampai Owner menyatakan pemulihan selesai.

Transaksi yang terjadi setelah waktu cadangan tidak ada di berkas pulihan. Catat rentang waktu yang hilang dan input ulang dari nota fisik bila diperlukan.

## 4a. Memulihkan foto

1. Di Google Drive, unduh isi folder `Mitra Bunda Foto` (pilih semua, Unduh; Drive membuat berkas ZIP).
2. Ekstrak dan salin berkas `*.png`, `*.jpg`, `*.webp` ke `FOTO_DIR` (`/data/foto`) tanpa mengganti nama. Nama berkas acak dan unik, jadi berkas yang sudah ada tidak tertimpa isinya.
3. Foto langsung terbaca kembali karena database menyimpan nama berkas yang sama.

## 5. Rollback rilis aplikasi (tanpa mengubah data)

Skema database hanya berubah secara aditif (`CREATE TABLE IF NOT EXISTS`, `ADD COLUMN`), sehingga versi aplikasi sebelumnya tetap dapat membaca database yang sudah dipakai versi baru; kolom dan tabel tambahan diabaikan.

1. Sebelum deploy: unduh cadangan manual (langkah 1) dan catat SHA commit yang sedang berjalan.
2. Rollback: di Railway > service `web` > Deployments, pilih deployment sukses sebelumnya > Redeploy/Rollback. Atau revert commit merge di `main` lewat pull request.
3. Setelah rollback: periksa `/sehat`, login, dan transaksi terakhir masih ada. Rollback aplikasi tidak menghapus transaksi baru.
4. Jangan memulihkan database cadangan hanya untuk membatalkan rilis; itu menghapus transaksi setelah waktu cadangan.

## 6. Bukti pengujian

- `test/pemulihan-cadangan.test.js`: transaksi pembelian lewat aplikasi, snapshot `VACUUM INTO`, pemulihan ke path baru, aplikasi kedua berjalan di atas database pulihan (login dan data pembelian tampil), jumlah jurnal dan stok sama, tujuan yang sudah ada tidak ditimpa, berkas rusak/checksum salah/jurnal tidak seimbang ditolak.
- Belum dilakukan: pemulihan dari objek Google Drive sungguhan dan pada volume Railway, karena kredensial Drive dan environment staging belum tersedia.
