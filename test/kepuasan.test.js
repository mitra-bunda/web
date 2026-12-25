'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { siap, tutup, minta, masuk } = require('./bantu');
before(siap); after(tutup);
const { db } = require('../src/db');
const qr = require('../src/qr');

async function isi(nomor, ubah = {}, nilai = 3) {
  const g = await minta('/feedback'); const kuki = g.headers.get('set-cookie').split(';')[0];
  const _csrf = /name="_csrf" value="([^"]+)"/.exec(await g.text())[1];
  const kolom = { _csrf, nama: 'Siti Contoh', whatsapp: nomor, setuju: 'ya', ...ubah };
  for (let i = 1; i <= 8; i++) kolom['a' + i] ??= String(nilai);
  const kirim = () => minta('/feedback', { method: 'POST', body: new URLSearchParams(kolom), headers: { cookie: kuki } });
  return { r: await kirim(), kirim };
}
const jumlah = () => db.prepare('SELECT COUNT(*) n FROM kepuasan').get().n;

test('formulir publik: validasi, simpan sekali, dan satu penilaian per nomor dalam 7 hari', async () => {
  assert.strictEqual((await isi('12345')).r.status, 422);
  assert.strictEqual((await isi('081200000001', { a4: '9' })).r.status, 422);
  assert.strictEqual((await isi('081200000001', { setuju: '' })).r.status, 422);
  assert.strictEqual((await isi('081200000001', { nama: '' })).r.status, 422);
  assert.strictEqual((await isi('081200000001', { _csrf: 'palsu' })).r.status, 403);
  assert.strictEqual(jumlah(), 0);
  const a = await isi('0812-0000-0001', { saran: '<b>Ramah</b> sekali', izin: 'ya' });
  assert.strictEqual(a.r.status, 303);
  assert.strictEqual((await a.kirim()).status, 303, 'kirim dua kali tidak menggandakan');
  assert.strictEqual(jumlah(), 1);
  assert.strictEqual((await isi('+62 812 0000 0001')).r.status, 409);
  db.prepare("UPDATE kepuasan SET waktu = datetime('now', '-8 days')").run();
  assert.strictEqual((await isi('081200000001')).r.status, 303);
  assert.strictEqual(jumlah(), 2);
});

test('Beranda: angka muncul setelah 5 penilaian, saran perlu izin dan persetujuan admin, nomor tidak bocor', async () => {
  assert.doesNotMatch(await (await minta('/')).text(), /class="kp-skor"/);
  for (const n of [2, 3]) assert.strictEqual((await isi('08120000000' + n)).r.status, 303);
  assert.strictEqual((await isi('081200000004', { nama: 'Budi Rahasia', saran: 'Antrean lama' }, 1)).r.status, 303);
  let h = await (await minta('/')).text();
  assert.match(h, /class="kp-skor"><b>80%/); assert.match(h, /2,60 dari 3/); assert.doesNotMatch(h, /&lt;b&gt;Ramah/);
  const { kuki, csrf } = await masuk(); const headers = { cookie: kuki };
  const kirim = (id, aksi, o = {}) => minta(`/admin/kepuasan/${id}/${aksi}`, { method: 'POST', headers, body: new URLSearchParams({ _csrf: csrf, ...o }) });
  const id = (saran) => db.prepare('SELECT id FROM kepuasan WHERE saran LIKE ?').get(saran).id;
  await kirim(id('%Ramah%'), 'tampil', { tampil: '1' });
  await kirim(id('Antrean%'), 'tampil', { tampil: '1' });
  h = await (await minta('/')).text();
  assert.match(h, /&lt;b&gt;Ramah/); assert.match(h, /Siti C\./);
  assert.doesNotMatch(h, /Antrean lama|Siti Contoh|628120000/);
});

test('admin: wajib masuk, Dashboard, filter, ekspor, QR Code, dan hapus', async () => {
  for (const p of ['', '/laporan', '/ekspor.csv', '/qr.png', '/bingkai', '/bingkai/a6.pdf']) assert.strictEqual((await minta('/admin/kepuasan' + p)).status, 303);
  const { kuki, csrf } = await masuk(); const headers = { cookie: kuki };
  const buka = async (p) => (await minta(p, { headers })).text();
  assert.match(await buka('/admin'), /id="kepuasan-customer"[\s\S]*Budi Rahasia/);
  let h = await buka('/admin/kepuasan?nilai=1');
  assert.match(h, /Budi Rahasia/); assert.doesNotMatch(h, /<b>Siti Contoh/);
  assert.match(h, /\/feedback"/); assert.match(h, /class="kpa-qr"/);
  assert.match(await buka('/admin/kepuasan?q=0812-0000-0002'), /dari 1 penilaian/);
  assert.match(await buka('/admin/kepuasan?q=%25'), /Penilaian Tidak Ditemukan/);
  assert.match(await buka('/admin/kepuasan?sampai=2020-01-01'), /Penilaian Tidak Ditemukan/);
  assert.match(await buka('/admin/kepuasan/ekspor.csv?nilai=1'), /Budi Rahasia/);
  assert.match(h, /id="judul-ringkasan"/);
  const lap = await buka('/admin/kepuasan/laporan');
  assert.match(lap, /Laporan Kepuasan Customer[\s\S]*Jumlah Penilaian<\/th><td>5<[\s\S]*2,60 dari 3 <span[^>]*>Sangat Puas</);
  assert.match(lap, /Sangat Puas<\/span><\/td><td class=\"kpr-n\">4<\/td><td class=\"kpr-n\">80%<[\s\S]*Tidak Puas<\/span><\/td><td class=\"kpr-n\">1<\/td><td class=\"kpr-n\">20%</);
  assert.match(lap, /<td>Budi R\.<\/td><td>Tidak Puas<\/td><td class=\"kpa-saran\">Antrean lama</); assert.doesNotMatch(lap, /628120|Budi Rahasia|Siti Contoh/);
  const hari = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
  const banding = await buka(`/admin/kepuasan/laporan?dari=${new Date(Date.parse(hari) - 6 * 864e5).toISOString().slice(0, 10)}&sampai=${hari}`);
  assert.match(banding, /Jumlah Penilaian<\/th><td>4</); assert.match(banding, /Dibanding 7 Hari Sebelumnya<\/th><td>Turun 0,50</);
  assert.match(await buka('/admin/kepuasan/laporan?sampai=2020-01-01'), /Tidak ada penilaian yang sesuai/);
  const png = Buffer.from(await (await minta('/admin/kepuasan/qr.png', { headers })).arrayBuffer());
  assert.strictEqual(png.subarray(1, 4).toString(), 'PNG');
  const { id } = db.prepare("SELECT id FROM kepuasan WHERE nama = 'Budi Rahasia'").get(); const n = jumlah();
  assert.strictEqual((await minta(`/admin/kepuasan/${id}/hapus`, { method: 'POST', headers, body: new URLSearchParams({}) })).status, 403);
  assert.strictEqual(jumlah(), n);
  const r = await minta(`/admin/kepuasan/${id}/hapus`, { method: 'POST', headers, body: new URLSearchParams({ _csrf: csrf, saringan: 'nilai=1' }) });
  assert.strictEqual(r.headers.get('location'), '/admin/kepuasan?nilai=1&pesan=hapus');
  assert.strictEqual(jumlah(), n - 1);
  assert.doesNotMatch(db.prepare("SELECT rincian FROM log_aktivitas WHERE aksi = 'kepuasan.hapus'").get().rincian, /Budi|628/);
});

test('alamat lama /puas dialihkan ke /feedback', async () => {
  const r = await minta('/puas');
  assert.strictEqual(r.status, 303); assert.strictEqual(r.headers.get('location'), '/feedback');
});

test('admin yang sedang masuk tetap dapat membuka dan mengirim formulir publik', async () => {
  const { kuki } = await masuk();
  const g = await minta('/feedback', { headers: { cookie: kuki } }); const k = g.headers.get('set-cookie').split(';')[0];
  const b = new URLSearchParams({ _csrf: /name="_csrf" value="([^"]+)"/.exec(await g.text())[1], nama: 'Dewi', whatsapp: '081200000009', setuju: 'ya' });
  for (let i = 1; i <= 8; i++) b.set('a' + i, '2');
  assert.strictEqual((await minta('/feedback', { method: 'POST', body: b, headers: { cookie: `${kuki}; ${k}` } })).status, 303);
});

test('QR Code: ukuran sesuai versi dan tautan terlalu panjang ditolak', () => {
  assert.strictEqual(qr.matriks('a').length, 21);
  assert.strictEqual(qr.matriks('https://apotekmitrabunda.up.railway.app/feedback').length, 33);
  assert.throws(() => qr.matriks('x'.repeat(107)), /terlalu panjang/);
});

test('QR Code permanen: alamat selalu /feedback, bingkai dan PDF siap unduh', async () => {
  const { tautan } = require('../src/rute/kepuasan');
  process.env.SITUS_URL = 'https://apotekmitrabunda.up.railway.app/';
  try {
    const url = tautan({ headers: { host: 'lain.contoh' } });
    assert.strictEqual(url, 'https://apotekmitrabunda.up.railway.app/feedback');
    assert.ok(qr.png(url).equals(qr.png(url)));
    const { kuki } = await masuk(); const headers = { cookie: kuki };
    for (const u of ['a6', 'a4-isi-4', 'a5', 'a4']) {
      const h = await (await minta(`/admin/kepuasan/bingkai?ukuran=${u}`, { headers })).text();
      assert.strictEqual((h.match(/class="bq"/g) || []).length, u === 'a4-isi-4' ? 4 : 1);
      assert.ok(h.includes(`href="/admin/kepuasan/bingkai/${u}.pdf"`));
      assert.match(h, /class="bq__url">bit\.ly\/apotekmb-feedback</);
      const p = await minta(`/admin/kepuasan/bingkai/${u}.pdf`, { headers });
      assert.strictEqual(p.headers.get('content-type'), 'application/pdf');
      assert.strictEqual(Buffer.from(await p.arrayBuffer()).subarray(0, 5).toString(), '%PDF-');
    }
    assert.match(await (await minta('/admin/kepuasan', { headers })).text(), /data-salin="https:\/\/bit\.ly\/apotekmb-feedback"/);
    assert.strictEqual((await minta('/admin/kepuasan/bingkai/..%2F..%2Fpackage.json', { headers })).status, 303);
    process.env.SITUS_URL = 'https://lain.contoh';
    assert.doesNotMatch(await (await minta('/admin/kepuasan/bingkai', { headers })).text(), /Unduh PDF/);
  } finally { delete process.env.SITUS_URL; }
});
