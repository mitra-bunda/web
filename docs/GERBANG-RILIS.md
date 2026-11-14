# Gerbang Rilis — Apotek Mitra Bunda

## Kandidat Integrasi

- PR utama: #29 (branch `ai-05/integrasi-teknisika-p0`).
- PR Invoice Customer: #30, sudah digabungkan ke branch integrasi.
- CI pada commit `9232a8b3a3c63a1f374d6f302dbf83a322d7d577`: workflow CI dan CI Backup AI-06 berhasil (run 43619679657 dan 43619679662).
- Status keputusan: **NO-GO produksi** sampai pemeriksaan manual dan pemulihan cadangan pada lingkungan sebenarnya terbukti.

## Pemeriksaan Wajib Sebelum Merge ke main

- [x] Pengujian otomatis Node 22 pada commit integrasi lulus.
- [x] Pengujian Customer invoice: sesi, kepemilikan/IDOR, status transfer, pembatalan.
- [ ] Uji browser 320/390/768/1280 px: halaman publik, login, dashboard Customer, admin, kasir, modal, navigasi, filter dan cetak invoice/nota.
- [ ] Uji alur Customer sungguhan: registrasi, login, pesanan, pembayaran, bukti transfer, verifikasi mutasi oleh admin, invoice sebelum/sesudah verifikasi.
- [ ] Uji stok: FEFO, batch ED, barang retur karantina, pelepasan yang diotorisasi, konsinyasi dan retur berulang.
- [ ] Uji jurnal: pembelian, penjualan, refund, retur, konsinyasi, jurnal balik dan idempotensi.
- [ ] Uji backup terjadwal dan **restore** pada lingkungan staging dengan kredensial dan volume sebenarnya; Google Drive ditangani Claude sesuai keputusan Owner.
- [ ] Verifikasi konfigurasi Railway staging, variabel lingkungan, persistensi volume, health check dan akses HTTPS.
- [ ] Simulasi rollback yang tidak menghilangkan transaksi baru; pastikan backup database sebelum perubahan produksi.
- [ ] Persetujuan Owner sebelum merge `main` atau deploy produksi.

## Catatan

Keberhasilan CI tidak membuktikan QA visual, kelayakan operasional apotek, pemulihan cadangan Google Drive atau keamanan konfigurasi produksi. Jangan menyatakan siap deploy sebelum semua gerbang kritis ditutup dan dicatat dengan bukti.

## Bukti dan Keterbatasan Verifikasi

- CI GitHub menjalankan `npm test` dengan Node.js 22 pada pull request; workflow backup juga berhasil.
- Pengujian invoice anonim dan sesi admin tersedia pada `test/customer-invoice.test.js`; skenario Customer pemilik, Customer lain, verifikasi dan pembatalan terdapat pada `test/member.test.js`.
- Invoice Customer saat ini berupa dokumen HTML yang dicetak atau disimpan sebagai PDF melalui dialog browser; belum merupakan unduhan PDF biner satu klik.
- Pengujian otomatis belum menggantikan uji browser sesungguhnya atau restore pada volume Railway. Tidak ada bukti hasil kedua pemeriksaan tersebut dalam sesi ini.
