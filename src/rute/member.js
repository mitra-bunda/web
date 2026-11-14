'use strict';

const crypto = require('node:crypto');
const { db, transaksi, log, jumlahTindakanPesanan } = require('../db');
const { hashSandi, cocokSandi, UMUR_SESI } = require('../auth');
const { bacaCookie, samaAman } = require('../http');
const { halaman: halamanAdmin } = require('../views/tata-letak');
const { profil } = require('./pengaturan');
const { simpanFoto, hapusFoto, kirimFoto } = require('./produk');
const { esc, rupiah, tgl } = require('../views/util');

const aman = process.env.NODE_ENV === 'production';
const awalan = aman ? '__Host-' : '';
const KUKI_SESI = awalan + 'mb_member';
const KUKI_FORM = awalan + 'mb_member_form';
const token = () => crypto.randomBytes(32).toString('base64url');
const tokenSah = (nilai) => /^[A-Za-z0-9_-]{43}$/.test(nilai || '');
const hashToken = (nilai) => crypto.createHash('sha256').update(nilai).digest('hex');
const kuki = (nama, nilai, detik) =>
  `${nama}=${nilai}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${detik}${aman ? '; Secure' : ''}`;
const hashCadangan = hashSandi(token());

function sesi(req) {
  const id = bacaCookie(req)[KUKI_SESI];
  if (!tokenSah(id)) return null;
  const data = db.prepare(`SELECT s.id, s.csrf, m.id member_id, m.whatsapp, m.jenis_kelamin, m.reset_sampai FROM sesi_member s
    JOIN member m ON m.id = s.member_id WHERE s.id = ? AND s.kedaluwarsa > ?`).get(hashToken(id), Date.now());
  return data && (data.reset_sampai === null || data.reset_sampai > Date.now()) ? data : null;
}

function batasi(kunci, batas, menit) {
  const kini = Date.now();
  db.prepare('DELETE FROM batas_member WHERE sampai <= ?').run(kini);
  const hasil = db.prepare(`INSERT INTO batas_member (kunci, jumlah, sampai) VALUES (?, 1, ?)
    ON CONFLICT(kunci) DO UPDATE SET jumlah = MIN(jumlah + 1, ?) RETURNING jumlah`)
    .get(hashToken(kunci), kini + menit * 60000, batas + 1);
  return hasil.jumlah > batas;
}

function halaman(res, judul, isi, status = 200, dashboard = false) {
  res.html(`<!doctype html><html lang="id"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${judul} | Apotek Mitra Bunda</title>
<link rel="icon" href="/aset/img/favicon-32.png">
<link rel="stylesheet" href="/aset/css/tokens.css"><link rel="stylesheet" href="/aset/css/situs.css">
<link rel="stylesheet" href="/aset/css/member.css"><script src="/aset/js/member.js" defer></script><script src="/aset/js/ke-atas.js" defer></script></head>
<body><header class="s-atas"><div class="s-wadah s-atas__isi">
<a class="s-merek" href="/"><img src="/aset/img/logo-dan-nama.webp" alt="Apotek Mitra Bunda" width="242" height="230"></a>
<a class="m-beranda" href="/">Kembali ke Beranda</a></div></header>
<main class="m-wadah"><section class="m-panel${dashboard ? ' m-dashboard' : ''}"><h1>${judul}</h1>${isi}</section></main></body></html>`, status);
}

function formulir(req, res, daftar, { galat = '', nilai = {}, status = 200 } = {}) {
  const ada = bacaCookie(req)[KUKI_FORM];
  const csrf = tokenSah(ada) ? ada : token();
  res.setHeader('Set-Cookie', kuki(KUKI_FORM, csrf, 1800));
  const bantuan = nomorWhatsApp(String(profil().whatsapp || ''));
  const aksi = daftar ? 'daftar' : 'masuk';
  halaman(res, daftar ? 'Daftar Member' : 'Masuk Member', `
<p class="m-pembuka">${daftar ? 'Lengkapi informasi berikut untuk membuat akun.' : 'Gunakan nomor WhatsApp dan kata sandi akun member Anda.'}</p>
${galat ? `<p class="m-galat" role="alert">${esc(galat)}</p>` : ''}
<form method="post" action="/member/${aksi}" class="m-form">
<input type="hidden" name="_csrf" value="${csrf}">
<label>Nomor WhatsApp<input type="tel" name="whatsapp" autocomplete="${daftar ? 'tel' : 'username'}" required maxlength="24" value="${esc(nilai.whatsapp)}"></label>
${daftar ? `<label>Jenis Kelamin<select name="jenis_kelamin" required>
<option value="">Pilih Jenis Kelamin</option>
<option value="laki-laki"${nilai.jenis_kelamin === 'laki-laki' ? ' selected' : ''}>Laki-laki</option>
<option value="perempuan"${nilai.jenis_kelamin === 'perempuan' ? ' selected' : ''}>Perempuan</option>
</select></label>` : ''}
<label>Kata Sandi<input type="password" name="sandi" autocomplete="${daftar ? 'new-password' : 'current-password'}" required maxlength="128"${daftar ? ' minlength="12" aria-describedby="petunjuk-sandi"' : ''}></label>
${daftar ? `<p class="m-petunjuk" id="petunjuk-sandi">Gunakan minimal 12 karakter.</p>
<label>Konfirmasi Kata Sandi<input type="password" name="konfirmasi" autocomplete="new-password" required minlength="12" maxlength="128"></label>` : ''}
<button class="m-tampil-sandi" type="button" aria-pressed="false" hidden>Tampilkan Kata Sandi</button>
${daftar ? `<label class="m-setuju"><input type="checkbox" name="setuju" value="ya" required ${nilai.setuju === 'ya' ? 'checked' : ''}><span>Saya setuju Apotek Mitra Bunda menyimpan nomor WhatsApp dan jenis kelamin untuk mengelola akun dan menyesuaikan sapaan.</span></label>` : ''}
<button class="s-tombol s-tombol--primer" type="submit">${daftar ? 'Buat Akun Member' : 'Masuk'}</button>
</form>
${!daftar && bantuan ? `<p class="m-pembuka"><a href="https://wa.me/${bantuan.slice(1)}?text=${encodeURIComponent('Selamat pagi/siang, Admin Apotek Mitra Bunda. Saya ingin meminta bantuan pengaturan ulang kata sandi akun member. Saya menghubungi melalui nomor WhatsApp yang terdaftar. Terima kasih.')}" target="_blank" rel="noopener noreferrer">Lupa Kata Sandi? Hubungi Admin</a></p>` : ''}
<p class="m-pembuka">${daftar ? 'Sudah punya akun?' : 'Belum punya akun?'} <a href="/member/${daftar ? 'masuk' : 'daftar'}">${daftar ? 'Masuk Member' : 'Daftar Member'}</a></p>`, status);
}

function formDaftar(req, res) {
  if (sesi(req)) return res.alih('/member/akun');
  formulir(req, res, true);
}

function formMasuk(req, res) {
  if (sesi(req)) return res.alih('/member/akun');
  formulir(req, res, false);
}

function csrfSah(req) {
  const csrf = bacaCookie(req)[KUKI_FORM];
  return tokenSah(csrf) && samaAman(csrf, req.form.kolom._csrf);
}

function mulaiSesi(res, id, tujuan = '/member/akun') {
  const nilai = token();
  const kini = Date.now();
  db.prepare('DELETE FROM sesi_member WHERE kedaluwarsa <= ?').run(kini);
  db.prepare('INSERT INTO sesi_member (id, member_id, csrf, kedaluwarsa) VALUES (?, ?, ?, ?)')
    .run(hashToken(nilai), id, token(), kini + UMUR_SESI);
  res.alih(tujuan, [kuki(KUKI_SESI, nilai, UMUR_SESI / 1000), kuki(KUKI_FORM, '', 0)]);
}

function daftar(req, res) {
  if (!csrfSah(req)) return formulir(req, res, true, { galat: 'Muat ulang formulir dan coba lagi.', status: 403 });
  if (sesi(req)) return res.alih('/member/akun');

  const kolom = req.form.kolom;
  const whatsapp = String(kolom.whatsapp || '').trim().slice(0, 25);
  const jenis_kelamin = kolom.jenis_kelamin;
  const nilai = { whatsapp, jenis_kelamin, setuju: kolom.setuju };
  const sandi = String(kolom.sandi || '');
  const nomor = nomorWhatsApp(whatsapp);
  const galat = (pesan, status = 400) => formulir(req, res, true, { galat: pesan, nilai, status });
  if (batasi('daftar:' + req.ip, 12, 15)) return galat('Terlalu banyak percobaan. Coba lagi dalam 15 menit.', 429);
  if (!nomor) return galat('Masukkan nomor WhatsApp Indonesia yang valid.');
  if (jenis_kelamin !== 'laki-laki' && jenis_kelamin !== 'perempuan') return galat('Pilih jenis kelamin untuk sapaan pada akun Anda.');
  if (sandi.length < 12 || sandi.length > 128) return galat('Gunakan kata sandi sepanjang 12–128 karakter.');
  if (sandi !== kolom.konfirmasi) return galat('Konfirmasi kata sandi harus sama.');
  if (kolom.setuju !== 'ya') return galat('Centang persetujuan untuk melanjutkan pendaftaran.');

  const hasil = db.prepare(`INSERT INTO member (whatsapp, jenis_kelamin, hash, terdaftar) VALUES (?, ?, ?, ?)
    ON CONFLICT(whatsapp) DO NOTHING`).run(nomor, jenis_kelamin, hashSandi(sandi), Date.now());
  if (!hasil.changes) return galat('Pendaftaran tidak dapat dilanjutkan. Jika sudah memiliki akun, silakan masuk.', 409);
  mulaiSesi(res, hasil.lastInsertRowid);
}

function nomorWhatsApp(nilai) {
  const nomor = nilai.replace(/[\s()-]/g, '').replace(/^\+/, '').replace(/^0/, '62');
  return nilai.length <= 24 && /^628[0-9]{8,11}$/.test(nomor) ? '+' + nomor : '';
}

function masuk(req, res) {
  if (!csrfSah(req)) return formulir(req, res, false, { galat: 'Muat ulang formulir dan coba lagi.', status: 403 });
  if (sesi(req)) return res.alih('/member/akun');
  const whatsapp = String(req.form.kolom.whatsapp || '').trim().slice(0, 25);
  const nomor = nomorWhatsApp(whatsapp);
  const sandi = String(req.form.kolom.sandi || '');
  const galat = (pesan, status) => formulir(req, res, false, { galat: pesan, nilai: { whatsapp }, status });
  if (batasi('masuk-ip:' + req.ip, 30, 15) || batasi('masuk-nomor:' + nomor, 5, 15)) {
    return galat('Terlalu banyak percobaan. Coba lagi dalam 15 menit.', 429);
  }
  const akun = nomor ? db.prepare('SELECT id, hash, reset_sampai FROM member WHERE whatsapp = ?').get(nomor) : null;
  if (sandi.length > 128 || !cocokSandi(sandi, akun?.hash || hashCadangan) || !akun || (akun.reset_sampai !== null && akun.reset_sampai <= Date.now())) {
    return galat('Nomor WhatsApp atau kata sandi salah.', 401);
  }
  db.prepare('DELETE FROM batas_member WHERE kunci = ?').run(hashToken('masuk-nomor:' + nomor));
  mulaiSesi(res, akun.id, akun.reset_sampai === null ? '/member/akun' : '/member/kata-sandi');
}

function akun(req, res) {
  const data = sesi(req);
  if (!data) return res.alih('/member/masuk');
  if (data.reset_sampai !== null) return res.alih('/member/kata-sandi');
  const daftar = db.prepare(`SELECT p.id, p.nomor, p.total, p.tanggal, p.cara, p.batal, m.status, m.alasan_tolak
    FROM penjualan p LEFT JOIN penjualan_member m ON m.penjualan_id = p.id
    WHERE COALESCE(m.member_id, p.member_id) = ? ORDER BY p.id DESC`).all(data.member_id);
  const galat = req.query.get('galat');
  const label = { ditinjau: 'Menunggu Verifikasi', diterima: 'Bukti Diterima', ditolak: 'Bukti Ditolak' };
  const filter = { belum: 'Belum Unggah Bukti', ...label, batal: 'Transaksi Dibatalkan' };
  const cari = (req.query.get('cari') || '').trim().slice(0, 80);
  const pilihan = req.query.get('status');
  const status = Object.hasOwn(filter, pilihan) ? pilihan : '';
  const cocok = daftar.filter(p => {
    const statusBukti = p.batal ? 'batal' : p.cara === 'transfer' ? (p.status || 'belum') : '';
    return (!status || statusBukti === status) && p.nomor.toLowerCase().includes(cari.toLowerCase());
  });
  const tindakanPesanan = jumlahTindakanPesanan(data.member_id);
  halaman(res, 'Dashboard Customer', `<p class="m-pembuka">Selamat datang, ${sapaan(data)}.</p>
<nav class="m-navigasi" aria-label="Dashboard Customer"><a href="/member/pesanan">Pesanan dan Pembayaran${tindakanPesanan ? ` <span class="pesanan-badge" aria-label="${tindakanPesanan} pesanan menunggu tindakan">${tindakanPesanan}</span>` : ''}</a><a href="#transaksi">Riwayat Belanja</a><a href="/#produk">Lihat Produk</a><a href="#profil">Profil</a></nav>
<section class="m-ringkasan" aria-label="Ringkasan pembelian">
<div>Transaksi<strong>${daftar.length}</strong></div><div>Total Pembelian<strong>${rupiah(daftar.reduce((total, p) => total + (p.batal ? 0 : p.total), 0))}</strong></div>
<div>Bukti Menunggu Verifikasi<strong>${daftar.filter(p => !p.batal && p.status === 'ditinjau').length}</strong></div>
</section>
${aksiCustomer(data)}
<section id="transaksi"><h2>Riwayat Belanja</h2>
${galat ? `<p class="m-galat" role="alert">${esc(galat)}</p>` : ''}
${daftar.length ? `<form method="get" action="/member/akun#transaksi" class="m-form m-filter">
<label>Nomor Nota<input name="cari" type="search" value="${esc(cari)}" maxlength="80"></label>
<label>Status Transaksi<select name="status"><option value="">Semua Status</option>${Object.entries(filter).map(([k, nama]) => `<option value="${k}"${status === k ? ' selected' : ''}>${nama}</option>`).join('')}</select></label>
<button class="s-tombol s-tombol--primer">Cari Transaksi</button>
${cari || status ? '<a class="s-tombol s-tombol--sekunder" href="/member/akun#transaksi">Hapus Filter</a>' : ''}
</form>` : ''}
${cocok.length ? cocok.map(p => `<article class="m-transaksi">
<div><h3>${esc(p.nomor)}</h3><p>${tgl(p.tanggal)} · ${{tunai:'Tunai',transfer:'Transfer',qris:'QRIS'}[p.cara]}</p></div>
<div><strong>${rupiah(p.total)}</strong><p>${p.batal ? 'Dibatalkan' : 'Tercatat di Kasir'}${!p.batal && p.status ? ' · ' + label[p.status] : ''}</p></div>
${!p.batal ? `<a class="s-tombol s-tombol--sekunder" href="/member/nota?id=${p.id}">Lihat dan Simpan Nota</a> <a class="s-tombol s-tombol--sekunder" href="/member/nota?id=${p.id}&jenis=invoice">Invoice / Simpan PDF</a>` : ''}
${!p.batal && p.status === 'ditolak' && p.alasan_tolak ? `<p class="m-galat"><strong>Alasan Penolakan</strong><br>${esc(p.alasan_tolak)}</p>` : ''}
${!p.batal && p.cara === 'transfer' && (!p.status || p.status === 'ditolak') ? `<form method="post" action="/member/bukti" enctype="multipart/form-data" class="m-form">
<input type="hidden" name="_csrf" value="${data.csrf}"><input type="hidden" name="id" value="${p.id}">
<label>Bukti Transfer <input type="file" name="bukti" accept="image/jpeg,image/png,image/webp" required></label>
<button class="s-tombol s-tombol--sekunder">Unggah Bukti</button></form>` : ''}
</article>`).join('') : daftar.length ? '<p class="m-pembuka">Tidak ada transaksi yang cocok.</p>' : '<p class="m-pembuka">Belum ada transaksi yang ditautkan ke akun Anda. Hubungi apotek jika pembelian Anda belum muncul.</p>'}</section>
<section id="profil"><h2>Profil</h2><form method="post" action="/member/profil" class="m-form">
<input type="hidden" name="_csrf" value="${data.csrf}">
<label>Nama Lengkap<input name="nama" maxlength="80" autocomplete="name" value="${esc(profilMember(data).nama || '')}" required></label>
<button class="s-tombol s-tombol--primer" type="submit">Simpan Profil</button></form>
<dl class="m-data"><div><dt>Nomor WhatsApp</dt><dd>${esc(data.whatsapp)}</dd></div></dl>
<form method="post" action="/member/keluar" class="m-form"><input type="hidden" name="_csrf" value="${data.csrf}"><button class="s-tombol s-tombol--sekunder">Keluar</button></form></section>`, 200, true);
}

function nota(req, res) {
  const data = sesi(req);
  if (!data) return res.alih('/member/masuk');
  if (data.reset_sampai !== null) return res.alih('/member/kata-sandi');
  const id = Number(req.query.get('id'));
  const milik = db.prepare(`SELECT 1 FROM penjualan p LEFT JOIN penjualan_member m ON m.penjualan_id = p.id
    WHERE p.id = ? AND COALESCE(m.member_id, p.member_id) = ? AND p.batal = 0`).get(id, data.member_id);
  if (!milik) return halaman(res, 'Nota Tidak Ditemukan', '<a href="/member/akun#transaksi">Kembali ke Riwayat Belanja</a>', 404);
  const jenis = req.query.get('jenis') === 'invoice' ? 'invoice' : 'nota';
  return require('./penjualan').dokumen(req, res, null, id, jenis, '/member/akun#transaksi', true);
}

function unggahBukti(req, res) {
  const data = sesi(req);
  if (!data) return res.alih('/member/masuk');
  if (data.reset_sampai !== null) return res.alih('/member/kata-sandi');
  if (!samaAman(data.csrf, req.form.kolom._csrf)) return res.html('Muat ulang formulir dan coba lagi.', 403);
  const id = Number(req.form.kolom.id);
  const lama = db.prepare(`SELECT m.bukti FROM penjualan_member m JOIN penjualan p ON p.id = m.penjualan_id
    WHERE p.id = ? AND m.member_id = ? AND p.batal = 0 AND p.cara = 'transfer' AND (m.status IS NULL OR m.status = 'ditolak')`).get(id, data.member_id);
  if (!lama) return res.html('Transaksi tidak tersedia untuk unggah bukti.', 404);
  let foto;
  try {
    foto = simpanFoto(req.form.berkas.bukti);
    if (!foto) return res.alih('/member/akun?galat=Pilih%20gambar%20bukti%20transfer.#transaksi');
    const hasil = db.prepare(`UPDATE penjualan_member SET bukti = ?, status = 'ditinjau', alasan_tolak = NULL
      WHERE penjualan_id = ? AND member_id = ? AND (status IS NULL OR status = 'ditolak')
      AND EXISTS (SELECT 1 FROM penjualan WHERE id = ? AND batal = 0 AND cara = 'transfer')`)
      .run(foto, id, data.member_id, id);
    if (!hasil.changes) throw new Error('Transaksi berubah. Muat ulang halaman.');
  } catch {
    hapusFoto(foto);
    return res.alih('/member/akun?galat=Gunakan%20gambar%20JPG%2C%20PNG%2C%20atau%20WebP%20hingga%205%20MB.#transaksi');
  }
  try { hapusFoto(lama.bukti); } catch { console.warn('Bukti transfer lama tidak dapat dibersihkan.'); }
  res.alih('/member/akun#transaksi');
}

function tautkanPenjualan(req, res, admin, id) {
  const nomor = nomorWhatsApp(String(req.form.kolom.whatsapp || '').trim());
  const member = nomor && db.prepare('SELECT id FROM member WHERE whatsapp = ?').get(nomor);
  const penjualan = db.prepare('SELECT id FROM penjualan WHERE id = ? AND batal = 0').get(id);
  if (!member || !penjualan) return res.alih(`/admin/penjualan/${id}?galat=Akun%20atau%20transaksi%20tidak%20ditemukan.`);
  const terkait = db.prepare('SELECT member_id FROM penjualan_member WHERE penjualan_id = ?').get(id);
  if (terkait) return res.alih(`/admin/penjualan/${id}?galat=Transaksi%20sudah%20ditautkan.`);
  transaksi(() => {
    db.prepare('INSERT INTO penjualan_member (penjualan_id, member_id) VALUES (?, ?)').run(id, member.id);
    log(admin.pengguna.id, 'member.taut_penjualan', { penjualan_id: id, member_id: member.id });
  });
  res.alih(`/admin/penjualan/${id}?pesan=Transaksi%20ditautkan.`);
}

function lihatBukti(req, res, admin, id) {
  const data = db.prepare('SELECT bukti FROM penjualan_member WHERE penjualan_id = ?').get(id);
  if (!data?.bukti) return res.html('Bukti transfer tidak ditemukan.', 404);
  kirimFoto(req, res, data.bukti);
}

function tinjauBukti(req, res, admin, id) {
  const status = req.form.kolom.status;
  if (status !== 'diterima' && status !== 'ditolak') return res.html('Status tidak valid.', 400);
  const alasan = String(req.form.kolom.alasan || '').trim();
  if (status === 'ditolak' && (!alasan || alasan.length > 160)) {
    return res.alih(`/admin/penjualan/${id}?galat=${encodeURIComponent('Isi alasan penolakan dengan maksimal 160 karakter.')}`);
  }
  transaksi(() => {
    const hasil = db.prepare(`UPDATE penjualan_member SET status = ?, alasan_tolak = ? WHERE penjualan_id = ?
      AND status = 'ditinjau' AND EXISTS (SELECT 1 FROM penjualan WHERE id = ? AND batal = 0)`).run(status, status === 'ditolak' ? alasan : null, id, id);
    if (hasil.changes) log(admin.pengguna.id, 'member.tinjau_bukti', { penjualan_id: id, status });
  });
  res.alih(`/admin/penjualan/${id}`);
}

function keluar(req, res) {
  const data = sesi(req);
  if (!data) return res.alih('/member/masuk');
  if (!samaAman(data.csrf, req.form.kolom._csrf)) {
    return halaman(res, 'Sesi Formulir Kedaluwarsa', '<p><a href="/member/akun">Kembali ke Akun Member</a></p>', 403);
  }
  db.prepare('DELETE FROM sesi_member WHERE id = ?').run(data.id);
  res.alih('/', [kuki(KUKI_SESI, '', 0), kuki(KUKI_FORM, '', 0)]);
}

function aksiCustomer(data) {
  const wa = nomorWhatsApp(String(profil().whatsapp || ''));
  const tautan = (teks) => wa ? `https://wa.me/${wa.slice(1)}?text=${encodeURIComponent(teks)}` : '/#lokasi';
  const ring = db.prepare('SELECT COUNT(*) c, COALESCE(SUM(total),0) n, MAX(tanggal) t FROM penjualan WHERE member_id = ? AND batal = 0').get(data.member_id);
  return `<section class="m-aksi" aria-label="Aksi Cepat">
<div class="m-ringkas"><div><b>${ring.c}</b><span>Kali Belanja</span></div><div><b>Rp${Number(ring.n).toLocaleString('id-ID')}</b><span>Total Belanja</span></div><div><b>${ring.t ? esc(ring.t.split('-').reverse().join('/')) : '-'}</b><span>Belanja Terakhir</span></div></div>
<div class="m-tombol-aksi">
<a class="s-tombol s-tombol--primer" href="${esc(tautan('Halo Apotek Mitra Bunda, saya ingin menebus resep dokter. Boleh saya kirim foto resepnya?'))}" target="_blank" rel="noopener noreferrer">Tebus Resep lewat WhatsApp</a>
<a class="s-tombol s-tombol--sekunder" href="${esc(tautan('Halo Apotek Mitra Bunda, saya ingin menanyakan ketersediaan produk.'))}" target="_blank" rel="noopener noreferrer">Tanya Stok Produk</a>
<a class="s-tombol s-tombol--sekunder" href="/#produk">Lihat Katalog</a>
<a class="s-tombol s-tombol--sekunder" href="/#layanan">Layanan Cek Kesehatan</a>
</div></section>`;
}

const profilMember = (data) => db.prepare('SELECT nama FROM member WHERE id = ?').get(data.member_id) || {};

function simpanProfil(req, res) {
  const data = sesi(req);
  if (!data) return res.alih('/member/masuk');
  if (!samaAman(data.csrf, req.form.kolom._csrf)) return halaman(res, 'Sesi Formulir Kedaluwarsa', '<p><a href="/member/akun">Kembali ke Akun Member</a></p>', 403);
  if (data.reset_sampai !== null) return res.alih('/member/kata-sandi');
  const nama = String(req.form.kolom.nama || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  if (!nama) return res.alih('/member/akun');
  db.prepare('UPDATE member SET nama = ? WHERE id = ?').run(nama, data.member_id);
  res.alih('/member/akun');
}

const sapaan = (data) => data.jenis_kelamin === 'perempuan' ? 'Ibu' : 'Bapak';

function tampilGanti(req, res, galat = '', status = 200) {
  const data = sesi(req);
  if (!data) return res.alih('/member/masuk');
  if (data.reset_sampai === null) return res.alih('/member/akun');
  halaman(res, 'Buat Kata Sandi Baru', `
<p class="m-pembuka">${sapaan(data)}, ganti kata sandi sementara untuk melanjutkan ke akun Anda.</p>
${galat ? `<p class="m-galat" role="alert">${esc(galat)}</p>` : ''}
<form method="post" action="/member/kata-sandi" class="m-form">
<input type="hidden" name="_csrf" value="${data.csrf}">
<label>Kata Sandi Baru<input type="password" name="sandi" autocomplete="new-password" minlength="12" maxlength="128" required></label>
<label>Konfirmasi Kata Sandi<input type="password" name="konfirmasi" autocomplete="new-password" minlength="12" maxlength="128" required></label>
<button class="s-tombol s-tombol--primer">Simpan Kata Sandi</button>
</form>`, status);
}

function simpanSandi(req, res) {
  const data = sesi(req);
  if (!data) return res.alih('/member/masuk');
  if (data.reset_sampai === null) return res.alih('/member/akun');
  const { _csrf, sandi, konfirmasi } = req.form.kolom;
  if (!samaAman(data.csrf, _csrf)) return tampilGanti(req, res, 'Muat ulang formulir dan coba lagi.', 403);
  if (typeof sandi !== 'string' || sandi.length < 12 || sandi.length > 128 || sandi !== konfirmasi) {
    return tampilGanti(req, res, 'Gunakan 12–128 karakter dan pastikan konfirmasinya sama.', 400);
  }
  const lama = db.prepare('SELECT hash FROM member WHERE id = ?').get(data.member_id).hash;
  if (cocokSandi(sandi, lama)) return tampilGanti(req, res, 'Gunakan kata sandi yang berbeda dari kata sandi sementara.', 400);
  transaksi(() => {
    db.prepare('UPDATE member SET hash = ?, reset_sampai = NULL WHERE id = ?').run(hashSandi(sandi), data.member_id);
    db.prepare('DELETE FROM sesi_member WHERE member_id = ?').run(data.member_id);
  });
  mulaiSesi(res, data.member_id);
}

function adminMember(req, res, sesiAdmin, { galat = '', hasil, status = 200 } = {}) {
  const isi = `<div class="adm-judul"><h1>Reset Kata Sandi Member</h1></div>
<form method="post" action="/admin/pengaturan/member/reset" class="adm-panel formulir" data-konfirmasi="Reset kata sandi member? Semua sesi Customer ini akan berakhir.">
<input type="hidden" name="_csrf" value="${esc(sesiAdmin.csrf)}">
<p class="petunjuk">Cocokkan nomor pengirim permintaan di WhatsApp dengan nomor yang dimasukkan di bawah sebelum melakukan reset.</p>
${galat ? `<p class="pemberitahuan pemberitahuan--galat" role="alert">${esc(galat)}</p>` : ''}
<label class="medan"><span>Nomor WhatsApp Terdaftar</span><input type="tel" name="whatsapp" maxlength="24" required></label>
<button type="submit" class="tombol tombol--primer">Buat Kata Sandi Sementara</button></form>
${hasil ? `<section class="adm-panel"><h2>Kata Sandi Sementara Dibuat</h2>
<p>Kirim draf ke ${esc(sapaan(hasil))} di nomor ${esc(hasil.whatsapp)}. Kata sandi berlaku 30 menit.</p>
<a class="tombol tombol--primer" href="${esc(hasil.tautan)}" target="_blank" rel="noopener noreferrer">Buka Draf WhatsApp</a></section>` : ''}`;
  res.html(halamanAdmin({ judul: 'Reset Kata Sandi Member', kini: '/admin/pengaturan', sesi: sesiAdmin, isi }), status);
}

function resetAdmin(req, res, sesiAdmin) {
  const nomor = nomorWhatsApp(String(req.form.kolom.whatsapp || '').trim());
  const data = nomor ? db.prepare('SELECT id, whatsapp, jenis_kelamin FROM member WHERE whatsapp = ?').get(nomor) : null;
  if (!data) return adminMember(req, res, sesiAdmin, { galat: 'Nomor WhatsApp member tidak ditemukan.', status: 404 });
  const sandi = crypto.randomBytes(12).toString('base64url');
  transaksi(() => {
    db.prepare('UPDATE member SET hash = ?, reset_sampai = ? WHERE id = ?').run(hashSandi(sandi), Date.now() + 30 * 60000, data.id);
    db.prepare('DELETE FROM sesi_member WHERE member_id = ?').run(data.id);
    db.prepare('DELETE FROM batas_member WHERE kunci = ?').run(hashToken('masuk-nomor:' + nomor));
    log(sesiAdmin.pengguna.id, 'member.reset_sandi', { member_id: data.id });
  });
  const pesan = [
    `Yth. ${sapaan(data)},`,
    'Menindaklanjuti permintaan Anda, Apotek Mitra Bunda telah mengatur ulang kata sandi akun member Anda.',
    `Kata sandi sementara Anda adalah *${sandi}*.`,
    'Silakan buka menu Masuk Member pada situs Apotek Mitra Bunda dan masuk menggunakan nomor WhatsApp terdaftar serta kata sandi sementara tersebut. Kata sandi sementara berlaku 30 menit sejak dibuat dan wajib diganti setelah masuk.',
    'Mohon jaga kerahasiaan kata sandi Anda. Jika Anda tidak meminta pengaturan ulang, silakan balas pesan ini.',
    'Terima kasih.\nAdmin Apotek Mitra Bunda',
  ].join('\n\n');
  adminMember(req, res, sesiAdmin, { hasil: { ...data, tautan: `https://wa.me/${nomor.slice(1)}?text=${encodeURIComponent(pesan)}` } });
}

module.exports = { nomorWhatsApp, simpanProfil, sesi, halaman, nota, unggahBukti, tautkanPenjualan, lihatBukti, tinjauBukti, formDaftar, formMasuk, daftar, masuk, akun, keluar, tampilGanti, simpanSandi, adminMember, resetAdmin };
