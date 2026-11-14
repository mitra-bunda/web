# Gerbang Rilis — Apotek Mitra Bunda

## Kandidat Integrasi

- PR utama: #29 (branch `ai-05/integrasi-teknisika-p0`).
- PR Invoice Customer: #30, sudah digabungkan ke branch integrasi.
- CI pada commit `9232a8b3a3c63a1f374d6f302dbf83a322d7d577`: workflow CI dan CI Backup AI-06 berhasil.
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
