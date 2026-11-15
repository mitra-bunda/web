'use strict';
// Halaman Masuk terpadu (Customer dan admin) dan aturan kata sandi Customer.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { siap, tutup, minta, form } = require('./bantu');
const { periksaSandi } = require('../src/sandi');
before(siap); after(tutup);

const token = (html) => /name="_csrf" value="([^"]+)"/.exec(html)[1];
const cookie = (res) => res.headers.getSetCookie()[0].split(';')[0];
async function formMasuk(jalur = '/member/masuk') { const r = await minta(jalur); return { kuki: cookie(r), csrf: token(await r.text()) }; }
const kirim = (jalur, kuki, data) => minta(jalur, { method: 'POST', headers: { cookie: kuki }, body: form(data) });

test('aturan kata sandi: 8-64 karakter, huruf, angka, karakter spesial', () => {
  assert.equal(periksaSandi('Abcd-123'), null);
  assert.equal(periksaSandi('mitra_bunda2026'), null);
  for (const salah of ['Ab-1', 'abcdefgh', '12345678', 'abcd1234', 'abcd-efgh', '1234-5678', 'A1-' + 'x'.repeat(62)]) {
    assert.ok(periksaSandi(salah), salah);
  }
  assert.match(periksaSandi('abcd1234'), /karakter spesial/);
});

test('pendaftaran menolak kata sandi lemah dan menampilkan syarat', async () => {
  const r = await minta('/member/daftar');
  const h = await r.text();
  for (const t of ['Minimal 8 karakter', 'Menggunakan huruf', 'Menggunakan angka', 'Menggunakan karakter spesial', 'Maksimal 64 karakter']) assert.ok(h.includes(t), t);
  assert.doesNotMatch(h, /Daftar Member|Masuk Member/);
  const k = cookie(r), csrf = token(h);
  const data = { _csrf: csrf, whatsapp: '081266660001', jenis_kelamin: 'perempuan', setuju: 'ya' };
  const lemah = await kirim('/member/daftar', k, { ...data, sandi: 'katasandipanjang', konfirmasi: 'katasandipanjang' });
  assert.equal(lemah.status, 400);
  assert.match(await lemah.text(), /belum memenuhi syarat/);
  assert.equal((await kirim('/member/daftar', k, { ...data, sandi: 'Bunda-2026', konfirmasi: 'Bunda-2026' })).status, 303);
});

test('admin dan Customer masuk dari halaman Masuk yang sama', async () => {
  assert.equal((await minta('/masuk')).headers.get('location'), '/member/masuk');
  assert.equal((await minta('/daftar')).headers.get('location'), '/member/daftar');
  const h = await (await minta('/member/masuk')).text();
  assert.match(h, /Nomor WhatsApp atau Nama Pengguna/);

  // admin dengan nama pengguna
  let f = await formMasuk();
  const salah = await kirim('/member/masuk', f.kuki, { _csrf: f.csrf, whatsapp: 'pemilik@uji.id', sandi: 'bukan-sandinya' });
  assert.equal(salah.status, 401);
  assert.match(await salah.text(), /nama pengguna, atau kata sandi salah/);
  f = await formMasuk();
  const admin = await kirim('/member/masuk', f.kuki, { _csrf: f.csrf, whatsapp: 'pemilik@uji.id', sandi: 'sandi-uji-panjang' });
  assert.equal(admin.status, 303);
  assert.equal(admin.headers.get('location'), '/admin');
  const kukiAdmin = admin.headers.getSetCookie().find(c => /mb_sesi=/.test(c)).split(';')[0];
  assert.equal((await minta('/admin', { headers: { cookie: kukiAdmin } })).status, 200);
  // tanpa token formulir ditolak
  assert.equal((await kirim('/member/masuk', '', { whatsapp: 'pemilik@uji.id', sandi: 'sandi-uji-panjang' })).status, 403);

  // Customer dengan nomor WhatsApp
  f = await formMasuk('/member/daftar');
  await kirim('/member/daftar', f.kuki, { _csrf: f.csrf, whatsapp: '081266660002', jenis_kelamin: 'laki-laki', sandi: 'Bunda-2026', konfirmasi: 'Bunda-2026', setuju: 'ya' });
  f = await formMasuk();
  const cust = await kirim('/member/masuk', f.kuki, { _csrf: f.csrf, whatsapp: '0812 6666 0002', sandi: 'Bunda-2026' });
  assert.equal(cust.headers.get('location'), '/member/akun');
});

test('Keluar dari admin kembali ke halaman Masuk terpadu dengan tautan ke Beranda', async () => {
  const { masuk } = require('./bantu');
  const { kuki, csrf } = await masuk();
  const r = await minta('/admin/keluar', { method: 'POST', headers: { cookie: kuki }, body: form({ _csrf: csrf }) });
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('location'), '/masuk?keluar=1');
  assert.equal((await minta('/masuk?keluar=1')).headers.get('location'), '/member/masuk?keluar=1');
  const h = await (await minta('/member/masuk?keluar=1')).text();
  assert.match(h, /Anda sudah keluar/);
  assert.match(h, /href="\/">Kembali ke Beranda</);
  assert.match(h, /href="\/"/);
  // sesi lama tidak berlaku lagi dan halaman admin mengarah ke Masuk terpadu
  assert.equal((await minta('/admin', { headers: { cookie: kuki } })).headers.get('location'), '/masuk');
  assert.equal((await minta('/admin/masuk')).headers.get('location'), '/masuk');
});
