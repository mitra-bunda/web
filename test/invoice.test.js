'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { siap, tutup, minta, masuk } = require('./bantu');
before(siap); after(tutup);
const { db } = require('../src/db');

const saldo = (a) => db.prepare('SELECT COALESCE(SUM(debit)-SUM(kredit),0) n FROM jurnal_baris WHERE akun_kode = ?').get(a).n;
const kirim = (url, kuki, data) => minta(url, { method: 'POST', body: new URLSearchParams(data), headers: { cookie: kuki } });

test('invoice manual: terbit mencatat piutang, pelunasan bertahap, batal hanya bila belum dibayar', async () => {
  const { kuki, csrf } = await masuk();
  const b = new URLSearchParams({ _csrf: csrf, pihak: 'Klinik Fiktif Sehat', tanggal: '2026-11-01' });
  for (const [t, j, h] of [['Jasa cek tensi', '10', '15.000'], ['', '', ''], ['Konsultasi', '2', '25000']]) { b.append('keterangan[]', t); b.append('jumlah[]', j); b.append('harga[]', h); }
  const r = await minta('/admin/invoice', { method: 'POST', body: b, headers: { cookie: kuki } });
  assert.strictEqual(r.status, 303, await r.text());
  const v = db.prepare('SELECT * FROM invoice_manual ORDER BY id DESC').get();
  assert.strictEqual(v.total, 200000); assert.match(v.nomor, /^INV-M\/202611\/\d{3}$/);
  assert.strictEqual(saldo('1-103'), 200000); assert.strictEqual(saldo('4-109'), -200000);

  const tanpaPihak = await minta('/admin/invoice', { method: 'POST', body: new URLSearchParams({ _csrf: csrf, pihak: 'A', tanggal: '2026-11-01', 'keterangan[]': 'x', 'jumlah[]': '1', 'harga[]': '1' }), headers: { cookie: kuki } });
  assert.strictEqual(tanpaPihak.status, 422);

  await kirim(`/admin/invoice/${v.id}/bayar`, kuki, { _csrf: csrf, tanggal: '2026-11-05', jumlah: '300000', cara: 'tunai' });
  assert.strictEqual(db.prepare('SELECT terbayar FROM invoice_manual WHERE id = ?').get(v.id).terbayar, 0); // lebih dari sisa ditolak
  await kirim(`/admin/invoice/${v.id}/bayar`, kuki, { _csrf: csrf, tanggal: '2026-11-05', jumlah: '50000', cara: 'transfer' });
  assert.strictEqual(saldo('1-103'), 150000); assert.strictEqual(saldo('1-102'), 50000);
  await kirim(`/admin/invoice/${v.id}/batal`, kuki, { _csrf: csrf, alasan: 'uji' });
  assert.strictEqual(db.prepare('SELECT batal FROM invoice_manual WHERE id = ?').get(v.id).batal, 0);

  const c = await (await minta(`/admin/invoice/${v.id}/cetak`, { headers: { cookie: kuki } })).text();
  assert.match(c, /INVOICE/); assert.match(c, /Klinik Fiktif Sehat/); assert.match(c, /tidak memungut PPN/); assert.doesNotMatch(c, /—/);
  const r2 = db.prepare('SELECT SUM(debit) d, SUM(kredit) k FROM jurnal_baris').get(); assert.strictEqual(r2.d, r2.k);
});
