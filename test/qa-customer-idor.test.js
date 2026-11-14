'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { siap, tutup, minta, form } = require('./bantu');
const { db } = require('../src/db');
before(siap);
after(tutup);
const token = html => /name="_csrf" value="([^"]+)"/.exec(html)[1];
const cookie = res => res.headers.getSetCookie()[0].split(';')[0];
const sandi = 'kata-sandi-khusus-uji';
async function ambilForm(jalur) {
  const res = await minta(jalur);
  assert.equal(res.status, 200);
  return { cookie: cookie(res), csrf: token(await res.text()) };
}
function kirim(jalur, kuki, data) {
  return minta(jalur, { method: 'POST', headers: { cookie: kuki }, body: form(data) });
}

test('unggah bukti pesanan menolak akses Customer lain dan CSRF yang salah', async () => {
  const registrasi = async (whatsapp) => {
    const f = await ambilForm('/member/daftar');
    const hasil = await kirim('/member/daftar', f.cookie, {
      _csrf: f.csrf, whatsapp, jenis_kelamin: 'perempuan',
      sandi, konfirmasi: sandi, setuju: 'ya',
    });
    assert.equal(hasil.status, 303);
    const kuki = cookie(hasil);
    const html = await (await minta('/member/pesanan', { headers: { cookie: kuki } })).text();
    return { kuki, csrf: token(html) };
  };
  assert.equal((await minta('/member/pesanan')).headers.get('location'), '/member/masuk');
  assert.equal((await minta('/member/pesanan/bukti', { method: 'POST', body: form({ id: 1 }) })).headers.get('location'), '/member/masuk');
  assert.equal((await minta('/member/bukti', { method: 'POST', body: form({ id: 1 }) })).headers.get('location'), '/member/masuk');
  assert.equal((await minta('/member/nota?id=1')).headers.get('location'), '/member/masuk');
  assert.equal((await minta('/member/pesanan/pengembalian?id=1')).headers.get('location'), '/member/masuk');
  assert.equal((await minta('/member/pesanan', { method: 'POST', body: form({ produk: 1, jumlah: 1 }) })).headers.get('location'), '/member/masuk');
  assert.equal((await minta('/admin/pesanan', { method: 'POST', body: form({ id: 1, aksi: 'terima' }) })).headers.get('location'), '/admin/masuk');
  const pemilik = await registrasi('081234567881');
  const lain = await registrasi('081234567882');
  const pemilikId = db.prepare("SELECT id FROM member WHERE whatsapp = '+6281234567881'").get().id;
  const produkId = Number(db.prepare("INSERT INTO produk (nama, golongan, tampil, harga_jual) VALUES ('Tes Akses Bukti', 'non_obat', 1, 10000)").run().lastInsertRowid);
  db.prepare('INSERT INTO batch (produk_id, jumlah, harga_beli) VALUES (?, 5, 5000)').run(produkId);
  const id = Number(db.prepare(`INSERT INTO pesanan_ambil
    (token, member_id, produk_id, jumlah, dibuat, status, harga, instruksi, batas_bayar)
    VALUES (?, ?, ?, 1, ?, 'bayar', 10000, 'Transfer uji', ?)`)
    .run('c'.repeat(48), pemilikId, produkId, Date.now(), Date.now() + 3600000).lastInsertRowid);
  const gambar = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+yP6sAAAAASUVORK5CYII=', 'base64');
  const unggah = (akun, csrf) => {
    const body = new FormData();
    body.set('_csrf', csrf);
    body.set('id', String(id));
    body.set('bukti', new Blob([gambar], { type: 'image/png' }), 'bukti.png');
    return minta('/member/pesanan/bukti', { method: 'POST', headers: { cookie: akun.kuki }, body });
  };
  assert.equal((await minta('/member/pesanan', { headers: { cookie: lain.kuki } })).status, 200);
  assert.doesNotMatch(await (await minta('/member/pesanan', { headers: { cookie: lain.kuki } })).text(), new RegExp('AMB-' + id + '(?![0-9])'));
  assert.equal((await minta('/member/pesanan/pengembalian?id=' + id, { headers: { cookie: lain.kuki } })).status, 404);
  assert.equal((await unggah(lain, lain.csrf)).status, 303);
  assert.equal(db.prepare('SELECT status, bukti FROM pesanan_ambil WHERE id = ?').get(id).bukti, null);
  assert.equal((await unggah(pemilik, 'csrf-salah')).status, 403);
  assert.equal(db.prepare('SELECT status FROM pesanan_ambil WHERE id = ?').get(id).status, 'bayar');
  const tidakValid = new FormData();
  tidakValid.set('_csrf', pemilik.csrf);
  tidakValid.set('id', String(id));
  tidakValid.set('bukti', new Blob([Buffer.from('<script>alert(1)</script>')], { type: 'image/png' }), 'jahat.png');
  assert.equal((await minta('/member/pesanan/bukti', { method: 'POST', headers: { cookie: pemilik.kuki }, body: tidakValid })).status, 303);
  assert.equal(db.prepare('SELECT status FROM pesanan_ambil WHERE id = ?').get(id).status, 'bayar');
  tidakValid.set('bukti', new Blob([Buffer.alloc(5 * 1024 * 1024 + 1)], { type: 'image/png' }), 'besar.png');
  const terlaluBesar = await minta('/member/pesanan/bukti', { method: 'POST', headers: { cookie: pemilik.kuki }, body: tidakValid }).catch(() => null);
  if (terlaluBesar) assert.notEqual(terlaluBesar.status, 200);
  assert.equal(db.prepare('SELECT status FROM pesanan_ambil WHERE id = ?').get(id).status, 'bayar');
  assert.equal((await unggah(pemilik, pemilik.csrf)).status, 303);
  assert.equal(db.prepare('SELECT status FROM pesanan_ambil WHERE id = ?').get(id).status, 'periksa');
  assert.equal((await unggah(pemilik, pemilik.csrf)).status, 303);
  assert.equal(db.prepare('SELECT status FROM pesanan_ambil WHERE id = ?').get(id).status, 'periksa');
});
