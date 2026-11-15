'use strict';
// Retur barang milik apotek ke Supplier berdasarkan faktur pembelian.
// Jurnal: Utang usaha 2-101 (potong utang) atau Kas/Bank (pengembalian dana) vs Persediaan 1-104, dinilai harga pokok batch.
const { randomUUID } = require('node:crypto');
const { db, transaksi, catatJurnal, log, awalanUji } = require('../db');
const { halaman, halamanPolos } = require('../views/tata-letak');
const { esc, rupiah, tgl } = require('../views/util');
const { hariIni } = require('./produk');
const { profil } = require('./pengaturan');

const PENYELESAIAN = { potong_utang: 'Potong Utang Faktur', tunai: 'Pengembalian Tunai', transfer: 'Pengembalian Transfer' };
const AKUN = { potong_utang: '2-101', tunai: '1-101', transfer: '1-102' };
const arr = (v) => [].concat(v ?? []);

const faktur = (id) => db.prepare('SELECT b.*, s.nama pemasok FROM pembelian b JOIN pemasok s ON s.id = b.pemasok_id WHERE b.id = ?').get(id);
const batchFaktur = (id) => db.prepare(`SELECT pb.batch_id, p.id produk_id, p.nama, p.satuan, bt.no_batch, bt.kedaluwarsa, bt.jumlah stok, bt.harga_beli
  FROM pembelian_baris pb JOIN produk p ON p.id = pb.produk_id JOIN batch bt ON bt.id = pb.batch_id WHERE pb.pembelian_id = ? AND bt.jumlah > 0 ORDER BY p.nama`).all(id);

function form(req, res, sesi, id, galat = '') {
  const b = faktur(id); if (!b) return res.alih('/admin/pembelian');
  const daftar = batchFaktur(id); const sisa = b.total - b.terbayar;
  const isi = `<div class="adm-judul"><h1>Retur ke Supplier <span>${esc(b.no_faktur)}</span></h1></div>
    ${galat ? `<p class="pemberitahuan pemberitahuan--galat" role="alert">${esc(galat)}</p>` : ''}
    <form method="post" action="/admin/pembelian/${id}/retur" class="adm-panel formulir" data-konfirmasi="Simpan retur? Stok berkurang dan jurnal retur dicatat.">
      <input type="hidden" name="kunci_permintaan" value="${randomUUID()}">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      <p class="petunjuk">${esc(b.pemasok)} · Sisa utang faktur ${rupiah(sisa)}. Nilai retur dihitung dari harga pokok batch.</p>
      <div class="baris-2"><label class="medan"><span>Tanggal</span><input type="date" name="tanggal" value="${hariIni()}" required></label>
      <label class="medan"><span>Penyelesaian</span><select name="penyelesaian">${Object.entries(PENYELESAIAN).map(([k, v]) => `<option value="${k}"${k === 'potong_utang' && sisa <= 0 ? ' disabled' : ''}>${v}</option>`).join('')}</select></label></div>
      <label class="medan"><span>Alasan Retur</span><input name="alasan" maxlength="160" required placeholder="Contoh: kemasan rusak, ED terlalu dekat."></label>
      ${daftar.length ? `<ul class="daftar-opname">${daftar.map(x => `<li><span><b>${esc(x.nama)}</b><small>Batch ${esc(x.no_batch || '-')} · ED ${tgl(x.kedaluwarsa)} · Stok ${x.stok} ${esc(x.satuan)} · ${rupiah(x.harga_beli)}/${esc(x.satuan)}</small></span>
        <input type="hidden" name="batch_id[]" value="${x.batch_id}"><label class="medan"><span>Retur</span><input name="jumlah[]" inputmode="numeric" maxlength="6" aria-label="Jumlah retur ${esc(x.nama)}"></label></li>`).join('')}</ul>
        <div class="baris-aksi"><a class="tombol tombol--sekunder" href="/admin/pembelian/${id}">Batal</a><button class="tombol tombol--primer" type="submit">Simpan Retur</button></div>`
        : '<div class="kosong"><h3>Tidak Ada Stok dari Faktur Ini</h3><p>Semua barang dari faktur ini sudah terjual atau diretur.</p></div>'}
    </form>`;
  res.html(halaman({ judul: 'Retur ke Supplier', kini: '/admin/pembelian', sesi, isi }), galat ? 422 : 200);
}

function simpan(req, res, sesi, id) {
  const k = req.form.kolom;
  try {
    const kunci = String(k.kunci_permintaan || '');
    if (!/^[0-9a-f-]{36}$/.test(kunci)) throw new Error('Muat ulang formulir retur.');
    const asal = db.prepare('SELECT id FROM retur_pemasok WHERE pembelian_id = ? AND kunci_permintaan = ?');
    const tercatat = asal.get(id, kunci);
    if (tercatat) return res.alih(`/admin/retur/${tercatat.id}/cetak`);
    const b = faktur(id); if (!b) throw new Error('Faktur tidak ditemukan.');
    const tanggal = /^\d{4}-\d{2}-\d{2}$/.test(k.tanggal || '') && k.tanggal <= hariIni() && k.tanggal >= b.tanggal ? k.tanggal : null;
    if (!tanggal) throw new Error('Tanggal retur tidak valid.');
    if (!Object.hasOwn(PENYELESAIAN, k.penyelesaian)) throw new Error('Pilih cara penyelesaian.');
    const alasan = String(k.alasan || '').trim().slice(0, 160);
    if (alasan.length < 3) throw new Error('Isi alasan retur.');
    const sah = new Map(batchFaktur(id).map(x => [x.batch_id, x]));
    const isian = new Map();
    arr(k.batch_id).forEach((bid, i) => {
      const v = String(arr(k.jumlah)[i] ?? '').trim(); if (!v) return;
      if (!/^\d{1,6}$/.test(v) || Number(v) < 1) throw new Error('Jumlah retur harus bilangan bulat positif.');
      const x = sah.get(Number(bid)); if (!x) throw new Error('Batch bukan bagian dari faktur ini.');
      if (Number(v) > x.stok) throw new Error(`Jumlah retur ${x.nama} melebihi stok batch (${x.stok}).`);
      if (isian.has(x.batch_id)) throw new Error('Batch yang sama hanya boleh diisi sekali.');
      isian.set(x.batch_id, { ...x, n: Number(v) });
    });
    if (!isian.size) throw new Error('Isi jumlah retur minimal satu batch.');
    const total = [...isian.values()].reduce((s, x) => s + x.n * x.harga_beli, 0);
    let rid;
    transaksi(() => {
      const sudahAda = asal.get(id, kunci);
      if (sudahAda) { rid = sudahAda.id; return; }
      const f = db.prepare('SELECT total, terbayar FROM pembelian WHERE id = ?').get(id);
      if (k.penyelesaian === 'potong_utang' && total > f.total - f.terbayar) throw new Error('Nilai retur melebihi sisa utang faktur. Pilih pengembalian dana.');
      const awal = awalanUji(`RTR/${tanggal.slice(0, 4)}${tanggal.slice(5, 7)}/`);
      const nomor = awal + String(db.prepare('SELECT COUNT(*) n FROM retur_pemasok WHERE nomor LIKE ?').get(awal + '%').n + 1).padStart(3, '0');
      rid = Number(db.prepare('INSERT INTO retur_pemasok (nomor, tanggal, pembelian_id, penyelesaian, alasan, total, dibuat_oleh, kunci_permintaan) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(nomor, tanggal, id, k.penyelesaian, alasan, total, sesi.pengguna.id, kunci).lastInsertRowid);
      for (const x of isian.values()) {
        if (!db.prepare('UPDATE batch SET jumlah = jumlah - ? WHERE id = ? AND jumlah >= ?').run(x.n, x.batch_id, x.n).changes) throw new Error('Stok berubah, muat ulang halaman.');
        db.prepare('INSERT INTO retur_pemasok_baris (retur_id, produk_id, batch_id, jumlah, harga) VALUES (?, ?, ?, ?, ?)').run(rid, x.produk_id, x.batch_id, x.n, x.harga_beli);
      }
      if (k.penyelesaian === 'potong_utang') db.prepare('UPDATE pembelian SET terbayar = terbayar + ? WHERE id = ?').run(total, id);
      const jid = catatJurnal({ tanggal, keterangan: `Retur ke ${b.pemasok} ${nomor}`, sumber: 'retur_pemasok', sumberId: rid, oleh: sesi.pengguna.id,
        baris: [{ akun: AKUN[k.penyelesaian], debit: total }, { akun: '1-104', kredit: total }] });
      db.prepare('UPDATE retur_pemasok SET jurnal_id = ? WHERE id = ?').run(jid, rid);
      log(sesi.pengguna.id, 'retur_pemasok.simpan', { id: rid, total });
    });
    res.alih(`/admin/retur/${rid}/cetak`);
  } catch (e) { form(req, res, sesi, id, e.message); }
}

function cetak(req, res, sesi, id) {
  const r = db.prepare('SELECT r.*, b.no_faktur, b.tanggal tgl_faktur, s.nama pemasok, s.alamat FROM retur_pemasok r JOIN pembelian b ON b.id = r.pembelian_id JOIN pemasok s ON s.id = b.pemasok_id WHERE r.id = ?').get(id);
  if (!r) return res.alih('/admin/pembelian');
  const baris = db.prepare('SELECT x.*, p.nama, p.satuan, b.no_batch, b.kedaluwarsa FROM retur_pemasok_baris x JOIN produk p ON p.id = x.produk_id JOIN batch b ON b.id = x.batch_id WHERE x.retur_id = ?').all(id);
  const P = profil();
  res.html(halamanPolos({ judul: `Nota Retur ${r.nomor}`, kepala: '<link rel="stylesheet" href="/aset/css/dokumen.css">', isi: `
    <div class="dok-bilah"><a class="tombol tombol--sekunder tombol--kembali" href="/admin/pembelian/${r.pembelian_id}">Kembali</a><button class="tombol tombol--primer" type="button" id="cetak">Cetak / Simpan PDF</button></div>
    <article class="dok dok--lebar">
      <header class="dok__kop"><img src="/aset/img/logo-512.png" alt="" width="56" height="56"><div><b>${esc(P.nama)}</b>${P.alamat ? `<span>${esc(P.alamat)}</span>` : ''}${P.telepon ? `<span>Telp. ${esc(P.telepon)}</span>` : ''}</div></header>
      <h1>NOTA RETUR PEMBELIAN</h1><p class="dok__nomor">No. ${esc(r.nomor)}</p>
      <dl class="dok__meta"><dt>Tanggal</dt><dd>${tgl(r.tanggal)}</dd><dt>Kepada</dt><dd>${esc(r.pemasok)}${r.alamat ? `<br><small>${esc(r.alamat)}</small>` : ''}</dd>
        <dt>Faktur Asal</dt><dd>${esc(r.no_faktur)} tanggal ${tgl(r.tgl_faktur)}</dd><dt>Alasan</dt><dd>${esc(r.alasan)}</dd><dt>Penyelesaian</dt><dd>${PENYELESAIAN[r.penyelesaian]}</dd></dl>
      <table class="dok__tabel"><thead><tr><th>Nama Barang</th><th>Batch</th><th>ED</th><th class="kanan">Jumlah</th><th class="kanan">Harga</th><th class="kanan">Nilai</th></tr></thead><tbody>
      ${baris.map(x => `<tr><td>${esc(x.nama)}</td><td>${esc(x.no_batch || '-')}</td><td>${tgl(x.kedaluwarsa)}</td><td class="kanan">${x.jumlah} ${esc(x.satuan)}</td><td class="kanan">${rupiah(x.harga)}</td><td class="kanan">${rupiah(x.jumlah * x.harga)}</td></tr>`).join('')}</tbody>
      <tfoot><tr class="dok__total"><td colspan="5" class="dok__label">Total Retur</td><td class="kanan">${rupiah(r.total)}</td></tr></tfoot></table>
      <div class="dok__ttd-dua"><div class="dok__ttd"><span>Diterima Supplier</span><span class="dok__ttd-ruang"></span><span class="dok__ttd-nama">(..............................)</span></div>
      <div class="dok__ttd"><span>Apoteker Penanggung Jawab</span><span class="dok__ttd-ruang">${P.ttd ? `<img src="/foto/${esc(P.ttd)}" alt="Tanda tangan ${esc(P.apoteker)}">` : ''}</span><span class="dok__ttd-nama">${esc(P.apoteker || P.nama)}</span></div></div>
    </article><script src="/aset/js/cetak.js"></script>` }));
}

module.exports = { form, simpan, cetak };
