'use strict';
const { foto } = require('../views/foto');

const crypto = require('node:crypto');
const { db, transaksi, log, jumlahTindakanPesanan } = require('../db');
const { hashSandi, cocokSandi, UMUR_SESI } = require('../auth');
const { bacaCookie, samaAman } = require('../http');
const { halaman: halamanAdmin } = require('../views/tata-letak');
const { profil } = require('./pengaturan');
const { simpanFoto, hapusFoto, kirimFoto } = require('./produk');
const { esc, rupiah, tgl } = require('../views/util');
const { kerangka, tautanWa, inisial } = require('../views/dasbor-member');
const { ikon } = require('../views/ikon');
const { periksaSandi, daftarSyarat } = require('../sandi');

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

function halaman(res, judul, isi, status = 200, dashboard = false, samping = '') {
  res.html(`<!doctype html><html lang="id"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${judul} | Apotek Mitra Bunda</title>
<link rel="icon" href="/aset/img/favicon-32.png">
<link rel="stylesheet" href="/aset/css/tokens.css"><link rel="stylesheet" href="/aset/css/situs.css">
<link rel="stylesheet" href="/aset/css/member.css"><script src="/aset/js/member.js" defer></script><script src="/aset/js/ke-atas.js" defer></script><script src="/aset/js/validasi.js" defer></script></head>
<body><header class="s-atas"><div class="s-wadah s-atas__isi">
<a class="s-merek" href="/"><img src="/aset/img/logo-dan-nama.webp" alt="Apotek Mitra Bunda" width="242" height="230"></a>
<a class="s-tombol s-tombol--sekunder s-tombol--kembali m-beranda" href="/">Kembali ke Beranda</a></div></header>
<main class="m-wadah${samping ? ' m-wadah--foto' : ''}">${samping}<section class="m-panel${dashboard ? ' m-dashboard' : ''}"><h1>${judul}</h1>${isi}</section></main></body></html>`, status);
}

function formulir(req, res, daftar, { galat = '', nilai = {}, status = 200 } = {}) {
  const ada = bacaCookie(req)[KUKI_FORM];
  const csrf = tokenSah(ada) ? ada : token();
  res.setHeader('Set-Cookie', kuki(KUKI_FORM, csrf, 1800));
  const bantuan = nomorWhatsApp(String(profil().whatsapp || ''));
  const aksi = daftar ? 'daftar' : 'masuk';
  halaman(res, daftar ? 'Daftar' : 'Masuk', `
<p class="m-pembuka">${daftar ? 'Buat akun untuk melihat riwayat belanja, nota, dan pesanan Anda.' : 'Masukkan nomor WhatsApp atau nama pengguna, lalu kata sandi Anda.'}</p>
${!daftar && !galat && req.query && req.query.get('keluar') ? '<p class="m-sukses" role="status">Anda sudah keluar. Masuk lagi atau kembali ke Beranda.</p>' : ''}
${galat ? `<p class="m-galat" role="alert">${esc(galat)}</p>` : ''}
<form method="post" action="/member/${aksi}" class="m-form">
<input type="hidden" name="_csrf" value="${csrf}">
<label>${daftar ? 'Nomor WhatsApp' : 'Nomor WhatsApp atau Nama Pengguna'}<input type="${daftar ? 'tel' : 'text'}" name="whatsapp" autocomplete="${daftar ? 'tel' : 'username'}" autocapitalize="none" spellcheck="false" required maxlength="64" value="${esc(nilai.whatsapp)}"></label>
${daftar ? `<label>Jenis Kelamin<select name="jenis_kelamin" required>
<option value="">Pilih Jenis Kelamin</option>
<option value="laki-laki"${nilai.jenis_kelamin === 'laki-laki' ? ' selected' : ''}>Laki-laki</option>
<option value="perempuan"${nilai.jenis_kelamin === 'perempuan' ? ' selected' : ''}>Perempuan</option>
</select></label>` : ''}
<label>Kata Sandi<input type="password" name="sandi" id="sandi" autocomplete="${daftar ? 'new-password' : 'current-password'}" required maxlength="${daftar ? 64 : 128}"${daftar ? ' minlength="8" aria-describedby="petunjuk-sandi"' : ''}></label>
${daftar ? `${daftarSyarat('sandi')}
<label>Konfirmasi Kata Sandi<input type="password" name="konfirmasi" autocomplete="new-password" required minlength="8" maxlength="64"></label>` : ''}
<button class="m-tampil-sandi" type="button" aria-pressed="false" hidden>Tampilkan Kata Sandi</button>
${daftar ? `<label class="m-setuju"><input type="checkbox" name="setuju" value="ya" required ${nilai.setuju === 'ya' ? 'checked' : ''}><span>Saya setuju Apotek Mitra Bunda menyimpan nomor WhatsApp dan jenis kelamin untuk mengelola akun dan menyesuaikan sapaan, sesuai <a href="/kebijakan-privasi" target="_blank" rel="noopener">Kebijakan Privasi</a>.</span></label>` : ''}
<button class="s-tombol s-tombol--primer" type="submit">${daftar ? 'Daftar' : 'Masuk'}</button>
</form>
${!daftar && bantuan ? `<p class="m-pembuka"><a href="https://wa.me/${bantuan.slice(1)}?text=${encodeURIComponent('Selamat pagi/siang, Admin Apotek Mitra Bunda. Saya ingin meminta bantuan pengaturan ulang kata sandi akun saya. Saya menghubungi melalui nomor WhatsApp yang terdaftar. Terima kasih.')}" target="_blank" rel="noopener noreferrer">Lupa Kata Sandi? Hubungi Admin</a></p>` : ''}
<p class="m-pembuka">${daftar ? 'Sudah punya akun?' : 'Belum punya akun?'} <a href="/member/${daftar ? 'masuk' : 'daftar'}">${daftar ? 'Masuk' : 'Daftar'}</a></p>`, status, false,
  foto('masuk-daftar', { kelas: 'm-foto', alt: '', sizes: '(min-width: 900px) 420px, 1px' }));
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
  const salahSandi = periksaSandi(sandi);
  if (salahSandi) return galat(salahSandi);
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
    return galat('Nomor WhatsApp, nama pengguna, atau kata sandi salah.', 401);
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
  const apotek = profil();
  const anggota = db.prepare('SELECT nama, terdaftar FROM member WHERE id = ?').get(data.member_id) || {};
  const nama = anggota.nama || '';
  const aktif = daftar.filter(p => !p.batal);
  const totalBelanja = aktif.reduce((t, p) => t + p.total, 0);
  const menunggu = aktif.filter(p => p.status === 'ditinjau').length;
  const pesananAktif = db.prepare("SELECT id, status FROM pesanan_ambil WHERE member_id = ? AND status IN ('baru','periksa','bayar','siap') ORDER BY id DESC").all(data.member_id);
  const sejak = anggota.terdaftar ? new Date(anggota.terdaftar).toLocaleDateString('id-ID', { month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' }) : '';
  const wa = String(apotek.whatsapp || '');
  // Langkah berikutnya: satu hal terpenting yang perlu dilakukan Customer saat ini.
  const bayar = pesananAktif.find(o => o.status === 'bayar'), siap = pesananAktif.find(o => o.status === 'siap');
  const tanpaBukti = aktif.find(p => p.cara === 'transfer' && (!p.status || p.status === 'ditolak'));
  const langkah = bayar ? { judul: `Unggah bukti transfer pesanan AMB-${bayar.id}`, teks: 'Pesanan Anda sudah dikonfirmasi apotek. Transfer sesuai instruksi, lalu unggah buktinya agar pesanan segera disiapkan.', href: '/member/pesanan', tombol: 'Unggah Bukti Transfer' }
    : siap ? { judul: `Pesanan AMB-${siap.id} siap diambil`, teks: 'Datang ke apotek dan tunjukkan nomor pesanan Anda kepada petugas.', href: '/lokasi', tombol: 'Lihat Lokasi Apotek' }
    : tanpaBukti ? { judul: `Kirim bukti transfer nota ${tanpaBukti.nomor}`, teks: tanpaBukti.status === 'ditolak' ? 'Bukti sebelumnya ditolak. Baca alasannya, lalu kirim bukti pengganti.' : 'Unggah bukti transfer agar pembayaran Anda dapat diverifikasi apotek.', href: '/member/akun#transaksi', tombol: 'Kirim Bukti Transfer' }
    : !nama ? { judul: 'Lengkapi Nama Anda', teks: 'Nama dipakai pada nota dan invoice, serta memudahkan apoteker menyapa Anda.', href: '/member/akun#profil', tombol: 'Lengkapi Profil' }
    : pesananAktif.length ? { judul: 'Pesanan Anda Sedang Diperiksa Apotek', teks: 'Apotek sedang mengonfirmasi stok dan total. Anda akan melihat instruksi pembayaran di halaman pesanan.', href: '/member/pesanan', tombol: 'Lihat Pesanan' }
    : { judul: 'Butuh Obat dari Resep Dokter?', teks: 'Kirim foto resep lewat WhatsApp. Apoteker akan menyiapkan obat dan menginformasikan total biayanya.', href: tautanWa(wa, 'Halo Apotek Mitra Bunda, saya ingin menebus resep dokter. Boleh saya kirim foto resepnya?'), tombol: 'Tebus Resep Sekarang', luar: !!wa };
  const isi = `
<section class="md-sambut" aria-labelledby="judul-beranda">
  <div class="md-sambut__teks">
    <h1 id="judul-beranda">Beranda</h1>
    <p class="m-pembuka">Selamat datang, ${sapaan(data)}${nama ? ` ${esc(nama)}` : ''}. Berikut ringkasan belanja dan hal yang perlu Anda lakukan berikutnya.</p>
    <ul class="md-chip" aria-label="Status akun">
      ${sejak ? `<li>Member sejak ${esc(sejak)}</li>` : ''}
      <li>${aktif.length} kali belanja</li>
      ${aktif.length ? `<li>Belanja terakhir ${esc(tgl(aktif[0].tanggal))}</li>` : ''}
      ${tindakanPesanan ? `<li class="md-chip--pink">${tindakanPesanan} pesanan perlu tindakan</li>` : ''}
    </ul>
  </div>
  <div class="md-profil"><span class="md-avatar" aria-hidden="true">${esc(inisial(nama || sapaan(data)))}</span><div><b>${esc(nama || sapaan(data))}</b><small>${esc(data.whatsapp)}</small></div></div>
  <img class="md-sambut__foto" src="/aset/img/apoteker-foto.webp" alt="Apoteker Apotek Mitra Bunda" width="200" height="240" loading="lazy">
</section>

<div class="md-dua">
  <section class="md-langkah" aria-labelledby="judul-langkah">
    <p class="md-langkah__label">Langkah Berikutnya untuk Anda</p>
    <h2 id="judul-langkah">${esc(langkah.judul)}</h2>
    <p>${esc(langkah.teks)}</p>
    <a class="s-tombol md-tombol-aksi" href="${esc(langkah.href)}"${langkah.luar ? ' target="_blank" rel="noopener noreferrer"' : ''}>${esc(langkah.tombol)}</a>
  </section>
  <section class="md-pilih" aria-labelledby="judul-pilih">
    <h2 id="judul-pilih">Butuh Apa Hari Ini?</h2>
    <a class="md-pilih__item md-pilih__item--biru" href="/member/pesanan#ajukan"><span><b>Pesan untuk Diambil</b><small>Pesan produk, bayar transfer, ambil di apotek.</small></span>${ikon('cart')}</a>
    <a class="md-pilih__item md-pilih__item--pink" href="${esc(tautanWa(wa, 'Halo Apotek Mitra Bunda, saya ingin menanyakan ketersediaan produk.'))}"${wa ? ' target="_blank" rel="noopener noreferrer"' : ''}><span><b>Tanya Stok Produk</b><small>Tanyakan ketersediaan dan harga lewat WhatsApp.</small></span>${ikon('chat')}</a>
    <a class="md-pilih__item md-pilih__item--biru" href="/layanan"><span><b>Cek Kesehatan</b><small>Gula darah, kolesterol, asam urat, dan tensi.</small></span>${ikon('pill')}</a>
  </section>
</div>

<section class="m-ringkasan md-statistik" aria-label="Ringkasan pembelian">
  <div><span>Kali Belanja</span><strong>${aktif.length}</strong></div>
  <div><span>Total Pembelian</span><strong>${rupiah(totalBelanja)}</strong></div>
  <div><span>Pesanan Aktif</span><strong>${pesananAktif.length}</strong></div>
  <div><span>Bukti Menunggu Verifikasi</span><strong>${menunggu}</strong></div>
</section>

${aksiCustomer(data)}

<section id="transaksi" class="md-kartu"><h2>Riwayat Belanja</h2>
${galat ? `<p class="m-galat" role="alert">${esc(galat)}</p>` : ''}
${daftar.length ? `<form method="get" action="/member/akun#transaksi" class="m-form m-filter">
<label>Nomor Nota<input name="cari" type="search" value="${esc(cari)}" maxlength="80"></label>
<label>Status Transaksi<select name="status"><option value="">Semua Status</option>${Object.entries(filter).map(([k, n]) => `<option value="${k}"${status === k ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
<button class="s-tombol s-tombol--primer">Cari Transaksi</button>
${cari || status ? '<a class="s-tombol s-tombol--sekunder" href="/member/akun#transaksi">Hapus Filter</a>' : ''}
</form>` : ''}
${cocok.length ? cocok.map(p => `<article class="m-transaksi">
<div><h3>${esc(p.nomor)}</h3><p>${tgl(p.tanggal)} · ${{ tunai: 'Tunai', transfer: 'Transfer', qris: 'QRIS' }[p.cara]}</p></div>
<div><strong>${rupiah(p.total)}</strong><p>${p.batal ? 'Dibatalkan' : 'Tercatat di Kasir'}${!p.batal && p.status ? ' · ' + label[p.status] : ''}</p></div>
${!p.batal ? `<div class="m-transaksi__aksi"><a class="s-tombol s-tombol--sekunder" href="/member/nota?id=${p.id}">Lihat dan Simpan Nota</a><a class="s-tombol s-tombol--sekunder" href="/member/nota?id=${p.id}&jenis=invoice">Invoice / Simpan PDF</a></div>` : ''}
${!p.batal && p.status === 'ditolak' && p.alasan_tolak ? `<p class="m-galat"><strong>Alasan Penolakan</strong><br>${esc(p.alasan_tolak)}</p>` : ''}
${!p.batal && p.cara === 'transfer' && (!p.status || p.status === 'ditolak') ? `<form method="post" action="/member/bukti" enctype="multipart/form-data" class="m-form">
<input type="hidden" name="_csrf" value="${data.csrf}"><input type="hidden" name="id" value="${p.id}">
${require('./pembayaran').infoBayar({ total: p.total, nomor: p.nomor })}
<label>Bukti Transfer <input type="file" name="bukti" accept="image/jpeg,image/png,image/webp" required></label>
<button class="s-tombol s-tombol--sekunder">Unggah Bukti</button></form>` : ''}
</article>`).join('') : daftar.length ? '<p class="m-pembuka">Tidak ada transaksi yang cocok.</p>' : '<div class="md-kosong"><img src="/aset/img/logo-96.png" alt="" width="64" height="64"><p>Belum ada transaksi yang ditautkan ke akun Anda. Saat berbelanja di apotek, sebutkan nomor WhatsApp Anda kepada kasir agar transaksi tercatat di sini.</p></div>'}</section>

<section id="profil" class="md-kartu"><h2>Profil</h2><form method="post" action="/member/profil" class="m-form">
<input type="hidden" name="_csrf" value="${data.csrf}">
<label>Nama Lengkap<input name="nama" maxlength="80" autocomplete="name" value="${esc(nama)}" required></label>
<button class="s-tombol s-tombol--primer" type="submit">Simpan Profil</button></form>
<dl class="m-data"><div><dt>Nomor WhatsApp</dt><dd>${esc(data.whatsapp)}</dd></div>${sejak ? `<div><dt>Member Sejak</dt><dd>${esc(sejak)}</dd></div>` : ''}</dl>
<div class="m-transaksi__aksi"><a class="s-tombol s-tombol--sekunder" href="/member/kata-sandi">Ganti Kata Sandi</a></div></section>`;
  res.html(kerangka({ judul: 'Beranda', kini: '/member/akun', isi, data, nama, apotek, tindakan: tindakanPesanan }));
}

function nota(req, res) {
  const data = sesi(req);
  if (!data) return res.alih('/member/masuk');
  if (data.reset_sampai !== null) return res.alih('/member/kata-sandi');
  const id = Number(req.query.get('id'));
  const milik = db.prepare(`SELECT 1 FROM penjualan p LEFT JOIN penjualan_member m ON m.penjualan_id = p.id
    WHERE p.id = ? AND COALESCE(m.member_id, p.member_id) = ? AND p.batal = 0`).get(id, data.member_id);
  if (!milik) return halaman(res, 'Nota Tidak Ditemukan', '<a class="s-tombol s-tombol--sekunder s-tombol--kembali" href="/member/akun#transaksi">Kembali ke Riwayat Belanja</a>', 404);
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
    return halaman(res, 'Sesi Formulir Kedaluwarsa', '<p><a class="s-tombol s-tombol--sekunder s-tombol--kembali" href="/member/akun">Kembali ke Akun</a></p>', 403);
  }
  db.prepare('DELETE FROM sesi_member WHERE id = ?').run(data.id);
  res.alih('/', [kuki(KUKI_SESI, '', 0), kuki(KUKI_FORM, '', 0)]);
}

function aksiCustomer(data) {
  const wa = nomorWhatsApp(String(profil().whatsapp || ''));
  const tautan = (teks) => wa ? `https://wa.me/${wa.slice(1)}?text=${encodeURIComponent(teks)}` : '/lokasi';
  return `<section class="m-aksi" aria-labelledby="judul-aksi"><h2 id="judul-aksi">Aksi Cepat</h2>
<div class="m-tombol-aksi">
<a class="s-tombol s-tombol--primer" href="${esc(tautan('Halo Apotek Mitra Bunda, saya ingin menebus resep dokter. Boleh saya kirim foto resepnya?'))}" target="_blank" rel="noopener noreferrer">Tebus Resep lewat WhatsApp</a>
<a class="s-tombol s-tombol--sekunder" href="${esc(tautan('Halo Apotek Mitra Bunda, saya ingin menanyakan ketersediaan produk.'))}" target="_blank" rel="noopener noreferrer">Tanya Stok Produk</a>
<a class="s-tombol s-tombol--sekunder" href="/produk">Lihat Produk</a>
<a class="s-tombol s-tombol--sekunder" href="/layanan">Lihat Layanan</a>
</div></section>`;
}

const profilMember = (data) => db.prepare('SELECT nama FROM member WHERE id = ?').get(data.member_id) || {};

function simpanProfil(req, res) {
  const data = sesi(req);
  if (!data) return res.alih('/member/masuk');
  if (!samaAman(data.csrf, req.form.kolom._csrf)) return halaman(res, 'Sesi Formulir Kedaluwarsa', '<p><a class="s-tombol s-tombol--sekunder s-tombol--kembali" href="/member/akun">Kembali ke Akun</a></p>', 403);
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
  if (data.reset_sampai === null) {
    const nama = (db.prepare('SELECT nama FROM member WHERE id = ?').get(data.member_id) || {}).nama || '';
    const isi = `<section class="md-kartu"><h1>Ganti Kata Sandi</h1>
<p class="m-pembuka">Masukkan kata sandi saat ini, lalu kata sandi baru yang memenuhi syarat di bawah. Setelah disimpan, sesi di perangkat lain akan berakhir.</p>
${galat ? `<p class="m-galat" role="alert">${esc(galat)}</p>` : ''}
<form method="post" action="/member/kata-sandi" class="m-form">
<input type="hidden" name="_csrf" value="${data.csrf}">
<label>Kata Sandi Saat Ini<input type="password" name="lama" autocomplete="current-password" maxlength="128" required></label>
<label>Kata Sandi Baru<input type="password" name="sandi" id="sandi" autocomplete="new-password" minlength="8" maxlength="64" required aria-describedby="petunjuk-sandi"></label>
${daftarSyarat('sandi')}
<label>Konfirmasi Kata Sandi<input type="password" name="konfirmasi" autocomplete="new-password" minlength="8" maxlength="64" required></label>
<button class="m-tampil-sandi" type="button" aria-pressed="false" hidden>Tampilkan Kata Sandi</button>
<button class="s-tombol s-tombol--primer">Simpan Kata Sandi</button>
</form></section>`;
    return res.html(kerangka({ judul: 'Ganti Kata Sandi', kini: '/member/kata-sandi', isi, data, nama, apotek: profil(), tindakan: jumlahTindakanPesanan(data.member_id) }), status);
  }
  halaman(res, 'Buat Kata Sandi Baru', `
<p class="m-pembuka">${sapaan(data)}, ganti kata sandi sementara untuk melanjutkan ke akun Anda.</p>
${galat ? `<p class="m-galat" role="alert">${esc(galat)}</p>` : ''}
<form method="post" action="/member/kata-sandi" class="m-form">
<input type="hidden" name="_csrf" value="${data.csrf}">
<label>Kata Sandi Baru<input type="password" name="sandi" id="sandi" autocomplete="new-password" minlength="8" maxlength="64" required aria-describedby="petunjuk-sandi"></label>
${daftarSyarat('sandi')}
<label>Konfirmasi Kata Sandi<input type="password" name="konfirmasi" autocomplete="new-password" minlength="8" maxlength="64" required></label>
<button class="s-tombol s-tombol--primer">Simpan Kata Sandi</button>
</form>`, status);
}

function simpanSandi(req, res) {
  const data = sesi(req);
  if (!data) return res.alih('/member/masuk');
  const { _csrf, sandi, konfirmasi } = req.form.kolom;
  if (!samaAman(data.csrf, _csrf)) return tampilGanti(req, res, 'Muat ulang formulir dan coba lagi.', 403);
  if (data.reset_sampai === null) {
    // Ganti kata sandi sukarela: wajib kata sandi saat ini, percobaan salah dibatasi 5 kali per 15 menit.
    if (batasi('ganti-sandi:' + data.member_id, 5, 15)) return tampilGanti(req, res, 'Terlalu banyak percobaan. Coba lagi dalam 15 menit.', 429);
    const kini = db.prepare('SELECT hash FROM member WHERE id = ?').get(data.member_id).hash;
    if (!cocokSandi(String(req.form.kolom.lama || ''), kini)) return tampilGanti(req, res, 'Kata sandi saat ini tidak sesuai.', 400);
  }
  const salahSandi = periksaSandi(sandi);
  if (salahSandi || sandi !== konfirmasi) {
    return tampilGanti(req, res, salahSandi || 'Konfirmasi kata sandi tidak sama.', 400);
  }
  const lama = db.prepare('SELECT hash FROM member WHERE id = ?').get(data.member_id).hash;
  if (cocokSandi(sandi, lama)) return tampilGanti(req, res, 'Gunakan kata sandi yang berbeda dari kata sandi sebelumnya.', 400);
  transaksi(() => {
    db.prepare('UPDATE member SET hash = ?, reset_sampai = NULL WHERE id = ?').run(hashSandi(sandi), data.member_id);
    db.prepare('DELETE FROM sesi_member WHERE member_id = ?').run(data.member_id);
  });
  mulaiSesi(res, data.member_id);
}

function adminMember(req, res, sesiAdmin, { galat = '', hasil, status = 200 } = {}) {
  const isi = `<div class="adm-judul"><h1>Reset Kata Sandi Customer</h1><div class="baris-aksi"><a class="tombol tombol--sekunder" href="/admin/customer">Customer Terdaftar</a></div></div>
<form method="post" action="/admin/pengaturan/member/reset" class="adm-panel formulir" data-konfirmasi="Reset kata sandi member? Semua sesi Customer ini akan berakhir.">
<input type="hidden" name="_csrf" value="${esc(sesiAdmin.csrf)}">
<p class="petunjuk">Cocokkan nomor pengirim permintaan di WhatsApp dengan nomor yang dimasukkan di bawah sebelum melakukan reset.</p>
${galat ? `<p class="pemberitahuan pemberitahuan--galat" role="alert">${esc(galat)}</p>` : ''}
<label class="medan"><span>Nomor WhatsApp Terdaftar</span><input type="tel" name="whatsapp" maxlength="24" value="${esc(String((req.query && req.query.get('whatsapp')) || '').slice(0, 24))}" required></label>
<button type="submit" class="tombol tombol--primer">Buat Kata Sandi Sementara</button></form>
${hasil ? `<section class="adm-panel"><h2>Kata Sandi Sementara Dibuat</h2>
<p>Kirim draf ke ${esc(sapaan(hasil))} di nomor ${esc(hasil.whatsapp)}. Kata sandi berlaku 30 menit.</p>
<a class="tombol tombol--primer" href="${esc(hasil.tautan)}" target="_blank" rel="noopener noreferrer">Buka Draf WhatsApp</a></section>` : ''}`;
  res.html(halamanAdmin({ judul: 'Reset Kata Sandi Customer', kini: '/admin/pengaturan', sesi: sesiAdmin, isi }), status);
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
    'Silakan buka menu Masuk pada situs Apotek Mitra Bunda dan masuk menggunakan nomor WhatsApp terdaftar serta kata sandi sementara tersebut. Kata sandi sementara berlaku 30 menit sejak dibuat dan wajib diganti setelah masuk.',
    'Mohon jaga kerahasiaan kata sandi Anda. Jika Anda tidak meminta pengaturan ulang, silakan balas pesan ini.',
    'Terima kasih.\nAdmin Apotek Mitra Bunda',
  ].join('\n\n');
  adminMember(req, res, sesiAdmin, { hasil: { ...data, tautan: `https://wa.me/${nomor.slice(1)}?text=${encodeURIComponent(pesan)}` } });
}

module.exports = { batasi, token, tokenSah, hashToken, kuki, csrfSah, galatMasuk: (req, res, pesan, status, whatsapp) => formulir(req, res, false, { galat: pesan, nilai: { whatsapp }, status }), nomorWhatsApp, simpanProfil, sesi, halaman, nota, unggahBukti, tautkanPenjualan, lihatBukti, tinjauBukti, formDaftar, formMasuk, daftar, masuk, akun, keluar, tampilGanti, simpanSandi, adminMember, resetAdmin };
