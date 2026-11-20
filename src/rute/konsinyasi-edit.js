'use strict';
// Edit Konsinyasi (Tahap 2): setoran ke Agent (dengan jurnal) dan penerimaan barang titipan (stok titipan, tanpa jurnal).
const { db, transaksi, catatJurnal, log } = require('../db');
const { halaman } = require('../views/tata-letak');
const { esc, rupiah, tgl } = require('../views/util');
const { hariIni } = require('./produk');
const koreksi = require('../koreksi');

const angka = (v) => { const n = Number(String(v ?? '').replace(/[^\d]/g, '')); return Number.isFinite(n) ? Math.trunc(n) : 0; };
const tanggalSah = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') && !isNaN(new Date(v)) ? v : null);
const AKUN = { tunai: '1-101', transfer: '1-102' };
const galatHtml = (g) => g ? `<p class="pemberitahuan pemberitahuan--galat" role="alert">${esc(g)}</p>` : '';

function riwayatHtml(aksi, id) {
  const data = koreksi.riwayat(aksi, id);
  if (!data.length) return '';
  return `<section class="adm-panel"><h2 class="sub-judul">Riwayat Perubahan</h2><ul class="daftar-batch">${data.map(r =>
    `<li><span>${esc(tgl(r.waktu))} · ${esc(r.nama || 'Admin')}</span><span>${esc(r.rincian.alasan || '')}</span><strong>${r.rincian.batal ? 'Dibatalkan' : 'Diubah'}</strong></li>`).join('')}</ul></section>`;
}

// ---------- Setoran ----------
function formSetoran(req, res, sesi, id, k = null, galat = '') {
  const s = db.prepare('SELECT s.*, a.nama agen FROM titipan_setoran s JOIN agen a ON a.id = s.agen_id WHERE s.id = ?').get(id);
  if (!s) return res.alih('/admin/konsinyasi');
  const { ringkasAgen } = require('./konsinyasi');
  const batas = ringkasAgen(s.agen_id).sisa + (s.batal ? 0 : s.jumlah);
  const v = k || { jumlah: String(s.jumlah), tanggal: s.tanggal, cara: s.cara };
  const isi = `
    <div class="adm-judul"><h1>Setoran <span>${esc(s.nomor)}</span></h1><a class="tombol tombol--sekunder tombol--kembali" href="/admin/konsinyasi/agen/${s.agen_id}">Kembali</a></div>
    ${galatHtml(galat)}
    ${s.batal ? '<p class="pemberitahuan" role="status">Setoran ini sudah dibatalkan dan jurnalnya sudah dibalik.</p>' : `
    <form class="adm-panel formulir" method="post" action="/admin/konsinyasi/setoran/${id}/edit" data-konfirmasi="Simpan perubahan setoran ${esc(s.nomor)}? Jurnal lama dibalik dan jurnal baru dicatat.">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      <h2 class="sub-judul">Edit Setoran ke ${esc(s.agen)}</h2>
      <div class="formulir__grid">
        <label class="medan"><span>Jumlah (Rp, Maks. ${rupiah(batas)})</span><input name="jumlah" inputmode="numeric" required value="${esc(v.jumlah)}"></label>
        <label class="medan"><span>Tanggal</span><input type="date" name="tanggal" required max="${hariIni()}" value="${esc(v.tanggal)}"></label>
        <label class="medan"><span>Dari</span><select name="cara" data-tanpa-cari><option value="tunai"${v.cara === 'tunai' ? ' selected' : ''}>Kas (Tunai)</option><option value="transfer"${v.cara === 'transfer' ? ' selected' : ''}>Bank (Transfer)</option></select></label>
        <label class="medan medan--lebar"><span>Alasan Perubahan</span><input name="alasan" required maxlength="200" value="${esc(k?.alasan || '')}"></label>
      </div>
      <div class="formulir__aksi"><a class="tombol tombol--sekunder" href="/admin/konsinyasi/setoran/${id}/dokumen">Bukti Setor</a><button class="tombol tombol--primer">Simpan Perubahan</button></div>
    </form>
    <form class="adm-panel formulir" method="post" action="/admin/konsinyasi/setoran/${id}/batal" data-konfirmasi="Batalkan setoran ${esc(s.nomor)} sebesar ${rupiah(s.jumlah)}? Kewajiban ke Agent kembali bertambah.">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      <h2 class="sub-judul">Batalkan Setoran</h2>
      <label class="medan"><span>Alasan Pembatalan</span><input name="alasan" required maxlength="200"></label>
      <div class="formulir__aksi"><button class="tombol tombol--sekunder">Batalkan Setoran</button></div>
    </form>`}
    ${riwayatHtml(['konsinyasi.setor_edit', 'konsinyasi.setor_batal'], id)}`;
  res.html(halaman({ judul: `Setoran ${s.nomor}`, kini: '/admin/konsinyasi', sesi, isi }), galat ? 422 : 200);
}

function simpanSetoran(req, res, sesi, id) {
  const k = req.form.kolom;
  try {
    const alasan = koreksi.bacaAlasan(k);
    const jumlah = angka(k.jumlah), tanggal = tanggalSah(k.tanggal), cara = k.cara === 'transfer' ? 'transfer' : 'tunai';
    if (!tanggal || tanggal > hariIni()) throw new Error('Tanggal setoran tidak valid.');
    transaksi(() => {
      const s = db.prepare('SELECT s.*, a.nama agen FROM titipan_setoran s JOIN agen a ON a.id = s.agen_id WHERE s.id = ?').get(id);
      if (!s || s.batal) throw new Error('Setoran tidak ditemukan atau sudah dibatalkan.');
      const batas = require('./konsinyasi').ringkasAgen(s.agen_id).sisa + s.jumlah;
      if (jumlah <= 0 || jumlah > batas) throw new Error(`Jumlah setoran harus antara Rp1 dan ${rupiah(batas)}.`);
      const lama = koreksi.balikSumber({ sumber: 'setor_konsinyasi', sumberId: id, oleh: sesi.pengguna.id, alasan });
      db.prepare('UPDATE titipan_setoran SET jumlah = ?, tanggal = ?, cara = ? WHERE id = ?').run(jumlah, tanggal, cara, id);
      const baru = catatJurnal({ tanggal, keterangan: `Setoran konsinyasi ${s.agen} ${s.nomor}`, sumber: 'setor_konsinyasi', sumberId: id, oleh: sesi.pengguna.id,
        baris: [{ akun: '2-102', debit: jumlah }, { akun: AKUN[cara], kredit: jumlah }] });
      koreksi.tautkanPengganti(lama, baru);
      log(sesi.pengguna.id, 'konsinyasi.setor_edit', { id, alasan, sebelum: { jumlah: s.jumlah, tanggal: s.tanggal, cara: s.cara }, sesudah: { jumlah, tanggal, cara } });
    });
    res.alih(`/admin/konsinyasi/setoran/${id}/edit?pesan=1`);
  } catch (e) { formSetoran(req, res, sesi, id, k, e.message); }
}

function batalSetoran(req, res, sesi, id) {
  try {
    const alasan = koreksi.bacaAlasan(req.form.kolom);
    transaksi(() => {
      const s = db.prepare('SELECT * FROM titipan_setoran WHERE id = ?').get(id);
      if (!s || s.batal) throw new Error('Setoran tidak ditemukan atau sudah dibatalkan.');
      koreksi.balikSumber({ sumber: 'setor_konsinyasi', sumberId: id, oleh: sesi.pengguna.id, alasan });
      db.prepare('UPDATE titipan_setoran SET batal = 1 WHERE id = ?').run(id);
      log(sesi.pengguna.id, 'konsinyasi.setor_batal', { id, alasan, batal: true, jumlah: s.jumlah });
    });
    res.alih(`/admin/konsinyasi/setoran/${id}/edit`);
  } catch (e) { formSetoran(req, res, sesi, id, null, e.message); }
}

// ---------- Penerimaan titipan ----------
function hambatanTerima(id) {
  const terpakai = db.prepare(`SELECT p.nama FROM titipan_terima_baris tb JOIN batch b ON b.id = tb.batch_id JOIN produk p ON p.id = tb.produk_id
    WHERE tb.terima_id = ? AND b.jumlah <> tb.jumlah LIMIT 1`).get(id);
  return terpakai ? `Stok ${terpakai.nama} dari penerimaan ini sudah terjual atau diretur. Penerimaan tidak bisa diedit lagi.` : null;
}

function formTerima(req, res, sesi, id, k = null, galat = '') {
  const t = db.prepare('SELECT t.*, a.nama agen FROM titipan_terima t JOIN agen a ON a.id = t.agen_id WHERE t.id = ?').get(id);
  if (!t) return res.alih('/admin/konsinyasi');
  const h = hambatanTerima(id);
  if (h) return res.alih(`/admin/konsinyasi/agen/${t.agen_id}?galat=${encodeURIComponent(h)}`);
  const baris = db.prepare(`SELECT tb.id, tb.jumlah, tb.harga_agen, p.nama, p.satuan, p.harga_jual, b.no_batch, b.kedaluwarsa
    FROM titipan_terima_baris tb JOIN produk p ON p.id = tb.produk_id JOIN batch b ON b.id = tb.batch_id WHERE tb.terima_id = ? ORDER BY tb.id`).all(id);
  const nilai = (i, kolom, bawaan) => k ? [].concat(k[kolom] || [])[i] ?? '' : bawaan;
  const isi = `
    <div class="adm-judul"><h1>Edit Penerimaan <span>${esc(t.nomor)}</span></h1><a class="tombol tombol--sekunder tombol--kembali" href="/admin/konsinyasi/agen/${t.agen_id}">Kembali</a></div>
    ${galatHtml(galat)}
    <form class="adm-panel formulir" method="post" action="/admin/konsinyasi/terima/${id}/edit" data-konfirmasi="Simpan perubahan penerimaan ${esc(t.nomor)}? Stok titipan di rak ikut disesuaikan.">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      <p class="petunjuk">Barang titipan dari ${esc(t.agen)}. Barang titipan bukan persediaan apotek sehingga tidak dijurnal; stok di rak dan harga Agent ikut diperbarui.</p>
      <label class="medan"><span>Tanggal Terima</span><input type="date" name="tanggal" required max="${hariIni()}" value="${esc(k?.tanggal ?? t.tanggal)}"></label>
      ${baris.map((b, i) => `<fieldset class="medan-grup"><legend>${esc(b.nama)} (${esc(b.satuan)})</legend>
        <input type="hidden" name="baris_id[]" value="${b.id}">
        <div class="formulir__grid">
          <label class="medan"><span>Jumlah</span><input name="jumlah[]" inputmode="numeric" required value="${esc(nilai(i, 'jumlah', b.jumlah))}"></label>
          <label class="medan"><span>Harga Agent (Rp, Maks. ${rupiah(b.harga_jual)})</span><input name="harga[]" inputmode="numeric" required value="${esc(nilai(i, 'harga', b.harga_agen))}"></label>
          <label class="medan"><span>No. Batch</span><input name="no_batch[]" maxlength="40" value="${esc(nilai(i, 'no_batch', b.no_batch || ''))}"></label>
          <label class="medan"><span>Kedaluwarsa</span><input type="date" name="kedaluwarsa[]" value="${esc(nilai(i, 'kedaluwarsa', b.kedaluwarsa || ''))}"></label>
        </div></fieldset>`).join('')}
      <label class="medan"><span>Catatan (Opsional)</span><input name="catatan" maxlength="200" value="${esc(k?.catatan ?? t.catatan ?? '')}"></label>
      <label class="medan"><span>Alasan Perubahan</span><input name="alasan" required maxlength="200" value="${esc(k?.alasan || '')}"></label>
      <div class="formulir__aksi"><button class="tombol tombol--primer">Simpan Perubahan</button></div>
    </form>
    ${riwayatHtml('konsinyasi.terima_edit', id)}`;
  res.html(halaman({ judul: 'Edit Penerimaan Titipan', kini: '/admin/konsinyasi', sesi, isi }), galat ? 422 : 200);
}

function simpanTerima(req, res, sesi, id) {
  const k = req.form.kolom;
  try {
    const alasan = koreksi.bacaAlasan(k);
    const tanggal = tanggalSah(k.tanggal);
    if (!tanggal || tanggal > hariIni()) throw new Error('Tanggal terima tidak valid.');
    transaksi(() => {
      const t = db.prepare('SELECT * FROM titipan_terima WHERE id = ?').get(id);
      if (!t) throw new Error('Penerimaan tidak ditemukan.');
      const h = hambatanTerima(id);
      if (h) throw new Error(h);
      const ids = [].concat(k.baris_id || []).map(Number);
      const sebelum = [];
      ids.forEach((bid, i) => {
        const b = db.prepare(`SELECT tb.*, p.nama, p.harga_jual FROM titipan_terima_baris tb JOIN produk p ON p.id = tb.produk_id
          WHERE tb.id = ? AND tb.terima_id = ?`).get(bid, id);
        if (!b) throw new Error('Baris penerimaan tidak valid.');
        const jumlah = angka([].concat(k.jumlah)[i]), harga = angka([].concat(k.harga)[i]);
        const noBatch = String([].concat(k.no_batch || [])[i] || '').trim().slice(0, 40) || null;
        const ed = tanggalSah([].concat(k.kedaluwarsa || [])[i]);
        if (jumlah <= 0) throw new Error(`Jumlah ${b.nama} harus lebih dari 0. Gunakan Retur untuk mengembalikan barang ke Agent.`);
        if (harga > b.harga_jual) throw new Error(`Harga Agent ${b.nama} tidak boleh melebihi harga jual ${rupiah(b.harga_jual)}.`);
        if (ed && ed <= tanggal) throw new Error(`Tanggal kedaluwarsa ${b.nama} sudah lewat.`);
        sebelum.push({ nama: b.nama, jumlah: b.jumlah, harga: b.harga_agen });
        db.prepare('UPDATE titipan_terima_baris SET jumlah = ?, harga_agen = ? WHERE id = ?').run(jumlah, harga, bid);
        db.prepare('UPDATE batch SET jumlah = ?, harga_beli = ?, no_batch = ?, kedaluwarsa = ? WHERE id = ?').run(jumlah, harga, noBatch, ed, b.batch_id);
      });
      db.prepare('UPDATE titipan_terima SET tanggal = ?, catatan = ? WHERE id = ?').run(tanggal, String(k.catatan || '').trim().slice(0, 200) || null, id);
      log(sesi.pengguna.id, 'konsinyasi.terima_edit', { id, alasan, sebelum });
    });
    const agen = db.prepare('SELECT agen_id FROM titipan_terima WHERE id = ?').get(id).agen_id;
    res.alih(`/admin/konsinyasi/agen/${agen}?pesan=${encodeURIComponent('Penerimaan titipan diperbarui. Stok di rak sudah disesuaikan.')}`);
  } catch (e) { formTerima(req, res, sesi, id, k, e.message); }
}

module.exports = { formSetoran, simpanSetoran, batalSetoran, formTerima, simpanTerima, hambatanTerima };
