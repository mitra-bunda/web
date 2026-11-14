'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { siap, tutup, minta, masuk, form } = require('./bantu');
const { db, transaksi, catatJurnal } = require('../src/db');
const { dipesan } = require('../src/rute/pesanan');
const { putus } = require('../src/rute/karantina');

before(siap);
after(tutup);

test('kasir tidak menjual stok yang dicadangkan pesanan Customer', async () => {
  const { kuki, csrf } = await masuk();
  const produkId = Number(db.prepare(
    "INSERT INTO produk (nama, harga_beli, harga_jual, golongan, konsinyasi) VALUES ('Uji Reservasi AI02', 1000, 1500, 'non_obat', 0)"
  ).run().lastInsertRowid);
  db.prepare("INSERT INTO batch (produk_id, kedaluwarsa, jumlah, harga_beli) VALUES (?, '2030-01-01', 3, 1000)").run(produkId);
  const memberId = Number(db.prepare(
    "INSERT INTO member (whatsapp, jenis_kelamin, hash, terdaftar) VALUES (?, 'perempuan', 'hash-uji', ?)"
  ).run('628' + Array.from(randomBytes(10), n => String(n % 10)).join(''), Date.now()).lastInsertRowid);
  db.prepare(`INSERT INTO pesanan_ambil (token, member_id, produk_id, jumlah, dibuat, status, batas_bayar, harga)
    VALUES (?, ?, ?, 2, ?, 'bayar', ?, 1500)`)
    .run(randomBytes(24).toString('hex'), memberId, produkId, Date.now(), Date.now() + 3600000);

  const sebelum = db.prepare('SELECT COUNT(*) n FROM penjualan').get().n;
  const body = new URLSearchParams({
    _csrf: csrf, cara: 'tunai', diskon: '0', pelanggan: 'Customer Uji', dibayar: '10000',
  });
  body.append('produk_id[]', String(produkId));
  body.append('jumlah[]', '2');
  const ditolak = await minta('/admin/penjualan', { method: 'POST', body, headers: { cookie: kuki } });
  assert.equal(ditolak.status, 422);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM penjualan').get().n, sebelum);
  assert.equal(db.prepare('SELECT jumlah FROM batch WHERE produk_id = ?').get(produkId).jumlah, 3);

  body.set('jumlah[]', '1');
  const diterima = await minta('/admin/penjualan', { method: 'POST', body, headers: { cookie: kuki } });
  assert.equal(diterima.status, 303, await diterima.text());
  assert.equal(db.prepare('SELECT jumlah FROM batch WHERE produk_id = ?').get(produkId).jumlah, 2);
  assert.equal(db.prepare("SELECT jumlah FROM pesanan_ambil WHERE produk_id = ? AND status = 'bayar'").get(produkId).jumlah, 2);
});


test('batch kedaluwarsa tidak dihitung sebagai stok jual dan tidak dikurangi', async () => {
  const { kuki, csrf } = await masuk();
  const produkId = Number(db.prepare(
    "INSERT INTO produk (nama, harga_beli, harga_jual, golongan, konsinyasi) VALUES ('Uji ED AI02', 1000, 1500, 'bebas', 0)"
  ).run().lastInsertRowid);
  db.prepare("INSERT INTO batch (produk_id, kedaluwarsa, jumlah, harga_beli) VALUES (?, '2020-01-01', 10, 1000)").run(produkId);
  const sebelum = db.prepare('SELECT COUNT(*) n FROM penjualan').get().n;
  const body = new URLSearchParams({
    _csrf: csrf, cara: 'tunai', diskon: '0', pelanggan: 'Customer Uji', dibayar: '10000',
  });
  body.append('produk_id[]', String(produkId));
  body.append('jumlah[]', '1');
  const hasil = await minta('/admin/penjualan', { method: 'POST', body, headers: { cookie: kuki } });
  assert.equal(hasil.status, 422);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM penjualan').get().n, sebelum);
  assert.equal(db.prepare('SELECT jumlah FROM batch WHERE produk_id = ?').get(produkId).jumlah, 10);
});

test('reservasi kedaluwarsa tidak mengunci stok, status periksa tetap mengunci', () => {
  const produkId = Number(db.prepare(
    "INSERT INTO produk (nama, harga_beli, harga_jual, golongan, konsinyasi) VALUES ('Uji Status Reservasi AI02', 1000, 1500, 'non_obat', 0)"
  ).run().lastInsertRowid);
  const memberId = Number(db.prepare(
    "INSERT INTO member (whatsapp, jenis_kelamin, hash, terdaftar) VALUES (?, 'perempuan', 'hash-uji', ?)"
  ).run('628' + Array.from(randomBytes(10), n => String(n % 10)).join(''), Date.now()).lastInsertRowid);
  const buat = db.prepare(`INSERT INTO pesanan_ambil
    (token, member_id, produk_id, jumlah, dibuat, status, batas_bayar, harga)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1500)`);
  buat.run(randomBytes(24).toString('hex'), memberId, produkId, 4, Date.now(), 'bayar', Date.now() - 1000);
  assert.equal(dipesan(produkId), 0);
  buat.run(randomBytes(24).toString('hex'), memberId, produkId, 2, Date.now(), 'periksa', Date.now() - 1000);
  assert.equal(dipesan(produkId), 2);
});

test('pembatalan kasir dua kali tidak menggandakan stok atau jurnal', async () => {
  const { kuki, csrf } = await masuk();
  const produkId = Number(db.prepare(
    "INSERT INTO produk (nama, harga_beli, harga_jual, golongan, konsinyasi) VALUES ('Uji Batal Ganda AI02', 1000, 1500, 'bebas', 0)"
  ).run().lastInsertRowid);
  db.prepare("INSERT INTO batch (produk_id, kedaluwarsa, jumlah, harga_beli) VALUES (?, '2030-01-01', 3, 1000)").run(produkId);
  const body = new URLSearchParams({
    _csrf: csrf, cara: 'tunai', diskon: '0', pelanggan: 'Customer Uji', dibayar: '10000',
  });
  body.append('produk_id[]', String(produkId));
  body.append('jumlah[]', '2');
  const hasil = await minta('/admin/penjualan', { method: 'POST', body, headers: { cookie: kuki } });
  assert.equal(hasil.status, 303, await hasil.text());
  const id = Number(hasil.headers.get('location').split('/').pop());
  assert.equal(db.prepare('SELECT jumlah FROM batch WHERE produk_id = ?').get(produkId).jumlah, 1);
  const batal = () => minta(`/admin/penjualan/${id}/batal`, {
    method: 'POST', body: form({ _csrf: csrf, alasan: 'Uji pembatalan ganda' }), headers: { cookie: kuki },
  });
  assert.equal((await batal()).status, 303);
  assert.equal(db.prepare('SELECT jumlah FROM batch WHERE produk_id = ?').get(produkId).jumlah, 1);
  const q = db.prepare("SELECT * FROM karantina_retur WHERE sumber = 'penjualan' AND sumber_id = ?").get(id);
  assert.equal(q.status, 'karantina');
  assert.equal(q.jumlah, 2);
  const jumlahJurnal = db.prepare("SELECT COUNT(*) n FROM jurnal WHERE sumber = 'batal_penjualan' AND sumber_id = ?").get(id).n;
  assert.equal((await batal()).status, 303);
  assert.equal(db.prepare('SELECT jumlah FROM batch WHERE produk_id = ?').get(produkId).jumlah, 1);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM jurnal WHERE sumber = 'batal_penjualan' AND sumber_id = ?").get(id).n, jumlahJurnal);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM karantina_retur WHERE sumber = 'penjualan' AND sumber_id = ?").get(id).n, 1);
  assert.throws(() => putus(q.id, 'lepas', 'Tidak ada pemeriksaan', { id: 1 }), /Status retur/);
  assert.equal(putus(q.id, 'layak', 'Kondisi dan kemasan diperiksa', { id: 1 }), 'layak');
  assert.equal(db.prepare('SELECT jumlah FROM batch WHERE produk_id = ?').get(produkId).jumlah, 1);
  assert.equal(putus(q.id, 'lepas', 'Disetujui untuk dijual kembali', { id: 1 }), 'dilepas');
  assert.equal(db.prepare('SELECT jumlah FROM batch WHERE produk_id = ?').get(produkId).jumlah, 3);
  assert.throws(() => putus(q.id, 'lepas', 'Ulangi pelepasan', { id: 1 }), /Status retur/);
  assert.equal(db.prepare('SELECT jumlah FROM batch WHERE produk_id = ?').get(produkId).jumlah, 3);
});

test('dua permintaan kasir bersamaan tidak menjual stok terakhir dua kali', async () => {
  const { kuki, csrf } = await masuk();
  const produkId = Number(db.prepare(
    "INSERT INTO produk (nama, harga_beli, harga_jual, golongan, konsinyasi) VALUES ('Uji Balapan Stok AI02', 1000, 1500, 'bebas', 0)"
  ).run().lastInsertRowid);
  db.prepare("INSERT INTO batch (produk_id, kedaluwarsa, jumlah, harga_beli) VALUES (?, '2030-01-01', 1, 1000)").run(produkId);
  const kirim = () => {
    const body = new URLSearchParams({
      _csrf: csrf, cara: 'tunai', diskon: '0', pelanggan: 'Customer Uji', dibayar: '10000',
    });
    body.append('produk_id[]', String(produkId));
    body.append('jumlah[]', '1');
    return minta('/admin/penjualan', { method: 'POST', body, headers: { cookie: kuki } });
  };
  const hasil = await Promise.all([kirim(), kirim()]);
  assert.deepEqual(hasil.map(r => r.status).sort(), [303, 422]);
  assert.equal(db.prepare('SELECT jumlah FROM batch WHERE produk_id = ?').get(produkId).jumlah, 0);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM penjualan_baris WHERE produk_id = ?').get(produkId).n, 1);
});

test('rollback SQLite memulihkan batch dan jurnal saat transaksi gagal', () => {
  const produkId = Number(db.prepare(
    "INSERT INTO produk (nama, harga_beli, harga_jual, golongan, konsinyasi) VALUES ('Uji Rollback AI02', 1000, 1500, 'bebas', 0)"
  ).run().lastInsertRowid);
  const batchId = Number(db.prepare(
    "INSERT INTO batch (produk_id, kedaluwarsa, jumlah, harga_beli) VALUES (?, '2030-01-01', 2, 1000)"
  ).run(produkId).lastInsertRowid);
  const sebelum = db.prepare('SELECT COUNT(*) n FROM jurnal').get().n;
  assert.throws(() => transaksi(() => {
    db.prepare('UPDATE batch SET jumlah = jumlah - 1 WHERE id = ?').run(batchId);
    catatJurnal({ tanggal: '2026-11-14', keterangan: 'Uji rollback', sumber: 'uji_ai02',
      baris: [{ akun: '1-101', debit: 1500 }, { akun: '4-101', kredit: 1500 }] });
    throw new Error('simulasi gagal setelah jurnal');
  }), /simulasi gagal/);
  assert.equal(db.prepare('SELECT jumlah FROM batch WHERE id = ?').get(batchId).jumlah, 2);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM jurnal').get().n, sebelum);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM jurnal WHERE sumber = 'uji_ai02'").get().n, 0);
});

test('barang retur tidak layak dimusnahkan tanpa mengembalikan stok', () => {
  const produkId = Number(db.prepare(
    "INSERT INTO produk (nama, harga_beli, harga_jual, golongan, konsinyasi) VALUES ('Uji Musnah AI02', 1000, 1500, 'bebas', 0)"
  ).run().lastInsertRowid);
  const batchId = Number(db.prepare(
    "INSERT INTO batch (produk_id, kedaluwarsa, jumlah, harga_beli) VALUES (?, '2030-01-01', 0, 1000)"
  ).run(produkId).lastInsertRowid);
  const { catat } = require('../src/rute/karantina');
  transaksi(() => catat('penjualan', 99999999, [{ batch_id: batchId, jumlah: 1 }], 'Kemasan rusak', 1));
  const q = db.prepare("SELECT id FROM karantina_retur WHERE sumber = 'penjualan' AND sumber_id = 99999999").get();
  assert.equal(putus(q.id, 'musnah', 'Rusak dan tidak layak dijual', { id: 1 }), 'musnah');
  assert.equal(db.prepare('SELECT jumlah FROM batch WHERE id = ?').get(batchId).jumlah, 0);
  assert.throws(() => putus(q.id, 'layak', 'Coba aktifkan lagi', { id: 1 }), /Status retur/);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM karantina_riwayat WHERE karantina_id = ?').get(q.id).n, 2);
});
