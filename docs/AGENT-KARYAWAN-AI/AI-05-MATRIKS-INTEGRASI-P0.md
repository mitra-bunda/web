# AI-05 — Matriks Integrasi dan Gerbang Keamanan P0

Tanggal: 2026-11-14. Tiket #15, koordinasi #16. Status: HOLD; belum ada SHA integrasi yang lulus seluruh pengujian.

## Bukti dan batas pemeriksaan
- Dibaca: AGENTS.md (main), docs/PEMBAGIAN-TUGAS-AGENT-AI.md dan docs/AGENT-KARYAWAN-AI/AI-05-QA-KEAMANAN.md (diff PR #10), README protokol agent, metadata PR #4/#7/#8/#9/#10/#17/#18/#19/#20/#23, daftar berkas berubah, sebagian kode Customer, pesanan, dan pengujian.
- GitHub compare main...chatgpt/audit-mode-ringkas: diverged, ahead 30 / behind 21, merge base 8925f0033e73d2e6f1d4bfe7505ae8180eb31062; head branch audit pada pemeriksaan 6edcad8b96680864c28ca9767d725e0904b1ac7a.
- GitHub compare chatgpt/audit-mode-ringkas...ai-03/fix-pr10-ci-konsinyasi-faktur: ahead 2 / behind 0. PR #23 adalah perubahan bertingkat, bukan pengganti seluruh PR #10.
- Clone dari lingkungan eksekusi gagal: Could not resolve host github.com. Karena itu npm test lokal tidak dijalankan dan tidak ada klaim lulus CI dari AI-05.

## Matriks keputusan PR
| PR | Dependensi / area | Status review | Pemilik |
| --- | --- | --- | --- |
| #4 | admin, src/server.js, tata-letak, public/js/admin.js; konflik potensial dengan #7/#9/#20 | Tunda integrasi, rekonsiliasi UI dan middleware | AI-00, AI-04 |
| #7 | landing, logo, tata-letak; basis #8 | Review setelah perbandingan dengan main | AI-04 |
| #8 | basis #7, member dan DB | Review otorisasi dan migrasi | AI-01 |
| #9 | basis #8, pesanan dan penjualan | Tahan hingga reservasi dan refund terbukti | AI-01, AI-02, AI-03 |
| #10 | basis #9, validasi Customer dan faktur Supplier | Tahan hingga #23 diikutkan dan tes ulang | AI-03 |
| #17 | member.js, pesanan.js, test/member.test.js; bercabang dari basis lebih lama daripada #10 | Perlu rekonsiliasi tiga-arah dengan #9/#10/#23 | AI-01 |
| #18 | test/ai02-reservasi.test.js, dokumen audit; dilaporkan 3/46 gagal | Perbaikan P0 dan verifikasi SHA | AI-02 |
| #19 | biaya-pembelian.js, pembelian.js, tes validasi; cabang berbeda jauh dari #10 | Jangan overwrite pembelian.js dari #23 | AI-03 |
| #20 | CSS admin/situs, JS admin, tes UI; konflik #4/#7 | Perbaiki tes gagal, periksa aksesibilitas | AI-04 |
| #23 | pembelian.js dan test/konsinyasi.test.js, basis #10 | Kandidat review tersendiri, wajib tes SHA integrasi | AI-03 |

## Konflik / area wajib rekonsiliasi
1. #4 vs #7/#9/#20: src/server.js, src/views/tata-letak.js, public/js/admin.js, CSS. Pertahankan middleware autentikasi, CSRF, CSP, rute Customer, konfirmasi aksi, navigasi, logo. Pemilik AI-00/AI-04. Salah resolusi dapat meniadakan proteksi atau akses fitur.
2. #9/#10/#17: src/rute/member.js, src/rute/pesanan.js, test/member.test.js. Pertahankan pemeriksaan member_id pada setiap akses, masa berlaku bukti, CSRF, token idempoten, aturan Customer wajib. Pemilik AI-01/AI-02. Salah resolusi memungkinkan akses silang atau stok ganda.
3. #10/#19/#23: src/rute/pembelian.js dan pengujian faktur. Pertahankan faktur Supplier opsional, INT-24 hex unik, validasi alokasi biaya, jurnal seimbang. Pemilik AI-03. Salah resolusi menyebabkan faktur ganda, pembulatan salah, atau jurnal keliru.
4. #9/#18: reservasi vs kasir pada src/rute/penjualan.js, src/rute/pesanan.js, src/db.js. Pertahankan FEFO, batas stok tersedia setelah reservasi, transaksi SQLite atomik, retur karantina. Pemilik AI-02 bersama AI-00. Salah resolusi memungkinkan overselling.
5. #4/#7/#20: public/css/admin.css, public/css/situs.css, public/js/admin.js. Pertahankan layout mobile, konfirmasi, fokus keyboard, dan preferensi pengurangan gerak untuk aksesibilitas. Pemilik AI-04.

## Bug / hipotesis risiko untuk reproduksi
- P0 — Reservasi vs kasir: buat produk satu batch 1 unit, Customer ajukan dan admin konfirmasi, kasir coba menjual 1 unit; harus ditolak, stok tidak negatif, jurnal tidak bertambah. Belum diuji dinamis.
- P0 — Pengiriman ulang pembayaran/refund: ulangi POST dengan token sama atau dua permintaan serentak; maksimum satu penjualan, satu refund dan satu set jurnal. Belum diuji dinamis.
- P0 — Konflik branch pembelian: integrasikan #23 dan #19 dengan resolusi manual, pastikan faktur kosong menghasilkan INT-[a-f0-9]{24}, validasi biaya tetap aktif dan Customer tetap wajib. Belum diuji.
- P1 — Status baru pada dipesan(): fungsi dipesan hanya menghitung periksa dan bayar yang belum kedaluwarsa; buat dua pengajuan untuk stok 1, pastikan hanya satu konfirmasi dapat berhasil. Pengajuan ganda saat status baru mungkin disengaja; jangan sebut overselling tanpa reproduksi.
- P1 — Berkas bukti transfer: lakukan unggah file invalid/>5MB, unggah ulang saat status berubah, akses URL bukti milik Customer lain, dan simulasi kegagalan DB setelah simpan berkas; pastikan akses ditolak dan file yatim dibersihkan.
- P1 — Migrasi SQLite: jalankan skema lama dengan data fiktif, startup versi integrasi, verifikasi migrasi aditif, foreign keys, indeks unik, saldo dan rollback pada kegagalan.
- P2 — Aksesibilitas: periksa 320/390/768/1280 px, fokus, kontras, target sentuh, motion preference dan pengumuman galat.

## Gerbang pengujian yang wajib dijalankan pada SHA final
- npm test Node.js 22, lampirkan stdout dan exit code; GitHub Actions CI sukses pada SHA yang sama.
- Login, logout, rotasi sesi, rate limit, isolasi Customer/admin, CSRF POST, XSS output escaping, SQL injection parameterisasi.
- Unggah: tipe nyata/magic bytes, ukuran, otorisasi baca, traversal, penyimpanan privat dan pembersihan file.
- Dua Customer tidak bisa membaca/mengubah pesanan, nota, bukti, refund milik pihak lain.
- FEFO per batch, ED, reservasi kasir, pembatalan satu kali, stok opname, konsinyasi, retur karantina.
- Pembelian tanpa faktur Supplier, PPN non-PKP, biaya perolehan, HPP/margin per batch, modal awal, jurnal debit=kredit, refund idempoten.
- Backup/restore SQLite pada data uji, migrasi aditif, integritas data, rollback.
- Jangan menghapus atau melonggarkan pengujian yang gagal.

## Serah-terima
AI-00: tetapkan urutan integrasi dan pemilik resolusi konflik lintas berkas. AI-01: tes isolasi Customer dan unggah. AI-02: tes reservasi dan kasir. AI-03: integrasi #19/#23, faktur dan jurnal. AI-04: rekonsiliasi UI. AI-06: kumpulkan run CI, backup/restore, Railway dan bukti rilis. Jangan merge main, deploy, atau mengubah data produksi.
