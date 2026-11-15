'use strict';
// Pembaca barcode sendiri (public/js/barcode.js) untuk peramban tanpa BarcodeDetector, misalnya iPhone.
const { test } = require('node:test');
const assert = require('node:assert');
const { bacaGaris, bacaGambar, checksum, samaKode } = require('../public/js/barcode.js');

const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
const R = L.map(p => p.replace(/./g, c => (c === '0' ? '1' : '0')));
// Tabel paritas angka pertama EAN-13 (GS1). Awalan 8 (barcode Indonesia 899) = LGLGGL.
const PAR = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLG', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
const lengkapi = (k) => { let s = 0; for (let i = 0; i < k.length; i++) s += Number(k[i]) * ((k.length - i) % 2 ? 3 : 1); return k + ((10 - (s % 10)) % 10); };
function modul13(kode) {
  const p = PAR[Number(kode[0])];
  let m = '101';
  for (let i = 1; i <= 6; i++) m += (p[i - 1] === 'L' ? L : G)[Number(kode[i])];
  m += '01010';
  for (let i = 7; i <= 12; i++) m += R[Number(kode[i])];
  return m + '101';
}
function modul8(kode) {
  let m = '101';
  for (let i = 0; i < 4; i++) m += L[Number(kode[i])];
  m += '01010';
  for (let i = 4; i < 8; i++) m += R[Number(kode[i])];
  return m + '101';
}
// Garis kecerahan: zona tenang, modul selebar `lebar` piksel (boleh pecahan), buram, derau, dan kontras rendah.
function garis(modul, { lebar = 3, tepi = 40, derau = 20, buram = 1, gelap = 40, terang = 220, acak = 1 } = {}) {
  let s = acak;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const n = Math.ceil(modul.length * lebar + tepi * 2);
  const a = new Float64Array(n).fill(terang);
  for (let x = 0; x < n; x++) {
    const i = Math.floor((x - tepi) / lebar);
    if (i >= 0 && i < modul.length && modul[i] === '1') a[x] = gelap;
  }
  const b = new Uint8ClampedArray(n);
  for (let x = 0; x < n; x++) {
    let t = 0, c = 0;
    for (let d = -buram; d <= buram; d++) if (a[x + d] !== undefined) { t += a[x + d]; c++; }
    b[x] = t / c + (rnd() - 0.5) * derau;
  }
  return b;
}

test('checksum EAN', () => {
  assert.ok(checksum('8992772311076'));
  assert.ok(!checksum('8992772311077'));
});

test('EAN-13 terbaca pada berbagai ukuran, derau, dan arah', () => {
  const kode = ['8992772311076', '8999999000615', lengkapi('089686010947'), lengkapi('899100000001'), lengkapi('012345678901')];
  for (const k of kode) {
    assert.ok(checksum(k), k);
    for (const lebar of [2, 2.4, 2.7, 3.4, 5]) {
      for (const acak of [1, 7]) {
        const g = garis(modul13(k), { lebar, acak });
        assert.strictEqual(bacaGaris(g), k, `${k} lebar ${lebar}`);
        assert.strictEqual(bacaGaris(g.slice().reverse()), k, `${k} terbalik lebar ${lebar}`);
      }
    }
  }
});

test('pencahayaan tidak merata (bayangan dari satu sisi) tetap terbaca', () => {
  const k = '8992772311076', g = garis(modul13(k), { lebar: 3 });
  const miring = g.map((v, x) => v * (0.35 + 0.65 * x / g.length));
  assert.strictEqual(bacaGaris(Uint8ClampedArray.from(miring)), k);
});

test('EAN-8 terbaca dan kode salah ditolak', () => {
  const k = lengkapi('9638507');
  assert.strictEqual(bacaGaris(garis(modul8(k), { lebar: 3 })), k);
  // satu angka diubah: checksum gagal sehingga tidak ada hasil palsu
  const salah = modul13('8992772311076').replace(/^(.{10})(.{7})/, (m, a) => a + L[9]);
  assert.strictEqual(bacaGaris(garis(salah, { lebar: 3 })), null);
  assert.strictEqual(bacaGaris(new Uint8ClampedArray(600).fill(200)), null);
});

test('gambar RGBA: barcode di tengah bingkai, termasuk diputar 90 derajat', () => {
  const k = '8992772311076', g = garis(modul13(k), { lebar: 3 });
  const W = g.length, H = 120, d = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; d[i] = d[i + 1] = d[i + 2] = g[x]; d[i + 3] = 255; }
  assert.strictEqual(bacaGambar(d, W, H), k);
  const t = new Uint8ClampedArray(W * H * 4); // putar: lebar H, tinggi W
  for (let y = 0; y < W; y++) for (let x = 0; x < H; x++) { const i = (y * H + x) * 4; t[i] = t[i + 1] = t[i + 2] = g[y]; t[i + 3] = 255; }
  assert.strictEqual(bacaGambar(t, H, W), k);
});

test('kode produk UPC-A 12 digit cocok dengan EAN-13 berawalan 0', () => {
  assert.ok(samaKode('012345678905', '0012345678905'));
  assert.ok(samaKode('8992772311076', '8992772311076'));
  assert.ok(!samaKode('', '8992772311076'));
  assert.ok(!samaKode('8992772311075', '8992772311076'));
});

test('foto kemasan obat asli dari iPhone terbaca benar (regresi tabel paritas awalan 8)', () => {
  const data = require('./data/barcode-foto-kemasan.json');
  for (const g of data.baris) assert.strictEqual(bacaGaris(Uint8ClampedArray.from(g)), data.kode);
});

test('barcode berawalan 8 dan 9 (Indonesia, buku) terbaca dengan paritas yang benar', () => {
  for (const k of ['8997220249055', '8992772311076', lengkapi('978020137962'), lengkapi('750103131130')]) {
    assert.strictEqual(bacaGaris(garis(modul13(k), { lebar: 3 })), k, k);
  }
});
