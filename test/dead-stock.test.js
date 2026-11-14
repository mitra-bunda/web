'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { siap, tutup, minta, masuk } = require('./bantu');
before(siap); after(tutup);
const { db } = require('../src/db');

test('dead stock memuat produk berstok yang tidak terjual dalam periode, tanpa produk baru atau yang laku', async () => {
  const { kuki } = await masuk();
  const buat = (nama, dibuat) => { const id = Number(db.prepare("INSERT INTO produk (nama, dibuat) VALUES (?, ?)").run(nama, dibuat).lastInsertRowid);
    const b = Number(db.prepare("INSERT INTO batch (produk_id, kedaluwarsa, jumlah, harga_beli) VALUES (?, '2030-01-01', 5, 2000)").run(id).lastInsertRowid); return [id, b]; };
  buat('Mati Lama Uji', '2025-01-01 00:00:00');
  buat('Baru Masuk Uji', datetimeNow());
  const [laku, bl] = buat('Laku Uji', '2025-01-01 00:00:00');
  const pj = Number(db.prepare("INSERT INTO penjualan (nomor, tanggal, waktu, subtotal, total, cara, dibayar) VALUES ('DS-1', date('now'), '10:00', 1, 1, 'tunai', 1)").run().lastInsertRowid);
  db.prepare('INSERT INTO penjualan_baris (penjualan_id, produk_id, batch_id, jumlah, harga, hpp_satuan) VALUES (?, ?, ?, 1, 1, 1)').run(pj, laku, bl);
  const h = await (await minta('/admin/produk/dead-stock?hari=60', { headers: { cookie: kuki } })).text();
  assert.match(h, /Mati Lama Uji/); assert.doesNotMatch(h, /Baru Masuk Uji|Laku Uji/); assert.match(h, /Rp10\.000/);
  const c = await minta('/admin/produk/dead-stock.csv?hari=90', { headers: { cookie: kuki } });
  const byte = Buffer.from(await c.arrayBuffer()); assert.deepStrictEqual([...byte.subarray(0, 3)], [0xef, 0xbb, 0xbf]); assert.match(byte.toString(), /Produk;Kategori/);
  assert.strictEqual((await minta('/admin/produk/dead-stock')).status, 303); // wajib login
});
function datetimeNow() { return new Date().toISOString().slice(0, 19).replace('T', ' '); }
