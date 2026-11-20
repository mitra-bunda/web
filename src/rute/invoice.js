'use strict';
// Invoice manual: tagihan jasa/biaya non-stok yang dibuat pemilik.
// Terbit: Piutang usaha 1-103 vs Pendapatan lain-lain 4-109. Pelunasan: Kas/Bank vs Piutang.
// Pembatalan (hanya bila belum ada pembayaran): jurnal balik. Tanpa PPN (non-PKP).
const { db, transaksi, catatJurnal, log, awalanUji } = require('../db');
const koreksi = require('../koreksi');
const { halaman, halamanPolos } = require('../views/tata-letak');
const { esc, rupiah, tgl } = require('../views/util');
const { ikon } = require('../views/ikon');
const { hariIni } = require('./produk');
const { profil } = require('./pengaturan');
const { terbilang } = require('./penjualan');

const BARIS_FORM = 6;
const angka = (v) => { const n = Number(String(v ?? '').replace(/[^\d]/g, '')); return Number.isFinite(n) ? Math.trunc(n) : 0; };
const tanggalSah = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') && !isNaN(new Date(v)) ? v : null);
const AKUN_BAYAR = { tunai: '1-101', transfer: '1-102', qris: '1-102' };
const arr = (v) => (Array.isArray(v) ? v : v === undefined ? [] : [v]);

function nomorBaru(tanggal) {
  const awal = awalanUji(`INV-M/${tanggal.slice(0, 4)}${tanggal.slice(5, 7)}/`);
  const n = db.prepare('SELECT COUNT(*) n FROM invoice_manual WHERE nomor LIKE ?').get(awal + '%').n + 1;
  return awal + String(n).padStart(3, '0');
}
const ambil = (id) => {
  const v = db.prepare('SELECT * FROM invoice_manual WHERE id = ?').get(id);
  if (v) v.baris = db.prepare('SELECT * FROM invoice_manual_baris WHERE invoice_id = ? ORDER BY id').all(id);
  return v;
};
const status = (v) => (v.batal ? ['kosong', 'Dibatalkan'] : v.terbayar >= v.total ? ['aman', 'Lunas'] : v.terbayar > 0 ? ['menipis', 'Dibayar Sebagian'] : ['menipis', 'Belum Dibayar']);

function daftar(req, res, sesi) {
  const baris = db.prepare('SELECT * FROM invoice_manual ORDER BY id DESC LIMIT 100').all();
  const piutang = db.prepare('SELECT COALESCE(SUM(total - terbayar),0) n, COUNT(*) c FROM invoice_manual WHERE batal = 0 AND terbayar < total').get();
  const pesan = req.query.get('pesan');
  const isi = `
    <div class="adm-judul"><h1>Invoice Manual</h1>
      <div class="baris-aksi"><a class="tombol tombol--primer" href="/admin/invoice/baru">${ikon('plus')}Buat Invoice</a></div></div>
    ${pesan ? `<p class="pemberitahuan" role="status">${esc(pesan)}</p>` : ''}
    <section class="adm-panel adm-stat"><span class="adm-stat__ikon">${ikon('wallet')}</span><span>Piutang Invoice Manual</span><b>${rupiah(piutang.n)}</b><small>${piutang.c} invoice belum lunas</small></section>
    <section class="adm-panel">
      ${baris.length ? `<ul class="daftar-produk">${baris.map(v => { const [k, t] = status(v); return `
        <li class="produk produk--tanpa-foto"><span class="produk__teks"><a class="tautan-judul" href="/admin/invoice/${v.id}"><b>${esc(v.pihak)}</b></a>
          <small>${esc(v.nomor)} · ${tgl(v.tanggal)}${v.jatuh_tempo ? ' · Jatuh tempo ' + tgl(v.jatuh_tempo) : ''}</small>
          <span class="produk__tanda"><span class="tanda tanda--${k}">${t}</span></span></span>
          <span class="produk__angka"><strong>${rupiah(v.total)}</strong>${!v.batal && v.terbayar < v.total ? `<small>Sisa ${rupiah(v.total - v.terbayar)}</small>` : ''}</span></li>`; }).join('')}</ul>`
        : `<div class="kosong"><img src="/aset/img/logo-96.png" alt=""><h3>Belum Ada Invoice Manual</h3><p>Buat tagihan untuk jasa atau biaya di luar penjualan Kasir.</p><a class="tombol tombol--primer" href="/admin/invoice/baru">Buat Invoice</a></div>`}
    </section>`;
  res.html(halaman({ judul: 'Invoice Manual', kini: '/admin/invoice', sesi, isi }));
}

function formBaru(req, res, sesi, galat = '', nilai = {}, editId = null) {
  const pelanggan = db.prepare('SELECT id, nama FROM pelanggan WHERE aktif = 1 ORDER BY nama').all();
  const ket = arr(nilai.keterangan), jml = arr(nilai.jumlah), hrg = arr(nilai.harga);
  const isi = `
    <div class="adm-judul"><h1>${editId ? 'Edit Invoice Manual' : 'Buat Invoice Manual'}</h1>${editId ? `<a class="tombol tombol--sekunder tombol--kembali" href="/admin/invoice/${editId}">Kembali</a>` : ''}</div>
    ${galat ? `<p class="pemberitahuan pemberitahuan--galat" role="alert">${esc(galat)}</p>` : ''}
    <form method="post" action="/admin/invoice${editId ? '/' + editId + '/edit' : ''}" class="adm-panel formulir" data-konfirmasi="${editId ? 'Simpan perubahan invoice? Piutang dan jurnal disesuaikan.' : 'Terbitkan invoice ini? Nama lawan transaksi tidak dapat diubah setelah terbit.'}">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      <p class="petunjuk">Untuk jasa atau biaya non-stok. Penjualan barang tetap lewat Kasir agar stok dan HPP tercatat.</p>
      <h2 class="sub-judul">1. Tanggal dan Lawan Transaksi</h2>
      <label class="medan"><span>Tanggal</span><input type="date" name="tanggal" value="${esc(nilai.tanggal || hariIni())}" required></label>
      ${editId ? `<p><b>${esc(nilai.pihak)}</b><br><span class="petunjuk">Nama lawan transaksi terkunci setelah invoice terbit.</span></p>` : `<label class="medan"><span>Customer Tetap</span><select name="pelanggan_id"><option value="">Isi Manual di Bawah…</option>${pelanggan.map(c => `<option value="${c.id}"${String(nilai.pelanggan_id) === String(c.id) ? ' selected' : ''}>${esc(c.nama)}</option>`).join('')}</select></label>
      <label class="medan"><span>Nama Lawan Transaksi</span><input name="pihak" maxlength="80" value="${esc(nilai.pihak || '')}" autocomplete="organization"></label>`}
      <fieldset class="medan-grup"><legend>2. Rincian (Baris Kosong Diabaikan)</legend>
        ${Array.from({ length: BARIS_FORM }, (_, i) => `<div class="baris-invoice">
          <label class="medan"><span>Keterangan ${i + 1}</span><input name="keterangan[]" maxlength="120" value="${esc(ket[i] || '')}"></label>
          <label class="medan"><span>Jumlah</span><input name="jumlah[]" inputmode="numeric" maxlength="6" value="${esc(jml[i] || '')}"></label>
          <label class="medan"><span>Harga Satuan</span><input name="harga[]" inputmode="numeric" maxlength="14" value="${esc(hrg[i] || '')}"></label></div>`).join('')}
      </fieldset>
      <details class="rincian-lain"${nilai.alamat || nilai.jatuh_tempo || nilai.catatan ? ' open' : ''}>
        <summary>Rincian Lain (Opsional): Alamat, Jatuh Tempo, Catatan</summary>
        <label class="medan"><span>Alamat (Opsional)</span><input name="alamat" maxlength="160" value="${esc(nilai.alamat || '')}"></label>
        <label class="medan"><span>Jatuh Tempo (Opsional)</span><input type="date" name="jatuh_tempo" value="${esc(nilai.jatuh_tempo || '')}"></label>
        <label class="medan"><span>Catatan (Opsional)</span><input name="catatan" maxlength="200" value="${esc(nilai.catatan || '')}"></label>
      </details>
      ${editId ? `<label class="medan"><span>Alasan Perubahan</span><input name="alasan" required maxlength="200" value="${esc(nilai.alasan || '')}"></label>` : ''}
      <div class="baris-aksi"><a class="tombol tombol--sekunder" href="/admin/invoice${editId ? '/' + editId : ''}">Batal</a><button class="tombol tombol--primer" type="submit">${editId ? 'Simpan Perubahan' : 'Terbitkan Invoice'}</button></div>
    </form>`;
  res.html(halaman({ judul: editId ? 'Edit Invoice Manual' : 'Buat Invoice Manual', kini: '/admin/invoice', sesi, isi }), galat ? 422 : 200);
}

function uraiRincian(k) {
  const tanggal = tanggalSah(k.tanggal);
  if (!tanggal) throw new Error('Tanggal tidak valid.');
  const tempo = k.jatuh_tempo ? tanggalSah(k.jatuh_tempo) : null;
  if (k.jatuh_tempo && (!tempo || tempo < tanggal)) throw new Error('Jatuh tempo tidak boleh sebelum tanggal invoice.');
  const ket = arr(k.keterangan), jml = arr(k.jumlah), hrg = arr(k.harga);
  const rincian = [];
  for (let i = 0; i < BARIS_FORM; i++) {
    const t = String(ket[i] || '').trim().slice(0, 120); const j = angka(jml[i]); const h = angka(hrg[i]);
    if (!t && !j && !h) continue;
    if (!t || j < 1 || h < 1) throw new Error(`Baris ${i + 1}: isi keterangan, jumlah, dan harga satuan.`);
    rincian.push({ t, j, h });
  }
  if (!rincian.length) throw new Error('Isi minimal satu baris rincian.');
  const total = rincian.reduce((s, r) => s + r.j * r.h, 0);
  if (total > 1e12) throw new Error('Total terlalu besar.');
  return { tanggal, tempo, rincian, total };
}

function formEdit(req, res, sesi, id) {
  const v = ambil(id);
  if (!v || v.batal) return res.alih(`/admin/invoice/${id}`);
  formBaru(req, res, sesi, '', { pihak: v.pihak, alamat: v.alamat, tanggal: v.tanggal, jatuh_tempo: v.jatuh_tempo, catatan: v.catatan,
    keterangan: v.baris.map(b => b.keterangan), jumlah: v.baris.map(b => String(b.jumlah)), harga: v.baris.map(b => String(b.harga)) }, id);
}

function simpanEdit(req, res, sesi, id) {
  const k = req.form.kolom;
  const v0 = ambil(id);
  if (!v0) return res.alih('/admin/invoice');
  try {
    const alasan = koreksi.bacaAlasan(k);
    const { tanggal, tempo, rincian, total } = uraiRincian(k);
    transaksi(() => {
      const v = db.prepare('SELECT * FROM invoice_manual WHERE id = ?').get(id);
      if (v.batal) throw new Error('Invoice yang dibatalkan tidak bisa diedit.');
      if (total < v.terbayar) throw new Error(`Total baru tidak boleh lebih kecil dari yang sudah dibayar (${rupiah(v.terbayar)}).`);
      const awalBayar = db.prepare('SELECT MIN(tanggal) t FROM invoice_manual_bayar WHERE invoice_id = ? AND batal = 0').get(id).t;
      if (awalBayar && tanggal > awalBayar) throw new Error('Tanggal invoice tidak boleh setelah tanggal pembayaran pertama.');
      const lama = koreksi.balikSumber({ sumber: 'invoice_manual', sumberId: id, oleh: sesi.pengguna.id, alasan });
      db.prepare('DELETE FROM invoice_manual_baris WHERE invoice_id = ?').run(id);
      const ins = db.prepare('INSERT INTO invoice_manual_baris (invoice_id, keterangan, jumlah, harga) VALUES (?, ?, ?, ?)');
      for (const x of rincian) ins.run(id, x.t, x.j, x.h);
      const jid = catatJurnal({ tanggal, keterangan: `Invoice manual ${v.nomor} ${v.pihak}`, sumber: 'invoice_manual', sumberId: id, oleh: sesi.pengguna.id,
        baris: [{ akun: '1-103', debit: total }, { akun: '4-109', kredit: total }] });
      koreksi.tautkanPengganti(lama, jid);
      db.prepare('UPDATE invoice_manual SET tanggal = ?, jatuh_tempo = ?, alamat = ?, total = ?, catatan = ?, jurnal_id = ? WHERE id = ?')
        .run(tanggal, tempo, String(k.alamat || '').trim().slice(0, 160) || null, total, String(k.catatan || '').trim().slice(0, 200) || null, jid, id);
      log(sesi.pengguna.id, 'invoice_manual.edit', { id, alasan, sebelum: { total: v.total }, sesudah: { total } });
    });
    res.alih(`/admin/invoice/${id}?pesan=${encodeURIComponent('Perubahan tersimpan. Piutang dan jurnal sudah disesuaikan.')}`);
  } catch (e) { formBaru(req, res, sesi, e.message, { ...k, pihak: v0.pihak }, id); }
}

function batalBayar(req, res, sesi, id, bid) {
  try {
    const alasan = koreksi.bacaAlasan(req.form.kolom);
    transaksi(() => {
      const b = db.prepare('SELECT * FROM invoice_manual_bayar WHERE id = ? AND invoice_id = ?').get(bid, id);
      if (!b || b.batal) throw new Error('Pembayaran tidak ditemukan atau sudah dibatalkan.');
      koreksi.balikSumber({ sumber: 'invoice_manual_bayar', sumberId: bid, oleh: sesi.pengguna.id, alasan });
      db.prepare('UPDATE invoice_manual_bayar SET batal = 1 WHERE id = ?').run(bid);
      db.prepare('UPDATE invoice_manual SET terbayar = terbayar - ? WHERE id = ?').run(b.jumlah, id);
      log(sesi.pengguna.id, 'invoice_manual.batal_bayar', { id, bayar: bid, jumlah: b.jumlah, alasan });
    });
    res.alih(`/admin/invoice/${id}?pesan=${encodeURIComponent('Pembayaran dibatalkan dan jurnalnya dibalik.')}`);
  } catch (e) { res.alih(`/admin/invoice/${id}?galat=${encodeURIComponent(e.message)}`); }
}

function simpan(req, res, sesi) {
  const k = req.form.kolom;
  try {
    const tetap = Number(k.pelanggan_id) ? db.prepare('SELECT * FROM pelanggan WHERE id = ? AND aktif = 1').get(Number(k.pelanggan_id)) : null;
    const pihak = tetap ? tetap.nama : String(k.pihak || '').trim().slice(0, 80);
    const alamat = (tetap ? tetap.alamat : String(k.alamat || '').trim().slice(0, 160)) || null;
    if (pihak.length < 3) throw new Error('Pilih Customer tetap atau isi nama lawan transaksi (minimal 3 huruf).');
    const tanggal = tanggalSah(k.tanggal);
    if (!tanggal) throw new Error('Tanggal tidak valid.');
    const tempo = k.jatuh_tempo ? tanggalSah(k.jatuh_tempo) : null;
    if (k.jatuh_tempo && (!tempo || tempo < tanggal)) throw new Error('Jatuh tempo tidak boleh sebelum tanggal invoice.');
    const ket = arr(k.keterangan), jml = arr(k.jumlah), hrg = arr(k.harga);
    const rincian = [];
    for (let i = 0; i < BARIS_FORM; i++) {
      const t = String(ket[i] || '').trim().slice(0, 120); const j = angka(jml[i]); const h = angka(hrg[i]);
      if (!t && !j && !h) continue;
      if (!t || j < 1 || h < 1) throw new Error(`Baris ${i + 1}: isi keterangan, jumlah, dan harga satuan.`);
      rincian.push({ t, j, h });
    }
    if (!rincian.length) throw new Error('Isi minimal satu baris rincian.');
    const total = rincian.reduce((s, r) => s + r.j * r.h, 0);
    if (total > 1e12) throw new Error('Total terlalu besar.');
    let id;
    transaksi(() => {
      const nomor = nomorBaru(tanggal);
      id = Number(db.prepare('INSERT INTO invoice_manual (nomor, tanggal, jatuh_tempo, pihak, alamat, total, catatan, dibuat_oleh) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(nomor, tanggal, tempo, pihak, alamat, total, String(k.catatan || '').trim().slice(0, 200) || null, sesi.pengguna.id).lastInsertRowid);
      const ins = db.prepare('INSERT INTO invoice_manual_baris (invoice_id, keterangan, jumlah, harga) VALUES (?, ?, ?, ?)');
      for (const r of rincian) ins.run(id, r.t, r.j, r.h);
      const jid = catatJurnal({ tanggal, keterangan: `Invoice manual ${nomor} ${pihak}`, sumber: 'invoice_manual', sumberId: id, oleh: sesi.pengguna.id,
        baris: [{ akun: '1-103', debit: total }, { akun: '4-109', kredit: total }] });
      db.prepare('UPDATE invoice_manual SET jurnal_id = ? WHERE id = ?').run(jid, id);
      log(sesi.pengguna.id, 'invoice_manual.terbit', { id, total });
    });
    res.alih(`/admin/invoice/${id}?pesan=${encodeURIComponent('Invoice diterbitkan dan piutang dicatat.')}`);
  } catch (e) { formBaru(req, res, sesi, e.message, k); }
}

function rincian(req, res, sesi, id) {
  const v = ambil(id);
  if (!v) return res.alih('/admin/invoice');
  const [kls, t] = status(v);
  const bayar = db.prepare('SELECT * FROM invoice_manual_bayar WHERE invoice_id = ? ORDER BY id').all(id);
  const pesan = req.query.get('pesan'), galat = req.query.get('galat');
  const sisa = v.total - v.terbayar;
  const isi = `
    <div class="adm-judul"><h1>${esc(v.nomor)}</h1><div class="baris-aksi">
      <a class="tombol tombol--sekunder tombol--kembali" href="/admin/invoice">Kembali</a>
      ${v.batal ? '' : `<a class="tombol tombol--sekunder" href="/admin/invoice/${v.id}/edit">Edit Invoice</a>`}
      <a class="tombol tombol--primer" href="/admin/invoice/${v.id}/cetak">Cetak / PDF</a></div></div>
    ${pesan ? `<p class="pemberitahuan" role="status">${esc(pesan)}</p>` : ''}${galat ? `<p class="pemberitahuan pemberitahuan--galat" role="alert">${esc(galat)}</p>` : ''}
    <section class="adm-panel"><p><b>${esc(v.pihak)}</b> <span class="tanda tanda--${kls}">${t}</span></p>
      <p class="petunjuk">${tgl(v.tanggal)}${v.jatuh_tempo ? ' · Jatuh tempo ' + tgl(v.jatuh_tempo) : ''}</p>
      <ul class="daftar-produk">${v.baris.map(b => `<li class="produk produk--tanpa-foto"><span class="produk__teks"><b>${esc(b.keterangan)}</b><small>${b.jumlah} × ${rupiah(b.harga)}</small></span><span class="produk__angka"><strong>${rupiah(b.jumlah * b.harga)}</strong></span></li>`).join('')}</ul>
      <p><b>Total ${rupiah(v.total)}</b> · Terbayar ${rupiah(v.terbayar)}</p>
      ${bayar.length ? `<ul class="daftar-produk">${bayar.map((b, i) => `<li class="produk produk--tanpa-foto"><span class="produk__teks"><b>Pembayaran ${i + 1}${b.batal ? ' (Dibatalkan)' : ''}</b><small>${tgl(b.tanggal)} · ${esc(b.cara)}</small></span><span class="produk__angka"><strong>${rupiah(b.jumlah)}</strong>${b.batal ? '' : `<a class="tautan-kecil" href="/admin/invoice/${v.id}/kuitansi/${b.id}">Kuitansi</a>`}</span>
        ${b.batal ? '' : `<details class="batal-bayar"><summary>Batalkan Pembayaran</summary><form method="post" action="/admin/invoice/${v.id}/bayar/${b.id}/batal" data-konfirmasi="Batalkan pembayaran ${rupiah(b.jumlah)}? Sisa tagihan kembali bertambah.">
          <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}"><label class="medan"><span>Alasan</span><input name="alasan" required maxlength="200"></label>
          <button class="tombol tombol--sekunder">Batalkan Pembayaran</button></form></details>`}</li>`).join('')}</ul>` : ''}</section>
    ${(() => { const rw = koreksi.riwayat(['invoice_manual.edit', 'invoice_manual.batal_bayar'], v.id); return rw.length ? `<section class="adm-panel"><h2 class="sub-judul">Riwayat Perubahan</h2><ul class="daftar-batch">${rw.map(x => `<li><span>${esc(tgl(x.waktu))} · ${esc(x.nama || 'Admin')}</span><span>${esc(x.rincian.alasan || '')}</span><strong>${x.rincian.bayar ? 'Pembayaran dibatalkan' : `${rupiah(x.rincian.sebelum?.total)} menjadi ${rupiah(x.rincian.sesudah?.total)}`}</strong></li>`).join('')}</ul></section>` : ''; })()}
    ${!v.batal && sisa > 0 ? `<form method="post" action="/admin/invoice/${v.id}/bayar" class="adm-panel formulir" data-konfirmasi="Catat pembayaran invoice ini sebesar {jumlah}?">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}"><h2>Catat Pembayaran</h2>
      <div class="baris-2"><label class="medan"><span>Tanggal</span><input type="date" name="tanggal" value="${hariIni()}" required></label>
      <label class="medan"><span>Jumlah</span><input name="jumlah" inputmode="numeric" value="${sisa}" required></label></div>
      <label class="medan"><span>Cara Bayar</span><select name="cara"><option value="tunai">Tunai</option><option value="transfer">Transfer</option><option value="qris">QRIS</option></select></label>
      <button class="tombol tombol--primer" type="submit">Simpan Pembayaran</button></form>` : ''}
    ${!v.batal && v.terbayar === 0 ? `<form method="post" action="/admin/invoice/${v.id}/batal" class="adm-panel formulir" data-konfirmasi="Batalkan invoice ini? Piutang akan dibalik dengan jurnal koreksi.">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}"><label class="medan"><span>Alasan Pembatalan</span><input name="alasan" maxlength="160" required></label>
      <button class="tombol tombol--sekunder" type="submit">Batalkan Invoice</button></form>` : ''}`;
  res.html(halaman({ judul: v.nomor, kini: '/admin/invoice', sesi, isi }));
}

function bayar(req, res, sesi, id) {
  const k = req.form.kolom;
  try {
    transaksi(() => {
      const v = db.prepare('SELECT * FROM invoice_manual WHERE id = ?').get(id);
      if (!v || v.batal) throw new Error('Invoice tidak ditemukan atau sudah dibatalkan.');
      const jumlah = angka(k.jumlah), tanggal = tanggalSah(k.tanggal), akun = AKUN_BAYAR[k.cara];
      if (!tanggal || !akun) throw new Error('Tanggal atau cara bayar tidak valid.');
      if (tanggal < v.tanggal) throw new Error('Tanggal bayar tidak boleh sebelum tanggal invoice.');
      if (jumlah < 1 || jumlah > v.total - v.terbayar) throw new Error('Jumlah bayar harus antara Rp1 dan sisa tagihan.');
      const bid = Number(db.prepare('INSERT INTO invoice_manual_bayar (invoice_id, tanggal, jumlah, cara) VALUES (?, ?, ?, ?)').run(id, tanggal, jumlah, k.cara).lastInsertRowid);
      catatJurnal({ tanggal, keterangan: `Pelunasan invoice ${v.nomor}`, sumber: 'invoice_manual_bayar', sumberId: bid, oleh: sesi.pengguna.id,
        baris: [{ akun, debit: jumlah }, { akun: '1-103', kredit: jumlah }] });
      db.prepare('UPDATE invoice_manual SET terbayar = terbayar + ? WHERE id = ?').run(jumlah, id);
      log(sesi.pengguna.id, 'invoice_manual.bayar', { id, jumlah });
    });
    res.alih(`/admin/invoice/${id}?pesan=${encodeURIComponent('Pembayaran dicatat.')}`);
  } catch (e) { res.alih(`/admin/invoice/${id}?galat=${encodeURIComponent(e.message)}`); }
}

function batal(req, res, sesi, id) {
  const alasan = String(req.form.kolom.alasan || '').trim().slice(0, 160);
  try {
    if (!alasan) throw new Error('Alasan pembatalan wajib diisi.');
    transaksi(() => {
      const v = db.prepare('SELECT * FROM invoice_manual WHERE id = ?').get(id);
      if (!v || v.batal) throw new Error('Invoice tidak ditemukan atau sudah dibatalkan.');
      if (v.terbayar > 0) throw new Error('Invoice yang sudah dibayar tidak dapat dibatalkan.');
      catatJurnal({ tanggal: hariIni(), keterangan: `Pembatalan invoice ${v.nomor}`, sumber: 'batal_invoice_manual', sumberId: id, oleh: sesi.pengguna.id,
        baris: [{ akun: '4-109', debit: v.total }, { akun: '1-103', kredit: v.total }] });
      db.prepare('UPDATE invoice_manual SET batal = 1, alasan_batal = ? WHERE id = ?').run(alasan, id);
      log(sesi.pengguna.id, 'invoice_manual.batal', { id, alasan });
    });
    res.alih(`/admin/invoice/${id}?pesan=${encodeURIComponent('Invoice dibatalkan.')}`);
  } catch (e) { res.alih(`/admin/invoice/${id}?galat=${encodeURIComponent(e.message)}`); }
}

function cetak(req, res, sesi, id) {
  const v = ambil(id);
  if (!v) return res.alih('/admin/invoice');
  const P = profil();
  const lunas = v.terbayar >= v.total;
  const tubuh = `<header class="dok__kop"><img src="/aset/img/logo-512.png" alt="" width="56" height="56"><div><b>${esc(P.nama)}</b>${P.alamat ? `<span>${esc(P.alamat)}</span>` : ''}${P.telepon ? `<span>Telp. ${esc(P.telepon)}</span>` : ''}${P.apoteker ? `<span>Apoteker: ${esc(P.apoteker)}</span>` : ''}${P.sipa ? `<span>SIPA ${esc(P.sipa)}</span>` : ''}</div></header>
    <h1>INVOICE</h1>
    <dl class="dok__meta"><dt>Nomor</dt><dd>${esc(v.nomor)}</dd><dt>Tanggal</dt><dd>${tgl(v.tanggal)}</dd>${v.jatuh_tempo ? `<dt>Jatuh Tempo</dt><dd>${tgl(v.jatuh_tempo)}</dd>` : ''}
      <dt>Kepada</dt><dd>${esc(v.pihak)}${v.alamat ? `<br><small>${esc(v.alamat)}</small>` : ''}</dd><dt>Status</dt><dd>${lunas ? 'Lunas' : 'Belum lunas'}</dd></dl>
    <table class="dok__tabel"><thead><tr><th>Keterangan</th><th class="kanan">Jml</th><th class="kanan">Harga</th><th class="kanan">Jumlah</th></tr></thead><tbody>
      ${v.baris.map(b => `<tr><td>${esc(b.keterangan)}</td><td class="kanan">${b.jumlah}</td><td class="kanan">${rupiah(b.harga)}</td><td class="kanan">${rupiah(b.jumlah * b.harga)}</td></tr>`).join('')}
    </tbody><tfoot><tr class="dok__total"><td colspan="3" class="dok__label">Total</td><td class="kanan">${rupiah(v.total)}</td></tr>
      ${v.terbayar && !lunas ? `<tr><td colspan="3" class="dok__label">Terbayar</td><td class="kanan">${rupiah(v.terbayar)}</td></tr><tr><td colspan="3" class="dok__label">Sisa</td><td class="kanan">${rupiah(v.total - v.terbayar)}</td></tr>` : ''}</tfoot></table>
    <p class="dok__kecil">Terbilang: ${esc(terbilang(v.total))}</p>${v.catatan ? `<p class="dok__kecil">${esc(v.catatan)}</p>` : ''}
    <div class="dok__ttd"><span>Jakarta, ${tgl(v.tanggal)}</span><span>Hormat kami,</span>
      <span class="dok__ttd-ruang">${P.ttd ? `<img src="/foto/${esc(P.ttd)}" alt="Tanda tangan ${esc(P.apoteker)}">` : ''}</span>
      <span class="dok__ttd-nama">${esc(P.apoteker || P.nama)}</span><span class="dok__ttd-jabatan">${P.apoteker ? 'Apoteker Penanggung Jawab' : ''}</span></div>
    <p class="dok__kecil">Penjual bukan Pengusaha Kena Pajak sehingga tidak memungut PPN.</p>`;
  res.html(halamanPolos({ judul: `Invoice ${v.nomor}`, isi: `
    <div class="dok-bilah"><a class="tombol tombol--sekunder tombol--kembali" href="/admin/invoice/${v.id}">Kembali</a><button class="tombol tombol--primer" type="button" id="cetak">Cetak / Simpan PDF</button></div>
    <article class="dok dok--invoice${v.batal ? ' dok--batal' : ''}">${v.batal ? '<p class="dok__cap">DIBATALKAN</p>' : ''}${tubuh}</article>
    <script src="/aset/js/cetak.js"></script>`, kepala: '<link rel="stylesheet" href="/aset/css/dokumen.css">' }));
}

function kuitansi(req, res, sesi, id, bid) {
  const v = ambil(id);
  const bayar = v && db.prepare('SELECT * FROM invoice_manual_bayar WHERE id = ? AND invoice_id = ?').get(bid, id);
  if (!bayar || bayar.batal) return res.alih(`/admin/invoice/${id}`);
  const ke = db.prepare('SELECT COUNT(*) n FROM invoice_manual_bayar WHERE invoice_id = ? AND id <= ?').get(id, bid).n;
  const sampai = db.prepare('SELECT COALESCE(SUM(jumlah),0) n FROM invoice_manual_bayar WHERE invoice_id = ? AND id <= ?').get(id, bid).n;
  const P = profil();
  const tubuh = `<header class="dok__kop"><img src="/aset/img/logo-512.png" alt="" width="56" height="56"><div><b>${esc(P.nama)}</b>${P.alamat ? `<span>${esc(P.alamat)}</span>` : ''}${P.telepon ? `<span>Telp. ${esc(P.telepon)}</span>` : ''}</div></header>
    <h1>KUITANSI</h1><p class="dok__nomor">No. ${esc(v.nomor)}/K${ke}</p>
    <dl class="dok__kuitansi"><dt>Telah Terima dari</dt><dd>${esc(v.pihak)}${v.alamat ? `<br><small>${esc(v.alamat)}</small>` : ''}</dd>
      <dt>Uang Sejumlah</dt><dd>${esc(terbilang(bayar.jumlah))}</dd>
      <dt>Untuk Pembayaran</dt><dd>${sampai >= v.total ? 'Pelunasan' : `Cicilan ke-${ke}`} Invoice ${esc(v.nomor)} tanggal ${tgl(v.tanggal)}</dd>
      <dt>Cara Bayar</dt><dd>${esc({ tunai: 'Tunai', transfer: 'Transfer', qris: 'QRIS' }[bayar.cara])}</dd>
      <dt>Sisa Tagihan</dt><dd>${rupiah(Math.max(0, v.total - sampai))}</dd></dl>
    <p class="dok__nominal">${rupiah(bayar.jumlah)}</p>
    <div class="dok__ttd"><span>Jakarta, ${tgl(bayar.tanggal)}</span><span>Penerima,</span>
      <span class="dok__ttd-ruang">${P.ttd ? `<img src="/foto/${esc(P.ttd)}" alt="Tanda tangan ${esc(P.apoteker)}">` : ''}</span>
      <span class="dok__ttd-nama">${esc(P.apoteker || P.nama)}</span></div>
    <p class="dok__kecil">Penjual bukan Pengusaha Kena Pajak sehingga tidak memungut PPN.</p>`;
  res.html(halamanPolos({ judul: `Kuitansi ${v.nomor}`, isi: `
    <div class="dok-bilah"><a class="tombol tombol--sekunder tombol--kembali" href="/admin/invoice/${v.id}">Kembali</a><button class="tombol tombol--primer" type="button" id="cetak">Cetak / Simpan PDF</button></div>
    <article class="dok dok--kuitansi">${tubuh}</article><script src="/aset/js/cetak.js"></script>`, kepala: '<link rel="stylesheet" href="/aset/css/dokumen.css">' }));
}

module.exports = { kuitansi, daftar, formBaru, simpan, rincian, bayar, batal, cetak, formEdit, simpanEdit, batalBayar };
