'use strict';
// Daftar Customer Terdaftar dan Kosongkan Transaksi (membuang transaksi uji sebelum operasional).
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { siap, tutup, minta, form, masuk } = require('./bantu');
before(siap); after(tutup);

test('admin melihat daftar Customer terdaftar, mencari, dan mengekspor', async () => {
  const { kuki } = await masuk();
  const { db } = require('../src/db');
  db.prepare("INSERT INTO member (whatsapp, jenis_kelamin, hash, terdaftar, nama) VALUES ('+6281200001111', 'perempuan', 'x', ?, 'Sari Fiktif')").run(Date.now());
  db.prepare("INSERT INTO member (whatsapp, jenis_kelamin, hash, terdaftar) VALUES ('+6281200002222', 'laki-laki', 'x', ?)").run(Date.now());
  let h = await (await minta('/admin/customer', { headers: { cookie: kuki } })).text();
  assert.match(h, /<h1>Customer Terdaftar<\/h1>/);
  assert.match(h, /Sari Fiktif/);
  assert.match(h, /Bapak \(nama belum diisi\)/);
  assert.match(h, /pengaturan\/member\?whatsapp=%2B6281200001111/);
  h = await (await minta('/admin/customer?q=2222', { headers: { cookie: kuki } })).text();
  assert.doesNotMatch(h, /Sari Fiktif/);
  assert.match(h, /6281200002222/);
  const c = await minta('/admin/customer.csv', { headers: { cookie: kuki } });
  assert.match(await c.text(), /Sari Fiktif;'\+6281200001111;Perempuan/);
  assert.strictEqual((await minta('/admin/customer')).status, 303, 'wajib login');
  const r = await (await minta('/admin/pengaturan/member?whatsapp=%2B6281200001111', { headers: { cookie: kuki } })).text();
  assert.match(r, /value="\+6281200001111"/);
});

test('Kosongkan Transaksi membuang transaksi, mengembalikan stok awal, dan menyimpan cadangan', { skip: !!process.env.UJI_CF && 'tidak berlaku di Cloudflare: tanpa salinan lokal; wajib Google Drive (diuji di pulihkan.test.js)' }, async () => {
  const { kuki, csrf } = await masuk();
  const { db, transaksi, catatJurnal } = require('../src/db');
  const kirim = (jalur, body) => minta(jalur, { method: 'POST', body, headers: { cookie: kuki } });
  const pid = transaksi(() => {
    const id = Number(db.prepare("INSERT INTO produk (nama, harga_jual, harga_beli) VALUES ('Produk Kosongkan', 8000, 5000)").run().lastInsertRowid);
    db.prepare("INSERT INTO batch (produk_id, kedaluwarsa, jumlah, harga_beli, sumber) VALUES (?, '2030-01-01', 20, 5000, 'awal')").run(id);
    catatJurnal({ tanggal: '2026-11-14', keterangan: 'Stok awal uji', sumber: 'stok_awal', sumberId: id, baris: [{ akun: '1-104', debit: 100000 }, { akun: '3-101', kredit: 100000 }] });
    return id;
  });
  const stok = () => db.prepare('SELECT COALESCE(SUM(jumlah),0) n FROM batch WHERE produk_id = ?').get(pid).n;
  // pembelian lalu penjualan yang memakai batch stok awal
  const b = new URLSearchParams({ _csrf: csrf, pemasok_baru: 'PT Fiktif Kosong', no_faktur: 'KOS-1', tanggal: '2026-11-14', cara_bayar: 'tunai' });
  b.append('produk_id[]', String(pid)); b.append('jumlah[]', '10'); b.append('harga[]', '5500'); b.append('kedaluwarsa[]', '2029-01-01');
  assert.strictEqual((await kirim('/admin/pembelian/baru', b)).status, 303);
  const j = new URLSearchParams({ _csrf: csrf, cara: 'tunai', dibayar: '100000', diskon: '0', pelanggan: 'Pembeli Fiktif' });
  j.append('produk_id[]', String(pid)); j.append('jumlah[]', '12');
  assert.strictEqual((await kirim('/admin/penjualan', j)).status, 303);
  assert.strictEqual(stok(), 18);

  // salah kata konfirmasi atau kata sandi: tidak ada yang dihapus
  assert.strictEqual((await kirim('/admin/kosongkan', form({ _csrf: csrf, kata: 'hapus', sandi: 'sandi-uji-panjang' }))).status, 400);
  assert.strictEqual((await kirim('/admin/kosongkan', form({ _csrf: csrf, kata: 'KOSONGKAN', sandi: 'salah' }))).status, 403);
  assert.ok(db.prepare('SELECT COUNT(*) n FROM penjualan').get().n > 0);

  const r = await kirim('/admin/kosongkan', form({ _csrf: csrf, kata: 'KOSONGKAN', sandi: 'sandi-uji-panjang' }));
  assert.strictEqual(r.status, 303, await r.text());
  for (const t of ['penjualan', 'penjualan_baris', 'pembelian', 'pembelian_baris', 'pesanan_ambil', 'kas_manual']) {
    assert.strictEqual(db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n, 0, t);
  }
  assert.strictEqual(db.prepare("SELECT COUNT(*) n FROM jurnal WHERE sumber <> 'stok_awal'").get().n, 0);
  assert.ok(db.prepare("SELECT COUNT(*) n FROM jurnal WHERE sumber = 'stok_awal' AND sumber_id = ?").get(pid).n === 1, 'jurnal stok awal tetap');
  assert.strictEqual(stok(), 20, 'stok kembali ke stok awal; stok pembelian terhapus');
  assert.strictEqual(db.prepare("SELECT COUNT(*) n FROM produk WHERE id = ?").get(pid).n, 1);
  assert.ok(db.prepare("SELECT COUNT(*) n FROM pemasok WHERE nama = 'PT Fiktif Kosong'").get().n === 1, 'Supplier tetap');
  assert.ok(db.prepare('SELECT COUNT(*) n FROM member').get().n >= 2, 'Customer tetap');
  assert.deepStrictEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
  const fs = require('node:fs'), path = require('node:path');
  assert.ok(fs.readdirSync(path.dirname(process.env.DB_PATH)).some(f => f.startsWith('sebelum-kosongkan-')), 'salinan lokal dibuat');
  const h = await (await minta(r.headers.get('location'), { headers: { cookie: kuki } })).text();
  assert.match(h, /Semua transaksi sudah dihapus/);
});
