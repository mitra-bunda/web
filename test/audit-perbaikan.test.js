'use strict';
// Regresi hasil audit 15 Nov 2026.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { siap, tutup, minta, form, masuk } = require('./bantu');
before(siap); after(tutup);

test('(1) produk di kategori obat keras, OOT, atau berlabel prekursor tidak tampil di /produk dan filternya', async () => {
  const { db } = require('../src/db');
  const kat = Number(db.prepare("INSERT INTO kategori (nama) VALUES ('Obat Keras Uji')").run().lastInsertRowid);
  const katBebas = Number(db.prepare("INSERT INTO kategori (nama) VALUES ('Vitamin Uji')").run().lastInsertRowid);
  // golongan sengaja salah isi (bebas) tetapi kategorinya obat keras
  const salahIsi = Number(db.prepare("INSERT INTO produk (nama, golongan, tampil, kategori_id, foto) VALUES ('Antibiotik Salah Isi', 'bebas', 1, ?, 'aaaaaaaaaaaaaaaaaaaaaaaa.png')").run(kat).lastInsertRowid);
  db.prepare("INSERT INTO produk (nama, golongan, tampil, oot) VALUES ('Obat OOT Salah Isi', 'bebas', 1, 1)").run();
  db.prepare("INSERT INTO produk (nama, golongan, tampil, kategori_id) VALUES ('Vitamin Boleh Tampil', 'bebas', 1, ?)").run(katBebas);
  const h = await (await minta('/produk')).text();
  assert.match(h, /Vitamin Boleh Tampil/);
  assert.doesNotMatch(h, /Antibiotik Salah Isi|Obat OOT Salah Isi|Obat Keras Uji/);
  assert.doesNotMatch(await (await minta('/produk?kategori=' + kat)).text(), /Antibiotik Salah Isi/);
  assert.doesNotMatch(await (await minta('/produk?q=Antibiotik')).text(), /Antibiotik Salah Isi/);
  assert.strictEqual((await minta('/gambar/produk/' + salahIsi)).status, 404);
  // admin juga tidak bisa mencentang produk itu untuk ditampilkan
  const { kuki } = await masuk();
  const adm = await (await minta('/admin/produk?q=Salah+Isi', { headers: { cookie: kuki } })).text();
  assert.doesNotMatch(adm, new RegExp(`value="${salahIsi}" form="form-massal"`));
});

test('(4) Mode Uji Coba: nomor berawalan UJI- dan watermark di dokumen cetak', { skip: !!process.env.UJI_CF && 'Mode Uji Coba belum tersedia di Cloudflare' }, async () => {
  const { kuki, csrf } = await masuk();
  const { db } = require('../src/db');
  const pid = Number(db.prepare("INSERT INTO produk (nama, harga_jual) VALUES ('Produk Nomor Uji', 5000)").run().lastInsertRowid);
  db.prepare('INSERT INTO batch (produk_id, jumlah, harga_beli, kedaluwarsa) VALUES (?, 10, 3000, ?)').run(pid, '2030-01-01');
  const kirim = (jalur, body) => minta(jalur, { method: 'POST', body, headers: { cookie: kuki } });
  await kirim('/admin/uji/mulai', form({ _csrf: csrf }));
  const jual = new URLSearchParams({ _csrf: csrf, cara: 'tunai', dibayar: '5000', diskon: '0', pelanggan: 'Pembeli Uji' });
  jual.append('produk_id[]', String(pid)); jual.append('jumlah[]', '1');
  const r = await kirim('/admin/penjualan', jual);
  assert.strictEqual(r.status, 303, await r.text());
  const nota = await (await minta(r.headers.get('location').split('?')[0] + '/nota', { headers: { cookie: kuki } })).text();
  assert.match(nota, /UJI-MB-\d{8}-\d{4}/);
  assert.match(nota, /class="tanda-uji__air"/);
  // nomor kedua tetap unik
  const r2 = await kirim('/admin/penjualan', jual);
  assert.strictEqual(r2.status, 303);
  await kirim('/admin/uji/selesai', form({ _csrf: csrf }));
  assert.strictEqual(db.prepare("SELECT COUNT(*) n FROM penjualan WHERE nomor LIKE 'UJI-%'").get().n, 0, 'data asli tidak berubah');
});

test('(3) cadangan pertama tidak menunggu jam terjadwal dan Dashboard memperingatkan bila belum berjalan', async () => {
  const { buatPemeriksaJadwal } = require('../src/cadangan');
  const data = new Map(); let jumlah = 0;
  const cek = buatPemeriksaJadwal({ sekarang: () => Date.parse('2026-11-14T17:30:00Z'), baca: (k, d) => data.get(k) ?? d, tulis: (k, v) => data.set(k, v), jam: 2, unggah: async () => { jumlah++; } });
  assert.strictEqual(await cek(), true, 'pukul 00.30 WIB tetap jalan karena belum pernah ada cadangan');
  assert.strictEqual(jumlah, 1);
  Object.assign(process.env, { GDRIVE_CLIENT_ID: 'id', GDRIVE_CLIENT_SECRET: 'r', GDRIVE_REFRESH_TOKEN: 't' });
  try {
    const { kuki } = await masuk();
    const h = await (await minta('/admin', { headers: { cookie: kuki } })).text();
    assert.match(h, /Cadangan Belum Berjalan/);
    const c = await (await minta('/admin/pengaturan/cadangan', { headers: { cookie: kuki } })).text();
    assert.match(c, /Jadwal berikutnya/);
  } finally { for (const k of ['GDRIVE_CLIENT_ID', 'GDRIVE_CLIENT_SECRET', 'GDRIVE_REFRESH_TOKEN']) delete process.env[k]; }
});

test('(7)(10) dialog Tidak Jadi, validasi Indonesia, aria-label Kasir, label grafik, tujuan Notifikasi', async () => {
  const { kuki } = await masuk();
  const d = await (await minta('/admin', { headers: { cookie: kuki } })).text();
  assert.match(d, /value="batal" autofocus>Tidak Jadi<\/button>/);
  assert.match(d, /validasi\.js/);
  assert.match(d, /href="\/admin#perlu-tindakan"/);
  assert.match(d, /id="perlu-tindakan"/);
  assert.match(d, /<title id="grafik-penjualan-judul">Penjualan bersih 7 hari terakhir/);
  const k = await (await minta('/admin/penjualan', { headers: { cookie: kuki } })).text();
  assert.match(k, /class="kasir__item" aria-label="Tambah /);
  assert.match(k, /id="bilah-bayar"/);
  assert.match(k, /id="label-kembali"/);
  for (const jalur of ['/', '/member/daftar']) assert.match(await (await minta(jalur)).text(), /validasi\.js/);
});
