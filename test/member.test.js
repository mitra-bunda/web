'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { siap, tutup, minta, form, masuk } = require('./bantu');
const { db } = require('../src/db');

before(siap);
after(tutup);

const token = (html) => /name="_csrf" value="([^"]+)"/.exec(html)[1];
const cookie = (res) => res.headers.getSetCookie()[0].split(';')[0];
const sandi = 'kata-sandi-khusus-uji';

async function ambilForm(jalur) {
  const res = await minta(jalur);
  assert.equal(res.status, 200);
  return { cookie: cookie(res), csrf: token(await res.text()) };
}

function kirim(jalur, kuki, data) {
  return minta(jalur, { method: 'POST', headers: { cookie: kuki }, body: form(data) });
}

test('registrasi, login dan logout member menggunakan akun dan sesi tersendiri', async () => {
  const jalur = '/member/daftar';
  const awal = await ambilForm(jalur);
  const data = { _csrf: awal.csrf, whatsapp: '081234567890', jenis_kelamin: 'perempuan', sandi, konfirmasi: sandi, setuju: 'ya', peran: 'pemilik' };
  assert.equal((await kirim(jalur, awal.cookie, { ...data, _csrf: '' })).status, 403);
  assert.equal((await kirim(jalur, awal.cookie, { ...data, whatsapp: '1234' })).status, 400);
  assert.equal((await kirim(jalur, awal.cookie, { ...data, konfirmasi: 'beda' })).status, 400);
  assert.equal((await kirim(jalur, awal.cookie, { ...data, setuju: '' })).status, 400);
  assert.equal((await kirim(jalur, awal.cookie, { ...data, jenis_kelamin: '' })).status, 400);

  const hasil = await kirim(jalur, awal.cookie, data);
  assert.equal(hasil.headers.get('location'), '/member/akun');
  assert.match(hasil.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/);
  const kuki = cookie(hasil);
  const akun = await minta('/member/akun', { headers: { cookie: kuki } });
  assert.equal(akun.status, 200);
  assert.equal(akun.headers.get('cache-control'), 'no-store');
  const html = await akun.text();
  assert.match(html, /Tebus Resep lewat WhatsApp/); assert.match(html, /Kali Belanja/); assert.match(html, /Riwayat Belanja/);
  assert.match(html, /\+6281234567890/);
  assert.match(html, /Selamat datang, Ibu/);
  assert.match(db.prepare('SELECT hash FROM member').get().hash, /^scrypt\$/);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM pengguna').get().n, 1);
  assert.equal((await minta('/admin', { headers: { cookie: kuki } })).headers.get('location'), '/admin/masuk');
  assert.equal((await kirim(jalur, awal.cookie, { ...data, whatsapp: '+62 812-3456-7890' })).status, 409);

  const keluar = '/member/keluar';
  assert.equal((await kirim(keluar, kuki, { _csrf: 'salah' })).status, 403);
  assert.equal((await kirim(keluar, kuki, { _csrf: token(html) })).headers.get('location'), '/');
  assert.equal((await minta('/member/akun', { headers: { cookie: kuki } })).headers.get('location'), '/member/masuk');

  const login = '/member/masuk';
  const formulir = await ambilForm(login);
  assert.equal((await kirim(login, formulir.cookie, { _csrf: formulir.csrf, whatsapp: '+6281234567890', sandi: 'salah' })).status, 401);
  assert.equal((await kirim(login, formulir.cookie, { _csrf: formulir.csrf, whatsapp: '+6281234567890', sandi })).headers.get('location'), '/member/akun');
  for (let i = 0; i < 5; i++) {
    assert.equal((await kirim(login, formulir.cookie, { _csrf: formulir.csrf, whatsapp: '+6281234567890', sandi: 'salah' })).status, 401);
  }
  assert.equal((await kirim(login, formulir.cookie, { _csrf: formulir.csrf, whatsapp: '+6281234567890', sandi })).status, 429);
});

test('sesi Customer kedaluwarsa tidak dapat mengakses data atau mengubah transaksi', async () => {
  const awal = await ambilForm('/member/daftar');
  const dibuat = await kirim('/member/daftar', awal.cookie, {
    _csrf: awal.csrf, whatsapp: '081234567889', jenis_kelamin: 'perempuan',
    sandi, konfirmasi: sandi, setuju: 'ya',
  });
  assert.equal(dibuat.status, 303);
  const kuki = cookie(dibuat);
  const halaman = await (await minta('/member/akun', { headers: { cookie: kuki } })).text();
  const csrf = token(halaman);
  const id = db.prepare("SELECT id FROM member WHERE whatsapp = '+6281234567889'").get().id;
  db.prepare('UPDATE sesi_member SET kedaluwarsa = ? WHERE member_id = ?').run(Date.now() - 1000, id);
  for (const jalur of ['/member/akun', '/member/pesanan', '/member/nota?id=1']) {
    assert.equal((await minta(jalur, { headers: { cookie: kuki } })).headers.get('location'), '/member/masuk');
  }
  assert.equal((await kirim('/member/keluar', kuki, { _csrf: csrf })).headers.get('location'), '/member/masuk');
  assert.equal((await kirim('/member/pesanan', kuki, { _csrf: csrf, produk_id: 1, jumlah: 1 })).headers.get('location'), '/member/masuk');
});

test('foto lokasi dipublikasikan lewat admin dan hanya foto aktif tersedia untuk publik', async () => {
  const jalur = '/admin/pengaturan/apotek/foto-lokasi';
  const admin = await masuk();
  const data = new FormData();
  data.append('_csrf', admin.csrf);
  data.append('kamera', new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+yP6sAAAAASUVORK5CYII=', 'base64')], { type: 'image/png' }), 'uji.png');
  assert.equal((await minta(jalur, { method: 'POST', body: data })).headers.get('location'), '/admin/masuk');

  const simpan = () => minta(jalur, { method: 'POST', body: data, headers: { cookie: admin.kuki } });
  const fotoPublik = async () => /src="(\/gambar\/lokasi\/[^"]+)"/.exec(await (await minta('/')).text())?.[1];
  assert.equal(await fotoPublik(), undefined);
  assert.equal((await simpan()).status, 303);
  const foto = await fotoPublik();
  assert.ok(foto);
  assert.equal((await minta(foto)).headers.get('content-type'), 'image/png');
  assert.equal((await simpan()).status, 303);
  assert.notEqual(await fotoPublik(), foto);
  assert.equal((await minta(foto)).status, 404);
});

test('admin mereset sandi, membuat draf sapaan Bapak, dan Customer mengganti sandi sementara', async () => {
  const daftar = await ambilForm('/member/daftar');
  const nomor = '081234567893';
  const akun = await kirim('/member/daftar', daftar.cookie, {
    _csrf: daftar.csrf, whatsapp: nomor, jenis_kelamin: 'laki-laki', sandi, konfirmasi: sandi, setuju: 'ya',
  });
  const kukiAwal = cookie(akun);
  const admin = await masuk();
  const reset = '/admin/pengaturan/member/reset';
  assert.equal((await kirim(reset, kukiAwal, { whatsapp: nomor })).headers.get('location'), '/admin/masuk');
  assert.equal((await kirim(reset, admin.kuki, { whatsapp: nomor })).status, 403);
  const hasil = await kirim(reset, admin.kuki, { _csrf: admin.csrf, whatsapp: nomor });
  assert.equal(hasil.status, 200);
  assert.equal(hasil.headers.get('cache-control'), 'no-store');
  const draf = new URL(/href="(https:\/\/wa\.me\/6281234567893\?text=[^"]+)"/.exec(await hasil.text())[1]);
  const pesan = draf.searchParams.get('text');
  assert.match(pesan, /^Yth\. Bapak,/);
  assert.match(pesan, /berlaku 30 menit/);
  const sementara = /\*([A-Za-z0-9_-]+)\*/.exec(pesan)[1];
  assert.notEqual(db.prepare('SELECT hash FROM member WHERE whatsapp = ?').get('+6281234567893').hash, sementara);
  assert.equal((await minta('/member/akun', { headers: { cookie: kukiAwal } })).headers.get('location'), '/member/masuk');

  const formLogin = await ambilForm('/member/masuk');
  const login = (kataSandi) => kirim('/member/masuk', formLogin.cookie, { _csrf: formLogin.csrf, whatsapp: nomor, sandi: kataSandi });
  assert.equal((await login(sandi)).status, 401);
  const akses = await login(sementara);
  assert.equal(akses.headers.get('location'), '/member/kata-sandi');
  const kuki = cookie(akses);
  const ganti = '/member/kata-sandi';
  const html = await (await minta(ganti, { headers: { cookie: kuki } })).text();
  assert.equal((await minta('/member/akun', { headers: { cookie: kuki } })).headers.get('location'), ganti);
  const sandiBaru = 'kata-sandi-pengganti-uji';
  assert.equal((await kirim(ganti, kuki, { _csrf: token(html), sandi: sandiBaru, konfirmasi: sandiBaru })).headers.get('location'), '/member/akun');
  assert.equal((await login(sementara)).status, 401);
  assert.equal((await login(sandiBaru)).headers.get('location'), '/member/akun');
});

test('riwayat dan bukti transfer dibatasi ke Customer yang ditautkan', async () => {
  const daftar = await ambilForm('/member/daftar');
  const nomor = '081234567896';
  const akun = await kirim('/member/daftar', daftar.cookie, {
    _csrf: daftar.csrf, whatsapp: nomor, jenis_kelamin: 'perempuan', sandi, konfirmasi: sandi, setuju: 'ya',
  });
  const kuki = cookie(akun);
  const id = db.prepare(`INSERT INTO penjualan (nomor,tanggal,waktu,subtotal,total,cara,dibayar)
    VALUES ('NOTA-UJI-MEMBER','2026-11-14','10:00',25000,25000,'transfer',25000)`).run().lastInsertRowid;
  const dashboard = async () => (await minta('/member/akun', { headers: { cookie: kuki } })).text();
  const awal = await dashboard();
  assert.doesNotMatch(awal, /NOTA-UJI-MEMBER/);
  const unggah = async () => {
    const data = new FormData();
    data.set('_csrf', token(awal));
    data.set('id', String(id));
    data.set('bukti', new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+yP6sAAAAASUVORK5CYII=', 'base64')]), 'uji.png');
    return minta('/member/bukti', { method: 'POST', headers: { cookie: kuki }, body: data });
  };
  assert.equal((await unggah()).status, 404);
  const admin = await masuk();
  assert.equal((await kirim(`/admin/penjualan/${id}/member`, admin.kuki, { _csrf: admin.csrf, whatsapp: nomor })).status, 303);
  assert.match(await dashboard(), /NOTA-UJI-MEMBER/);
  const nota = `/member/nota?id=${id}`;
  const dokumen = await minta(nota, { headers: { cookie: kuki } });
  assert.equal(dokumen.status, 200);
  assert.match(await dokumen.text(), /NOTA PENJUALAN/);
  const invoice = `/member/nota?id=${id}&jenis=invoice`;
  const invoicePemilik = await minta(invoice, { headers: { cookie: kuki } });
  assert.equal(invoicePemilik.status, 200);
  const invoiceHtml = await invoicePemilik.text();
  assert.match(invoiceHtml, /INVOICE/);
  assert.match(invoiceHtml, /Menunggu verifikasi pembayaran/);
  assert.doesNotMatch(invoiceHtml, /\\(lunas\\)/i);
  assert.equal((await minta(nota)).headers.get('location'), '/member/masuk');
  const lain = await ambilForm('/member/daftar');
  const akunLain = await kirim('/member/daftar', lain.cookie, {
    _csrf: lain.csrf, whatsapp: '081234567897', jenis_kelamin: 'perempuan', sandi, konfirmasi: sandi, setuju: 'ya',
  });
  assert.equal((await minta(nota, { headers: { cookie: cookie(akunLain) } })).status, 404);
  assert.equal((await minta(invoice, { headers: { cookie: cookie(akunLain) } })).status, 404);
  assert.equal((await unggah()).status, 303);
  const bukti = `/admin/penjualan/${id}/bukti-transfer`;
  assert.equal((await minta(bukti, { headers: { cookie: kuki } })).headers.get('location'), '/admin/masuk');
  assert.equal((await minta(bukti, { headers: { cookie: admin.kuki } })).headers.get('content-type'), 'image/png');
  assert.match(await dashboard(), /Menunggu Verifikasi/);
  assert.equal((await kirim(bukti, admin.kuki, { _csrf: admin.csrf, status: 'ditolak' })).status, 303);
  assert.match(await dashboard(), /Menunggu Verifikasi/);
  assert.equal((await kirim(bukti, admin.kuki, { _csrf: admin.csrf, status: 'ditolak', alasan: 'Nominal <tidak sesuai>' })).status, 303);
  const ditolak = await dashboard();
  assert.match(ditolak, /Bukti Ditolak/);
  assert.match(ditolak, /Nominal &lt;tidak sesuai&gt;/);
  // Hanya bagian Riwayat Belanja yang difilter; kartu Langkah Berikutnya boleh menyebut nota yang perlu tindakan.
  const hasilFilter = async (q) => { const h = await (await minta('/member/akun?' + q, { headers: { cookie: kuki } })).text(); return h.slice(h.indexOf('id="transaksi"'), h.indexOf('id="profil"')); };
  assert.match(await hasilFilter('cari=nota-uji&status=ditolak'), /NOTA-UJI-MEMBER/);
  assert.doesNotMatch(await hasilFilter('status=diterima'), /NOTA-UJI-MEMBER/);
  assert.match(await hasilFilter('cari=lain'), /Tidak ada transaksi yang cocok/);

  assert.equal((await unggah()).status, 303);
  assert.equal((await unggah()).status, 404);
  assert.match(await dashboard(), /Menunggu Verifikasi/);
  assert.equal((await kirim(bukti, admin.kuki, { _csrf: admin.csrf, status: 'diterima' })).status, 303);
  assert.match(await dashboard(), /Bukti Diterima/);
  const invoiceTerverifikasi = await minta(invoice, { headers: { cookie: kuki } });
  assert.equal(invoiceTerverifikasi.status, 200);
  assert.match(await invoiceTerverifikasi.text(), /Pembayaran tercatat/);
  assert.doesNotMatch(await dashboard(), /Nominal &lt;tidak sesuai&gt;/);
  db.prepare('UPDATE penjualan SET batal = 1 WHERE id = ?').run(id);
  assert.equal((await minta(nota, { headers: { cookie: kuki } })).status, 404);
  assert.equal((await minta(invoice, { headers: { cookie: kuki } })).status, 404);
  assert.equal((await unggah()).status, 404);
});

test('pesanan ambil mencatat harga konfirmasi, stok dan jurnal sekali', async () => {
  const f = await ambilForm('/member/daftar');
  const r = await kirim('/member/daftar', f.cookie, {
    _csrf: f.csrf, whatsapp: '081234567898', jenis_kelamin: 'perempuan', sandi, konfirmasi: sandi, setuju: 'ya',
  });
  const kuki = cookie(r);
  const pid = Number(db.prepare("INSERT INTO produk (nama, golongan, tampil, harga_jual) VALUES ('Alat uji', 'non_obat', 1, 12000)").run().lastInsertRowid);
  db.prepare('INSERT INTO batch (produk_id, jumlah, harga_beli) VALUES (?, 5, 5000)').run(pid);
  const html = async () => (await minta('/member/pesanan', { headers: { cookie: kuki } })).text();
  const teks = await html();
  assert.match(teks, /Panduan Pesanan/);
  const csrf = token(teks);
  const k = { _csrf: csrf, produk: pid, jumlah: 2, token: /name="token" value="([^"]+)"/.exec(teks)[1] };
  assert.equal((await kirim('/member/pesanan', kuki, { ...k, jumlah: 0, harga: 1 })).status, 303);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM pesanan_ambil').get().n, 0);
  assert.equal((await kirim('/member/pesanan', kuki, { ...k, jumlah: 100, harga: 1 })).status, 303);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM pesanan_ambil').get().n, 0);
  assert.equal((await kirim('/member/pesanan', kuki, { ...k, harga: 1, status: 'siap', member_id: 999 })).status, 303);
  assert.equal((await kirim('/member/pesanan', kuki, k)).status, 303);
  const hasil = () => db.prepare('SELECT * FROM pesanan_ambil').all();
  assert.equal(hasil().length, 1);
  const id = hasil()[0].id;
  const admin = await masuk();
  const dasbor = async (jalur, sesi) => (await minta(jalur, { headers: { cookie: sesi } })).text();
  const badge = /aria-label="1 pesanan menunggu tindakan"/;
  assert.match(await dasbor('/admin', admin.kuki), badge);
  assert.doesNotMatch(await dasbor('/member/akun', kuki), badge);
  const tindakan = (aksi, extra) => kirim('/admin/pesanan', admin.kuki, { _csrf: admin.csrf, id, aksi, ...extra });
  await tindakan('konfirmasi', { instruksi: 'Transfer ke rekening uji.' });
  assert.doesNotMatch(await dasbor('/admin', admin.kuki), badge);
  assert.match(await dasbor('/member/akun', kuki), badge);
  const halamanAdmin = () => dasbor('/admin/pesanan?status=semua', admin.kuki);
  const draf = async () => decodeURIComponent(/wa\.me\/6281234567898\?text=([^"]+)/.exec(await halamanAdmin())[1]);
  assert.match(await draf(), new RegExp('pesanan AMB-' + id));
  assert.match(await draf(), /Total yang perlu dibayar/);
  assert.match(await html(), /Tanya Pesanan via WhatsApp/);
  assert.match(await html(), /Batas unggah bukti transfer.*WIB/);
  assert.ok(hasil()[0].batas_bayar > Date.now());
  const tambahan = { ...k, token: 'a'.repeat(48), jumlah: 1 };
  await kirim('/member/pesanan', kuki, tambahan);
  const idTerlambat = hasil().find(o => o.token === tambahan.token).id;
  await tindakan('konfirmasi', { id: idTerlambat, instruksi: 'Transfer ke rekening uji.' });
  const cadangan = require('../src/rute/pesanan').dipesan;
  assert.equal(cadangan(pid), 3);
  db.prepare('UPDATE pesanan_ambil SET batas_bayar = 1 WHERE id = ?').run(idTerlambat);
  assert.equal(cadangan(pid), 2);
  assert.match(await html(), /Batas unggah bukti transfer telah lewat/);
  assert.equal(hasil().find(o => o.id === idTerlambat).status, 'batal');
  assert.match(await html(), /Rp24\.000/);
  db.prepare('UPDATE produk SET harga_jual = 14000 WHERE id = ?').run(pid);
  const data = new FormData();
  data.set('_csrf', csrf);
  data.set('id', id);
  data.set('bukti', new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+yP6sAAAAASUVORK5CYII=', 'base64')]), 'uji.png');
  const unggah = () => minta('/member/pesanan/bukti', { method: 'POST', headers: { cookie: kuki }, body: data });
  assert.equal((await unggah()).status, 303);
  db.prepare('UPDATE pesanan_ambil SET batas_bayar = 1 WHERE id = ?').run(id);
  await html();
  assert.equal(hasil()[0].status, 'periksa');
  assert.equal(cadangan(pid), 2);
  assert.equal((await minta('/admin/pesanan/bukti?id=' + id, { headers: { cookie: kuki } })).headers.get('location'), '/admin/masuk');
  assert.match(await dasbor('/admin', admin.kuki), badge);
  assert.doesNotMatch(await dasbor('/member/akun', kuki), badge);
  await tindakan('tolak', { alasan: 'Nominal belum cocok.' });
  assert.match(await html(), /Nominal belum cocok/);
  assert.match(await draf(), /Nominal belum cocok/);
  assert.ok(hasil()[0].batas_bayar > Date.now());
  assert.match(await dasbor('/member/akun', kuki), badge);
  await unggah();
  await tindakan('terima');
  await tindakan('terima');
  const o = hasil()[0];
  assert.equal(o.status, 'siap');
  assert.match(await draf(), /siap diambil/);
  const nota = db.prepare('SELECT * FROM penjualan WHERE id = ?').get(o.penjualan_id);
  assert.equal(nota.total, 24000);
  assert.ok(nota.jurnal_id);
  assert.equal(db.prepare('SELECT jumlah FROM batch WHERE produk_id = ?').get(pid).jumlah, 3);
  assert.match(await dasbor('/member/akun', kuki), badge);
  const jalurRefund = '/admin/pesanan/pengembalian';
  const catatRefund = (pesanan, referensi) => {
    const refund = new FormData();
    refund.set('_csrf', admin.csrf);
    refund.set('id', pesanan);
    refund.set('referensi', referensi);
    refund.set('alasan', 'Pesanan tidak dapat dipenuhi.');
    refund.set('cocok', '1');
    refund.set('tanggal_masuk', '2026-11-14');
    refund.set('bukti', data.get('bukti'));
    return minta(jalurRefund, { method: 'POST', headers: { cookie: admin.kuki }, body: refund });
  };
  assert.equal((await catatRefund(idTerlambat, 'REF-UJI-1')).status, 303);
  assert.equal(db.prepare('SELECT nominal FROM pengembalian_pesanan WHERE pesanan_id = ?').get(idTerlambat).nominal, 12000);
  assert.equal((await catatRefund(idTerlambat, 'REF-UJI-1')).status, 303);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM pengembalian_pesanan WHERE pesanan_id = ?').get(idTerlambat).n, 1);
  assert.match(await html(), /Dana Dikembalikan/);
  const buktiRefund = '/member/pesanan/pengembalian?id=' + idTerlambat;
  assert.equal((await minta(buktiRefund, { headers: { cookie: kuki } })).headers.get('cache-control'), 'no-store');
  assert.equal((await minta(buktiRefund)).headers.get('location'), '/member/masuk');
  await tindakan('selesai');
  assert.doesNotMatch(await dasbor('/member/akun', kuki), badge);
  assert.doesNotMatch(await dasbor('/admin/pesanan', admin.kuki), /Alat uji/);
  assert.match(await dasbor('/admin/pesanan?status=selesai&cari=081234567898', admin.kuki), /Sudah Diambil/);
  assert.match(await dasbor('/admin/pesanan?status=semua&cari=tidak-ada', admin.kuki), /Tidak ada pesanan yang cocok/);
  const siap = db.prepare(`INSERT INTO pesanan_ambil (token, member_id, produk_id, jumlah, dibuat, status, harga, penjualan_id)
    VALUES (?, ?, ?, 2, ?, 'siap', 12000, ?)`);
  db.prepare('UPDATE pesanan_ambil SET penjualan_id = NULL WHERE id = ?').run(id);
  const idSiap = Number(siap.run('b'.repeat(48), o.member_id, pid, Date.now(), nota.id).lastInsertRowid);
  await catatRefund(idSiap, 'REF-UJI-2');
  assert.equal(db.prepare('SELECT batal FROM penjualan WHERE id = ?').get(nota.id).batal, 1);
  assert.equal(db.prepare('SELECT jumlah FROM batch WHERE produk_id = ?').get(pid).jumlah, 3);
  assert.equal(db.prepare("SELECT SUM(jumlah) n FROM karantina_retur WHERE sumber = 'pesanan' AND sumber_id = ? AND status = 'karantina'").get(idSiap).n, 2);
  assert.equal(db.prepare("SELECT SUM(debit - kredit) n FROM jurnal_baris WHERE akun_kode = '2-104'").get().n, 0);
  assert.match(await html(), /Sudah Diambil/);
});


test('unggah bukti pesanan menolak akses Customer lain dan CSRF yang salah', async () => {
  // Batas registrasi per IP sudah terpakai oleh uji sebelumnya di berkas ini; kosongkan agar uji ini independen.
  db.prepare('DELETE FROM batas_member').run();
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
