'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { siap, tutup, minta, form, masuk } = require('./bantu');
before(siap); after(tutup);
const { db } = require('../src/db');

const saldo = (akun) => db.prepare('SELECT COALESCE(SUM(debit)-SUM(kredit),0) n FROM jurnal_baris WHERE akun_kode = ?').get(akun).n;

test('terima titipan, jual, setor, retur, dokumen', async () => {
  const { kuki, csrf } = await masuk();
  const pid = Number(db.prepare("INSERT INTO produk (nama, harga_beli, harga_jual, konsinyasi) VALUES ('Madu Herbal', 0, 30000, 1)").run().lastInsertRowid);
  const b = new URLSearchParams({ _csrf: csrf, pemasok_baru: 'CV Herbal Sari', jadwal: '14', tanggal: '2026-11-10' });
  b.append('produk_id[]', String(pid)); b.append('jumlah[]', '10'); b.append('harga[]', '22.000'); b.append('kedaluwarsa[]', '2028-01-01');
  const r = await minta('/admin/konsinyasi/terima', { method: 'POST', body: b, headers: { cookie: kuki } });
  assert.strictEqual(r.status, 303, await r.text());
  const persediaan = saldo('1-104');
  assert.match(await (await minta(r.headers.get('location'), { headers: { cookie: kuki } })).text(), /TANDA TERIMA BARANG TITIPAN/);
  const agen = db.prepare("SELECT id FROM agen WHERE nama = 'CV Herbal Sari'").get().id;
  // jual 3 lewat kasir
  const j = new URLSearchParams({ _csrf: csrf, cara: 'qris', diskon: '0', pelanggan: 'Customer Konsinyasi Uji' }); j.append('produk_id[]', String(pid)); j.append('jumlah[]', '3');
  assert.strictEqual((await minta('/admin/penjualan', { method: 'POST', body: j, headers: { cookie: kuki } })).status, 303);
  assert.strictEqual(saldo('1-104'), persediaan);
  const { ringkasAgen } = require('../src/rute/konsinyasi');
  assert.strictEqual(ringkasAgen(agen).sisa, 66000);
  const jurnal = db.prepare('SELECT SUM(debit) debit, SUM(kredit) kredit FROM jurnal_baris').get();
  assert.strictEqual(jurnal.debit, jurnal.kredit);
  // setor lebih dari kewajiban ditolak; setor pas diterima
  await minta(`/admin/konsinyasi/agen/${agen}/setor`, { method: 'POST', body: form({ _csrf: csrf, jumlah: '70000', tanggal: '2026-11-14', cara: 'tunai' }), headers: { cookie: kuki } });
  assert.strictEqual(ringkasAgen(agen).sisa, 66000);
  const s = await minta(`/admin/konsinyasi/agen/${agen}/setor`, { method: 'POST', body: form({ _csrf: csrf, jumlah: '66000', tanggal: '2026-11-14', cara: 'transfer' }), headers: { cookie: kuki } });
  assert.match(await (await minta(s.headers.get('location'), { headers: { cookie: kuki } })).text(), /BUKTI SETORAN/);
  assert.strictEqual(ringkasAgen(agen).sisa, 0); assert.strictEqual(saldo('2-102'), 0);
  // retur 2
  const bid = db.prepare('SELECT id FROM batch WHERE produk_id = ?').get(pid).id;
  await minta(`/admin/konsinyasi/agen/${agen}/retur`, { method: 'POST', body: form({ _csrf: csrf, batch_id: String(bid), jumlah: '2' }), headers: { cookie: kuki } });
  assert.strictEqual(db.prepare('SELECT jumlah FROM batch WHERE id = ?').get(bid).jumlah, 5);
  assert.strictEqual((await minta(`/admin/konsinyasi/agen/${agen}/laporan`, { headers: { cookie: kuki } })).status, 200);
});

test('invoice dan kuitansi wajib lawan transaksi; pelanggan tetap bisa dipilih', async () => {
  const { kuki, csrf } = await masuk();
  await minta('/admin/kontak', { method: 'POST', body: form({ _csrf: csrf, tab: 'pelanggan', nama: 'Klinik Sehat Bersama', jenis: 'perusahaan', alamat: 'Jl. Kenanga 5' }), headers: { cookie: kuki } });
  const c = db.prepare("SELECT id FROM pelanggan WHERE nama = 'Klinik Sehat Bersama'").get().id;
  const p = db.prepare('SELECT id FROM penjualan ORDER BY id DESC').get().id;
  // Simulasi transaksi lama tanpa Customer untuk memastikan formulir dokumen tetap kompatibel.
  db.prepare('UPDATE penjualan SET pelanggan = NULL WHERE id = ?').run(p);
  const t = await (await minta(`/admin/penjualan/${p}/invoice`, { headers: { cookie: kuki } })).text();
  assert.match(t, /Nama Lawan Transaksi/); assert.doesNotMatch(t, />INVOICE</);
  const ok = await minta(`/admin/penjualan/${p}/pihak`, { method: 'POST', body: form({ _csrf: csrf, jenis: 'kuitansi', pelanggan_id: String(c) }), headers: { cookie: kuki } });
  assert.strictEqual(ok.headers.get('location'), `/admin/penjualan/${p}/kuitansi`);
  const k = await (await minta(`/admin/penjualan/${p}/kuitansi`, { headers: { cookie: kuki } })).text();
  assert.match(k, /Klinik Sehat Bersama/); assert.match(k, /Jl\. Kenanga 5/);
});
