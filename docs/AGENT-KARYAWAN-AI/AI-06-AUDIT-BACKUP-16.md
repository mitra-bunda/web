# AI-06 — Audit Backup dan Restore (#16, PR #27)

## Status
NO-GO. Audit kode dan regresi awal tidak membuktikan backup end-to-end produksi. Jangan merge/deploy atau mengubah environment tanpa persetujuan Owner.

## Konfigurasi Railway (hanya panduan; tidak diterapkan)
Di Railway > Project apotek-mitra-bunda > service web > Variables, Owner mengatur GDRIVE_CLIENT_ID, GDRIVE_CLIENT_SECRET, GDRIVE_REFRESH_TOKEN; GDRIVE_FOLDER_ID opsional dan CADANGAN_JAM jam WIB (default 2). Nilai harus berasal dari kredensial Google OAuth yang sah, dengan akses minimal ke folder tujuan. Jangan memasukkan nilai ke repository, komentar PR, log atau tangkapan layar. Verifikasi DB_PATH menunjuk /data/mitra-bunda.db dan FOTO_DIR menunjuk /data/foto tanpa mengubah produksi. Aktivasi membutuhkan persetujuan Owner, pengujian Drive terisolasi, dan rencana rollback.

## Perubahan
- Snapshot dibuat dengan SQLite VACUUM INTO; salinan diperiksa integrity_check dan foreign_key_check sebelum unggah.
- SHA-256 dan ukuran snapshot disimpan sebagai appProperties/description objek Google Drive dan tanda terima lokal.
- HTTP 2xx saja tidak cukup: respons wajib berisi id dan name, dan size diverifikasi bila diberikan.
- Retry pencatatan tanggal memanfaatkan tanda terima lokal untuk menghindari upload ulang jika penulisan tanggal gagal.
- Guard proses tunggal mencegah overlap interval dalam satu instance.

## Pengujian
test/cadangan-integritas.test.js: restore snapshot ke path sementara, integrity_check, foreign_key_check, tabel kritis dan SHA-256; respons Drive 200 tanpa id ditolak; ukuran tidak cocok ditolak. Ini belum menguji isi baris transaksi sintetis lintas modul. Belum ada bukti npm test lokal atau workflow CI pada SHA final.

## Risiko P0 yang masih terbuka
1. Tanda terima disimpan di database lokal: crash sesudah Drive menerima file tetapi sebelum receipt tersimpan dapat menyebabkan duplikasi; perlu pencarian idempotency key di Drive sebelum retry dan kebijakan rekonsiliasi.
2. Multipart upload satu request tidak resumable; restart saat transfer dapat membatalkan backup. Gunakan resumable upload dengan session persistence atau job eksternal terpisah untuk keandalan lebih tinggi.
3. Guard hanya in-process; multi-instance memerlukan distributed lease dengan fencing dan recovery, atau satu dedicated backup worker.
4. Metadata lokal tidak membuktikan isi objek Drive dapat diunduh dan direstore; perlu download verifikasi, checksum dan uji restore.
5. Snapshot sementara menggunakan os.tmpdir; pastikan kapasitas disk, batas waktu, dan pembersihan sisa setelah crash.
6. Retensi belum diterapkan; objek lama tidak dihapus otomatis, perlu kebijakan masa simpan dan uji pemulihan.
7. Scheduler bergantung pada uptime proses, pemeriksaan setiap 10 menit, dan tidak memiliki alert eksternal. Jika aplikasi mati melewati jadwal, backup baru terjadi setelah hidup kembali.
8. Kegagalan berulang dicatat sebagai status lokal, belum ada alert, exponential backoff atau dashboard kesehatan backup.
9. Pergantian tanggal WIB ketika upload berlangsung harus diuji untuk memastikan snapshot dicatat pada tanggal yang tepat.
10. Validasi objek Google Drive belum melakukan GET metadata pasca-unggah atau pemeriksaan checksum remote yang dapat dipercaya.

## Prosedur restore terisolasi
1. Unduh objek Drive ke tempat terisolasi setelah mencocokkan id, ukuran dan SHA-256 dengan manifest.
2. Tutup semua koneksi database uji; jangan menimpa volume produksi.
3. Buka database hasil unduhan dengan SQLite, jalankan PRAGMA integrity_check dan PRAGMA foreign_key_check.
4. Bandingkan row count, saldo, stok per batch, Customer, pesanan, konsinyasi, jurnal dan relasi transaksi dengan fixture sebelum backup.
5. Jalankan npm test dengan DB_PATH menunjuk database uji; simpan output, waktu, SHA dan checksum.
6. Uji restart/redeploy pada staging terisolasi dan catat RPO/RTO.
7. Jika restore gagal, jangan lanjutkan rilis.

## Persetujuan
AI-00 menyetujui urutan integrasi dan meninjau perubahan; AI-05 menandatangani QA/keamanan. Owner menyetujui pengaturan kredensial, staging dan deployment secara terpisah. Tidak ada tindakan produksi yang diizinkan oleh dokumen ini.
