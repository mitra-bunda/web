'use strict';
// Mode Uji Coba: transaksi selama uji coba tidak boleh mengubah data apotek asli.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { siap, tutup, minta, form, masuk } = require('./bantu');
before(siap); after(tutup);

const hitung = (db) => ({
  pembelian: db.prepare('SELECT COUNT(*) n FROM pembelian').get().n,
  penjualan: db.prepare('SELECT COUNT(*) n FROM penjualan').get().n,
  jurnal: db.prepare('SELECT COUNT(*) n FROM jurnal').get().n,
  stok: db.prepare('SELECT COALESCE(SUM(jumlah),0) n FROM batch').get().n,
  utangTerbayar: db.prepare('SELECT COALESCE(SUM(terbayar),0) n FROM pembelian').get().n,
});

function faktur(csrf, pid, noFaktur) {
  const b = new URLSearchParams({ _csrf: csrf, pemasok_baru: 'PT Uji Coba', no_faktur: noFaktur, tanggal: '2026-11-14', cara_bayar: 'utang', jatuh_tempo: '2026-12-14' });
  b.append('produk_id[]', String(pid)); b.append('jumlah[]', '10'); b.append('harga[]', '5500'); b.append('kedaluwarsa[]', '2030-11-14');
  return b;
}

test('transaksi selama Mode Uji Coba tidak masuk ke data apotek', { skip: !!process.env.UJI_CF && 'tidak berlaku di Cloudflare: Mode Uji Coba belum tersedia di Cloudflare' }, async () => {
  const { kuki, csrf } = await masuk();
  const { db } = require('../src/db');
  const pid = Number(db.prepare("INSERT INTO produk (nama, harga_jual) VALUES ('Akurat Uji', 8000)").run().lastInsertRowid);
  const asli = hitung(db);
  const kirim = (jalur, body) => minta(jalur, { method: 'POST', body, headers: { cookie: kuki } });

  // mulai uji coba: pita peringatan tampil di panel admin
  assert.strictEqual((await kirim('/admin/uji/mulai', form({ _csrf: csrf }))).status, 303);
  assert.match(await (await minta('/admin', { headers: { cookie: kuki } })).text(), /Mode Uji Coba Aktif/);
  const hal = await minta('/admin/uji', { headers: { cookie: kuki } });
  assert.strictEqual(hal.status, 200);
  assert.match(await hal.text(), /Selesai Uji Coba/);

  // pembelian utang lalu bayar utang di mode uji
  const r = await kirim('/admin/pembelian/baru', faktur(csrf, pid, 'Spe0111'));
  assert.strictEqual(r.status, 303, await r.text());
  const lokasi = r.headers.get('location');
  const bid = Number(lokasi.match(/pembelian\/(\d+)/)[1]);
  assert.strictEqual((await kirim(`/admin/pembelian/${bid}/bayar`, form({ _csrf: csrf, jumlah: '55000', tanggal: '2026-11-14', cara: 'tunai' }))).status, 303);
  const rincian = await (await minta(`/admin/pembelian/${bid}`, { headers: { cookie: kuki } })).text();
  assert.match(rincian, /PT Uji Coba/);

  // penjualan di mode uji
  const jual = new URLSearchParams({ _csrf: csrf, cara: 'tunai', dibayar: '20000', diskon: '0', pelanggan: 'Pembeli Uji' });
  jual.append('produk_id[]', String(pid)); jual.append('jumlah[]', '2');
  const rj = await kirim('/admin/penjualan', jual);
  assert.strictEqual(rj.status, 303, await rj.text());
  const nota = await (await minta(rj.headers.get('location').split('?')[0] + '/nota', { headers: { cookie: kuki } })).text();
  assert.match(nota, /class="tanda-uji"/, 'dokumen cetak di mode uji diberi tanda Uji Coba');

  // data asli tidak berubah sama sekali
  assert.deepStrictEqual(hitung(db), asli);
  assert.strictEqual(db.prepare("SELECT COUNT(*) n FROM pemasok WHERE nama = 'PT Uji Coba'").get().n, 0);

  // Customer dan halaman publik tidak terpengaruh oleh mode uji admin
  assert.strictEqual((await minta('/')).status, 200);

  // selesai uji coba: transaksi uji tidak terlihat lagi
  assert.strictEqual((await kirim('/admin/uji/selesai', form({ _csrf: csrf }))).status, 303);
  assert.strictEqual((await minta(`/admin/pembelian/${bid}`, { headers: { cookie: kuki } })).status === 200
    && /PT Uji Coba/.test(await (await minta(`/admin/pembelian/${bid}`, { headers: { cookie: kuki } })).text()), false);
  assert.doesNotMatch(await (await minta('/admin', { headers: { cookie: kuki } })).text(), /Mode Uji Coba Aktif/);

  // transaksi asli setelah keluar dari mode uji tercatat seperti biasa
  assert.strictEqual((await kirim('/admin/pembelian/baru', faktur(csrf, pid, 'ASLI-1'))).status, 303);
  assert.strictEqual(hitung(db).pembelian, asli.pembelian + 1);
});

test('atur ulang membuang data uji dan logout di mode uji mengakhiri sesi asli', { skip: !!process.env.UJI_CF && 'tidak berlaku di Cloudflare: Mode Uji Coba belum tersedia di Cloudflare' }, async () => {
  const { kuki, csrf } = await masuk();
  const { db } = require('../src/db');
  const pid = Number(db.prepare("INSERT INTO produk (nama, harga_jual) VALUES ('Atur Ulang Uji', 8000)").run().lastInsertRowid);
  const kirim = (jalur, body) => minta(jalur, { method: 'POST', body, headers: { cookie: kuki } });
  // atur ulang hanya berlaku saat uji coba aktif
  assert.strictEqual((await kirim('/admin/uji/atur-ulang', form({ _csrf: csrf }))).headers.get('location'), '/admin/uji');

  await kirim('/admin/uji/mulai', form({ _csrf: csrf }));
  const r = await kirim('/admin/pembelian/baru', faktur(csrf, pid, 'UJI-RESET'));
  const bid = Number(r.headers.get('location').match(/pembelian\/(\d+)/)[1]);
  assert.match(await (await minta(`/admin/pembelian/${bid}`, { headers: { cookie: kuki } })).text(), /UJI-RESET/);
  assert.strictEqual((await kirim('/admin/uji/atur-ulang', form({ _csrf: csrf }))).status, 303);
  assert.doesNotMatch(await (await minta(`/admin/pembelian/${bid}`, { headers: { cookie: kuki } })).text(), /UJI-RESET/);
  assert.match(await (await minta('/admin', { headers: { cookie: kuki } })).text(), /Mode Uji Coba Aktif/, 'masih di mode uji setelah atur ulang');

  // logout memakai data asli: sesi benar-benar berakhir
  assert.strictEqual((await kirim('/admin/keluar', form({ _csrf: csrf }))).status, 303);
  assert.strictEqual((await minta('/admin', { headers: { cookie: kuki } })).headers.get('location'), '/masuk');
  assert.strictEqual(db.prepare("SELECT COUNT(*) n FROM pembelian WHERE no_faktur = 'UJI-RESET'").get().n, 0);
});
