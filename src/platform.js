'use strict';
// Penanda platform. Di Cloudflare, src/cloudflare/mulai.js mengisi globalThis.__MB_CF__ dengan
// { db, storage } sebelum modul aplikasi dimuat. Di Node (Railway, lokal, uji) nilainya kosong.
const cf = () => globalThis.__MB_CF__ || null;
module.exports = { cf, get cloudflare() { return !!cf(); } };
