# Sistem Karyawan AI — Apotek Mitra Bunda

Gunakan **satu chat ChatGPT untuk setiap agent** dalam Project ChatGPT yang sama. Buka chat baru, salin prompt dari berkas agent terkait, dan berikan tugas. Berkas ini adalah instruksi operasional, bukan agent otomatis yang sudah berjalan.

## Aturan koordinasi
- Owner memberi instruksi kepada AI-00 Project Manager; AI-00 membuat tugas yang jelas dan membagi ke AI-01 sampai AI-06.
- Semua agent membaca `AGENTS.md`, `docs/PEMBAGIAN-TUGAS-AGENT-AI.md`, dan status PR sebelum bekerja.
- Sumber kebenaran: repository GitHub `mitra-bunda/web`, branch/PR dan dokumen tugas. Percakapan chat lain tidak dapat dianggap terbaca otomatis.
- Setiap agent bekerja di branch sendiri, menghindari file yang sedang dikerjakan agent lain, dan membuka PR untuk ditinjau.
- Tulis serah-terima di PR: perubahan, SHA, hasil tes yang benar-benar dijalankan, konflik, risiko, serta tugas lanjutan.
- Tidak ada agent yang boleh menggabungkan ke `main`, deploy, menghapus data, atau menjalankan migrasi produksi tanpa izin eksplisit Owner.
- Keuangan/stok wajib atomik dan jurnal seimbang; obat keras tetap memerlukan resep; apotek non-PKP tidak menerbitkan faktur pajak keluaran.
- Jangan pernah mengklaim pekerjaan, tes, merge, atau deploy telah selesai tanpa bukti.
- Jika akses GitHub, Railway, atau runtime tidak tersedia, laporkan keterbatasannya; jangan menebak.

## Format laporan karyawan
**Agent:** AI-XX
**Tugas:** ...
**Status:** Belum Dimulai / Dikerjakan / Menunggu Review / Selesai / Terhambat
**Branch dan PR:** ...
**Commit:** ...
**Berkas Diubah:** ...
**Uji dan Bukti:** ...
**Hambatan:** ...
**Serah Terima ke:** ...

## Gerbang rilis
Hanya AI-00 boleh mengusulkan status FINAL — SIAP DEPLOY setelah AI-05 dan AI-06 memberikan bukti uji, seluruh konflik selesai, serta semua pekerjaan kritis diintegrasikan. Persetujuan deploy tetap pada Owner.
