# AI-04: Audit Awal UI/UX dan Motion

Tanggal: 2026-11-14
Basis: `chatgpt/audit-mode-ringkas`
Status: Audit statis awal; belum ada perubahan runtime, pengujian browser, atau persetujuan integrasi.

## Bukti dan Temuan
1. **P0, konflik integrasi**: PR #4 (`chatgpt/sederhanakan-antarmuka`) dan #7 (`chatgpt/perbaikan-logo`) masih terbuka dengan status `mergeable=false` terhadap `main`. Berkas yang bersinggungan meliputi `AGENTS.md`, `src/rute/situs.js`, dan `src/views/tata-letak.js`. PR #7 juga mengubah `public/css/admin.css` dan `public/css/situs.css`. Rekonsiliasi wajib bersama AI-00; jangan cherry-pick secara buta.
2. **P0, tema lama**: `public/js/admin.js` masih memiliki sakelar tema dan penyimpanan `mb-tema`; `public/css/admin.css` masih memiliki selector `[data-tema="gelap"]`. `AGENTS.md` terbaru menetapkan hanya tema terang. Verifikasi apakah markup memuat sakelar sebelum menghapus implementasi lama.
3. **P1, aksesibilitas dialog**: `public/js/admin.js` mengikat listener `close` baru pada tiap submit. Uji pembatalan, klik ganda, fokus, Escape, dan submitter sebelum mengubahnya. Periksa apakah semua tindakan berisiko memakai `data-konfirmasi`; jangan mengubah otorisasi atau logika transaksi.
4. **P1, motion**: `public/css/situs.css` sudah menonaktifkan animasi dan transisi pada `prefers-reduced-motion: reduce`, tetapi `AGENTS.md` mencatat keputusan lama yang meminta animasi tanpa pengecualian. Instruksi Owner saat ini meminta penghormatan reduced motion: implementasikan animasi nonesensial hanya pada `no-preference`, lalu dokumentasikan keputusan agar tidak kontradiktif.
5. **P1, CSP**: `public/js/admin.js` mengatur `element.style` untuk sorotan menu dan transisi tema. Periksa kebijakan CSP `style-src 'self'` dan hindari penambahan atribut style inline. Jangan ubah CSP untuk mengizinkan unsafe-inline.
6. **P1, katalog**: `public/css/situs.css` memakai dua kolom pada layar sempit dan chip kategori horizontal. Uji pada 320 px dengan nama panjang, harga, tombol, keyboard, dan zoom 200%.
7. **P1, visual**: logo harus konsisten di landing, header mobile, sidebar admin dan Customer, tanpa mengubah aset resmi; warna hanya dari `desain/css/tokens.css`.

## Rencana Pekerjaan Terisolasi
- Koordinasi AI-00 untuk kepemilikan `src/rute/situs.js`, `src/views/tata-letak.js`, `public/js/admin.js`, `public/css/admin.css`, `public/css/situs.css`, dan berkas Customer.
- Setelah persetujuan, kerjakan perbaikan CSS/JS terpisah; pertahankan transaksi, CSRF, status pesanan, stok, dan keuangan.
- Audit landing/hero, katalog/filter tampil-sembunyi, dashboard Customer/admin, sidebar, formulir, toast, dialog konfirmasi, dan navigasi keyboard.
- Uji browser nyata pada viewport 320, 390, 768, 1280 px, zoom 200%, tab/shift-tab, Escape, reduced motion, kontras WCAG AA, target sentuh >=44 px, overflow, safe area, dan fokus dialog.
- Jalankan `npm test` dan CI pada SHA implementasi; lampirkan tangkapan layar atau laporan pemeriksaan browser bila tersedia.

## Serah Terima
**Agent:** AI-04
**Tugas:** Audit awal UI/UX dan motion PR #4/#7
**Status:** Menunggu review dan alokasi berkas oleh AI-00
**Berkas Diubah:** Dokumen audit ini saja
**Uji dan Bukti:** Pemeriksaan statis GitHub; belum menjalankan `npm test`, browser, atau CI pada branch ini
**Hambatan:** Konflik PR #4/#7 dan kepemilikan berkas lintas agent
**Serah Terima ke:** AI-00, untuk keputusan basis integrasi dan reservasi berkas
**Batasan:** Tidak merge atau deploy.
