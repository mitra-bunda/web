'use strict';
// Inti HTTP tanpa dependensi: router, cookie, body (urlencoded & multipart), berkas statis, header keamanan.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const MIME = { '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };

const HEADER_AMAN = {
  'Content-Security-Policy': "default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data: blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(self), geolocation=(), microphone=()',
};

function bacaCookie(req) {
  const h = {};
  for (const bag of String(req.headers.cookie || '').split(';')) {
    const i = bag.indexOf('='); if (i < 0) continue;
    h[bag.slice(0, i).trim()] = decodeURIComponent(bag.slice(i + 1).trim());
  }
  return h;
}

function bacaBody(req, batas = 6 * 1024 * 1024) {
  return new Promise((ok, gagal) => {
    const pot = []; let n = 0;
    req.on('data', c => { n += c.length; if (n > batas) { gagal(Object.assign(new Error('Berkas terlalu besar (maks. 5 MB).'), { status: 413 })); req.destroy(); } else pot.push(c); });
    req.on('end', () => ok(Buffer.concat(pot)));
    req.on('error', gagal);
  });
}

function taruh(o, k, v) {
  if (k.endsWith('[]')) { k = k.slice(0, -2); (o[k] ||= []).push(v); } else o[k] = v;
}
function uraiForm(teks) { const o = {}; for (const [k, v] of new URLSearchParams(teks)) taruh(o, k, v); return o; }

function uraiMultipart(buf, tipe) {
  const m = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(tipe); if (!m) return { kolom: {}, berkas: {} };
  const batas = Buffer.from('--' + (m[1] || m[2]));
  const kolom = {}, berkas = {};
  let i = buf.indexOf(batas);
  while (i >= 0) {
    const mulai = i + batas.length + 2;
    const akhir = buf.indexOf(batas, mulai); if (akhir < 0) break;
    const bagian = buf.subarray(mulai, akhir - 2);
    const pisah = bagian.indexOf('\r\n\r\n');
    if (pisah > 0) {
      const kepala = bagian.subarray(0, pisah).toString('utf8');
      const isi = bagian.subarray(pisah + 4);
      const nama = /name="([^"]*)"/i.exec(kepala)?.[1];
      const fn = /filename="([^"]*)"/i.exec(kepala)?.[1];
      if (nama != null) {
        if (fn != null) { if (isi.length) berkas[nama] = { nama: fn, data: isi }; }
        else taruh(kolom, nama, isi.toString('utf8'));
      }
    }
    i = akhir;
  }
  return { kolom, berkas };
}

function buatRouter() {
  const rute = [];
  const tambah = (metode) => (pola, ...h) => {
    const kunci = [];
    const re = new RegExp('^' + pola.replace(/:(\w+)/g, (_, k) => { kunci.push(k); return '([^/]+)'; }) + '/?$');
    rute.push({ metode, re, kunci, h: h[0] });
  };
  return {
    get: tambah('GET'), post: tambah('POST'),
    cari(metode, p) {
      for (const r of rute) {
        if (r.metode !== metode && !(metode === 'HEAD' && r.metode === 'GET')) continue;
        const m = r.re.exec(p); if (!m) continue;
        const param = {}; r.kunci.forEach((k, i) => (param[k] = decodeURIComponent(m[i + 1])));
        return { h: r.h, param };
      }
      return null;
    },
  };
}

function kirimStatis(res, akar, p) {
  const f = path.normalize(path.join(akar, p));
  if (!f.startsWith(akar + path.sep)) return false;
  let st; try { st = fs.statSync(f); } catch { return false; }
  if (!st.isFile()) return false;
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'public, max-age=3600', ...HEADER_AMAN });
  fs.createReadStream(f).pipe(res);
  return true;
}

// Versi aset: berubah setiap deploy sehingga CSS/JS lama di cache peramban tidak terpakai.
const VERSI_ASET = String(process.env.VERSI_ASET || process.env.RAILWAY_GIT_COMMIT_SHA || process.env.RAILWAY_DEPLOYMENT_ID || Date.now().toString(36)).slice(0, 12);
// Penanda versi lama di URL (mis. ?v=pesanan-1) diganti, agar setiap deploy selalu memaksa aset terbaru.
const berversi = (html) => html.replace(/(\/aset\/(?:css|js)\/[\w.-]+\.(?:css|js))(?:\?v=[\w.-]*)?(["'])/g, `$1?v=${VERSI_ASET}$2`);

function bantu(req, res) {
  res.html = (isi, status = 200) => { res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...HEADER_AMAN }); res.end(berversi(isi.replace(/[—]|&mdash;|&#(?:8212|x2014);/gi, '-'))); };
  res.alih = (ke, kuki) => { const h = { Location: ke, ...HEADER_AMAN }; if (kuki) h['Set-Cookie'] = kuki; res.writeHead(303, h); res.end(); };
  res.unduh = (isi, nama, tipe) => { res.writeHead(200, { 'Content-Type': tipe, 'Content-Disposition': `attachment; filename="${nama}"`, 'Cache-Control': 'no-store', ...HEADER_AMAN }); res.end(isi); };
  res.json = (o, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...HEADER_AMAN }); res.end(JSON.stringify(o)); };
}

const samaAman = (a, b) => { const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || '')); return x.length === y.length && crypto.timingSafeEqual(x, y); };

module.exports = { berversi, VERSI_ASET, bacaCookie, bacaBody, uraiMultipart, uraiForm, buatRouter, kirimStatis, bantu, samaAman, HEADER_AMAN };
