'use strict';
// Menyalin public/ ke .cf-aset/aset/ untuk Workers Static Assets (URL /aset/... dilayani langsung oleh
// Cloudflare), ditambah header keamanan dan cache yang sama dengan server Node (src/http.js).
const fs = require('node:fs');
const path = require('node:path');
const akar = path.join(__dirname, '..');
const tujuan = path.join(akar, '.cf-aset');
fs.rmSync(tujuan, { recursive: true, force: true });
fs.cpSync(path.join(akar, 'public'), path.join(tujuan, 'aset'), { recursive: true });
const csp = "default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data: blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";
fs.writeFileSync(path.join(tujuan, '_headers'), `/aset/*
  Cache-Control: public, max-age=3600
  Content-Security-Policy: ${csp}
  X-Content-Type-Options: nosniff
  Referrer-Policy: same-origin
  X-Frame-Options: DENY
`);
const n = fs.readdirSync(path.join(tujuan, 'aset'), { recursive: true }).length;
console.log(`Aset Cloudflare siap: ${n} berkas di .cf-aset/aset`);
