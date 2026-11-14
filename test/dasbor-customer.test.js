'use strict';
// Dashboard Customer: kerangka menu, Langkah Berikutnya yang mengikuti keadaan akun, dan ganti kata sandi sukarela.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { siap, tutup, minta, form } = require('./bantu');
const { db } = require('../src/db');
before(siap); after(tutup);

const token = (html) => /name="_csrf" value="([^"]+)"/.exec(html)[1];
const cookie = (res) => res.headers.getSetCookie()[0].split(';')[0];
const sandi = 'kata-sandi-dasbor-uji';
const kirim = (jalur, kuki, data) => minta(jalur, { method: 'POST', headers: { cookie: kuki }, body: form(data) });
const halaman = async (jalur, kuki) => (await minta(jalur, { headers: { cookie: kuki } })).text();

async function daftar(whatsapp) {
  const awal = await minta('/member/daftar');
  const k = cookie(awal), csrf = token(await awal.text());
  const r = await kirim('/member/daftar', k, { _csrf: csrf, whatsapp, jenis_kelamin: 'laki-laki', sandi, konfirmasi: sandi, setuju: 'ya' });
  assert.equal(r.status, 303);
  return cookie(r);
}

test('dashboard memakai kerangka lengkap dan Langkah Berikutnya mengikuti keadaan akun', async () => {
  const kuki = await daftar('081277770001');
  let h = await halaman('/member/akun', kuki);
  for (const teks of ['Menu Customer', 'Info Apotek', 'Langkah Berikutnya untuk Anda', 'Butuh Apa Hari Ini?', 'Pesanan dan Pembayaran', 'Riwayat Belanja dan Nota', 'Aksi Cepat']) {
    assert.ok(h.includes(teks), `dashboard memuat ${teks}`);
  }
  assert.match(h, /aria-current="page"[^>]*>|href="\/member\/akun" aria-current="page"/);
  assert.match(h, /Lengkapi nama Anda/);
  assert.doesNotMatch(h, /\sstyle=|<style|<script>/, 'tanpa gaya dan skrip inline');

  // setelah nama diisi, langkah berikutnya berganti
  assert.equal((await kirim('/member/profil', kuki, { _csrf: token(h), nama: 'Budi Santoso' })).status, 303);
  h = await halaman('/member/akun', kuki);
  assert.doesNotMatch(h, /Lengkapi nama Anda/);
  assert.match(h, /Selamat datang, Bapak Budi Santoso/);

  // pesanan menunggu pembayaran menjadi langkah utama
  const id = db.prepare('SELECT id FROM member WHERE whatsapp = ?').get('+6281277770001').id;
  const pid = Number(db.prepare("INSERT INTO produk (nama, golongan, tampil, harga_jual) VALUES ('Masker Dasbor', 'non_obat', 1, 5000)").run().lastInsertRowid);
  const oid = Number(db.prepare(`INSERT INTO pesanan_ambil (token, member_id, produk_id, jumlah, dibuat, status, harga, instruksi, batas_bayar)
    VALUES (?, ?, ?, 1, ?, 'bayar', 5000, 'Transfer uji', ?)`).run('d'.repeat(48), id, pid, Date.now(), Date.now() + 3600000).lastInsertRowid);
  h = await halaman('/member/akun', kuki);
  assert.match(h, new RegExp(`Unggah bukti transfer pesanan AMB-${oid}`));
  assert.match(h, /1 pesanan perlu tindakan/);

  // halaman pesanan juga memakai kerangka dashboard
  const p = await halaman('/member/pesanan', kuki);
  assert.match(p, /Menu Customer/);
  assert.match(p, /id="ajukan"/);
});

test('Customer dapat mengganti kata sandi dengan kata sandi saat ini', async () => {
  const kuki = await daftar('081277770002');
  const f = await minta('/member/masuk');
  const masukLain = await kirim('/member/masuk', cookie(f), { _csrf: token(await f.text()), whatsapp: '081277770002', sandi });
  assert.equal(masukLain.status, 303);
  const lain = cookie(masukLain);
  const h = await halaman('/member/kata-sandi', kuki);
  assert.match(h, /Kata Sandi Saat Ini/);
  const csrf = token(h);
  const baru = 'kata-sandi-baru-dasbor';
  const salah = await kirim('/member/kata-sandi', kuki, { _csrf: csrf, lama: 'bukan-sandi-ini', sandi: baru, konfirmasi: baru });
  assert.equal(salah.status, 400);
  assert.match(await salah.text(), /Kata sandi saat ini tidak sesuai/);
  const ok = await kirim('/member/kata-sandi', kuki, { _csrf: csrf, lama: sandi, sandi: baru, konfirmasi: baru });
  assert.equal(ok.status, 303);
  assert.equal(ok.headers.get('location'), '/member/akun');
  // sesi lama berakhir, sesi baru diterbitkan
  assert.equal((await minta('/member/akun', { headers: { cookie: kuki } })).headers.get('location'), '/member/masuk');
  assert.equal((await minta('/member/akun', { headers: { cookie: lain } })).headers.get('location'), '/member/masuk');
  assert.equal((await minta('/member/akun', { headers: { cookie: cookie(ok) } })).status, 200);
});
