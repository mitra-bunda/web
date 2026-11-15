'use strict';
// Grafik garis SVG tanpa dependensi: kurva monoton halus (tanpa lonjakan palsu), area bergradasi,
// sumbu Y berlabel rupiah ringkas, label hari, angka di setiap titik, garis rata-rata, dan animasi
// berulang lewat CSS (public/css/dasbor-hero.css) serta titik berjalan SVG <animateMotion>.
const { esc } = require('./util');

// Rupiah ringkas untuk label grafik: 0, 950, 25 rb, 1,2 jt.
function ringkas(n) {
  const a = Math.abs(n), t = n < 0 ? '-' : '';
  const f = (v) => String(Math.round(v * 10) / 10).replace('.', ',');
  if (a >= 1e9) return `${t}${f(a / 1e9)} M`;
  if (a >= 1e6) return `${t}${f(a / 1e6)} jt`;
  if (a >= 1e3) return `${t}${f(a / 1e3)} rb`;
  return `${t}${Math.round(a)}`;
}

// Batas atas "rapi" (1, 2, 2,5, 5 x 10^k) agar garis bantu jatuh di angka bulat.
function rapi(n) {
  if (n <= 0) return 0;
  const p = 10 ** Math.floor(Math.log10(n));
  return [1, 2, 2.5, 5, 10].map(k => k * p).find(v => v >= n);
}

// Interpolasi kubik monoton (Fritsch-Carlson): kurva halus yang tidak melampaui titik data.
function jalurHalus(t) {
  if (t.length < 2) return '';
  const n = t.length, dx = [], m = [], s = [];
  for (let i = 0; i < n - 1; i++) { dx[i] = t[i + 1][0] - t[i][0]; s[i] = (t[i + 1][1] - t[i][1]) / dx[i]; }
  m[0] = s[0]; m[n - 1] = s[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = s[i - 1] * s[i] <= 0 ? 0 : (s[i - 1] + s[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (s[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / s[i], b = m[i + 1] / s[i], h = a * a + b * b;
    if (h > 9) { const k = 3 / Math.sqrt(h); m[i] = k * a * s[i]; m[i + 1] = k * b * s[i]; }
  }
  const r = (v) => Math.round(v * 10) / 10;
  let d = `M${r(t[0][0])},${r(t[0][1])}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += ` C${r(t[i][0] + h)},${r(t[i][1] + m[i] * h)} ${r(t[i + 1][0] - h)},${r(t[i + 1][1] - m[i + 1] * h)} ${r(t[i + 1][0])},${r(t[i + 1][1])}`;
  }
  return d;
}

/**
 * @param {{ label: string, nilai: number }[]} data
 * @param {{ id: string }} opsi id unik untuk gradasi dan jalur
 */
function grafikGaris(data, { id = 'grafik', judul = 'Grafik garis' } = {}) {
  const L = 52, R = 344, A = 30, B = 164, LEBAR = 360, TINGGI = 196;
  const nilai = data.map(d => d.nilai);
  const atas = rapi(Math.max(0, ...nilai)) || 100000;
  const bawah = Math.min(0, ...nilai) < 0 ? -rapi(-Math.min(...nilai)) : 0;
  const y = (v) => B - (v - bawah) * (B - A) / (atas - bawah || 1);
  const DL = 26, DR = 16; // titik pertama dan terakhir menjorok agar labelnya tidak menimpa sumbu Y
  const x = (i) => L + DL + i * (R - L - DL - DR) / Math.max(1, data.length - 1);
  const titik = nilai.map((v, i) => [x(i), y(v)]);
  const garis = jalurHalus(titik);
  const area = `${garis} L${x(data.length - 1)},${y(Math.max(bawah, 0))} L${x(0)},${y(Math.max(bawah, 0))} Z`;
  const bantu = [0, 1, 2, 3, 4].map(k => bawah + (atas - bawah) * k / 4);
  const rata = nilai.reduce((a, b) => a + b, 0) / (nilai.length || 1);
  const adaRata = rata > 0;
  const akhir = titik[titik.length - 1];
  const iMaks = nilai.indexOf(Math.max(...nilai));
  const ringkasan = nilai.some(v => v) ? `${judul}. Total ${ringkas(nilai.reduce((a, b) => a + b, 0))}, rata-rata ${ringkas(rata)}, tertinggi ${ringkas(nilai[iMaks])} pada ${data[iMaks].label}. Rincian harian tersedia di bawah grafik.` : `${judul}. Belum ada nilai pada periode ini.`;
  return `<svg class="gr" viewBox="0 0 ${LEBAR} ${TINGGI}" role="img" aria-labelledby="${id}-judul"><title id="${id}-judul">${esc(ringkasan)}</title>
  <defs>
    <linearGradient id="${id}-area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--mb-biru)" stop-opacity=".32"/><stop offset="1" stop-color="var(--mb-biru)" stop-opacity="0"/></linearGradient>
    <linearGradient id="${id}-garis" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="var(--mb-navy)"/><stop offset=".6" stop-color="var(--mb-biru)"/><stop offset="1" stop-color="var(--mb-pink-tua)"/></linearGradient>
  </defs>
  ${adaRata ? `<rect class="gr-zona" x="${L}" y="${A}" width="${R - L}" height="${Math.max(0, y(rata) - A)}"/>
  <text class="gr-zona__teks" x="${L + 6}" y="${A + 12}">DI ATAS RATA-RATA</text>` : ''}
  ${bantu.map(v => `<line class="gr-bantu" x1="${L}" x2="${R}" y1="${y(v)}" y2="${y(v)}"/><text class="gr-sumbu" x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${esc(ringkas(v))}</text>`).join('')}
  ${adaRata ? `<line class="gr-rata" x1="${L}" x2="${R}" y1="${y(rata)}" y2="${y(rata)}"/>` : ''}
  <path class="gr-area" d="${area}" fill="url(#${id}-area)"/>
  <path class="gr-garis" id="${id}-jalur" d="${garis}" pathLength="1" stroke="url(#${id}-garis)"/>
  ${titik.map(([px, py], i) => `<g class="gr-titik t${i}"><circle cx="${px}" cy="${py}" r="5.5"/><text x="${px}" y="${py - 11}" text-anchor="middle">${esc(ringkas(nilai[i]))}</text></g>`).join('')}
  <circle class="gr-denyut" cx="${akhir[0]}" cy="${akhir[1]}" r="6"/>
  <circle class="gr-jalan" r="4"><animateMotion dur="6s" repeatCount="indefinite" calcMode="linear"><mpath href="#${id}-jalur"/></animateMotion></circle>
  ${data.map((d, i) => `<text class="gr-sumbu gr-sumbu--x" x="${x(i)}" y="${TINGGI - 8}" text-anchor="middle">${esc(d.label)}</text>`).join('')}
</svg>${adaRata ? `<p class="gr-legenda"><span class="gr-legenda__rata" aria-hidden="true"></span>Rata-rata ${esc(ringkas(rata))} per hari</p>` : ''}`;
}

module.exports = { grafikGaris, ringkas, rapi, jalurHalus };
