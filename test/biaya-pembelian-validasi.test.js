'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { alokasi, bilangan } = require('../src/biaya-pembelian');

test('alokasi menjaga jumlah rupiah dengan pembulatan sisa terbesar', () => {
  assert.deepEqual(alokasi(10, [1, 1, 1]), [4, 3, 3]);
  assert.deepEqual(alokasi(0, [0, 0]), [0, 0]);
  assert.equal(alokasi(999, [1, 2, 3]).reduce((a, b) => a + b, 0), 999);
});

test('alokasi menolak angka negatif, pecahan, tidak aman, dan bobot kosong', () => {
  for (const [total, bobot] of [
    [-1, [1]], [1.5, [1]], [Number.MAX_SAFE_INTEGER + 1, [1]],
    [1, [-1, 2]], [1, [0.5, 1]], [1, [NaN]], [1, []],
  ]) assert.throws(() => alokasi(total, bobot), /Alokasi biaya/);
  assert.throws(() => alokasi(1, [0, 0]), /nilai pembelian positif/);
});

test('alokasi mempertahankan presisi untuk bobot besar dan urutan seri', () => {
  const besar = Number.MAX_SAFE_INTEGER;
  assert.deepEqual(alokasi(3, [besar, besar]), [2, 1]);
  assert.deepEqual(alokasi(1, [1, 1, 1]), [1, 0, 0]);
  assert.deepEqual(alokasi(7, [0, 3, 4]), [0, 3, 4]);
});

test('alokasi menolak bobot non-array dan nilai tidak terbatas', () => {
  assert.throws(() => alokasi(1, null), /Alokasi biaya/);
  assert.throws(() => alokasi(Infinity, [1]), /Alokasi biaya/);
  assert.throws(() => alokasi(1, [Infinity]), /Alokasi biaya/);
});

test('pembayaran dan biaya hanya menerima rupiah bulat yang sah', () => {
  assert.equal(bilangan('1.250.000', 'Jumlah'), 1250000);
  assert.equal(bilangan('1250000', 'Jumlah'), 1250000);
  for (const nilai of ['-1000', '1,5', 'Rp1000', '1e3', '12.34', '1 000']) {
    assert.throws(() => bilangan(nilai, 'Jumlah'), /rupiah bulat/);
  }
});
