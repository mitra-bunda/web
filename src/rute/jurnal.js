'use strict';
// Jurnal manual, koreksi jurnal, saldo awal bulanan, dan tutup bulan.
// Koreksi tampil sebagai edit biasa, tetapi di belakang layar jurnal lama dibalik
// dan jurnal pengganti dicatat sehingga riwayat tetap utuh (keputusan pemilik 20 Nov 2026).
const { randomUUID } = require('node:crypto');
const { db, transaksi, catatJurnal, bulanTerkunci, log } = require('../db');
const { halaman } = require('../views/tata-letak');
const { esc, rupiah, tgl } = require('../views/util');
const { ikon } = require('../views/ikon');
const { hariIni } = require('./produk');
const { tanggalSah } = require('./laporan-keuangan');
const { bilangan } = require('../biaya-pembelian');

const DASAR = '/admin/akuntansi';
const KEPALA = '<link rel="stylesheet" href="/aset/css/jurnal.css"><script src="/aset/js/jurnal.js" defer></script>';
const NAMA_SUMBER = {
  manual: 'Jurnal manual', pembalik: 'Pembalik koreksi', saldo_awal: 'Koreksi saldo awal', koreksi_modal_awal: 'Koreksi saldo awal modal',
  penjualan: 'Penjualan', batal_penjualan: 'Pembatalan penjualan', pembelian: 'Pembelian', bayar_utang: 'Pelunasan utang Supplier',
  kas_manual: 'Keuangan', koreksi_harga_beli: 'Koreksi harga pembelian', setor_konsinyasi: 'Setoran konsinyasi', stok_awal: 'Stok awal produk',
};
const bulanIni = () => hariIni().slice(0, 7);
const bulanSah = (b) => /^\d{4}-(0[1-9]|1[0-2])$/.test(b || '') && b <= bulanIni();
const namaBulan = (b) => tgl(b + '-01').replace(/^1 /, '');

// Saldo pembuka akun pada awal tanggal: semua jurnal sebelumnya, ditambah koreksi saldo awal pada tanggal itu.
// Nilai bertanda sesuai saldo normal akun (aset positif di debit, liabilitas dan ekuitas positif di kredit).
function saldoPembuka(akun, tanggal) {
  const n = db.prepare(`SELECT COALESCE(SUM(b.debit - b.kredit), 0) n FROM jurnal j JOIN jurnal_baris b ON b.jurnal_id = j.id
    WHERE b.akun_kode = ? AND (substr(j.tanggal, 1, 10) < ? OR (substr(j.tanggal, 1, 10) = ? AND
      (j.sumber = 'saldo_awal' OR (j.sumber = 'pembalik' AND EXISTS (SELECT 1 FROM jurnal x WHERE x.id = j.sumber_id AND x.sumber = 'saldo_awal'))
       OR (b.akun_kode = '3-101' AND j.sumber = 'koreksi_modal_awal'))))`).get(akun.kode, tanggal, tanggal).n;
  return (akun.saldo_normal === 'debit' ? n : -n) || 0;
}

function semuaAkun() { return db.prepare('SELECT kode, nama, jenis, saldo_normal FROM akun ORDER BY kode').all(); }
function opsiAkun(akun, pilih) {
  const grup = { aset: 'Aset', liabilitas: 'Liabilitas', ekuitas: 'Ekuitas', pendapatan: 'Pendapatan', beban: 'Beban' };
  return '<option value="">Pilih Akun</option>' + Object.entries(grup).map(([jenis, label]) =>
    `<optgroup label="${label}">${akun.filter(a => a.jenis === jenis).map(a =>
      `<option value="${esc(a.kode)}"${a.kode === pilih ? ' selected' : ''}>${esc(a.kode)} · ${esc(a.nama)}</option>`).join('')}</optgroup>`).join('');
}

function ambilJurnal(id) {
  const j = db.prepare('SELECT id, substr(tanggal, 1, 10) tanggal, keterangan, sumber, sumber_id, dibuat FROM jurnal WHERE id = ?').get(id);
  if (!j) return null;
  j.baris = db.prepare(`SELECT b.akun_kode akun, a.nama, b.debit, b.kredit FROM jurnal_baris b JOIN akun a ON a.kode = b.akun_kode
    WHERE b.jurnal_id = ? ORDER BY b.id`).all(id);
  j.revisi = db.prepare('SELECT * FROM jurnal_revisi WHERE jurnal_lama = ?').get(id);
  j.asal = db.prepare('SELECT * FROM jurnal_revisi WHERE jurnal_baru = ?').get(id);
  return j;
}

// Baris dari formulir: akun[], debit[], kredit[]. Baris yang seluruhnya kosong diabaikan.
function bacaBaris(k) {
  const akun = [].concat(k.akun || []), debit = [].concat(k.debit || []), kredit = [].concat(k.kredit || []);
  const kode = new Set(semuaAkun().map(a => a.kode));
  const baris = [];
  for (let i = 0; i < akun.length; i++) {
    const d = String(debit[i] ?? '').trim(), c = String(kredit[i] ?? '').trim();
    if (!akun[i] && !d && !c) continue;
    if (!kode.has(akun[i])) throw new Error(`Baris ${i + 1}: pilih akun.`);
    const nd = bilangan(d, `Debit baris ${i + 1}`), nk = bilangan(c, `Kredit baris ${i + 1}`);
    if ((nd > 0) === (nk > 0)) throw new Error(`Baris ${i + 1}: isi salah satu, debit atau kredit.`);
    baris.push({ akun: akun[i], debit: nd, kredit: nk });
  }
  if (baris.length < 2) throw new Error('Jurnal minimal dua baris.');
  const td = baris.reduce((n, b) => n + b.debit, 0), tk = baris.reduce((n, b) => n + b.kredit, 0);
  if (td !== tk) throw new Error(`Total debit ${rupiah(td)} dan kredit ${rupiah(tk)} belum sama. Selisih ${rupiah(Math.abs(td - tk))}.`);
  return baris;
}
function bacaKepala(k) {
  const tanggal = tanggalSah(k.tanggal) ? k.tanggal : null;
  if (!tanggal || tanggal > hariIni()) throw new Error('Tanggal tidak valid atau melebihi hari ini.');
  const keterangan = String(k.keterangan || '').trim();
  if (!keterangan || keterangan.length > 200) throw new Error('Isi keterangan maksimal 200 karakter.');
  return { tanggal, keterangan };
}
const balik = (baris) => baris.map(b => ({ akun: b.akun, debit: b.kredit, kredit: b.debit }));

function formulirBaris(akun, nilai) {
  const isi = nilai.length ? nilai : [{}, {}];
  while (isi.length < 2) isi.push({});
  const satu = (b = {}) => `<fieldset class="baris-jurnal">
      <legend class="sr-only">Baris jurnal</legend>
      <label class="medan baris-jurnal__akun"><span>Akun</span><select name="akun[]">${opsiAkun(akun, b.akun)}</select></label>
      <label class="medan"><span>Debit (Rp)</span><input name="debit[]" inputmode="numeric" autocomplete="off" value="${b.debit ? esc(b.debit.toLocaleString('id-ID')) : esc(b.debitTeks || '')}"></label>
      <label class="medan"><span>Kredit (Rp)</span><input name="kredit[]" inputmode="numeric" autocomplete="off" value="${b.kredit ? esc(b.kredit.toLocaleString('id-ID')) : esc(b.kreditTeks || '')}"></label>
      <button class="adm-kotak adm-kotak--bahaya baris-jurnal__hapus" type="button" aria-label="Hapus baris ini">${ikon('trash')}</button>
    </fieldset>`;
  return `<div class="baris-jurnal-wadah" data-jurnal-baris>${isi.map(satu).join('')}</div>
    <template id="templat-baris-jurnal">${satu()}</template>
    <div class="baris-aksi"><button class="tombol tombol--sekunder" type="button" data-tambah-baris>Tambah Baris</button></div>
    <p class="ringkas-jurnal" data-jurnal-total aria-live="polite"></p>`;
}
// Nilai baris saat formulir dikirim ulang karena galat.
function barisDariForm(k) {
  const akun = [].concat(k.akun || []);
  return akun.map((a, i) => ({ akun: a, debitTeks: [].concat(k.debit || [])[i], kreditTeks: [].concat(k.kredit || [])[i] }));
}

function tabelBaris(baris) {
  const td = baris.reduce((n, b) => n + b.debit, 0), tk = baris.reduce((n, b) => n + b.kredit, 0);
  return `<div class="laporan-gulir"><table class="laporan-tabel"><thead><tr><th>Akun</th><th class="laporan-angka">Debit</th><th class="laporan-angka">Kredit</th></tr></thead>
    <tbody>${baris.map(b => `<tr><td>${esc(b.akun)} · ${esc(b.nama)}</td><td class="laporan-angka">${b.debit ? rupiah(b.debit) : ''}</td><td class="laporan-angka">${b.kredit ? rupiah(b.kredit) : ''}</td></tr>`).join('')}</tbody>
    <tfoot><tr><th>Total</th><th class="laporan-angka">${rupiah(td)}</th><th class="laporan-angka">${rupiah(tk)}</th></tr></tfoot></table></div>`;
}

const galatHtml = (g) => g ? `<p class="pemberitahuan pemberitahuan--galat" role="alert">${esc(g)}</p>` : '';
const judulHtml = (judul, kembali = DASAR + '/jurnal-umum', label = 'Kembali ke Jurnal Umum') =>
  `<div class="adm-judul"><h1>${esc(judul)}</h1><a class="tombol tombol--sekunder tombol--kembali" href="${kembali}">${label}</a></div>`;

// Formulir edit transaksi asal untuk jurnal otomatis (Tahap 2).
function tautanEdit(j) {
  const id = j.sumber_id;
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  if (j.sumber === 'kas_manual') return `/admin/keuangan/${id}/edit`;
  if (j.sumber === 'pembelian') return `/admin/pembelian/${id}/edit`;
  if (j.sumber === 'penjualan') return `/admin/penjualan/${id}/edit`;
  if (j.sumber === 'setor_konsinyasi') return `/admin/konsinyasi/setoran/${id}/edit`;
  return null;
}

// ---------- Jurnal manual baru ----------
function formulirBaru(req, res, sesi, k = {}, galat = '') {
  const akun = semuaAkun();
  const isi = `${judulHtml('Tambah Jurnal')}
    ${galatHtml(galat)}
    <form class="adm-panel formulir" method="post" action="${DASAR}/jurnal/baru" data-konfirmasi="Simpan jurnal ini? Pastikan total debit dan kredit sama.">
      <p class="petunjuk">Untuk transaksi yang tidak punya formulir sendiri, misalnya penyusutan, koreksi pos, atau pemindahan saldo. Penjualan, pembelian, dan biaya sebaiknya dicatat di menunya masing-masing agar stok dan dokumen ikut tercatat.</p>
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      <input type="hidden" name="kunci" value="${esc(k.kunci || randomUUID())}">
      <div class="formulir__grid">
        <label class="medan"><span>Tanggal</span><input type="date" name="tanggal" required max="${hariIni()}" value="${esc(k.tanggal || hariIni())}"></label>
        <label class="medan"><span>Keterangan</span><input name="keterangan" required maxlength="200" value="${esc(k.keterangan || '')}"></label>
      </div>
      ${formulirBaris(akun, barisDariForm(k))}
      <div class="formulir__aksi"><button class="tombol tombol--primer">Simpan Jurnal</button></div>
    </form>`;
  res.html(halaman({ judul: 'Tambah Jurnal', kini: DASAR, sesi, isi, kepala: KEPALA }), galat ? 422 : 200);
}

function simpanBaru(req, res, sesi) {
  const k = req.form.kolom;
  try {
    const { tanggal, keterangan } = bacaKepala(k);
    const baris = bacaBaris(k);
    if (!/^[0-9a-f-]{36}$/.test(k.kunci || '')) throw new Error('Formulir tidak valid. Muat ulang halaman.');
    const id = transaksi(() => {
      const sudah = db.prepare('SELECT jurnal_id FROM jurnal_manual_kunci WHERE kunci = ?').get(k.kunci);
      if (sudah) return sudah.jurnal_id;
      const id = catatJurnal({ tanggal, keterangan, sumber: 'manual', oleh: sesi.pengguna.id, baris });
      db.prepare('INSERT INTO jurnal_manual_kunci (kunci, jurnal_id) VALUES (?, ?)').run(k.kunci, id);
      log(sesi.pengguna.id, 'akuntansi.jurnal_manual', { id, tanggal });
      return id;
    });
    res.alih(`${DASAR}/jurnal/${id}?simpan=1`);
  } catch (e) { formulirBaru(req, res, sesi, k, e.message); }
}

// ---------- Detail dan edit ----------
function detail(req, res, sesi, p, k = null, galat = '') {
  const id = Number(p.id);
  const j = Number.isSafeInteger(id) ? ambilJurnal(id) : null;
  if (!j) return res.html(halaman({ judul: 'Jurnal', kini: DASAR, sesi, isi: judulHtml('Jurnal') + galatHtml('Jurnal tidak ditemukan.') }), 404);
  const { tautanSumber } = require('./akuntansi');
  const asal = tautanSumber(j);
  const kunci = bulanTerkunci(j.tanggal);
  const bisaEdit = j.sumber === 'manual' && !j.revisi;
  const info = [];
  if (req.query.get('simpan')) info.push('<p class="pemberitahuan pemberitahuan--sukses" role="status">Jurnal tersimpan.</p>');
  if (j.revisi) {
    info.push(`<p class="pemberitahuan">Jurnal ini sudah dikoreksi pada ${esc(tgl(j.revisi.waktu))}. Alasan: ${esc(j.revisi.alasan)}.
      ${j.revisi.jurnal_baru ? `<a href="${DASAR}/jurnal/${j.revisi.jurnal_baru}">Lihat Jurnal Pengganti</a>` : 'Jurnal dibatalkan tanpa pengganti.'}</p>`);
  }
  if (j.asal) info.push(`<p class="pemberitahuan">Jurnal ini menggantikan <a href="${DASAR}/jurnal/${j.asal.jurnal_lama}">jurnal #${j.asal.jurnal_lama}</a>. Alasan: ${esc(j.asal.alasan)}.</p>`);
  if (j.sumber === 'pembalik') info.push(`<p class="pemberitahuan">Jurnal pembalik otomatis untuk <a href="${DASAR}/jurnal/${j.sumber_id}">jurnal #${j.sumber_id}</a>. Tidak perlu diubah.</p>`);
  if (!bisaEdit && !j.revisi && j.sumber !== 'pembalik') {
    if (j.sumber === 'saldo_awal' || j.sumber === 'koreksi_modal_awal') {
      info.push(`<p class="pemberitahuan">Jurnal ini dibuat dari halaman Saldo Awal. Ubah saldo lewat <a href="${DASAR}/saldo-awal?bulan=${j.tanggal.slice(0, 7)}">Saldo Awal ${esc(namaBulan(j.tanggal.slice(0, 7)))}</a>.</p>`);
    } else {
      const edit = tautanEdit(j);
      info.push(`<p class="pemberitahuan">Jurnal ini dibuat otomatis dari ${esc((NAMA_SUMBER[j.sumber] || j.sumber).toLowerCase())}. ${edit ? 'Edit transaksinya; stok, dokumen, dan jurnal ikut disesuaikan.' : 'Ubah lewat dokumen asalnya agar stok, dokumen, dan jurnal tetap cocok.'}</p>
        <div class="baris-aksi">${edit ? `<a class="tombol tombol--primer" href="${esc(edit)}">Edit Transaksi</a>` : ''}${asal ? `<a class="tombol tombol--sekunder" href="${esc(asal)}">Buka Dokumen Asal</a>` : ''}</div>`);
    }
  }
  if (kunci) info.push(`<p class="pemberitahuan">Bulan ${esc(namaBulan(j.tanggal.slice(0, 7)))} sudah ditutup. <a href="${DASAR}/tutup-bulan">Buka kembali bulan</a> bila perlu mengubah jurnal ini.</p>`);

  const nilai = k || { tanggal: j.tanggal, keterangan: j.keterangan };
  const baris = k ? barisDariForm(k) : j.baris;
  const formEdit = bisaEdit && !kunci ? `
    <form class="adm-panel formulir" method="post" action="${DASAR}/jurnal/${j.id}" data-konfirmasi="Simpan perubahan jurnal #${j.id}? Jurnal lama dibalik otomatis dan riwayatnya tetap tersimpan.">
      <h2>Edit Jurnal</h2>
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      <div class="formulir__grid">
        <label class="medan"><span>Tanggal</span><input type="date" name="tanggal" required max="${hariIni()}" value="${esc(nilai.tanggal)}"></label>
        <label class="medan"><span>Keterangan</span><input name="keterangan" required maxlength="200" value="${esc(nilai.keterangan)}"></label>
      </div>
      ${formulirBaris(semuaAkun(), baris)}
      <label class="medan"><span>Alasan Perubahan</span><input name="alasan" required maxlength="200" value="${esc(k?.alasan || '')}"></label>
      <div class="formulir__aksi"><button class="tombol tombol--primer">Simpan Perubahan</button></div>
    </form>
    <form class="adm-panel formulir" method="post" action="${DASAR}/jurnal/${j.id}/batal" data-konfirmasi="Batalkan jurnal #${j.id}? Sistem mencatat jurnal pembalik sehingga saldonya kembali seperti sebelum jurnal ini.">
      <h2>Batalkan Jurnal</h2>
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      <label class="medan"><span>Alasan Pembatalan</span><input name="alasan" required maxlength="200"></label>
      <div class="formulir__aksi"><button class="tombol tombol--sekunder">Batalkan Jurnal</button></div>
    </form>` : '';
  const isi = `${judulHtml(`Jurnal #${j.id}`)}
    ${galatHtml(galat)}${info.join('')}
    <section class="adm-panel">
      <dl class="rincian-jurnal"><div><dt>Tanggal</dt><dd>${esc(tgl(j.tanggal))}</dd></div><div><dt>Sumber</dt><dd>${esc(NAMA_SUMBER[j.sumber] || j.sumber)}</dd></div>
        <div><dt>Keterangan</dt><dd>${esc(j.keterangan)}</dd></div></dl>
      ${tabelBaris(j.baris)}
    </section>${formEdit}`;
  res.html(halaman({ judul: `Jurnal #${j.id}`, kini: DASAR, sesi, isi, kepala: KEPALA }), galat ? 422 : 200);
}

// Jurnal lama dibalik pada tanggal aslinya, lalu jurnal pengganti dicatat (bila ada).
function koreksi(sesi, id, alasan, pengganti) {
  return transaksi(() => {
    const j = ambilJurnal(id);
    if (!j) throw new Error('Jurnal tidak ditemukan.');
    if (j.sumber !== 'manual') throw new Error('Jurnal otomatis diubah lewat dokumen asalnya.');
    if (j.revisi) throw new Error('Jurnal ini sudah dikoreksi. Buka jurnal penggantinya.');
    const oleh = sesi.pengguna.id;
    const pembalik = catatJurnal({ tanggal: j.tanggal, sumber: 'pembalik', sumberId: j.id, oleh,
      keterangan: `Pembalik jurnal #${j.id} · ${alasan}`, baris: balik(j.baris) });
    const baru = pengganti ? catatJurnal({ ...pengganti, sumber: 'manual', oleh }) : null;
    db.prepare('INSERT INTO jurnal_revisi (jurnal_lama, jurnal_pembalik, jurnal_baru, alasan, oleh) VALUES (?, ?, ?, ?, ?)')
      .run(j.id, pembalik, baru, alasan, oleh);
    log(oleh, pengganti ? 'akuntansi.jurnal_edit' : 'akuntansi.jurnal_batal', { jurnal: j.id, pembalik, baru, alasan });
    return baru;
  });
}
const bacaAlasan = (k) => {
  const a = String(k.alasan || '').trim();
  if (!a || a.length > 200) throw new Error('Isi alasan maksimal 200 karakter.');
  return a;
};

function simpanEdit(req, res, sesi, p) {
  const k = req.form.kolom;
  try {
    const { tanggal, keterangan } = bacaKepala(k);
    const baris = bacaBaris(k);
    const baru = koreksi(sesi, Number(p.id), bacaAlasan(k), { tanggal, keterangan, baris });
    res.alih(`${DASAR}/jurnal/${baru}?simpan=1`);
  } catch (e) { detail(req, res, sesi, p, k, e.message); }
}

function batal(req, res, sesi, p) {
  try {
    koreksi(sesi, Number(p.id), bacaAlasan(req.form.kolom), null);
    res.alih(`${DASAR}/jurnal/${Number(p.id)}`);
  } catch (e) { detail(req, res, sesi, p, null, e.message); }
}

// ---------- Saldo awal bulanan ----------
const AKUN_NERACA = "SELECT kode, nama, jenis, saldo_normal FROM akun WHERE jenis IN ('aset','liabilitas','ekuitas') ORDER BY kode";

function labaDitahan(tanggal) {
  return -db.prepare(`SELECT COALESCE(SUM(b.debit - b.kredit), 0) n FROM jurnal j JOIN jurnal_baris b ON b.jurnal_id = j.id
    JOIN akun a ON a.kode = b.akun_kode WHERE a.jenis IN ('pendapatan','beban') AND substr(j.tanggal, 1, 10) < ?`).get(tanggal).n;
}

function formulirSaldo(req, res, sesi, k = null, galat = '') {
  const bulan = k?.bulan || req.query.get('bulan') || bulanIni();
  if (!bulanSah(bulan)) return res.alih(`${DASAR}/saldo-awal`);
  const tanggal = bulan + '-01';
  const akun = db.prepare(AKUN_NERACA).all().map(a => ({ ...a, saldo: saldoPembuka(a, tanggal) }));
  const kunci = bulanTerkunci(tanggal);
  const grup = { aset: 'Aset', liabilitas: 'Liabilitas', ekuitas: 'Ekuitas' };
  const ambil = (kode, saldo) => k ? (k['saldo_' + kode] ?? '') : saldo.toLocaleString('id-ID');
  const pilihanBulan = db.prepare(`WITH RECURSIVE b(m) AS (SELECT date(?, '-23 months') UNION ALL SELECT date(m, '+1 month') FROM b WHERE m < ?)
    SELECT substr(m, 1, 7) bulan FROM b ORDER BY m DESC`).all(bulanIni() + '-01', bulanIni() + '-01').map(r => r.bulan);
  const isi = `${judulHtml('Saldo Awal Bulan', DASAR, 'Kembali ke Akuntansi')}
    <form class="adm-panel saring-bulan tanpa-cetak" method="get" action="${DASAR}/saldo-awal">
      <label class="medan"><span>Bulan</span><select name="bulan" data-tanpa-cari>${pilihanBulan.map(b => `<option value="${b}"${b === bulan ? ' selected' : ''}>${esc(namaBulan(b))}</option>`).join('')}</select></label>
      <button class="tombol tombol--sekunder">Tampilkan</button>
    </form>
    ${galatHtml(galat)}
    ${req.query.get('simpan') ? '<p class="pemberitahuan pemberitahuan--sukses" role="status">Saldo awal tersimpan.</p>' : ''}
    ${kunci ? `<p class="pemberitahuan">Bulan ${esc(namaBulan(bulan))} sudah ditutup. <a href="${DASAR}/tutup-bulan">Buka kembali</a> untuk mengubah saldo awal.</p>` : ''}
    <form class="adm-panel formulir" method="post" action="${DASAR}/saldo-awal" data-konfirmasi="Simpan saldo awal ${esc(namaBulan(bulan))}? Selisihnya dicatat sebagai jurnal koreksi saldo awal.">
      <p class="petunjuk">Saldo awal diambil otomatis dari saldo akhir bulan sebelumnya. Ubah angka yang tidak sesuai lalu simpan. Sistem mencatat selisihnya sebagai jurnal koreksi pada tanggal 1, dan selisih yang tidak berpasangan dimasukkan ke Modal pemilik.</p>
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      <input type="hidden" name="bulan" value="${bulan}">
      <input type="hidden" name="cek" value="${esc(akun.map(a => a.kode + ':' + a.saldo).join(','))}">
      ${Object.entries(grup).map(([jenis, label]) => `<fieldset class="medan-grup"><legend>${label}</legend><div class="saldo-awal-grid">
        ${akun.filter(a => a.jenis === jenis).map(a => `<label class="medan"><span>${esc(a.kode)} · ${esc(a.nama)}${a.saldo_normal === 'debit' && jenis !== 'aset' ? ' (saldo debit)' : ''}</span>
          <input name="saldo_${esc(a.kode)}" inputmode="numeric" pattern="-?[0-9.]*" autocomplete="off" value="${esc(ambil(a.kode, a.saldo))}"${kunci ? ' disabled' : ''}></label>`).join('')}
      </div></fieldset>`).join('')}
      <p class="petunjuk">Akumulasi laba (rugi) sampai akhir bulan sebelumnya: <strong>${rupiah(labaDitahan(tanggal))}</strong>. Angka ini dihitung dari jurnal pendapatan dan beban, tidak diisi manual.</p>
      <label class="medan"><span>Alasan Perubahan</span><input name="alasan" required maxlength="200" value="${esc(k?.alasan || '')}"${kunci ? ' disabled' : ''}></label>
      <div class="formulir__aksi"><button class="tombol tombol--primer"${kunci ? ' disabled' : ''}>Simpan Saldo Awal</button></div>
    </form>`;
  res.html(halaman({ judul: 'Saldo Awal Bulan', kini: DASAR, sesi, isi, kepala: KEPALA }), galat ? 422 : 200);
}

function bacaSaldo(teks, label) {
  const t = String(teks ?? '').trim();
  const negatif = t.startsWith('-');
  return (negatif ? -1 : 1) * bilangan(negatif ? t.slice(1) : t, label);
}

function simpanSaldo(req, res, sesi) {
  const k = req.form.kolom;
  try {
    if (!bulanSah(k.bulan)) throw new Error('Pilih bulan yang sudah berjalan.');
    const alasan = bacaAlasan(k);
    const tanggal = k.bulan + '-01';
    transaksi(() => {
      const akun = db.prepare(AKUN_NERACA).all().map(a => ({ ...a, saldo: saldoPembuka(a, tanggal) }));
      if (akun.map(a => a.kode + ':' + a.saldo).join(',') !== k.cek) throw new Error('Saldo berubah sejak halaman dibuka. Muat ulang halaman dan periksa lagi.');
      const baris = [];
      let sisa = 0; // debit dikurangi kredit
      for (const a of akun) {
        if (k['saldo_' + a.kode] === undefined || String(k['saldo_' + a.kode]).trim() === '') continue;
        const target = bacaSaldo(k['saldo_' + a.kode], `Saldo ${a.kode}`);
        const selisih = (target - a.saldo) * (a.saldo_normal === 'debit' ? 1 : -1);
        if (!selisih) continue;
        baris.push(selisih > 0 ? { akun: a.kode, debit: selisih } : { akun: a.kode, kredit: -selisih });
        sisa += selisih;
      }
      if (!baris.length) throw new Error('Tidak ada saldo yang berubah.');
      if (sisa) {
        const modal = baris.find(b => b.akun === '3-101');
        const bersih = (modal ? (modal.debit || 0) - (modal.kredit || 0) : 0) - sisa;
        if (modal) baris.splice(baris.indexOf(modal), 1);
        if (bersih) baris.push(bersih > 0 ? { akun: '3-101', debit: bersih } : { akun: '3-101', kredit: -bersih });
      }
      if (baris.length < 2) throw new Error('Perubahan hanya mengenai Modal pemilik. Ubah juga akun pasangannya, misalnya Kas atau Bank.');
      const id = catatJurnal({ tanggal, sumber: 'saldo_awal', oleh: sesi.pengguna.id, keterangan: `Koreksi saldo awal ${namaBulan(k.bulan)} · ${alasan}`, baris });
      log(sesi.pengguna.id, 'akuntansi.saldo_awal', { id, bulan: k.bulan, alasan });
    });
    res.alih(`${DASAR}/saldo-awal?bulan=${k.bulan}&simpan=1`);
  } catch (e) { formulirSaldo(req, res, sesi, k, e.message); }
}

// ---------- Tutup bulan ----------
function tutupBulan(req, res, sesi, galat = '') {
  const kini = bulanIni();
  const data = db.prepare(`WITH RECURSIVE b(m) AS (SELECT date(?, '-11 months') UNION ALL SELECT date(m, '+1 month') FROM b WHERE m < ?)
    SELECT substr(b.m, 1, 7) bulan, k.dikunci, (SELECT COUNT(*) FROM jurnal j WHERE substr(j.tanggal, 1, 7) = substr(b.m, 1, 7)) jurnal
    FROM b LEFT JOIN periode_kunci k ON k.bulan = substr(b.m, 1, 7) ORDER BY b.m DESC`).all(kini + '-01', kini + '-01');
  const isi = `${judulHtml('Tutup Bulan', DASAR, 'Kembali ke Akuntansi')}
    ${galatHtml(galat)}
    <section class="adm-panel"><p class="petunjuk">Tutup bulan setelah laporan bulan itu diperiksa. Bulan yang ditutup tidak bisa menerima transaksi, edit, atau koreksi saldo awal sampai dibuka kembali. Bulan berjalan tidak bisa ditutup.</p>
    <ul class="daftar-bulan">${data.map(d => `<li>
      <div><strong>${esc(namaBulan(d.bulan))}</strong><span class="petunjuk">${d.jurnal} jurnal${d.dikunci ? ` · ditutup ${esc(tgl(d.dikunci))}` : ''}</span></div>
      <span class="chip${d.dikunci ? ' chip--biru' : ''}">${d.dikunci ? 'Ditutup' : 'Terbuka'}</span>
      ${d.bulan < kini ? `<form method="post" action="${DASAR}/tutup-bulan" data-konfirmasi="${d.dikunci ? `Buka kembali ${esc(namaBulan(d.bulan))}? Transaksi dan koreksi di bulan ini bisa diubah lagi.` : `Tutup ${esc(namaBulan(d.bulan))}? Transaksi di bulan ini tidak bisa diubah sampai dibuka kembali.`}">
        <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}"><input type="hidden" name="bulan" value="${d.bulan}">
        <input type="hidden" name="aksi" value="${d.dikunci ? 'buka' : 'tutup'}">
        <button class="tombol tombol--sekunder">${d.dikunci ? 'Buka Kembali' : 'Tutup Bulan'}</button></form>` : '<span class="petunjuk">Bulan berjalan</span>'}
    </li>`).join('')}</ul></section>`;
  res.html(halaman({ judul: 'Tutup Bulan', kini: DASAR, sesi, isi, kepala: KEPALA }), galat ? 422 : 200);
}

function simpanTutup(req, res, sesi) {
  const k = req.form.kolom;
  try {
    if (!bulanSah(k.bulan) || k.bulan >= bulanIni()) throw new Error('Hanya bulan yang sudah lewat yang bisa ditutup atau dibuka.');
    if (k.aksi === 'tutup') db.prepare('INSERT OR IGNORE INTO periode_kunci (bulan, dikunci_oleh) VALUES (?, ?)').run(k.bulan, sesi.pengguna.id);
    else if (k.aksi === 'buka') db.prepare('DELETE FROM periode_kunci WHERE bulan = ?').run(k.bulan);
    else throw new Error('Aksi tidak dikenal.');
    log(sesi.pengguna.id, 'akuntansi.' + k.aksi + '_bulan', { bulan: k.bulan });
    res.alih(`${DASAR}/tutup-bulan`);
  } catch (e) { tutupBulan(req, res, sesi, e.message); }
}

module.exports = { formulirBaru, simpanBaru, detail, simpanEdit, batal, formulirSaldo, simpanSaldo, tutupBulan, simpanTutup, saldoPembuka };
