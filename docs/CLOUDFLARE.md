# Menjalankan Mitra Bunda di Cloudflare

Aplikasi yang sama berjalan di dua tempat: Node.js (Railway, lokal, `npm test`) dan Cloudflare Workers.
Kode bisnis tidak bercabang; perbedaannya hanya di lapisan platform.

## Arsitektur
- `src/cloudflare/index.mjs`: Worker meneruskan semua permintaan ke satu Durable Object `Apotek` bernama `utama`
  (dibuat dengan `locationHint: 'apac'`). Cron Trigger tiap 10 menit memanggil `jadwal()` untuk cadangan Google Drive.
- `src/cloudflare/mulai.js`: mengisi `globalThis.__MB_CF__` lalu memuat `src/server.js`. Server `node:http`
  dijembatani lewat `handleAsNodeRequest` (port 8080).
- `src/cloudflare/sqlite-do.js`: pengganti `DatabaseSync` di atas `ctx.storage.sql` (sama-sama sinkron).
  `transaksi()` memakai `storage.transactionSync` karena `BEGIN` dilarang di Durable Object.
- `src/berkas.js`: foto disimpan di tabel `berkas_foto` (BLOB) pada Cloudflare, di `FOTO_DIR` pada Node.
- Aset `/aset/*` dilayani Workers Static Assets dari `.cf-aset/` (dibuat `scripts/cf-aset.js` saat build).
- `node:sqlite` dialiaskan ke `src/cloudflare/tanpa-sqlite.js` (lihat `wrangler.jsonc`).

## Perbedaan perilaku di Cloudflare
- Cadangan database berupa `.json.gz` (bukan `.db`) karena `VACUUM INTO` tidak tersedia. Unggah ke Google Drive
  tetap harian. Foto diunggah bertahap 40 per jalan (batas permintaan keluar).
- Pengaturan > Cadangan Data punya bagian **Pulihkan Data**: dari cadangan terbaru di Google Drive atau dari
  berkas `.db`/`.json.gz` (dibaca `src/sqlite-baca.js`, tanpa dependensi), dan **Pulihkan Foto** dari Google Drive.
- Kosongkan Transaksi wajib berhasil mengunggah salinan ke Google Drive (tidak ada salinan lokal).
- Mode Uji Coba belum tersedia.
- Zona waktu server UTC; semua tanggal tampil memakai WIB eksplisit.

## Uji
- `npm test`: jalur Node.
- `npm run test:cf`: seluruh uji dengan jalur kode Cloudflare (Durable Object tiruan di `test/cf-tiruan.js`).
- `UJI_URL=http://localhost:8787 node --test test/<berkas>.test.js`: uji HTTP terhadap `wrangler dev`.

## Deploy
Workers Builds (dashboard Cloudflare) terhubung ke repo ini; perintah deploy `npx wrangler deploy`.
Variabel di dashboard (tidak ditimpa saat deploy karena `keep_vars`):
- Teks biasa: `ADMIN_NAMA`, `ADMIN_USERNAME`, `APOTEK_NAMA`, `APOTEK_ALAMAT`, `APOTEK_APOTEKER`, `APOTEK_SIPA`, `APOTEK_NIB`, `CADANGAN_JAM`.
- Rahasia (diisi pemilik): `ADMIN_PASSWORD`, `GDRIVE_CLIENT_ID`, `GDRIVE_CLIENT_SECRET`, `GDRIVE_REFRESH_TOKEN`.

## Pindah dari Railway
1. Di Railway: Pengaturan > Cadangan Data > Cadangkan Sekarang (berkas `.db` terbaru masuk Google Drive).
2. Di Cloudflare: masuk dengan `ADMIN_USERNAME`/`ADMIN_PASSWORD`, buka Cadangan Data > Pulihkan dari Google Drive.
3. Masuk lagi dengan akun dari data Railway, lalu Pulihkan Foto dari Google Drive sampai habis.
4. Periksa Dashboard, Produk, Neraca; setelah cocok, hentikan input di Railway.
