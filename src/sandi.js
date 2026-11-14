'use strict';
// Aturan kata sandi Customer: 8-64 karakter, memuat huruf, angka, dan karakter spesial (!@#$%^&*_-).
const SPESIAL = '!@#$%^&*_-';
const ATURAN = [
  ['panjang', 'Minimal 8 karakter', (s) => s.length >= 8],
  ['huruf', 'Menggunakan huruf', (s) => /[A-Za-z]/.test(s)],
  ['angka', 'Menggunakan angka', (s) => /\d/.test(s)],
  ['spesial', `Menggunakan karakter spesial (${SPESIAL})`, (s) => /[!@#$%^&*_-]/.test(s)],
];
const MAKS = 64;

function periksaSandi(s) {
  if (typeof s !== 'string' || s.length > MAKS) return `Kata sandi maksimal ${MAKS} karakter.`;
  const gagal = ATURAN.filter(([, , uji]) => !uji(s)).map(([, teks]) => teks.toLowerCase());
  return gagal.length ? `Kata sandi belum memenuhi syarat: ${gagal.join(', ')}.` : null;
}

// Daftar syarat yang diperbarui langsung oleh public/js/member.js saat pengguna mengetik.
const daftarSyarat = (idInput) => `<p class="m-petunjuk" id="petunjuk-${idInput}">Maksimal ${MAKS} karakter. Jangan gunakan kata sandi email atau mobile banking.</p>
<ul class="m-syarat" data-syarat-untuk="${idInput}" aria-label="Syarat kata sandi">${ATURAN.map(([k, t]) => `<li data-aturan="${k}">${t}</li>`).join('')}</ul>`;

module.exports = { periksaSandi, daftarSyarat, MAKS };
