'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { siap, tutup, minta, masuk } = require('./bantu');
before(siap); after(tutup);
const { db } = require('../src/db');

test('Dashboard menampilkan Perlu Tindakan: utang lewat jatuh tempo, tagihan, dan obat kedaluwarsa', async () => {
  const { kuki } = await masuk();
  let h = await (await minta('/admin', { headers: { cookie: kuki } })).text();
  assert.match(h, /Perlu Tindakan/);
  const s = Number(db.prepare("INSERT INTO pemasok (nama) VALUES ('PBF Fiktif Jaya')").run().lastInsertRowid);
  db.prepare("INSERT INTO pembelian (pemasok_id, no_faktur, tanggal, total, terbayar, cara_bayar, jatuh_tempo) VALUES (?, 'F-TEMPO-1', '2026-10-01', 500000, 100000, 'utang', '2026-10-31')").run(s);
  db.prepare("INSERT INTO invoice_manual (nomor, tanggal, jatuh_tempo, pihak, total) VALUES ('INV-M/TEST/1', '2026-10-01', '2026-10-15', 'Klinik Fiktif', 75000)").run();
  const p = Number(db.prepare("INSERT INTO produk (nama) VALUES ('ED Dasbor Uji')").run().lastInsertRowid);
  db.prepare("INSERT INTO batch (produk_id, kedaluwarsa, jumlah, harga_beli) VALUES (?, '2020-01-01', 2, 1000)").run(p);
  const t = Number(db.prepare("INSERT INTO produk (nama, stok_minimum) VALUES ('Tipis Dasbor Uji', 10)").run().lastInsertRowid);
  db.prepare("INSERT INTO batch (produk_id, kedaluwarsa, jumlah, harga_beli) VALUES (?, '2099-01-01', 3, 1000)").run(t);
  h = await (await minta('/admin', { headers: { cookie: kuki } })).text();
  assert.match(h, /Utang PBF Fiktif Jaya/); assert.match(h, /lewat jatuh tempo/); assert.match(h, /Rp400\.000/);
  assert.match(h, /Tagihan Klinik Fiktif/); assert.match(h, /Obat Kedaluwarsa/); assert.match(h, /Stok Tipis Dasbor Uji/); assert.match(h, /Sisa 3 pcs, minimum 10/);
});
