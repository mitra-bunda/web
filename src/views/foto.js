'use strict';
// Gambar responsif situs publik: <picture> dengan WebP dan cadangan JPG di public/img/foto/.
// Setiap berkas tersedia dalam dua lebar (hero 1600/800, lainnya 800/400). width/height
// selalu dicantumkan agar tata letak tidak bergeser saat gambar dimuat.
const { esc } = require('./util');

// Ukuran asli versi terbesar (lebar x tinggi), dipakai untuk rasio width/height.
const UKURAN = {
  'hero-keluarga-desktop': [1600, 893], 'hero-keluarga-hp': [800, 993],
  'kenapa-memilih': [800, 800], 'tebus-resep': [800, 597],
  'tips-1': [800, 537], 'tips-2': [800, 537], 'tips-3': [800, 537],
  'layanan-cek-kesehatan': [800, 597], 'produk-banner': [1600, 679],
  'kategori-vitamin': [800, 800], 'kategori-bayi': [800, 800], 'kategori-alkes': [800, 800], 'kategori-herbal': [800, 800],
  'lokasi-apotek': [1600, 893], 'masuk-daftar': [800, 1071],
};
const lebarDua = (nama) => (UKURAN[nama][0] === 1600 ? [1600, 800] : [800, 400]);
const set = (nama, ext) => lebarDua(nama).map(w => `/aset/img/foto/${nama}-${w}.${ext} ${w}w`).join(', ');

/**
 * @param {string} nama berkas tanpa akhiran
 * @param {{ alt?: string, sizes?: string, kelas?: string, prioritas?: boolean, hp?: string }} o
 *   hp: nama berkas untuk layar di bawah 768 px (art direction, mis. hero potret).
 */
function foto(nama, { alt = '', sizes = '100vw', kelas = '', prioritas = false, hp } = {}) {
  const [w, h] = UKURAN[nama];
  const muat = prioritas ? 'fetchpriority="high" decoding="async"' : 'loading="lazy" decoding="async"';
  const sumberHp = hp ? `<source media="(max-width: 767px)" type="image/webp" srcset="${set(hp, 'webp')}" sizes="100vw" width="${UKURAN[hp][0]}" height="${UKURAN[hp][1]}">
  <source media="(max-width: 767px)" type="image/jpeg" srcset="${set(hp, 'jpg')}" sizes="100vw" width="${UKURAN[hp][0]}" height="${UKURAN[hp][1]}">` : '';
  return `<picture${kelas ? ` class="${kelas}"` : ''}>${sumberHp}
  <source type="image/webp" srcset="${set(nama, 'webp')}" sizes="${sizes}">
  <img src="/aset/img/foto/${nama}-${lebarDua(nama)[1]}.jpg" srcset="${set(nama, 'jpg')}" sizes="${sizes}" alt="${esc(alt)}" width="${w}" height="${h}" ${muat}>
</picture>`;
}

module.exports = { foto, UKURAN };
