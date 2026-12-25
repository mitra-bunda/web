'use strict';
// Kepuasan Customer: formulir publik di /feedback (tautan singkat dan QR Code), ringkasan di Beranda dan Dashboard,
// serta halaman admin untuk menyaring, menampilkan ulasan, mengekspor, dan menghapus.
const fs = require('node:fs');
const path = require('node:path');
const { db, log } = require('../db');
const { bacaCookie, samaAman } = require('../http');
const { halaman, halamanPolos } = require('../views/tata-letak');
const { esc, tgl } = require('../views/util');
const { ikon } = require('../views/ikon');
const { profil } = require('./pengaturan');
const { hariIni } = require('./produk');
const { csv } = require('./laporan-keuangan');
const member = require('./member');
const qr = require('../qr');

// Alamat /feedback tercetak di QR Code apotek: jangan diganti atau dihapus.
// Urutan sama dengan kolom a1 sampai a8; jangan diubah setelah ada data.
const ASPEK = [
  'Ketanggapan Apoteker terhadap Customer', 'Keramahan Apoteker', 'Kejelasan Apoteker dalam Memberikan Informasi Obat',
  'Kecepatan Pelayanan Obat', 'Kelengkapan Obat dan Alat Kesehatan', 'Kenyamanan Ruang Tunggu', 'Kebersihan Ruang Tunggu',
  'Ketersediaan Brosur, Leaflet, Poster, dan Informasi Kesehatan Lainnya',
];
const PILIHAN = [[3, 'Sangat Puas'], [2, 'Puas'], [1, 'Tidak Puas']];
const NILAI = Object.fromEntries(PILIHAN);
const KOLOM = ASPEK.map((_, i) => `a${i + 1}`);
const MINIMAL_TAMPIL = 5;      // angka di situs baru muncul setelah jumlah ini agar tidak menyesatkan
const JEDA_HARI = 7;           // satu penilaian per nomor WhatsApp dalam jangka ini
const PER = 20;
const TANGGAL = "date(waktu, '+7 hours')";
// Total 8 aspek: rata-rata 2,5 ke atas Sangat Puas, 1,5 ke atas Puas, selebihnya Tidak Puas.
const golongan = (total) => (total >= 20 ? 3 : total >= 12 ? 2 : 1);
const SYARAT_NILAI = { 3: 'total >= 20', 2: 'total BETWEEN 12 AND 19', 1: 'total < 12' };
const angka = (n) => Number(n || 0).toFixed(2).replace('.', ',');
const KUKI = (process.env.NODE_ENV === 'production' ? '__Host-' : '') + 'mb_puas';

// Nama di situs disingkat: "Siti Aminah" menjadi "Siti A."
const namaSingkat = (nama) => { const [a, b] = nama.trim().split(/\s+/); return b ? `${a} ${[...b][0].toUpperCase()}.` : a; };

function tautan(req) {
  const situs = String(process.env.SITUS_URL || '').trim().replace(/\/+$/, '');
  if (/^https?:\/\/[^\s/]+$/.test(situs)) return situs + '/feedback';
  const domain = process.env.RAILWAY_PUBLIC_DOMAIN || String(req.headers.host || 'localhost');
  return `${process.env.NODE_ENV === 'production' ? 'https' : 'http'}://${domain.replace(/[^a-zA-Z0-9.:-]/g, '')}/feedback`;
}

// Persentase bulat yang selalu berjumlah 100 (sisa pembulatan diberikan ke pecahan terbesar).
function persenBulat(nilai) {
  const total = nilai.reduce((a, b) => a + b, 0);
  if (!total) return nilai.map(() => 0);
  const tepat = nilai.map(n => 100 * n / total), hasil = tepat.map(Math.floor);
  const sisa = 100 - hasil.reduce((a, b) => a + b, 0);
  tepat.map((t, i) => [t - hasil[i], i]).sort((a, b) => b[0] - a[0]).slice(0, sisa).forEach(([, i]) => hasil[i]++);
  return hasil;
}

// Tautan pendek Bitly milik apotek hanya untuk dibaca dan disalin; QR Code tetap memakai alamat situs langsung.
const TAUTAN_CETAK = 'https://apotekmitrabunda.up.railway.app/feedback';
const TAUTAN_PENDEK = 'https://bit.ly/apotekmb-feedback';
const tautanPendek = (url) => (url === TAUTAN_CETAK ? TAUTAN_PENDEK : url);
const tanpaSkema = (url) => url.replace(/^https?:\/\//, '');

function ringkas(syarat = '1 = 1', param = []) {
  const r = db.prepare(`SELECT COUNT(*) n, AVG(total / 8.0) rata, ${KOLOM.map(k => `AVG(${k}) ${k}`).join(', ')},
    ${PILIHAN.map(([v]) => `SUM(${KOLOM.map(k => `(${k} = ${v})`).join(' + ')}) j${v}`).join(', ')},
    ${KOLOM.flatMap(k => PILIHAN.map(([v]) => `SUM(${k} = ${v}) ${k}_${v}`)).join(', ')},
    SUM(total < 12) rendah, SUM(total >= 20) tinggi FROM kepuasan WHERE ${syarat}`).get(...param);
  const [p3, p2, p1] = persenBulat([r.j3, r.j2, r.j1].map(Number));
  return { n: r.n, rata: r.rata || 0, rendah: r.rendah || 0, tinggi: r.tinggi || 0,
    sebar: KOLOM.map(k => Object.fromEntries(PILIHAN.map(([v]) => [v, r[`${k}_${v}`] || 0]))), aspek: KOLOM.map(k => r[k] || 0),
    persen: { 3: p3, 2: p2, 1: p1 }, puas: p3 + p2 };
}

/* ===== Formulir publik ===== */
function formulir(req, res, { galat = '', nilai = {}, status = 200 } = {}) {
  const { kirim, judulHalaman } = require('./situs');
  const P = profil();
  const kepala = '<link rel="stylesheet" href="/aset/css/kepuasan.css">';
  const dasar = { P, kini: '/feedback', kepala, judul: `Penilaian Kepuasan Customer | ${P.nama}`, deskripsi: `Sampaikan penilaian Anda atas pelayanan ${P.nama}.` };
  if (req.query.get('terima')) return kirim(res, { ...dasar, isi: `${judulHalaman(P, '<h1>Terima Kasih</h1><p class="s-lead" role="status">Penilaian Anda sudah kami terima dan menjadi bahan perbaikan pelayanan kami.</p>')}
<section class="s-bagian"><div class="s-wadah kp-tengah"><a class="s-tombol s-tombol--primer" href="/">Kembali ke Beranda</a></div></section>` });

  const ada = bacaCookie(req)[KUKI];
  const csrf = member.tokenSah(ada) ? ada : member.token();
  res.setHeader('Set-Cookie', member.kuki(KUKI, csrf, 7200));
  kirim(res, { ...dasar, status, isi: `${judulHalaman(P, '<h1>Penilaian Kepuasan Customer</h1><p class="s-lead">Bagaimana pelayanan kefarmasian kami? Pilih satu jawaban untuk setiap pertanyaan. Pengisian sekitar satu menit.</p>')}
<section class="s-bagian" aria-label="Formulir penilaian"><div class="s-wadah">
  <form class="kp-form" method="post" action="/feedback">
    <input type="hidden" name="_csrf" value="${csrf}">
    ${galat ? `<p class="kp-galat" role="alert">${esc(galat)}</p>` : ''}
    <div class="kp-data">
      <label>Nama<input name="nama" autocomplete="name" required minlength="2" maxlength="60" value="${esc(nilai.nama)}"></label>
      <label>Nomor WhatsApp<input type="tel" name="whatsapp" autocomplete="tel" inputmode="tel" required maxlength="24" placeholder="08xxxxxxxxxx" value="${esc(nilai.whatsapp)}" aria-describedby="kp-nomor"></label>
      <p id="kp-nomor">Nomor hanya dilihat admin untuk memastikan penilaian berasal dari Customer dan tidak pernah tampil di situs.</p>
    </div>
    ${ASPEK.map((a, i) => `<fieldset class="kp-aspek"><legend><span>${i + 1}</span>${a}</legend><div class="kp-pilihan">${PILIHAN.map(([v, t]) =>
      `<label><input type="radio" name="a${i + 1}" value="${v}" required${String(nilai['a' + (i + 1)]) === String(v) ? ' checked' : ''}><span>${t}</span></label>`).join('')}</div></fieldset>`).join('')}
    <label class="kp-saran">Saran (Opsional)<textarea name="saran" rows="4" maxlength="500" aria-describedby="kp-saran">${esc(nilai.saran)}</textarea></label>
    <p id="kp-saran" class="kp-ket">Mohon tidak menuliskan resep, penyakit, atau data kesehatan lainnya.</p>
    <label class="kp-centang"><input type="checkbox" name="izin" value="ya"${nilai.izin === 'ya' ? ' checked' : ''}><span>Saya mengizinkan saran saya ditampilkan di situs dengan nama yang disingkat.</span></label>
    <label class="kp-centang"><input type="checkbox" name="setuju" value="ya" required${nilai.setuju === 'ya' ? ' checked' : ''}><span>Saya menyetujui pemrosesan nama, nomor WhatsApp, dan penilaian saya sesuai <a href="/kebijakan-privasi" target="_blank" rel="noopener">Kebijakan Privasi</a>.</span></label>
    <button class="s-tombol s-tombol--primer" type="submit">Kirim Penilaian</button>
  </form>
</div></section>` });
}

function terima(req, res) {
  const k = req.form.kolom;
  const ulang = (galat, status = 422) => formulir(req, res, { galat, nilai: k, status });
  const csrf = bacaCookie(req)[KUKI];
  if (!member.tokenSah(csrf) || !samaAman(csrf, k._csrf)) return ulang('Formulir kedaluwarsa. Periksa isian Anda, lalu kirim ulang.', 403);
  const nama = String(k.nama || '').replace(/\s+/g, ' ').trim();
  const nomor = member.nomorWhatsApp(String(k.whatsapp || '').trim());
  const saran = String(k.saran || '').replace(/\r\n?/g, '\n').trim();
  const jawab = KOLOM.map(a => (/^[123]$/.test(k[a] || '') ? Number(k[a]) : 0));
  if (nama.length < 2 || nama.length > 60) return ulang('Isi nama Anda (2 sampai 60 karakter).');
  if (!nomor) return ulang('Nomor WhatsApp tidak valid. Contoh: 081234567890.');
  const kosong = jawab.indexOf(0);
  if (kosong >= 0) return ulang(`Pilih jawaban untuk nomor ${kosong + 1}, ${ASPEK[kosong]}.`);
  if (saran.length > 500) return ulang('Saran maksimal 500 karakter.');
  if (k.setuju !== 'ya') return ulang('Centang persetujuan Kebijakan Privasi untuk mengirim penilaian.');
  if (member.batasi('puas:' + req.ip, 30, 60)) return ulang('Terlalu banyak penilaian dari jaringan ini. Coba lagi dalam satu jam.', 429);
  const selesai = () => res.alih('/feedback?terima=1', member.kuki(KUKI, '', 0));
  const kunci = member.hashToken(csrf);
  if (db.prepare('SELECT 1 FROM kepuasan WHERE kunci = ?').get(kunci)) return selesai(); // tombol kirim tertekan dua kali
  if (db.prepare(`SELECT 1 FROM kepuasan WHERE whatsapp = ? AND waktu > datetime('now', ?)`).get(nomor, `-${JEDA_HARI} days`))
    return ulang(`Nomor ini sudah mengirim penilaian dalam ${JEDA_HARI} hari terakhir. Terima kasih atas masukan Anda.`, 409);
  db.prepare(`INSERT INTO kepuasan (kunci, nama, whatsapp, ${KOLOM.join(', ')}, total, saran, izin) VALUES (?, ?, ?, ${KOLOM.map(() => '?').join(', ')}, ?, ?, ?)`)
    .run(kunci, nama, nomor, ...jawab, jawab.reduce((a, b) => a + b, 0), saran, k.izin === 'ya' && saran ? 1 : 0);
  selesai();
}

/* ===== Bagian di Beranda ===== */
function bagianBeranda() {
  const r = ringkas();
  const ulasan = db.prepare(`SELECT nama, saran, total, ${TANGGAL} tanggal FROM kepuasan WHERE tampil = 1 AND izin = 1 AND saran <> '' ORDER BY id DESC LIMIT 6`).all();
  return `
<section class="s-bagian" aria-labelledby="judul-kepuasan">
  <div class="s-wadah">
    <h2 id="judul-kepuasan">Kepuasan Customer</h2>
    <p class="s-lead">${r.n >= MINIMAL_TAMPIL ? 'Hasil penilaian langsung dari Customer yang kami layani.' : 'Pernah kami layani? Penilaian Anda membantu kami menjadi lebih baik.'}</p>
    ${r.n >= MINIMAL_TAMPIL ? `<div class="kp-hasil">
      <div class="kp-skor"><b>${r.puas}%</b><span>Jawaban Puas dan Sangat Puas</span><small>Nilai rata-rata ${angka(r.rata)} dari 3, berdasarkan ${r.n.toLocaleString('id-ID')} penilaian.</small></div>
      <ul class="kp-daftar">${ASPEK.map((a, i) => `<li><span>${a}</span><b>${angka(r.aspek[i])}</b><progress max="3" value="${r.aspek[i].toFixed(2)}" aria-label="${a}: ${angka(r.aspek[i])} dari 3"></progress></li>`).join('')}</ul>
    </div>` : ''}
    ${ulasan.length ? `<ul class="kp-ulasan">${ulasan.map(u => `<li data-muncul><span class="kp-lencana">${NILAI[golongan(u.total)]}</span><blockquote>${esc(u.saran)}</blockquote><p><b>${esc(namaSingkat(u.nama))}</b> ${tgl(u.tanggal)}</p></li>`).join('')}</ul>` : ''}
    <div class="s-aksi b-tengah"><a class="s-tombol s-tombol--primer" href="/feedback">Beri Penilaian</a></div>
  </div>
</section>`;
}

/* ===== Admin ===== */
const tanggalSah = (t) => (/^\d{4}-\d{2}-\d{2}$/.test(t || '') && !Number.isNaN(Date.parse(t)) ? t : '');
function saringan(q) {
  const f = { q: String(q.get('q') || '').trim().slice(0, 60), dari: tanggalSah(q.get('dari')), sampai: tanggalSah(q.get('sampai')),
    nilai: SYARAT_NILAI[q.get('nilai')] ? q.get('nilai') : '', saran: ['ada', 'tampil', 'sembunyi'].includes(q.get('saran')) ? q.get('saran') : '' };
  const s = ['1 = 1'], p = [];
  if (f.dari) { s.push(`${TANGGAL} >= ?`); p.push(f.dari); }
  if (f.sampai) { s.push(`${TANGGAL} <= ?`); p.push(f.sampai); }
  if (f.nilai) s.push(SYARAT_NILAI[f.nilai]);
  if (f.saran) s.push({ ada: "saran <> ''", tampil: 'tampil = 1', sembunyi: "saran <> '' AND izin = 1 AND tampil = 0" }[f.saran]);
  if (f.q) {
    const digit = f.q.replace(/\D/g, '').replace(/^0/, '');
    s.push(`(instr(lower(nama), lower(?)) > 0 OR instr(lower(saran), lower(?)) > 0 OR (? <> '' AND instr(whatsapp, ?) > 0))`);
    p.push(f.q, f.q, digit, digit);
  }
  return { f, syarat: s.join(' AND '), param: p, teks: new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString() };
}
const SQL_BARIS = `SELECT k.*, date(k.waktu, '+7 hours') tanggal, m.id member_id,
  (SELECT COUNT(*) FROM penjualan p WHERE p.member_id = m.id AND p.batal = 0) belanja
  FROM kepuasan k LEFT JOIN member m ON m.whatsapp = k.whatsapp`;
const baris = (s, batas = -1) => db.prepare(`${SQL_BARIS} WHERE k.id IN (SELECT id FROM kepuasan WHERE ${s.syarat}) ORDER BY k.id DESC LIMIT ?`).all(...s.param, batas);
const nomorLokal = (n) => n.replace(/^\+62/, '0').replace(/(\d{4})(?=\d)/g, '$1-');
const statusCustomer = (b) => (b.belanja ? `Pernah Belanja (${b.belanja} kali)` : b.member_id ? 'Customer Terdaftar' : 'Belum Terdaftar');
const geser = (t, n) => new Date(Date.parse(t + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

// Ringkasan dihitung dari data, berbentuk tabel dua kolom untuk halaman admin dan laporan PDF.
const tandaNilai = (g) => `<span class="kpr-tanda kpr-tanda--${g}">${NILAI[g]}</span>`;
const tabelAspek = (r) => `<table class="kpr kpr--angka"><thead><tr><th scope="col" class="kpr-no">No.</th><th scope="col">Jenis Pelayanan</th>${PILIHAN.map(([, t]) => `<th scope="col" class="kpr-n">${t}</th>`).join('')}<th scope="col" class="kpr-n">Nilai</th></tr></thead><tbody>
  ${ASPEK.map((a, i) => `<tr><td class="kpr-no">${i + 1}</td><td>${a}</td>${PILIHAN.map(([v]) => `<td class="kpr-n">${r.sebar[i][v]}</td>`).join('')}<td class="kpr-n"><b>${angka(r.aspek[i])}</b></td></tr>`).join('')}</tbody>
  <tfoot><tr><td colspan="2">Seluruh Aspek</td>${PILIHAN.map(([v]) => `<td class="kpr-n">${r.persen[v]}%</td>`).join('')}<td class="kpr-n">${angka(r.rata)}</td></tr></tfoot></table>`;
function ringkasan(s, r) {
  const aspek = (n) => { const x = ASPEK.filter((_, i) => angka(r.aspek[i]) === angka(n)); return `${x[0]}${x.length > 1 ? ` dan ${x.length - 1} aspek lain` : ''} (${angka(n)})`; };
  const atas = Math.max(...r.aspek), bawah = Math.min(...r.aspek);
  const b = [['Jumlah Penilaian', `${r.n}`],
    ['Nilai Rata-rata', `${angka(r.rata)} dari 3 ${tandaNilai(golongan(r.rata * 8))}`],
    ['Jawaban Puas dan Sangat Puas', `${r.puas}%`]];
  if (angka(atas) === angka(bawah)) b.push(['Nilai per Aspek', `Semua aspek sama (${angka(atas)})`]);
  else b.push(['Aspek Terbaik', aspek(atas)], ['Aspek yang Perlu Ditingkatkan', aspek(bawah)]);
  b.push(['Customer Tidak Puas', `${r.rendah}`]);
  if (s.f.dari && s.f.sampai && s.f.dari <= s.f.sampai) {
    const hari = Math.round((Date.parse(s.f.sampai) - Date.parse(s.f.dari)) / 864e5) + 1;
    const lalu = saringan(new URLSearchParams({ ...s.f, dari: geser(s.f.dari, -hari), sampai: geser(s.f.dari, -1) }));
    const l = ringkas(lalu.syarat, lalu.param);
    if (l.n) {
      const beda = Math.round(r.rata * 100) - Math.round(l.rata * 100);
      b.push([`Dibanding ${hari} Hari Sebelumnya`, beda ? `${beda > 0 ? 'Naik' : 'Turun'} ${angka(Math.abs(beda) / 100)}` : 'Tidak berubah']);
    }
  }
  if (r.n < 30) b.push(['Catatan', 'Di bawah 30 penilaian, belum tentu mewakili seluruh Customer']);
  return `<table class="kpr kpr--dua"><thead><tr><th scope="col">Keterangan</th><th scope="col">Hasil</th></tr></thead><tbody>${b.map(([k, v]) => `<tr><th scope="row">${k}</th><td>${v}</td></tr>`).join('')}</tbody></table>`;
}


function daftar(req, res, sesi) {
  const s = saringan(req.query);
  const r = ringkas(s.syarat, s.param);
  const hal = Math.max(1, Math.floor(Number(req.query.get('hal'))) || 1);
  const tampil = baris(s, PER * hal);
  const url = tautan(req);
  const opsi = (nilai, daftarOpsi) => daftarOpsi.map(([v, t]) => `<option value="${v}"${v === nilai ? ' selected' : ''}>${t}</option>`).join('');
  const sembunyi = `<input type="hidden" name="_csrf" value="${esc(sesi.csrf)}"><input type="hidden" name="saringan" value="${esc(s.teks)}">`;
  const hari = hariIni(), awal = hari.slice(0, 8) + '01', akhirLalu = geser(awal, -1);
  const cepat = [['Semua', '', ''], ['Bulan Ini', awal, hari], ['Bulan Lalu', akhirLalu.slice(0, 8) + '01', akhirLalu]];
  const pesan = { hapus: 'Penilaian dihapus.', tampil: 'Saran ditampilkan di situs.', sembunyi: 'Saran disembunyikan dari situs.' }[req.query.get('pesan')];
  const isi = `
    <div class="adm-judul"><h1>Kepuasan Customer</h1><div class="baris-aksi"><a class="tombol tombol--primer" href="/admin/kepuasan/laporan${s.teks ? '?' + esc(s.teks) : ''}">Laporan PDF</a><a class="tombol tombol--sekunder" href="/admin/kepuasan/ekspor.csv${s.teks ? '?' + esc(s.teks) : ''}">Ekspor CSV</a></div></div>
    ${pesan ? `<p class="pemberitahuan" role="status">${pesan}</p>` : ''}
    <section class="adm-panel kpa-tautan" aria-labelledby="judul-tautan">
      ${qr.svg(url, { kelas: 'kpa-qr', judul: 'QR Code formulir penilaian' })}
      <div><h2 id="judul-tautan">Tautan dan QR Code</h2>
        <p class="petunjuk">Bagikan tautan ini atau pasang QR Code di meja kasir. Customer cukup memindainya dengan kamera HP. QR Code ini permanen dan tidak memiliki masa berlaku.</p>
        <p class="kpa-url"><a href="${esc(tautanPendek(url))}" target="_blank" rel="noopener">${esc(tanpaSkema(tautanPendek(url)))}</a></p>
        <div class="baris-aksi"><button class="tombol tombol--primer" type="button" data-salin="${esc(tautanPendek(url))}">Salin Tautan</button><a class="tombol tombol--sekunder" href="/admin/kepuasan/qr.png">Unduh QR Code</a><a class="tombol tombol--sekunder" href="/admin/kepuasan/bingkai">Bingkai Siap Cetak</a></div>
      </div>
    </section>
    <nav class="tab" aria-label="Periode">${cepat.map(([t, a, z]) => { const p = new URLSearchParams(Object.entries({ ...s.f, dari: a, sampai: z }).filter(([, v]) => v)).toString();
      return `<a href="/admin/kepuasan${p ? '?' + esc(p) : ''}"${a === s.f.dari && z === s.f.sampai ? ' aria-current="page"' : ''}>${t}</a>`; }).join('')}</nav>
    <form class="adm-panel kpa-saring" method="get" action="/admin/kepuasan" role="search">
      <label class="medan"><span>Cari Nama, Nomor, atau Saran</span><input type="search" name="q" maxlength="60" value="${esc(s.f.q)}"></label>
      <label class="medan"><span>Dari Tanggal</span><input type="date" name="dari" value="${s.f.dari}"></label>
      <label class="medan"><span>Sampai Tanggal</span><input type="date" name="sampai" value="${s.f.sampai}"></label>
      <label class="medan"><span>Penilaian</span><select name="nilai">${opsi(s.f.nilai, [['', 'Semua Penilaian'], ['3', 'Sangat Puas'], ['2', 'Puas'], ['1', 'Tidak Puas']])}</select></label>
      <label class="medan"><span>Saran</span><select name="saran">${opsi(s.f.saran, [['', 'Semua'], ['ada', 'Ada Saran'], ['tampil', 'Tampil di Situs'], ['sembunyi', 'Diizinkan, Belum Tampil']])}</select></label>
      <div class="baris-aksi"><button class="tombol tombol--primer" type="submit">Terapkan Filter</button>${s.teks ? '<a class="tombol tombol--sekunder" href="/admin/kepuasan">Hapus Filter</a>' : ''}</div>
    </form>
    ${r.n ? `<section class="adm-panel" aria-labelledby="judul-ringkasan"><h2 class="sub-judul" id="judul-ringkasan">Ringkasan</h2>${ringkasan(s, r)}</section>
    <section class="adm-panel" aria-labelledby="judul-aspek"><h2 class="sub-judul" id="judul-aspek">Nilai per Aspek</h2>
      ${tabelAspek(r)}
    </section>` : ''}
    <section class="adm-panel" aria-labelledby="judul-masuk"><h2 class="sub-judul" id="judul-masuk">Penilaian Masuk</h2>
      ${tampil.length ? `<table class="kpr kpa-masuk"><thead><tr><th scope="col">Tanggal</th><th scope="col">Customer</th><th scope="col">Penilaian</th><th scope="col">Jawaban 1-8</th><th scope="col">Saran</th><th scope="col">Tindakan</th></tr></thead><tbody>${tampil.map(b => `<tr>
        <td class="kpa-tgl">${tgl(b.tanggal)}</td>
        <td class="kpa-nama"><b>${esc(b.nama)}</b><small>${esc(nomorLokal(b.whatsapp))}</small>${b.member_id ? `<small class="kpa-kenal">${statusCustomer(b)}</small>` : ''}</td>
        <td class="kpa-nilai"><b>${angka(b.total / 8)}</b>${tandaNilai(golongan(b.total))}</td>
        <td class="kpa-jawab"><ol>${ASPEK.map((a, i) => `<li class="n${b[KOLOM[i]]}" title="${i + 1}. ${a}: ${NILAI[b[KOLOM[i]]]}"><span aria-hidden="true">${b[KOLOM[i]]}</span><span class="sr">${a}: ${NILAI[b[KOLOM[i]]]}</span></li>`).join('')}</ol></td>
        <td class="kpa-isi${b.saran ? '' : ' kpa-isi--kosong'}">${b.saran ? `<p class="kpa-saran">${esc(b.saran)}</p>${b.tampil ? '<small class="kpa-tayang">Tampil di situs</small>' : b.izin ? '' : '<small>Tidak diizinkan tampil di situs</small>'}` : '<span class="sr">Tidak ada saran</span><span aria-hidden="true">-</span>'}</td>
        <td class="kpa-tindakan"><div class="kpa-aksi">
          <a href="https://wa.me/${esc(b.whatsapp.replace(/\D/g, ''))}" target="_blank" rel="noopener noreferrer" title="Chat WhatsApp">${ikon('chat')}<span>WhatsApp</span></a>
          ${b.izin && b.saran ? `<form method="post" action="/admin/kepuasan/${b.id}/tampil" data-konfirmasi="${b.tampil ? 'Saran ini tidak lagi terlihat di Beranda situs.' : 'Saran dan nama singkat Customer akan terlihat di Beranda situs.'}">${sembunyi}<input type="hidden" name="tampil" value="${b.tampil ? 0 : 1}"><button type="submit" title="${b.tampil ? 'Sembunyikan dari Situs' : 'Tampilkan di Situs'}">${ikon(b.tampil ? 'eyeoff' : 'eye')}<span>${b.tampil ? 'Sembunyikan' : 'Tampilkan'}</span></button></form>` : ''}
          <form method="post" action="/admin/kepuasan/${b.id}/hapus" data-konfirmasi="Penilaian dari ${esc(b.nama)} dihapus permanen dan nilai rata-rata dihitung ulang.">${sembunyi}<button class="kpa-hapus" type="submit" title="Hapus Penilaian">${ikon('trash')}<span>Hapus</span></button></form>
        </div></td></tr>`).join('')}</tbody></table>
      <p class="petunjuk kpa-legenda">Jawaban 1-8 mengikuti nomor pada tabel Nilai per Aspek. <span class="n3">3</span> Sangat Puas <span class="n2">2</span> Puas <span class="n1">1</span> Tidak Puas</p>
      <p class="petunjuk">Menampilkan ${tampil.length} dari ${r.n} penilaian.</p>
      ${r.n > tampil.length ? `<a class="tombol tombol--sekunder" href="/admin/kepuasan?${esc(new URLSearchParams([...new URLSearchParams(s.teks), ['hal', hal + 1]]).toString())}">Muat Lebih Banyak</a>` : ''}`
        : `<div class="kosong"><img src="/aset/img/logo-96.png" alt=""><h3>${s.teks ? 'Penilaian Tidak Ditemukan' : 'Belum Ada Penilaian'}</h3><p>${s.teks ? 'Ubah atau hapus filter.' : 'Penilaian yang dikirim Customer akan tampil di sini.'}</p></div>`}
    </section>`;
  res.html(halaman({ judul: 'Kepuasan Customer', kini: '/admin/kepuasan', sesi, isi, kepala: '<link rel="stylesheet" href="/aset/css/kepuasan-admin.css"><script src="/aset/js/kepuasan.js" defer></script>' }));
}

const kembali = (req, res, pesan) => {
  const { teks } = saringan(new URLSearchParams(String(req.form.kolom.saringan || '')));
  res.alih(`/admin/kepuasan?${teks ? teks + '&' : ''}pesan=${pesan}`);
};

function aturTampil(req, res, sesi, id) {
  const nilai = req.form.kolom.tampil === '1' ? 1 : 0;
  // Tanpa izin Customer, saran tidak pernah bisa ditampilkan.
  const h = db.prepare("UPDATE kepuasan SET tampil = ? WHERE id = ? AND izin = 1 AND saran <> ''").run(nilai, id);
  if (!h.changes) return res.alih('/admin/kepuasan');
  log(sesi.pengguna.id, 'kepuasan.tampil', { id, tampil: nilai });
  kembali(req, res, nilai ? 'tampil' : 'sembunyi');
}

function hapus(req, res, sesi, id) {
  const b = db.prepare('SELECT total FROM kepuasan WHERE id = ?').get(id);
  if (!b) return res.alih('/admin/kepuasan');
  db.prepare('DELETE FROM kepuasan WHERE id = ?').run(id);
  log(sesi.pengguna.id, 'kepuasan.hapus', { id, total: b.total }); // tanpa nama dan nomor
  kembali(req, res, 'hapus');
}

function eksporCsv(req, res) {
  csv(res, `kepuasan-customer-${hariIni()}`, ['Tanggal', 'Nama', 'WhatsApp', 'Status Customer', ...ASPEK, 'Total', 'Rata-rata', 'Penilaian', 'Saran', 'Tampil di Situs'].map(x => [x]),
    baris(saringan(req.query)).map(b => [b.tanggal, b.nama, b.whatsapp, statusCustomer(b), ...KOLOM.map(k => b[k]), b.total, angka(b.total / 8), NILAI[golongan(b.total)], b.saran, b.tampil ? 'Ya' : 'Tidak']));
}

const qrPng = (req, res) => res.unduh(qr.png(tautan(req)), 'qr-kepuasan-mitra-bunda.png', 'image/png');

// Bingkai QR Code siap cetak. PDF di folder cetak/ dibuat dari halaman ini lewat scripts/buat-bingkai-pdf.py
// untuk alamat permanen; bila alamat situs berbeda, hanya tombol cetak dari peramban yang ditawarkan.
const UKURAN = {
  a6: ['A6', '10,5 x 14,8 cm', 'Disarankan untuk meja kasir. Pas dengan dudukan akrilik A6.'],
  'a4-isi-4': ['A4 Isi 4', '4 lembar A6 dalam satu kertas A4', 'Untuk dicetak sendiri. Potong mengikuti garis putus-putus.'],
  a5: ['A5', '14,8 x 21 cm', 'Untuk meja layanan yang lebih luas.'],
  a4: ['A4', '21 x 29,7 cm', 'Untuk ditempel di dinding atau pintu masuk.'],
};
const berkasBingkai = (u) => path.join(__dirname, '..', '..', 'cetak', `bingkai-qr-${u}.pdf`);

function bingkai(req, res) {
  const url = tautan(req);
  const u = Object.hasOwn(UKURAN, req.query.get('ukuran') || '') ? req.query.get('ukuran') : 'a6';
  const [nama, dimensi, ket] = UKURAN[u];
  const lembar = `<article class="bq"><img class="bq__logo" src="/aset/img/logo-cetak.webp" alt="Apotek Mitra Bunda" width="716" height="663">
    <div class="bq__panel"><h2>Bagaimana Pelayanan Kami?</h2><p>Penilaian Anda membantu kami melayani lebih baik.</p>
      <div class="bq__kartu"><b>Pindai di Sini</b>${qr.svg(url, { kelas: 'bq__qr', judul: 'QR Code formulir penilaian' })}</div>
      <p class="bq__url">${esc(tanpaSkema(tautanPendek(url)))}</p></div></article>`;
  res.html(halamanPolos({ judul: `Bingkai QR Code ${nama}`, kepala: '<link rel="stylesheet" href="/aset/css/bingkai-qr.css">', isi: `
  <main class="bq-hal" id="isi"><div class="bq-atur"><a class="tombol tombol--sekunder tombol--kembali" href="/admin/kepuasan">Kembali</a><h1>Bingkai QR Code</h1>
    <nav class="tab" aria-label="Ukuran cetak">${Object.entries(UKURAN).map(([k, [n]]) => `<a href="/admin/kepuasan/bingkai?ukuran=${k}"${k === u ? ' aria-current="page"' : ''}>${n}</a>`).join('')}</nav>
    <p><b>${dimensi}.</b> ${ket}</p>
    <div class="baris-aksi">${url === TAUTAN_CETAK && fs.existsSync(berkasBingkai(u)) ? `<a class="tombol tombol--primer" href="/admin/kepuasan/bingkai/${u}.pdf">Unduh PDF</a>` : ''}<button class="tombol tombol--sekunder" type="button" id="cetak">Cetak</button></div>
    <p class="petunjuk">Cetak pada skala 100% atau Ukuran Sebenarnya, tanpa Sesuaikan ke Halaman.</p></div>
  <div class="bq-lembar bq-lembar--${u}">${u === 'a4-isi-4' ? lembar.repeat(4) : lembar}</div></main><script src="/aset/js/cetak.js"></script>` }));
}

function bingkaiPdf(req, res, berkas) {
  const u = berkas.replace(/\.pdf$/, '');
  if (!Object.hasOwn(UKURAN, u) || tautan(req) !== TAUTAN_CETAK || !fs.existsSync(berkasBingkai(u))) return res.alih('/admin/kepuasan/bingkai');
  res.unduh(fs.readFileSync(berkasBingkai(u)), `bingkai-qr-mitra-bunda-${u}.pdf`, 'application/pdf');
}

const SARAN_LAPORAN = 100;
function laporan(req, res, sesi) {
  const P = profil(), s = saringan(req.query), r = ringkas(s.syarat, s.param);
  const syaratSaran = { syarat: `${s.syarat} AND saran <> ''`, param: s.param };
  const jumlahSaran = db.prepare(`SELECT COUNT(*) n FROM kepuasan WHERE ${syaratSaran.syarat}`).get(...s.param).n;
  const saran = baris(syaratSaran, SARAN_LAPORAN);
  const periode = s.f.dari || s.f.sampai ? `${s.f.dari ? tgl(s.f.dari) : 'Awal data'} sampai ${tgl(s.f.sampai || hariIni())}` : 'Seluruh data';
  const filter = [s.f.nilai && `Penilaian ${NILAI[s.f.nilai]}`, s.f.saran && { ada: 'Ada Saran', tampil: 'Tampil di Situs', sembunyi: 'Diizinkan, Belum Tampil' }[s.f.saran], s.f.q && `Pencarian "${s.f.q}"`].filter(Boolean).join(', ');
  const sebaran = [[3, r.tinggi], [2, r.n - r.tinggi - r.rendah], [1, r.rendah]];
  const persen = persenBulat(sebaran.map(x => x[1]));
  const kepala = [['Periode', periode], ['Tanggal Cetak', tgl(hariIni())], ['Filter', esc(filter) || 'Tanpa Filter'], ['Disusun Oleh', esc(sesi.pengguna.nama)]];
  const bagian = (judul, isi) => `<section class="kpl-bagian"><h2>${judul}</h2>${isi}</section>`;
  const isi = `<header class="kpl-kepala"><img src="/aset/img/logo-512.png" alt="" width="56" height="56"><div><b>${esc(P.nama)}</b>${P.alamat ? `<span>${esc(P.alamat)}</span>` : ''}${P.whatsapp || P.telepon ? `<span>${esc(P.whatsapp ? 'WhatsApp ' + P.whatsapp : 'Telp. ' + P.telepon)}</span>` : ''}</div><h1>Laporan Kepuasan Customer</h1></header>
    <table class="kpr kpl-info"><tbody>${[0, 2].map(i => `<tr>${kepala.slice(i, i + 2).map(([k, v]) => `<th scope="row">${k}</th><td>${v}</td>`).join('')}</tr>`).join('')}</tbody></table>
    ${r.n ? `<div class="kpl-dua">${bagian('1. Ringkasan', ringkasan(s, r))}
    ${bagian('2. Sebaran Penilaian', `<table class="kpr kpr--angka"><thead><tr><th scope="col">Penilaian</th><th scope="col" class="kpr-n">Customer</th><th scope="col" class="kpr-n">Persentase</th></tr></thead><tbody>${sebaran.map(([v, n], i) => `<tr><td>${tandaNilai(v)}</td><td class="kpr-n">${n}</td><td class="kpr-n">${persen[i]}%</td></tr>`).join('')}</tbody><tfoot><tr><td>Jumlah</td><td class="kpr-n">${r.n}</td><td class="kpr-n">100%</td></tr></tfoot></table>
      <table class="kpr kpr--angka kpl-skala"><thead><tr><th scope="col">Dasar Penilaian</th><th scope="col" class="kpr-n">Skor</th><th scope="col" class="kpr-n">Rata-rata</th></tr></thead><tbody><tr><td>Sangat Puas</td><td class="kpr-n">3</td><td class="kpr-n">2,50-3,00</td></tr><tr><td>Puas</td><td class="kpr-n">2</td><td class="kpr-n">1,50-2,49</td></tr><tr><td>Tidak Puas</td><td class="kpr-n">1</td><td class="kpr-n">1,00-1,49</td></tr></tbody></table>`)}</div>
    ${bagian('3. Nilai per Aspek', tabelAspek(r))}
    ${bagian('4. Saran Customer', `<table class="kpr kpl-saran"><thead><tr><th scope="col" class="kpr-no">No.</th><th scope="col">Tanggal</th><th scope="col">Customer</th><th scope="col">Penilaian</th><th scope="col">Saran</th></tr></thead><tbody>${saran.map((b, i) => `<tr><td class="kpr-no">${i + 1}</td><td>${tgl(b.tanggal)}</td><td>${esc(namaSingkat(b.nama))}</td><td>${NILAI[golongan(b.total)]}</td><td class="kpa-saran">${esc(b.saran)}</td></tr>`).join('') || '<tr><td colspan="5">Tidak ada saran pada periode ini.</td></tr>'}</tbody><tfoot class="kpl-catatan"><tr><td colspan="5">${jumlahSaran > saran.length ? `Menampilkan ${saran.length} saran terbaru dari ${jumlahSaran}. ` : ''}Nama disingkat dan nomor WhatsApp tidak dicantumkan. Data lengkap tersedia di Ekspor Excel.</td></tr></tfoot></table>`)}`
      : '<table class="kpr"><tbody><tr><td>Tidak ada penilaian yang sesuai dengan periode dan filter ini.</td></tr></tbody></table>'}`;
  log(sesi.pengguna.id, 'kepuasan.laporan', { jumlah: r.n });
  res.html(halamanPolos({ judul: `Laporan Kepuasan Customer ${s.f.dari || s.f.sampai ? `${s.f.dari || 'awal'} sampai ${s.f.sampai || hariIni()}` : hariIni()}`, kepala: '<link rel="stylesheet" href="/aset/css/dokumen.css"><link rel="stylesheet" href="/aset/css/kepuasan-admin.css">', isi: `
  <div class="dok-bilah"><a class="tombol tombol--sekunder tombol--kembali" href="/admin/kepuasan${s.teks ? '?' + esc(s.teks) : ''}">Kembali</a><button class="tombol tombol--primer" type="button" id="cetak">Cetak / Simpan PDF</button></div>
  <article class="dok dok--lebar kpl">${isi}</article><script src="/aset/js/cetak.js"></script>` }));
}

function panelDashboard() {
  const batas = new Date(Date.parse(hariIni() + 'T00:00:00Z') - 29 * 864e5).toISOString().slice(0, 10);
  const r = ringkas(`${TANGGAL} >= ?`, [batas]);
  const terbaru = db.prepare(`SELECT nama, saran, total, ${TANGGAL} tanggal FROM kepuasan ORDER BY id DESC LIMIT 3`).all();
  return `<section class="adm-panel" id="kepuasan-customer" aria-labelledby="judul-kepuasan">
          <div class="kartu__kepala"><h2 id="judul-kepuasan">Kepuasan Customer</h2><a class="tautan-kecil" href="/admin/kepuasan">Lihat Semua</a></div>
          <p class="petunjuk">${r.n ? `30 hari terakhir: ${r.n} penilaian, rata-rata ${angka(r.rata)} dari 3${r.rendah ? `, <a href="/admin/kepuasan?nilai=1&amp;dari=${batas}">${r.rendah} Tidak Puas</a>` : ''}.` : 'Belum ada penilaian dalam 30 hari terakhir. Bagikan tautan atau QR Code kepada Customer.'}</p>
          ${terbaru.length ? `<ul class="transaksi">${terbaru.map(b => `<li><span class="transaksi__gbr ${golongan(b.total) === 1 ? 'pink' : ''}">${ikon('chat')}</span><span class="tindakan__teks"><b>${esc(b.nama)}</b><small>${tgl(b.tanggal)}${b.saran ? ` · ${esc(b.saran.length > 80 ? b.saran.slice(0, 80).trimEnd() + '...' : b.saran)}` : ''}</small></span><strong>${NILAI[golongan(b.total)]}</strong></li>`).join('')}</ul>` : ''}
        </section>`;
}

module.exports = { ASPEK, formulir, terima, bagianBeranda, daftar, aturTampil, hapus, eksporCsv, qrPng, bingkai, bingkaiPdf, laporan, panelDashboard, tautan };
