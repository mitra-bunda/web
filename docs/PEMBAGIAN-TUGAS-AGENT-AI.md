# Pembagian Tugas Agent AI — Mitra Bunda

Diperbarui: 14 November 2026. Dokumen koordinasi untuk agent AI yang diberi akses ke repository; **dokumen ini tidak menjalankan agent secara otomatis**.

## Tujuan
Menyelesaikan integrasi seluruh pekerjaan pada repository `mitra-bunda/web` sampai **FINAL — SIAP DEPLOY**, tanpa kehilangan perubahan, tanpa mengganggu data produksi, dan tanpa deployment sebelum instruksi eksplisit pemilik.

## Kondisi dan dependensi PR
- PR #4 `chatgpt/sederhanakan-antarmuka` → `main`: penyederhanaan admin dan konfirmasi tindakan; konflik, perlu rekonsiliasi.
- PR #7 `chatgpt/perbaikan-logo` → `main`: logo dan landing page; konflik, perlu rekonsiliasi.
- PR #8 `chatgpt/dashboard-customer` → `chatgpt/perbaikan-logo`: dashboard Customer dan bukti transfer.
- PR #9 `chatgpt/pesanan-ambil` → `chatgpt/dashboard-customer`: pesanan ambil, reservasi stok, pembayaran dan refund.
- PR #10 `chatgpt/audit-mode-ringkas` → `chatgpt/pesanan-ambil`: Customer wajib di kasir, faktur Supplier opsional, pengujian regresi dan CI. PR masih draft.
- **Urutan dependensi**: #7 → #8 → #9 → #10. PR #4 diintegrasikan secara terpisah dengan resolusi konflik yang mempertahankan semua fitur.

## Pembagian kerja

| Agent | Tanggung jawab | Area utama | Kriteria selesai |
| --- | --- | --- | --- |
| Agent Integrasi (koordinator) | Audit perubahan `main`, periksa dependensi dan konflik #4/#7; rencanakan branch integrasi dan merge tanpa menimpa pekerjaan agent lain | PR, diff, `AGENTS.md`, `src/server.js`, `src/views/tata-letak.js` | Semua konflik diselesaikan dan tiap PR ditinjau; jangan merge ke `main` tanpa persetujuan |
| Agent Customer | Uji pendaftaran/login, dashboard, pemisahan akses, bukti transfer, pesanan, status dan pengambilan | `src/rute/member.js`, `src/rute/pesanan.js`, `test/member.test.js` | Pengujian akses, otorisasi, CSRF, unggah dan idempotensi lulus |
| Agent Stok dan Farmasi | Audit FEFO, batch/ED, reservasi pesanan, penjualan, konsinyasi, resep, pembatalan, stok opname | `src/rute/penjualan.js`, `src/rute/produk.js`, `test/penjualan.test.js` | Tidak ada stok negatif, reservasi terjaga, obat keras tetap wajib resep |
| Agent Keuangan dan Akuntansi | Audit pembelian, PPN masukan sebagai biaya non-PKP, margin, transfer, refund, jurnal balik, rekonsiliasi, saldo awal | `src/rute/pembelian.js`, `src/rute/keuangan.js`, `src/db.js`, pengujian keuangan | Jurnal seimbang, stok dan nilai transaksi konsisten, refund tidak ganda |
| Agent UI/UX | Audit landing, logo, dashboard admin dan Customer, konfirmasi aksi, responsivitas dan aksesibilitas | `public/css/*`, `public/js/admin.js`, `src/rute/situs.js` | Tampilan 320/390/768/1280 px, target sentuh dan alur konfirmasi diperiksa |
| Agent QA dan Rilis | Jalankan seluruh tes dan CI, pemeriksaan keamanan, migrasi aditif, kesiapan Railway, laporan bukti | `.github/workflows/ci.yml`, `test/*`, dokumentasi rilis | CI hijau, uji kritis lulus, tidak ada konflik; hasil dapat ditelusuri ke SHA |

## Aturan eksekusi agent
1. Tiap agent bekerja di branch/PR tersendiri; tidak boleh menulis bersamaan pada berkas yang sama. Koordinator mengatur serah-terima berkas lintas area.
2. Mulai dengan membaca `AGENTS.md` dan diff PR terkait. Status lama di `AGENTS.md` yang menyebut `panel-admin` atau pembagian dua agent adalah konteks historis; **gunakan dokumen ini untuk pekerjaan integrasi PR #4–#10**.
3. Perubahan pada `src/db.js`, `src/server.js`, `src/rute/penjualan.js`, dan `src/rute/pesanan.js` harus disetujui koordinator sebelum dipadukan, karena berdampak lintas modul.
4. Tiap PR menyertakan ringkasan, risiko, file berubah, langkah uji, hasil aktual dan keterbatasan. Jangan mengaku tes lulus tanpa output pengujian.
5. Dilarang force-push, menghapus data, migrasi destruktif, menonaktifkan pengamanan, mengubah aturan non-PKP, atau deployment tanpa instruksi eksplisit.
6. Untuk tindakan admin yang berdampak pada uang, stok, status pesanan, atau data sensitif, wajib ada konfirmasi tindakan dan pencatatan audit yang sesuai.
7. Jika ditemukan bug kritis, agent memperbaiki dan menambah uji regresi sebelum meminta review koordinator.

## Gerbang FINAL — SIAP DEPLOY
Semua kondisi berikut harus terpenuhi:
- Integrasi #4, #7, #8, #9, #10 selesai tanpa konflik dan tanpa kehilangan fitur.
- `npm test` dan GitHub Actions CI lulus pada commit integrasi final.
- Uji transaksi stok, kasir, pembelian, reservasi, pembayaran, refund, jurnal dan otorisasi lulus.
- Pemeriksaan UI/UX, keamanan, migrasi database, konfigurasi Railway, backup dan rollback terdokumentasi.
- Koordinator menerbitkan laporan final berisi commit SHA, PR terkait, hasil uji, risiko tersisa dan keputusan **FINAL — SIAP DEPLOY**.

**Siap deploy bukan berarti deploy sudah dilakukan.** Deploy produksi hanya setelah instruksi eksplisit pemilik.
