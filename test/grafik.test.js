'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { grafikGaris, ringkas, rapi, jalurHalus } = require('../src/views/grafik');

test('label rupiah ringkas dan batas sumbu yang rapi', () => {
  assert.equal(ringkas(0), '0');
  assert.equal(ringkas(950), '950');
  assert.equal(ringkas(25000), '25 rb');
  assert.equal(ringkas(1250000), '1,3 jt');
  assert.equal(ringkas(-12000), '-12 rb');
  assert.equal(rapi(0), 0);
  assert.equal(rapi(12345), 20000);
  assert.equal(rapi(240000), 250000);
  assert.equal(rapi(500), 500);
});

test('kurva monoton tidak melampaui titik data', () => {
  const t = [[0, 100], [10, 100], [20, 0], [30, 100]];
  const angka = jalurHalus(t).match(/-?\d+(\.\d+)?/g).map(Number);
  const ys = angka.filter((_, i) => i % 2 === 1);
  assert.ok(Math.min(...ys) >= 0 && Math.max(...ys) <= 100, 'titik kendali tetap di antara nilai minimum dan maksimum');
});

test('grafik memuat sumbu, angka tiap titik, rata-rata, dan animasi tanpa inline style', () => {
  const svg = grafikGaris([0, 0, 0, 0, 0, 40000, 0].map((nilai, i) => ({ label: 'H' + i, nilai })), { id: 'uji' });
  assert.match(svg, /class="gr-garis"/);
  assert.match(svg, /<animateMotion/);
  assert.equal((svg.match(/class="gr-titik t\d"/g) || []).length, 7);
  assert.match(svg, />40 rb</);
  assert.match(svg, /Rata-rata 5,7 rb per hari/);
  assert.match(svg, />H6</);
  assert.doesNotMatch(svg, /\sstyle=|<script|NaN|Infinity/);
  const kosong = grafikGaris([0, 0, 0].map((nilai, i) => ({ label: 'H' + i, nilai })), { id: 'k' });
  assert.doesNotMatch(kosong, /NaN|Rata-rata/);
});
