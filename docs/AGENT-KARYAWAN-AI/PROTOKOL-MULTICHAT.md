# Protokol Operasional ChatGPT Multichat

## Model kerja
Tujuh chat terpisah di Project MITRA BUNDA: AI-00 koordinator, AI-01 Customer, AI-02 stok/farmasi, AI-03 keuangan, AI-04 UI/UX, AI-05 QA/keamanan, AI-06 DevOps/rilis. Chat tidak dapat membaca isi chat lain secara otomatis. **GitHub Issues, PR, commit, dan dokumen ini menjadi sumber koordinasi.** Tidak ada worker kode yang berjalan otomatis.

## Siklus kerja
1. Owner memberikan target ke AI-00.
2. AI-00 membaca status GitHub, membuat/meninjau tiket, menentukan prioritas, dependensi, pemilik tugas, dan kriteria selesai.
3. Owner meneruskan tiket kepada chat agent terkait, atau memulai sesi kerja agent secara langsung.
4. Agent hanya bekerja pada tiket yang ditugaskan, menggunakan branch sendiri, dan melaporkan hasil aktual dalam PR/Issue serta format serah-terima.
5. AI-05 menilai keamanan dan pengujian; AI-06 menilai kesiapan integrasi/rilis; AI-00 mengonsolidasikan keputusan dan tugas berikutnya.
6. Bila belum ada instruksi baru, agent boleh mengusulkan pekerjaan prioritas tetapi tidak boleh menganggap chat lain telah mengerjakannya.

## Status tugas
BACKLOG → READY → IN_PROGRESS → REVIEW → VERIFIED → DONE.
BLOCKED dapat digunakan dari tahap mana pun. VERIFIED mensyaratkan bukti pengujian. DONE tidak berarti sudah merge atau deploy.

## Format tiket
- ID / Judul:
- Prioritas: P0/P1/P2/P3
- Penanggung jawab:
- PR/Issue asal:
- Dependensi:
- Berkas terkait:
- Langkah pekerjaan:
- Kriteria penerimaan:
- Pengujian wajib:
- Batasan / risiko:
- Status:

## Format laporan agent
- Agent dan ID tiket:
- Status:
- Branch / PR / SHA:
- Berkas berubah:
- Ringkasan perubahan:
- Pengujian aktual (perintah, output, SHA):
- Bug / risiko / blocker:
- Serah-terima kepada agent lain:
- Tindakan berikutnya:

## Pemantauan berkala
Pemantauan adalah **pemeriksaan status**, bukan eksekusi kode. Saat diminta atau melalui pengingat terjadwal yang disetujui Owner, AI-00 memeriksa PR #4, #7, #8, #9, #10, commit terbaru, CI, konflik, laporan agent, dan tiket BLOCKED. AI-00 menyampaikan ringkasan perubahan sejak pemeriksaan terakhir, daftar blocker dan rekomendasi tindakan. Jangan menyatakan pemeriksaan terjadwal sudah aktif tanpa bukti tugas pengingat yang berhasil dibuat.

## Aturan keselamatan
Tidak ada merge ke main, deploy, perubahan layanan berbayar, migrasi produksi, atau penghapusan data tanpa persetujuan eksplisit Owner. Jangan membuat klaim tes hijau tanpa bukti. Jangan menyalin rahasia, data pasien, atau data produksi ke percakapan/dokumen.
