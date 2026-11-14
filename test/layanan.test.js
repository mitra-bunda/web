'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { siap, tutup, minta, masuk } = require('./bantu');
before(siap); after(tutup);
const { db } = require('../src/db');

test('harga layanan diatur admin dan tampil di situs publik; sembunyikan berlaku; harga tidak valid ditolak', async () => {
  const { kuki, csrf } = await masuk();
  assert.strictEqual((await minta('/admin/layanan')).status, 303);
  const semua = db.prepare('SELECT * FROM layanan ORDER BY urutan, id').all();
  assert.ok(semua.length >= 6);
  const b = new URLSearchParams({ _csrf: csrf });
  semua.forEach((l, i) => { b.append('id[]', l.id); b.append('nama[]', l.nama); b.append('deskripsi[]', l.deskripsi); b.append('ikon[]', l.ikon);
    b.append('harga[]', i === 0 ? '25.000' : i === 1 ? '0' : ''); b.append('tampil[]', i === 2 ? '0' : '1'); });
  const r = await minta('/admin/layanan', { method: 'POST', body: b, headers: { cookie: kuki } });
  assert.strictEqual(r.status, 303);
  const h = await (await minta('/layanan')).text();
  assert.match(h, /Rp25\.000/); assert.match(h, /Gratis/); assert.doesNotMatch(h, new RegExp(semua[2].nama));
  const b2 = new URLSearchParams({ _csrf: csrf, 'id[]': String(semua[0].id), 'nama[]': semua[0].nama, 'harga[]': '1e99x', 'ikon[]': 'tensi', 'tampil[]': '1' });
  assert.strictEqual((await minta('/admin/layanan', { method: 'POST', body: b2, headers: { cookie: kuki } })).status, 422);
  const t = await minta('/admin/layanan/baru', { method: 'POST', body: new URLSearchParams({ _csrf: csrf, nama: 'Cek Saturasi Oksigen', harga: '10000', ikon: 'tensi' }), headers: { cookie: kuki } });
  assert.strictEqual(t.status, 303);
  assert.match(await (await minta('/layanan')).text(), /Cek Saturasi Oksigen/);
});

test('jasa layanan dijual lewat Kasir: pendapatan 4-104, tanpa stok, masuk nota dan peredaran bruto', async () => {
  const { kuki, csrf } = await masuk();
  const l = db.prepare("INSERT INTO layanan (nama, harga, ikon) VALUES ('Cek Uji Kasir', 20000, 'glukosa')").run().lastInsertRowid;
  const nol = db.prepare("INSERT INTO layanan (nama, harga, ikon) VALUES ('Tanpa Harga Uji', NULL, 'tensi')").run().lastInsertRowid;
  const awal = db.prepare("SELECT COALESCE(SUM(kredit - debit),0) n FROM jurnal_baris WHERE akun_kode = '4-104'").get().n;
  const b = new URLSearchParams({ _csrf: csrf, pelanggan: 'Customer Uji', cara: 'tunai', diskon: '0', dibayar: '50000', 'layanan_id[]': String(l), 'layanan_jumlah[]': '2' });
  const r = await minta('/admin/penjualan', { method: 'POST', body: b, headers: { cookie: kuki } });
  assert.strictEqual(r.status, 303, await r.text());
  const p = db.prepare('SELECT * FROM penjualan ORDER BY id DESC').get();
  assert.strictEqual(p.total, 40000); assert.strictEqual(p.hpp, 0);
  assert.strictEqual(db.prepare("SELECT COALESCE(SUM(kredit - debit),0) n FROM jurnal_baris WHERE akun_kode = '4-104'").get().n - awal, 40000);
  assert.match(await (await minta(`/admin/penjualan/${p.id}/nota`, { headers: { cookie: kuki } })).text(), /Cek Uji Kasir/);
  const tolak = await minta('/admin/penjualan', { method: 'POST', body: new URLSearchParams({ _csrf: csrf, pelanggan: 'Customer Uji', cara: 'tunai', dibayar: '1', 'layanan_id[]': String(nol), 'layanan_jumlah[]': '1' }), headers: { cookie: kuki } });
  assert.strictEqual(tolak.status, 422);
  const spt = await (await minta(`/admin/akuntansi/peredaran-bruto?tahun=${p.tanggal.slice(0, 4)}`, { headers: { cookie: kuki } })).text();
  assert.match(spt, /40\.000/);
  const t = db.prepare('SELECT SUM(debit) d, SUM(kredit) k FROM jurnal_baris').get(); assert.strictEqual(t.d, t.k);
});
