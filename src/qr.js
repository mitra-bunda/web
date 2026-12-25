'use strict';
// Pembuat QR Code tanpa dependensi: mode byte, koreksi galat M, versi 1-6 (maksimal 106 byte), keluaran SVG dan PNG.
const zlib = require('node:zlib');

const KOREKSI = [0, 10, 16, 26, 18, 24, 16];   // codeword koreksi per blok
const BLOK = [0, 1, 1, 1, 2, 2, 4];
const TOTAL = [0, 26, 44, 70, 100, 134, 172];

// Aritmetika GF(256) dengan polinomial 0x11D.
const EKS = [], LOG = [];
for (let i = 0, x = 1; i < 255; i++) { EKS[i] = x; LOG[x] = i; x <<= 1; if (x > 255) x ^= 0x11d; }
const kali = (a, b) => (a && b ? EKS[(LOG[a] + LOG[b]) % 255] : 0);

function sisaReedSolomon(data, n) {
  let g = [1];
  for (let i = 0; i < n; i++) {
    const h = new Array(g.length + 1).fill(0);
    g.forEach((v, j) => { h[j] ^= v; h[j + 1] ^= kali(v, EKS[i]); });
    g = h;
  }
  const s = [...data, ...new Array(n).fill(0)];
  for (let i = 0; i < data.length; i++) { const f = s[i]; if (f) g.forEach((v, j) => { s[i + j] ^= kali(v, f); }); }
  return s.slice(data.length);
}

const MASKER = [
  (b, k) => (b + k) % 2 === 0, (b) => b % 2 === 0, (b, k) => k % 3 === 0, (b, k) => (b + k) % 3 === 0,
  (b, k) => (Math.floor(b / 2) + Math.floor(k / 3)) % 2 === 0, (b, k) => (b * k) % 2 + (b * k) % 3 === 0,
  (b, k) => ((b * k) % 2 + (b * k) % 3) % 2 === 0, (b, k) => ((b + k) % 2 + (b * k) % 3) % 2 === 0,
];

function penalti(m) {
  const n = m.length; let p = 0, gelap = 0;
  const garis = [];
  for (let i = 0; i < n; i++) { garis.push(m[i].map(Number).join('')); garis.push(m.map(b => Number(b[i])).join('')); }
  for (const g of garis) {
    for (const r of g.match(/0{5,}|1{5,}/g) || []) p += r.length - 2;
    for (const pola of ['10111010000', '00001011101']) for (let i = g.indexOf(pola); i >= 0; i = g.indexOf(pola, i + 1)) p += 40;
  }
  for (let b = 0; b < n; b++) for (let k = 0; k < n; k++) {
    if (m[b][k]) gelap++;
    if (b < n - 1 && k < n - 1 && m[b][k] === m[b][k + 1] && m[b][k] === m[b + 1][k] && m[b][k] === m[b + 1][k + 1]) p += 3;
  }
  return p + Math.floor(Math.abs(gelap * 20 - n * n * 10) / (n * n)) * 10;
}

function matriks(teks) {
  const isi = Buffer.from(String(teks), 'utf8');
  let v = 1;
  while (v <= 6 && isi.length + 2 > TOTAL[v] - KOREKSI[v] * BLOK[v]) v++;
  if (v > 6) throw new Error('Tautan terlalu panjang untuk QR Code.');
  const muat = TOTAL[v] - KOREKSI[v] * BLOK[v];

  let bit = '0100' + isi.length.toString(2).padStart(8, '0') + [...isi].map(x => x.toString(2).padStart(8, '0')).join('');
  bit += '0000'.slice(0, muat * 8 - bit.length);
  bit = bit.padEnd(Math.ceil(bit.length / 8) * 8, '0');
  const data = bit.match(/.{8}/g).map(x => parseInt(x, 2));
  for (let i = 0; data.length < muat; i++) data.push(i % 2 ? 0x11 : 0xec);

  const per = muat / BLOK[v];
  const blok = Array.from({ length: BLOK[v] }, (_, i) => data.slice(i * per, (i + 1) * per));
  const koreksi = blok.map(b => sisaReedSolomon(b, KOREKSI[v]));
  const kata = [];
  for (let i = 0; i < per; i++) for (const b of blok) kata.push(b[i]);
  for (let i = 0; i < KOREKSI[v]; i++) for (const b of koreksi) kata.push(b[i]);
  const alir = kata.map(x => x.toString(2).padStart(8, '0')).join('');

  const n = 17 + 4 * v;
  const m = Array.from({ length: n }, () => new Array(n).fill(false));
  const tetap = Array.from({ length: n }, () => new Array(n).fill(false));
  const pasang = (b, k, g) => { if (b >= 0 && k >= 0 && b < n && k < n) { m[b][k] = !!g; tetap[b][k] = true; } };
  for (let i = 0; i < n; i++) { pasang(6, i, i % 2 === 0); pasang(i, 6, i % 2 === 0); }
  for (const [b, k] of [[3, 3], [3, n - 4], [n - 4, 3]])
    for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const j = Math.max(Math.abs(x), Math.abs(y)); pasang(b + y, k + x, j !== 2 && j !== 4); }
  if (v > 1) for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) pasang(n - 7 + y, n - 7 + x, Math.max(Math.abs(x), Math.abs(y)) !== 1);

  const format = (masker) => {
    let s = masker << 10;                       // level M bernilai 00
    for (let i = 14; i >= 10; i--) if ((s >> i) & 1) s ^= 0x537 << (i - 10);
    const f = ((masker << 10) | s) ^ 0x5412;
    const g = (i) => (f >> i) & 1;
    for (let i = 0; i <= 5; i++) pasang(i, 8, g(i));
    pasang(7, 8, g(6)); pasang(8, 8, g(7)); pasang(8, 7, g(8));
    for (let i = 9; i < 15; i++) pasang(8, 14 - i, g(i));
    for (let i = 0; i < 8; i++) pasang(8, n - 1 - i, g(i));
    for (let i = 8; i < 15; i++) pasang(n - 15 + i, 8, g(i));
    pasang(n - 8, 8, 1);
  };
  format(0);

  let i = 0;
  for (let kanan = n - 1; kanan >= 1; kanan -= 2) {
    if (kanan === 6) kanan = 5;
    for (let t = 0; t < n; t++) for (let j = 0; j < 2; j++) {
      const k = kanan - j, naik = ((kanan + 1) & 2) === 0, b = naik ? n - 1 - t : t;
      if (!tetap[b][k]) m[b][k] = alir[i++] === '1';
    }
  }
  let terbaik = null;
  MASKER.forEach((uji, no) => {
    format(no);
    const calon = m.map((baris, b) => baris.map((g, k) => (tetap[b][k] ? g : g !== uji(b, k))));
    const nilai = penalti(calon);
    if (!terbaik || nilai < terbaik.nilai) terbaik = { nilai, calon };
  });
  return terbaik.calon;
}

const TEPI = 4;
function svg(teks, { kelas = '', judul = 'QR Code' } = {}) {
  const m = matriks(teks), n = m.length + TEPI * 2;
  const d = m.map((b, y) => b.map((g, x) => (g ? `M${x + TEPI} ${y + TEPI}h1v1h-1z` : '')).join('')).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg"${kelas ? ` class="${kelas}"` : ''} viewBox="0 0 ${n} ${n}" role="img" aria-label="${judul}" shape-rendering="crispEdges"><path fill="#FFFFFF" d="M0 0h${n}v${n}H0z"/><path fill="#071A3D" d="${d}"/></svg>`;
}

function png(teks, skala = 24) {
  const m = matriks(teks), n = (m.length + TEPI * 2) * skala;
  const baris = [];
  for (let y = 0; y < n; y++) {
    const b = Buffer.alloc(1 + Math.ceil(n / 8));
    for (let x = 0; x < n; x++) if (!m[Math.floor(y / skala) - TEPI]?.[Math.floor(x / skala) - TEPI]) b[1 + (x >> 3)] |= 128 >> (x & 7);
    baris.push(b);
  }
  const potong = (jenis, isi) => {
    const badan = Buffer.concat([Buffer.from(jenis), isi]);
    const a = Buffer.alloc(4), z = Buffer.alloc(4);
    a.writeUInt32BE(isi.length); z.writeUInt32BE(zlib.crc32(badan));
    return Buffer.concat([a, badan, z]);
  };
  const kepala = Buffer.alloc(13); kepala.writeUInt32BE(n, 0); kepala.writeUInt32BE(n, 4); kepala[8] = 1;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), potong('IHDR', kepala), potong('IDAT', zlib.deflateSync(Buffer.concat(baris))), potong('IEND', Buffer.alloc(0))]);
}

module.exports = { matriks, svg, png };
