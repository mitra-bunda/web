# AI-01 Customer & Frontend: Audit Awal (2026-11-14)

## Dasar
- Branch audit: `ai-01/audit-customer-security`, dibuat dari PR #9 SHA `054258cb7086b891f91b5f3897089b9f95b06fe1`.
- PR #8: `chatgpt/dashboard-customer` → `chatgpt/perbaikan-logo`; PR #9: `chatgpt/pesanan-ambil` → `chatgpt/dashboard-customer`. Integrasi bertingkat; koordinasikan rebase dengan AI-00 sebelum penggabungan.
- `AGENTS.md` terbaca. `docs/PEMBAGIAN-TUGAS-AGENT-AI.md` dan `docs/AGENT-KARYAWAN-AI/AI-01-CUSTOMER-FRONTEND.md` tidak dapat diambil pada default branch saat audit. AI-00 perlu memastikan dokumen koordinasi tersedia.
- PR #8 melaporkan 23 tes dan PR #9 melaporkan 24 tes. Belum dieksekusi ulang dalam sesi audit ini; browser visual juga belum diverifikasi.

## Temuan Kode
- `src/rute/pesanan.js`: `ajukan` memakai token unik dan transaksi SQLite; `proses` memanggil `catatPenjualan` dalam transaksi dan mengubah status menjadi `siap`. Jalur ini perlu uji replay dan kegagalan atomik.
- `unggah` memeriksa `member_id`, status `bayar`, CSRF dan batas waktu; bukti disimpan di file privat. Uji akses silang, file tidak valid dan upload berulang diperlukan.
- `pengembalian` memakai referensi unik dan mencatat jurnal; audit rekonsiliasi dana masuk dan pengembalian nyata tetap diperlukan. Bukti unggahan bukan bukti mutasi bank.
- `test/member.test.js` sudah mencakup akses nota milik orang lain, CSRF, token pesanan berulang, perubahan harga, stok, jurnal, refund berulang. Belum ada bukti uji paralelisme dan browser.

## Tiket Prioritas
| Tiket | Prioritas | Pemilik | Berkas | Dependensi | Kriteria Penerimaan | Pengujian |
|---|---|---|---|---|---|---|
| CUS-01 | P0 | AI-01 | src/rute/pesanan.js, test/member.test.js | AI-00 koordinasi PR #9 | Request ulang, replay, dan balapan tidak menghasilkan dua penjualan/jurnal | HTTP + SQLite, concurrent/replay |
| CUS-02 | P0 | AI-01 | src/rute/member.js, src/rute/pesanan.js, test/member.test.js | PR #8 dan #9 | Customer A tidak bisa membaca atau mengubah bukti, nota, pesanan Customer B | Uji 2 akun, GET/POST, CSRF |
| CUS-03 | P0 | AI-01 + AI-00 | src/rute/pesanan.js, src/rute/penjualan.js, src/db.js | Pemilik modul akuntansi/stok | Stok dicadangkan/dilepas tepat sekali; jurnal refund tidak ganda | Uji transaksi dan rollback |
| CUS-04 | P0 | AI-01 + AI-00 | src/rute/pesanan.js, test/member.test.js | Prosedur verifikasi mutasi admin | Bukti transfer tidak mengubah status lunas sebelum verifikasi admin; refund perlu referensi dan bukti | Uji bukti palsu, duplikat, invalid |
| CUS-05 | P1 | AI-01 | public/css/member.css, src/rute/member.js, src/rute/pesanan.js | Persetujuan area berkas bersama | Dashboard, status, riwayat, notifikasi dan keadaan kosong terbaca | Browser 320/390/768/1280, keyboard |
| CUS-06 | P1 | AI-01 | src/rute/member.js, src/server.js | AI-00 review keamanan | Sesi, CSRF, no-store dan data privat terlindungi | HTTP auth, CSRF, cookie, headers |

## Koordinasi
AI-01 hanya mengubah branch milik sendiri. Jangan mengedit modul keuangan, stok, atau rute bersama tanpa koordinasi AI-00. PR #8 dan #9 tidak di-merge/deploy. Status audit belum siap deploy.
