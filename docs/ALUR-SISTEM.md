# Peta Alur Sistem Apotek Mitra Bunda

Dokumen ini memetakan alur kerja harian, jurnal yang tercatat otomatis, dan rencana penyederhanaan. Pemilik menetapkan arah ini pada 20 Nov 2026:

- jurnal bisa diedit seperti biasa, sementara sistem otomatis mencatat jurnal pembalik dan pengganti beserta riwayatnya;
- saldo awal setiap bulan bisa diedit selama bulannya belum ditutup;
- perubahan yang dibuat dari halaman mana pun ikut menyinkronkan dokumen asal, stok, jurnal, dan laporan;
- pengerjaan dilakukan bertahap.

## 1. Prinsip pencatatan

1. **Satu transaksi, satu sumber.** Setiap kejadian dicatat sekali di menu asalnya (Kasir, Pembelian, Konsinyasi, Keuangan). Jurnal dibuat otomatis dari situ, tidak diketik ulang.
2. **Jurnal selalu seimbang.** `catatJurnal()` menolak jurnal yang debit dan kreditnya tidak sama.
3. **Edit tanpa kehilangan jejak.** Edit dicatat sebagai jurnal pembalik pada tanggal asli ditambah jurnal pengganti. Alasan, pengguna, dan waktu tersimpan di `jurnal_revisi` dan `log_aktivitas`. Jurnal Umum hanya menampilkan versi terbaru; tombol Tampilkan Riwayat Koreksi menampilkan semuanya.
4. **Bulan yang sudah diperiksa dikunci.** Tutup Bulan menolak semua jurnal baru, edit, dan koreksi pada bulan itu sampai pemilik membukanya kembali. Bulan berjalan tidak bisa ditutup, jadi Kasir tidak pernah terhalang.
5. **Saldo awal = saldo akhir bulan lalu.** Bila perlu diubah, selisihnya dicatat sebagai jurnal `saldo_awal` pada tanggal 1. Laporan memperlakukannya sebagai saldo pembuka, bukan transaksi bulan berjalan. Selisih yang tidak berpasangan masuk ke 3-101 Modal pemilik.

## 2. Alur harian yang direkomendasikan

```
Pagi    : Dashboard > Perlu Tindakan (stok menipis, ED, utang jatuh tempo, setoran Agent)
Belanja : Surat Pesanan -> Pembelian (barang datang, cari produk dengan mengetik) -> bayar/utang
Jual    : Kasir (cari/pindai) -> bayar -> Nota/Invoice
Titipan : Konsinyasi > Terima Titipan -> dijual lewat Kasir -> Setoran ke Agent
Biaya   : Keuangan > Catat Transaksi (sewa, gaji, listrik, modal, prive, pindah kas-bank)
Sore    : Kasir > Tutup Kasir (hitung uang laci)
Bulanan : Stok Opname -> periksa Laba Rugi dan Neraca -> Saldo Awal Bulan (bila perlu) -> Tutup Bulan
Tahunan : Rekap Peredaran Bruto dan Bahan SPT Tahunan
```

## 3. Mapping jurnal otomatis

| Transaksi (menu) | Sumber jurnal | Debit | Kredit |
|---|---|---|---|
| Stok awal produk (Produk) | `stok_awal` | 1-104 Persediaan | 3-101 Modal pemilik |
| Pembelian tunai/transfer (Pembelian) | `pembelian` | 1-104 Persediaan | 1-101 Kas / 1-102 Bank |
| Pembelian utang (Pembelian) | `pembelian` | 1-104 Persediaan | 2-101 Utang usaha |
| Pelunasan utang (Pembelian) | `bayar_utang` | 2-101 Utang usaha | 1-101 / 1-102 |
| Retur ke Supplier (Pembelian) | retur | 2-101 atau 1-101/1-102 | 1-104 Persediaan |
| Penjualan barang sendiri (Kasir) | `penjualan` | 1-101/1-102, 4-103 Diskon, 5-101 HPP | 4-101 Penjualan, 1-104 Persediaan |
| Penjualan barang titipan (Kasir) | `penjualan` | 1-101/1-102, 5-101 HPP | 4-101 Penjualan, 2-102 Utang konsinyasi |
| Jasa layanan (Kasir) | `penjualan` | 1-101/1-102 | 4-104 Pendapatan jasa |
| Pembatalan penjualan (Kasir) | `batal_penjualan` | kebalikan jurnal penjualan | |
| Tutup kasir selisih kurang/lebih | tutup kasir | 5-299 / 1-101 | 1-101 / 4-109 |
| Terima titipan (Konsinyasi) | tidak dijurnal (bukan persediaan apotek) | | |
| Setoran ke Agent (Konsinyasi) | `setor_konsinyasi` | 2-102 Utang konsinyasi | 1-101 / 1-102 |
| Invoice Manual terbit | invoice manual | 1-103 Piutang | 4-109 Pendapatan lain-lain |
| Pelunasan Invoice Manual | invoice manual | 1-101 / 1-102 | 1-103 Piutang |
| Biaya operasional (Keuangan) | `kas_manual` | 5-2xx Beban | 1-101 / 1-102 |
| Setoran modal (Keuangan) | `kas_manual` | 1-101 / 1-102 | 3-101 Modal pemilik |
| Prive (Keuangan) | `kas_manual` | 3-102 Prive | 1-101 / 1-102 |
| Mutasi kas dan bank (Keuangan) | `kas_manual` | 1-101 atau 1-102 | 1-102 atau 1-101 |
| Stok opname selisih kurang/lebih | opname | 5-206 / 1-104 | 1-104 / 5-206 |
| Pemusnahan obat kedaluwarsa | pemusnahan | 5-204 Beban kedaluwarsa | 1-104 Persediaan |
| Jurnal manual (Akuntansi) | `manual` | bebas, wajib seimbang | |
| Koreksi saldo awal (Akuntansi) | `saldo_awal` | selisih per akun | selisih per akun, sisa ke 3-101 |
| Edit atau batal jurnal manual | `pembalik` + `manual` baru | kebalikan jurnal lama, lalu jurnal baru | |

## 4. Status pengerjaan

**Tahap 1 (branch `claude/edit-jurnal-cari`).**

- Semua daftar pilihan yang panjang (lebih dari 8 opsi) bisa dicari dengan mengetik, di semua halaman admin. Komponen yang dipakai `public/js/pilih-cari.js` dan `public/css/pilih-cari.css`. `<select>` asli tetap dipakai sebagai nilai formulir sehingga skrip lain tidak berubah. Tambahkan `data-tanpa-cari` untuk menonaktifkan pencarian.
- Akuntansi > Tambah Jurnal: formulir sederhana dengan penanda total debit, total kredit, dan selisih.
- Akuntansi > Jurnal #id: rincian jurnal. Jurnal manual bisa diedit atau dibatalkan dengan alasan. Jurnal otomatis menampilkan tautan Buka Dokumen Asal.
- Akuntansi > Saldo Awal Bulan: semua akun neraca bisa diedit per bulan.
- Akuntansi > Tutup Bulan: tutup dan buka kembali bulan yang sudah lewat.

**Tahap 2 (branch `claude/edit-lintas-fitur`).** Edit dari halaman yang sedang dibuka; dokumen, stok, dan jurnal disinkronkan dalam satu transaksi database. Helper bersama: `src/koreksi.js` (`balikSumber`, `tautkanPengganti`, `riwayat`).

| Transaksi | Tempat edit | Yang ikut berubah | Batasan |
|---|---|---|---|
| Keuangan (biaya, modal, prive, mutasi) | Bukti KM-id > Edit Transaksi, Batalkan Transaksi | jurnal kas/bank dan beban | jenis transaksi tetap |
| Pembelian | Rincian faktur > Edit Pembelian | barang, stok batch, harga pokok, harga jual otomatis, utang/kas, jurnal | hanya bila stok faktur belum terpakai dan belum ada retur; bila sudah ada pembayaran utang, cara bayar tetap utang dan total tidak boleh di bawah yang sudah dibayar |
| Penjualan Kasir | Rincian penjualan > Edit Penjualan | barang (stok dikembalikan lalu FEFO ulang), diskon, cara bayar, Customer, HPP, jurnal | nomor dan tanggal tetap; harga barang lama tetap; bukan penjualan Pesanan Customer; obat keras baru hanya bila nota sudah punya resep |
| Setoran Agent | Riwayat Agent > Edit | jumlah, tanggal, cara bayar, jurnal; bisa dibatalkan | tidak boleh melebihi kewajiban |
| Penerimaan titipan | Riwayat Agent > Edit | jumlah, harga Agent, batch, ED, stok titipan (tanpa jurnal) | hanya bila titipan belum terjual atau diretur |
| Koreksi harga pembelian (stok sudah terpakai) | Rincian faktur > Koreksi Harga | nilai stok sisa (1-104), HPP terjual (5-101, termasuk `penjualan_baris.hpp_satuan`), pemakaian lain (5-206), utang/kas/bank; jurnal `koreksi_harga_beli` | jumlah barang tetap; diskon, ongkir, dan PPN faktur dibagi ulang sesuai harga baru; selisih pembulatan beberapa rupiah masuk HPP; tidak untuk faktur yang punya retur |
| Invoice Manual | Rincian invoice > Edit Invoice; Batalkan Pembayaran | rincian, tanggal, jatuh tempo, alamat, piutang, jurnal; pembayaran batal mengembalikan sisa tagihan | nama lawan transaksi terkunci; total tidak boleh di bawah yang sudah dibayar |
| Tutup Kasir | Riwayat Tutup Kasir > Koreksi | modal awal, uang fisik, catatan, jurnal selisih (penjualan tunai dihitung ulang) | |
| Stok Opname dan Pemusnahan | Daftar Stok Opname > Batalkan | dokumen SO pembatalan baru yang membalik selisih tiap batch, jurnal dibalik | ditolak bila stok sudah terpakai sehingga hasilnya minus; koreksi hitungan = batalkan lalu opname ulang |
| Jurnal otomatis | Akuntansi > Jurnal #id > Edit Transaksi | membuka formulir asal di atas | |

Semua edit wajib alasan, tercatat di `log_aktivitas` dan tampil sebagai Riwayat Perubahan. Bulan yang ditutup menolak edit.

**Berikutnya (belum dikerjakan).**

1. Kasir memakai tata letak khusus layar kasir dan belum diubah urutannya.

**Pola formulir (20 Nov 2026).** Pembelian, Terima Titipan, dan Invoice Manual memakai urutan yang sama: 1. Tanggal dan lawan transaksi, 2. Barang atau rincian, 3. Pembayaran (bila ada), lalu bagian Rincian Lain yang bisa dibuka untuk isian opsional (No. Faktur, PPN, diskon, ongkir, telepon, alamat, jatuh tempo, catatan). Bagian ini terbuka otomatis bila sudah berisi. Formulir baru sebaiknya mengikuti pola yang sama.
