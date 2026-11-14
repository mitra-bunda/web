'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const baca = (path) => readFileSync(join(__dirname, '..', path), 'utf8');

test('AI-04: palet resmi biru dan pink tidak diganti', () => {
  const css = baca('desain/css/tokens.css');
  assert.match(css, /#0D6EFD/i);
  assert.match(css, /#FF5BA7/i);
});

test('AI-04: CSS situs memiliki penanganan preferensi gerak rendah', () => {
  const css = baca('public/css/situs.css');
  assert.match(css, /prefers-reduced-motion\s*:\s*reduce/);
  assert.match(css, /scroll-behavior\s*:\s*auto/);
  assert.match(css, /:focus-visible/);
});

test('AI-04: layout admin tetap memakai logo resmi, navigasi, dan dialog konfirmasi', () => {
  const html = baca('src/views/tata-letak.js');
  assert.match(html, /logo-dan-nama\.webp/);
  assert.match(html, /id="dialog-konfirmasi"/);
  assert.match(html, /aria-labelledby="judul-konfirmasi"/);
  assert.match(html, /id="buka-laci"/);
  assert.match(html, /id="ciutkan"/);
});

test('AI-04: JS admin tidak menghilangkan dialog konfirmasi dan navigasi keyboard', () => {
  const js = baca('public/js/admin.js');
  assert.match(js, /dialog-konfirmasi/);
  assert.match(js, /showModal/);
  assert.match(js, /Escape/);
  assert.match(js, /aria-expanded/);
});

test('dialog konfirmasi admin menahan pengiriman formulir sampai dikonfirmasi', () => {
  const js = baca('public/js/admin.js');
  const handler = js.slice(js.indexOf("document.addEventListener('submit'"), js.indexOf('showModal()', js.indexOf("document.addEventListener('submit'")));
  assert.ok(handler.length > 0, 'handler submit global tidak ditemukan');
  assert.match(handler, /if\(disetujui===f\)return;\s*e\.preventDefault\(\);/);
  assert.equal((js.match(/data-filter-target/g) || []).length, 2, 'handler filter lipat hanya boleh satu');
});

test('menu admin tidak memuat entri ganda', () => {
  const src = baca('src/views/tata-letak.js');
  const menu = src.slice(src.indexOf('const MENU = ['), src.indexOf('];', src.indexOf('const MENU = [')));
  const href = [...menu.matchAll(/\['(\/admin[^']*)'/g)].map(m => m[1]);
  assert.equal(new Set(href).size, href.length);
});

test('laci menu HP yang tertutup tidak dapat difokus keyboard', () => {
  const css = baca('public/css/admin.css');
  assert.match(css, /\.laci\{[^}]*visibility:hidden/);
  assert.match(css, /\.laci\.buka\{[^}]*visibility:visible/);
});
