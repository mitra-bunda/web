'use strict';
const { randomUUID } = require('node:crypto');
const { db, transaksi, catatJurnal, log } = require('../db');
const { halaman } = require('../views/tata-letak');
const { esc, rupiah } = require('../views/util');
const { hariIni } = require('./produk');
const { tanggalSah } = require('./laporan-keuangan');
const { bilangan } = require('../biaya-pembelian');

const JALUR = '/admin/akuntansi/modal-awal';

function saldoModal(tanggal) {
  // Koreksi pada hari pertama termasuk saldo awal. Transaksi biasa pada hari itu tetap mutasi berjalan.
  return db.prepare(`SELECT COALESCE(SUM(b.kredit - b.debit), 0) saldo
    FROM jurnal j JOIN jurnal_baris b ON b.jurnal_id = j.id WHERE b.akun_kode = '3-101'
    AND (substr(j.tanggal, 1, 10) < ? OR (j.tanggal = ? AND j.sumber = 'koreksi_modal_awal'))`).get(tanggal, tanggal).saldo;
}

function formulir(req, res, sesi, k = {}, galat = '') {
  const tanggal = k.tanggal || req.query.get('bulan') || hariIni().slice(0, 8) + '01';
  if (!tanggalSah(tanggal) || !tanggal.endsWith('-01') || tanggal > hariIni()) return res.alih('/admin/akuntansi');
  const saldo = saldoModal(tanggal);
  const isi = `<div class="adm-judul"><h1>Koreksi Saldo Awal Modal</h1><a class="tombol tombol--sekunder tombol--kembali" href="/admin/akuntansi/jurnal-umum?awal=${tanggal}">Kembali ke Jurnal</a></div>
    ${galat ? `<p role="alert" class="pemberitahuan pemberitahuan--galat">${esc(galat)}</p>` : ''}
    <form class="adm-panel formulir" method="post" action="${JALUR}" data-konfirmasi="Catat selisih sebagai jurnal koreksi modal? Periksa akun lawan dan alasan.">
      <p>Saldo awal tanggal <b>${tanggal}</b> adalah <b>${rupiah(saldo)}</b>. Sistem mencatat selisih sebagai jurnal baru pada tanggal tersebut. Gunakan Kas atau Bank jika koreksi memang berkaitan dengan saldo dana.</p>
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      <input type="hidden" name="tanggal" value="${tanggal}">
      <input type="hidden" name="saldo_sebelum" value="${saldo}">
      <input type="hidden" name="kunci" value="${randomUUID()}">
      <label class="medan"><span>Saldo Awal yang Benar (Rp)</span><input name="target" required inputmode="numeric" value="${esc(k.target ?? saldo)}"></label>
      <label class="medan"><span>Akun Lawan</span><select name="lawan" required>
        <option value="">Pilih Akun</option>
        ${db.prepare("SELECT kode, nama FROM akun WHERE jenis IN ('aset','liabilitas','ekuitas') AND kode <> '3-101' ORDER BY kode").all()
          .map(a => `<option value="${esc(a.kode)}"${k.lawan === a.kode ? ' selected' : ''}>${esc(a.kode)} · ${esc(a.nama)}</option>`).join('')}
      </select></label>
      <label class="medan"><span>Alasan Koreksi</span><input name="alasan" required maxlength="200" value="${esc(k.alasan)}"></label>
      <div class="formulir__aksi"><button class="tombol tombol--primer">Catat Koreksi</button></div>
    </form>`;
  res.html(halaman({ judul: 'Koreksi Saldo Awal Modal', kini: '/admin/akuntansi', sesi, isi }), galat ? 422 : 200);
}

function simpan(req, res, sesi) {
  const k = req.form.kolom;
  try {
    if (!tanggalSah(k.tanggal) || !k.tanggal.endsWith('-01') || k.tanggal > hariIni()) throw new Error('Pilih awal bulan yang sudah berjalan.');
    const alasan = String(k.alasan || '').trim();
    if (!alasan || alasan.length > 200) throw new Error('Isi alasan koreksi maksimal 200 karakter.');
    if (!/^[0-9a-f-]{36}$/.test(k.kunci || '') || !/^\d+$/.test(k.target || '')) throw new Error('Isi saldo awal dalam rupiah bulat.');
    const target = bilangan(k.target, 'Saldo awal');
    const akun = db.prepare("SELECT kode FROM akun WHERE kode = ? AND kode <> '3-101' AND jenis IN ('aset','liabilitas','ekuitas')").get(k.lawan);
    if (!akun) throw new Error('Pilih akun lawan yang sesuai.');
    transaksi(() => {
      const oleh = sesi.pengguna.id;
      const sudah = db.prepare('SELECT * FROM koreksi_modal_awal WHERE kunci = ?').get(k.kunci);
      if (sudah) {
        if (sudah.dibuat_oleh === oleh && sudah.tanggal === k.tanggal && sudah.saldo_target === target && sudah.akun_lawan === akun.kode && sudah.alasan === alasan) return;
        throw new Error('Formulir koreksi ini sudah digunakan.');
      }
      const saldo = saldoModal(k.tanggal);
      if (String(saldo) !== k.saldo_sebelum) throw new Error('Saldo awal berubah. Tinjau saldo terbaru sebelum menyimpan.');
      const selisih = target - saldo;
      if (!Number.isSafeInteger(selisih) || !selisih) throw new Error('Saldo yang benar harus berbeda dari saldo saat ini.');
      const id = Number(db.prepare(`INSERT INTO koreksi_modal_awal (kunci, tanggal, saldo_sebelum, saldo_target, akun_lawan, alasan, dibuat_oleh)
        VALUES (?, ?, ?, ?, ?, ?, ?)`).run(k.kunci, k.tanggal, saldo, target, akun.kode, alasan, oleh).lastInsertRowid);
      const [debit, kredit] = selisih > 0 ? [akun.kode, '3-101'] : ['3-101', akun.kode];
      const jumlah = Math.abs(selisih);
      catatJurnal({ tanggal: k.tanggal, sumber: 'koreksi_modal_awal', sumberId: id, oleh, keterangan: 'Koreksi saldo awal modal · ' + alasan,
        baris: [{ akun: debit, debit: jumlah }, { akun: kredit, kredit: jumlah }] });
      log(oleh, 'akuntansi.koreksi_modal_awal', { id, saldo, target, akun: akun.kode, alasan });
    });
    res.alih('/admin/akuntansi/jurnal-umum?awal=' + k.tanggal);
  } catch (e) { formulir(req, res, sesi, k, e.message); }
}

module.exports = { saldoModal, formulir, simpan };
