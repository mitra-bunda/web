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
