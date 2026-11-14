# Gerbang Rilis — Apotek Mitra Bunda

## Kandidat Integrasi

- PR utama: #29 (branch `ai-05/integrasi-teknisika-p0`).
- PR Invoice Customer: #30, sudah digabungkan ke branch integrasi.
- CI pada commit `9232a8b3a3c63a1f374d6f302dbf83a322d7d577`: workflow CI dan CI Backup AI-06 berhasil (run 43619679657 dan 43619679662).
- Status keputusan: **NO-GO produksi** sampai pemeriksaan manual dan pemulihan cadangan pada lingkungan sebenarnya terbukti.

## Pemeriksaan Wajib Sebelum Merge ke main

- [x] Pengujian otomatis Node 22 pada commit integrasi lulus.
- [x] Pengujian Customer invoice: sesi, kepemilikan/IDOR, status transfer, pembatalan.
- [x] Uji browser Chromium 320/390/768/1280 px (sesi Claude, PR #31): 19 halaman admin dan 4 halaman publik/Customer tanpa elemen keluar layar, dialog konfirmasi menahan submit, laci menu HP, alur Kasir sampai nota PDF A4 dan pembatalan. Belum: Safari iOS dan printer fisik.
- [ ] Uji alur Customer sungguhan: registrasi, login, pesanan, pembayaran, bukti transfer, verifikasi mutasi oleh admin, invoice sebelum/sesudah verifikasi.
- [ ] Uji stok: FEFO, batch ED, barang retur karantina, pelepasan yang diotorisasi, konsinyasi dan retur berulang.
- [ ] Uji jurnal: pembelian, penjualan, refund, retur, konsinyasi, jurnal balik dan idempotensi.
- [ ] Uji backup terjadwal dan **restore** pada lingkungan staging dengan kredensial dan volume sebenarnya; Google Drive ditangani Claude sesuai keputusan Owner. Restore lokal ujung ke ujung sudah terbukti (`test/pemulihan-cadangan.test.js`, `scripts/pulihkan.js`); Drive dan volume Railway masih terblokir kredensial dan staging.
- [ ] Verifikasi konfigurasi Railway staging, variabel lingkungan, persistensi volume, health check dan akses HTTPS.
- [ ] Simulasi rollback yang tidak menghilangkan transaksi baru; pastikan backup database sebelum perubahan produksi. Prosedur tertulis di `docs/PEMULIHAN-CADANGAN.md` (skema aditif, rollback aplikasi tanpa memulihkan data); simulasi di Railway menunggu staging.
- [ ] Persetujuan Owner sebelum merge `main` atau deploy produksi.

## Catatan

Keberhasilan CI tidak membuktikan QA visual, kelayakan operasional apotek, pemulihan cadangan Google Drive atau keamanan konfigurasi produksi. Jangan menyatakan siap deploy sebelum semua gerbang kritis ditutup dan dicatat dengan bukti.

## Bukti dan Keterbatasan Verifikasi

- CI GitHub menjalankan `npm test` dengan Node.js 22 pada pull request; workflow backup juga berhasil.
- Pengujian invoice anonim dan sesi admin tersedia pada `test/customer-invoice.test.js`; skenario Customer pemilik, Customer lain, verifikasi dan pembatalan terdapat pada `test/member.test.js`.
- Invoice Customer saat ini berupa dokumen HTML yang dicetak atau disimpan sebagai PDF melalui dialog browser; belum merupakan unduhan PDF biner satu klik.
- Pengujian otomatis belum menggantikan uji browser sesungguhnya atau restore pada volume Railway. Tidak ada bukti hasil kedua pemeriksaan tersebut dalam sesi ini.

## Pembaruan Sesi Claude (PR #31 ke branch integrasi)

- Digabung: PR #28/#19, #27, #26, #17, #18, #20, #4. PR #23, #25, #10, #9, #8, #7 sudah termuat di branch integrasi.
- Bug P0 diperbaiki: dialog konfirmasi admin tidak menahan pengiriman formulir (`e.preventDefault()` hilang).
- Bug lain: handler filter lipat ganda, menu Kasir ganda, laci menu HP tertutup masih dapat difokus.
- `npm test` 102/102 lulus lokal; CI dan CI Backup AI-06 lulus pada `c97312f`.
- Railway: hanya environment `production`, belum ada staging; variabel `GDRIVE_*` belum diisi.
- Keputusan: tetap **NO-GO** sampai staging dan kredensial Google Drive tersedia dan restore di Railway terbukti.
