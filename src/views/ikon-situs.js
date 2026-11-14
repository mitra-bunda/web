'use strict';

const garis = {
  kolesterol: '<path d="M12 2c3 4 6 7 6 11a6 6 0 0 1-12 0c0-4 3-7 6-11Z"/><path class="aksen-ikon" d="M9.5 14h5"/>',
  glukosa: '<rect x="5" y="3" width="14" height="17" rx="3"/><path d="M9 7h6m-6 3h6m-3 10v2"/><circle class="aksen-ikon" cx="12" cy="15" r="1"/>',
  urat: '<path d="m12 2 7 6-2 10-5 4-5-4L5 8l7-6Z"/><path class="aksen-ikon" d="m5 8 7 4 7-4m-7 4v10"/>',
  tensi: '<path d="M20.8 5.6a4.7 4.7 0 0 0-6.7 0L12 7.7l-2.1-2.1a4.7 4.7 0 1 0-6.7 6.7l8.8 8.6 8.8-8.6a4.7 4.7 0 0 0 0-6.7Z"/><path class="aksen-ikon" d="M4 12h4l2-3 3 6 2-3h5"/>',
  konsultasi: '<path d="M21 11a8 8 0 0 1-8 8H7l-4 2 1.5-4.5A8 8 0 1 1 21 11Z"/><path class="aksen-ikon" d="M9 11h6m-3-3v6"/>',
  resep: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Zm0 0v6h6M8 17h8"/><path class="aksen-ikon" d="M8 13h6"/>',
  user: '<circle cx="12" cy="7" r="4"/><path d="M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2"/>',
  daftar: '<circle cx="9" cy="7" r="4"/><path d="M2 21v-2a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v2m3-14v6m-3-3h6"/>',
  lokasi: '<path d="M20 10c0 5-8 11-8 11s-8-6-8-11a8 8 0 1 1 16 0Z"/><circle class="aksen-ikon" cx="12" cy="10" r="2.5"/>',
};

function ikonSitus(nama) {
  return `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${garis[nama]}</svg>`;
}

module.exports = { ikonSitus };
