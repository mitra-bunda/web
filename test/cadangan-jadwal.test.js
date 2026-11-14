'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buatPemeriksaJadwal } = require('../src/cadangan');

const waktu = iso => Date.parse(iso);
function fixture({ now = '2026-11-14T00:00:00Z', jam = 2, unggah } = {}) {
  const data = new Map();
  let saat = waktu(now);
  let jumlah = 0;
  const cek = buatPemeriksaJadwal({
    sekarang: () => saat,
    baca: (k, def) => data.get(k) ?? def,
    tulis: (k, v) => data.set(k, v),
    jam,
    unggah: async tanggal => {
      jumlah++;
      if (unggah) return unggah(tanggal, data, jumlah);
      data.set('cadangan.tanda_terima', JSON.stringify({ id: 'objek-' + jumlah, sha256: 'checksum', tanggalWib: tanggal }));
    },
  });
  return { cek, data, jumlah: () => jumlah, setSaat: iso => { saat = waktu(iso); } };
}

test('backup berhasil dicatat tepat sekali untuk tanggal WIB', async () => {
  const f = fixture();
  assert.equal(await f.cek(), true);
  assert.equal(f.data.get('cadangan.tanggal'), '2026-11-14');
  assert.equal(await f.cek(), false);
  assert.equal(f.jumlah(), 1);
});

test('gagal unggah tidak menandai tanggal dan retry hari sama', async () => {
  const f = fixture({ unggah: async (tgl, data, n) => {
    if (n === 1) throw new Error('jaringan');
    data.set('cadangan.tanda_terima', JSON.stringify({ id: 'berhasil', sha256: 'checksum', tanggalWib: tgl }));
  } });
  assert.equal(await f.cek(), false);
  assert.equal(f.data.has('cadangan.tanggal'), false);
  assert.equal(await f.cek(), true);
  assert.equal(f.jumlah(), 2);
});

test('dua pemeriksaan bersamaan hanya menjalankan satu unggahan', async () => {
  let lepaskan;
  const tunggu = new Promise(resolve => { lepaskan = resolve; });
  const f = fixture({ unggah: async (tgl, data) => {
    await tunggu;
    data.set('cadangan.tanda_terima', JSON.stringify({ id: 'ok', sha256: 'checksum', tanggalWib: tgl }));
  } });
  const pertama = f.cek();
  assert.equal(await f.cek(), false);
  lepaskan();
  assert.equal(await pertama, true);
  assert.equal(f.jumlah(), 1);
});

test('tanggal WIB berubah pada pukul 17 UTC dan tanggal unggah tetap sesuai awal', async () => {
  const f = fixture({ now: '2026-11-14T16:59:00Z', jam: 0 });
  await f.cek();
  assert.equal(f.data.get('cadangan.tanggal'), '2026-11-14');
  f.setSaat('2026-11-14T17:01:00Z');
  await f.cek();
  assert.equal(f.data.get('cadangan.tanggal'), '2026-11-15');
  assert.equal(f.jumlah(), 2);
});

test('receipt yang tersimpan mencegah unggah ganda setelah gagal mencatat tanggal', async () => {
  const data = new Map();
  let jumlah = 0;
  let gagal = true;
  const cek = buatPemeriksaJadwal({
    sekarang: () => waktu('2026-11-14T00:00:00Z'),
    baca: (k, def) => data.get(k) ?? def,
    tulis: (k, v) => { if (k === 'cadangan.tanggal' && gagal) throw new Error('disk'); data.set(k, v); },
    unggah: async tanggal => {
      jumlah++;
      data.set('cadangan.tanda_terima', JSON.stringify({ id: 'ok', sha256: 'checksum', tanggalWib: tanggal }));
    },
  });
  assert.equal(await cek(), false);
  assert.equal(jumlah, 1);
  gagal = false;
  assert.equal(await cek(), true);
  assert.equal(jumlah, 1);
});

test('proses baru menggunakan receipt persisten untuk menyelesaikan pencatatan tanggal', async () => {
  const data = new Map([['cadangan.tanda_terima', JSON.stringify({ id: 'objek', sha256: 'checksum', tanggalWib: '2026-11-14' })]]);
  let unggah = 0;
  const cek = buatPemeriksaJadwal({
    sekarang: () => waktu('2026-11-14T00:00:00Z'),
    baca: (k, def) => data.get(k) ?? def,
    tulis: (k, v) => data.set(k, v),
    unggah: async () => { unggah++; },
  });
  assert.equal(await cek(), true);
  assert.equal(unggah, 0);
  assert.equal(data.get('cadangan.tanggal'), '2026-11-14');
});
