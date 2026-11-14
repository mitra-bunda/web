# AI-02: Audit Integritas Stok dan Farmasi

Tanggal: 2026-11-14
Basis: branch chatgpt/audit-mode-ringkas (PR #10, turunan PR #9)
Status: audit awal; pengujian runtime belum dijalankan.

## Temuan berbasis pemeriksaan perubahan PR
1. **P0, reservasi vs kasir.** `src/rute/pesanan.js` menghitung `stok() - dipesan()` saat konfirmasi pesanan, tetapi perlu dipastikan setiap jalur penjualan langsung, pembatalan, opname dan konsinyasi menghormati reservasi yang masih aktif. Jika kasir hanya melihat `batch.jumlah`, barang terpesan dapat terjual dua kali.
2. **P0, status reservasi.** `dipesan()` memasukkan status `periksa` dan `bayar` yang belum lewat tenggat, tetapi bukan `baru`. Pesanan baru adalah permintaan belum dicadangkan; UI harus menjelaskan hal itu dan konfirmasi harus tetap memeriksa stok secara atomik.
3. **P0, pengembalian stok.** Alur refund di `src/rute/pesanan.js` menambah kembali `batch.jumlah` untuk batch asal. Perlu kebijakan eksplisit karantina untuk retur obat yang telah keluar dan batch yang kini kedaluwarsa; jangan menjadikan batch tak layak dapat dijual kembali.
4. **P0, idempotensi.** Refund memakai `pengembalian_pesanan.pesanan_id` sebagai PRIMARY KEY dan referensi UNIQUE, tetapi verifikasi pembayaran, pembatalan kasir dan pengembalian stok perlu pengujian konkurensi serta rollback menyeluruh.
5. **P1, HPP dan konsinyasi.** Verifikasi biaya per batch, pemisahan stok titipan, jurnal balik, stok opname, dan pemusnahan. Jangan menghitung stok titipan sebagai aset apotek.
6. **P1, aturan farmasi.** Pertahankan resep dan dokumentasi untuk obat keras/prekursor. Jangan perluas katalog pesanan online tanpa kajian kepatuhan.

## Pengujian regresi yang wajib
- Dua transaksi bersamaan untuk stok terakhir: tepat satu berhasil; tidak ada batch negatif.
- Reservasi aktif menahan kuantitas dari kasir, termasuk setelah perubahan stok opname.
- FEFO memilih batch layak paling dekat ED; batch ED lewat tidak dipakai.
- Pesanan `baru`, `bayar`, `periksa`, `siap`, `batal`, `selesai`: tiap transisi memiliki saldo reservasi yang tepat.
- Bukti transfer ditolak/diunggah ulang, tenggat kedaluwarsa, verifikasi ganda, refund ganda dan pembatalan ganda.
- Pembatalan transaksi membalikkan HPP dan jurnal tepat satu kali, tanpa mengaktifkan stok karantina.
- Konsinyasi terpisah, stok opname dan pemusnahan tidak menghasilkan stok negatif.
- Penjualan obat keras/prekursor tanpa resep ditolak; dokumen resep dan buku resep tercatat sesuai ketentuan.

## Koordinasi
Perubahan `src/db.js`, `src/rute/penjualan.js`, dan `src/rute/pesanan.js` harus disetujui AI-00 sebelum digabung. AI-02 memulai dengan laporan terisolasi untuk menghindari konflik pada PR #9/#10.

## Bukti dan batasan
Dokumen AGENTS.md pada default branch dibaca. Pembagian tugas dan prompt AI-02 dibaca melalui patch PR #10, karena belum tersedia pada default branch. Patch PR #9 dan #10 diperiksa. Belum ada `npm test`, pengujian browser, CI atau verifikasi database produksi pada branch AI-02. Tidak ada merge atau deploy.
