'use strict';
// Jurnal manual, edit jurnal (pembalik + pengganti), saldo awal bulanan, dan tutup bulan.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { before, after, test } = require('node:test');
const { siap, tutup, minta, form, masuk } = require('./bantu');

let db, catatJurnal, transaksi, kuki, csrf;
const A = '/admin/akuntansi';

before(async () => {
  await siap();
  ({ db, catatJurnal, transaksi } = require('../src/db'));
  ({ kuki, csrf } = await masuk());
});
after(tutup);

const ambil = (j) => minta(j, { headers: { cookie: kuki } });
const kirim = (j, data) => {
  const f = form({ _csrf: csrf });
  for (const [k, v] of Object.entries(data)) [].concat(v).forEach(x => f.append(k, x));
  return minta(j, { method: 'POST', headers: { cookie: kuki }, body: f });
};
const saldo = (kode, sampai = '9999-12-31') => db.prepare(`SELECT COALESCE(SUM(b.debit - b.kredit), 0) n FROM jurnal j
  JOIN jurnal_baris b ON b.jurnal_id = j.id WHERE b.akun_kode = ? AND substr(j.tanggal, 1, 10) <= ?`).get(kode, sampai).n;
const idDari = (r) => Number(/\/jurnal\/(\d+)/.exec(r.headers.get('location'))[1]);

test('jurnal manual: wajib seimbang, tersimpan sekali walau dikirim ulang', async () => {
  const kunci = randomUUID();
  const salah = await kirim(A + '/jurnal/baru', { kunci, tanggal: '2025-03-10', keterangan: 'Penyusutan fiktif',
    'akun[]': ['5-299', '1-201'], 'debit[]': ['50.000', ''], 'kredit[]': ['', '40.000'] });
  assert.equal(salah.status, 422);
  assert.match(await salah.text(), /belum sama/);

  const data = { kunci, tanggal: '2025-03-10', keterangan: 'Penyusutan fiktif', 'akun[]': ['5-299', '1-201', ''], 'debit[]': ['50.000', '', ''], 'kredit[]': ['', '50.000', ''] };
  const r1 = await kirim(A + '/jurnal/baru', data);
  assert.equal(r1.status, 303);
  const r2 = await kirim(A + '/jurnal/baru', data);
  assert.equal(idDari(r2), idDari(r1));
  assert.equal(db.prepare("SELECT COUNT(*) n FROM jurnal WHERE sumber = 'manual'").get().n, 1);
  assert.equal(saldo('1-201'), -50000);
});

test('edit jurnal manual: jurnal lama dibalik, pengganti dicatat, riwayat tersimpan', async () => {
  const id = db.prepare("SELECT id FROM jurnal WHERE sumber = 'manual'").get().id;
  const halaman = await (await ambil(`${A}/jurnal/${id}`)).text();
  assert.match(halaman, /Edit Jurnal/);
  assert.match(halaman, /Alasan Perubahan/);

  const r = await kirim(`${A}/jurnal/${id}`, { tanggal: '2025-03-11', keterangan: 'Penyusutan peralatan fiktif', alasan: 'Nominal salah ketik',
    'akun[]': ['5-299', '1-201'], 'debit[]': ['75.000', ''], 'kredit[]': ['', '75.000'] });
  assert.equal(r.status, 303);
  const baru = idDari(r);
  const rev = db.prepare('SELECT * FROM jurnal_revisi WHERE jurnal_lama = ?').get(id);
  assert.equal(rev.jurnal_baru, baru);
  assert.equal(rev.alasan, 'Nominal salah ketik');
  const pembalik = db.prepare('SELECT * FROM jurnal WHERE id = ?').get(rev.jurnal_pembalik);
  assert.equal(pembalik.sumber, 'pembalik');
  assert.equal(pembalik.tanggal.slice(0, 10), '2025-03-10');
  assert.equal(saldo('1-201'), -75000, 'saldo hanya mengikuti jurnal pengganti');

  // Jurnal lama tidak bisa diedit dua kali.
  const lagi = await kirim(`${A}/jurnal/${id}`, { tanggal: '2025-03-11', keterangan: 'x', alasan: 'x', 'akun[]': ['5-299', '1-201'], 'debit[]': ['1', ''], 'kredit[]': ['', '1'] });
  assert.equal(lagi.status, 422);

  // Jurnal Umum bawaan menyembunyikan jurnal lama dan pembalik; riwayat menampilkannya.
  const umum = await (await ambil(`${A}/jurnal-umum?awal=2025-03-01&akhir=2025-03-31`)).text();
  assert.doesNotMatch(umum, /Pembalik jurnal/);
  assert.match(umum, /Penyusutan peralatan fiktif/);
  const riwayat = await (await ambil(`${A}/jurnal-umum?awal=2025-03-01&akhir=2025-03-31&riwayat=1`)).text();
  assert.match(riwayat, /Pembalik jurnal/);
});

test('batalkan jurnal manual mengembalikan saldo', async () => {
  const id = db.prepare("SELECT id FROM jurnal WHERE sumber = 'manual' AND keterangan = 'Penyusutan peralatan fiktif'").get().id;
  const r = await kirim(`${A}/jurnal/${id}/batal`, { alasan: 'Tidak jadi disusutkan' });
  assert.equal(r.status, 303);
  assert.equal(saldo('1-201'), 0);
  assert.equal(db.prepare('SELECT jurnal_baru FROM jurnal_revisi WHERE jurnal_lama = ?').get(id).jurnal_baru, null);
});

test('jurnal otomatis tidak bisa diedit dari Akuntansi', async () => {
  const id = transaksi(() => catatJurnal({ tanggal: '2025-03-12', keterangan: 'Kas fiktif', sumber: 'kas_manual', sumberId: 999,
    baris: [{ akun: '1-101', debit: 1000 }, { akun: '3-101', kredit: 1000 }] }));
  const h = await (await ambil(`${A}/jurnal/${id}`)).text();
  assert.doesNotMatch(h, /Edit Jurnal/);
  assert.match(h, /Buka Dokumen Asal/);
  const r = await kirim(`${A}/jurnal/${id}`, { tanggal: '2025-03-12', keterangan: 'x', alasan: 'x', 'akun[]': ['1-101', '3-101'], 'debit[]': ['5', ''], 'kredit[]': ['', '5'] });
  assert.equal(r.status, 422);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM jurnal_revisi WHERE jurnal_lama = ?').get(id).n, 0);
});

test('saldo awal bulan: selisih menjadi jurnal koreksi, sisa ke Modal pemilik, laporan memakainya', async () => {
  const h = await (await ambil(`${A}/saldo-awal?bulan=2025-04`)).text();
  const cek = /name="cek" value="([^"]+)"/.exec(h)[1];
  assert.match(h, /name="saldo_1-101" [^>]*value="1\.000"/);
  const r = await kirim(A + '/saldo-awal', { bulan: '2025-04', cek, alasan: 'Hitung ulang kas fisik', 'saldo_1-101': '250.000', 'saldo_1-102': '1.000.000' });
  assert.equal(r.status, 303);
  const j = db.prepare("SELECT * FROM jurnal WHERE sumber = 'saldo_awal'").get();
  assert.equal(j.tanggal, '2025-04-01');
  const baris = db.prepare('SELECT akun_kode, debit, kredit FROM jurnal_baris WHERE jurnal_id = ? ORDER BY akun_kode').all(j.id).map(b => ({ ...b }));
  assert.deepEqual(baris, [
    { akun_kode: '1-101', debit: 249000, kredit: 0 },
    { akun_kode: '1-102', debit: 1000000, kredit: 0 },
    { akun_kode: '3-101', debit: 0, kredit: 1249000 },
  ]);
  // Buku besar April: saldo awal sudah memuat koreksi, mutasi periode tidak.
  const bb = await (await ambil(`${A}/buku-besar?akun=1-101&awal=2025-04-01&akhir=2025-04-30`)).text();
  assert.match(bb, /Saldo awal<\/td><td[^>]*>[^<]*<\/td><td[^>]*>[^<]*<\/td><td[^>]*>Rp250\.000/);
  // Arus kas April: koreksi saldo awal tidak dihitung sebagai arus kas.
  const ak = await (await ambil(`${A}/arus-kas/ekspor.csv?awal=2025-04-01&akhir=2025-04-30`)).text();
  assert.match(ak, /Saldo awal kas dan bank;0;0;1250000/);
  assert.match(ak, /Perubahan bersih kas dan bank;0;0;0/);
  // Halaman yang sama kini menampilkan saldo baru; isian lama ditolak karena saldo sudah berubah.
  const ulang = await kirim(A + '/saldo-awal', { bulan: '2025-04', cek, alasan: 'x', 'saldo_1-101': '1' });
  assert.equal(ulang.status, 422);
  assert.match(await ulang.text(), /Saldo berubah/);
});

test('tutup bulan: bulan berjalan tidak bisa ditutup, bulan tertutup menolak jurnal sampai dibuka', async () => {
  const kini = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 7);
  const tolak = await kirim(A + '/tutup-bulan', { bulan: kini, aksi: 'tutup' });
  assert.equal(tolak.status, 422);

  assert.equal((await kirim(A + '/tutup-bulan', { bulan: '2025-04', aksi: 'tutup' })).status, 303);
  assert.throws(() => transaksi(() => catatJurnal({ tanggal: '2025-04-15', keterangan: 'x', sumber: 'manual',
    baris: [{ akun: '1-101', debit: 1 }, { akun: '3-101', kredit: 1 }] })), /sudah ditutup/);
  const baru = await kirim(A + '/jurnal/baru', { kunci: randomUUID(), tanggal: '2025-04-15', keterangan: 'Uji', 'akun[]': ['1-101', '3-101'], 'debit[]': ['1', ''], 'kredit[]': ['', '1'] });
  assert.equal(baru.status, 422);
  assert.match(await baru.text(), /sudah ditutup/);
  assert.match(await (await ambil(`${A}/saldo-awal?bulan=2025-04`)).text(), /sudah ditutup/);

  assert.equal((await kirim(A + '/tutup-bulan', { bulan: '2025-04', aksi: 'buka' })).status, 303);
  const lagi = await kirim(A + '/jurnal/baru', { kunci: randomUUID(), tanggal: '2025-04-15', keterangan: 'Uji', 'akun[]': ['1-101', '3-101'], 'debit[]': ['1', ''], 'kredit[]': ['', '1'] });
  assert.equal(lagi.status, 303);
});

test('daftar pilihan bisa dicari: skrip dan gaya dimuat di panel admin', async () => {
  const h = await (await ambil('/admin')).text();
  assert.match(h, /\/aset\/js\/pilih-cari\.js/);
  assert.match(h, /\/aset\/css\/pilih-cari\.css/);
  assert.equal((await minta('/aset/js/pilih-cari.js')).status, 200);
});
