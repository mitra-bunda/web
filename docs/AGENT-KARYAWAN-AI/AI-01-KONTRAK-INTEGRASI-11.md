# AI-01: Kontrak Integrasi Customer dan Stok (Tiket #11)

Tanggal: 2026-11-14. PR #17. Dependensi AI-00, AI-02 (#12/#18), AI-03 (#23).

## Batas kepemilikan
AI-01 menangani autentikasi, otorisasi, unggahan Customer, antarmuka dan pengujian. AI-01 tidak mengubah reservasi, FEFO, stok, HPP, atau jurnal. Jangan menimpa PR #23.

## Kontrak untuk AI-02
1. Stok tersedia = stok layak jual dikurangi reservasi aktif, digunakan konsisten oleh katalog, pengajuan, konfirmasi, dan kasir.
2. Persetujuan pembayaran, penjualan, pengurangan stok, HPP, dan jurnal harus atomik dan idempoten; satu pesanan tidak boleh menghasilkan dua nota.
3. Pembatalan/kedaluwarsa melepaskan reservasi sekali. Refund tidak menambah stok dua kali; retur fisik dikarantina sebelum layak jual.
4. Status asal dan identitas pesanan divalidasi di server; harga, status, member_id, dan penjualan_id dari request Customer tidak dipercaya.
5. Katalog harus menampilkan stok tersedia, bukan sekadar jumlah batch ketika ada reservasi aktif.

## Perubahan AI-01
- src/rute/member.js: pembaruan bukti transfer transaksi kasir kini mensyaratkan kepemilikan, status unggah yang sah, dan penjualan transfer aktif.
- src/rute/pesanan.js: pembaruan bukti pesanan mensyaratkan member_id, status bayar, dan tenggat belum lewat.
- test/member.test.js: regresi akses silang, CSRF, replay, file palsu/terlalu besar, manipulasi harga/jumlah/status, dan akses tanpa login.

## Bukti sebelum integrasi
- npm test dan GitHub Actions pada SHA final harus tercatat; belum ada hasil runtime aktual.
- Uji request bersamaan, penolakan/pembatalan/refund berulang, dan keseimbangan jurnal.
- Uji 320/390/768/1280 px dan aksesibilitas.
- AI-00 menetapkan urutan integrasi PR #9, #10, #17, #18, #23; jangan merge/deploy tanpa izin Owner.

Status: menunggu pengujian dan review integrasi.