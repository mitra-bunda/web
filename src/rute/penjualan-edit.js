'use strict';
// Edit penjualan Kasir (Tahap 2, keputusan pemilik 20 Nov 2026).
// Stok baris lama dikembalikan ke batch asalnya, barang diambil ulang secara FEFO pada tanggal penjualan,
// jurnal lama dibalik, lalu jurnal pengganti dicatat. Nomor dan tanggal penjualan tetap.
const { db, transaksi, catatJurnal, log } = require('../db');
const { halaman } = require('../views/tata-letak');
const { esc, rupiah, tgl } = require('../views/util');
const { ikon } = require('../views/ikon');
const { WAJIB_RESEP } = require('./produk');
const koreksi = require('../koreksi');

const angka = (v) => { const n = Number(String(v ?? '').replace(/[^\d]/g, '')); return Number.isFinite(n) ? Math.trunc(n) : 0; };
const AKUN_BAYAR = { tunai: '1-101', transfer: '1-102', qris: '1-102' };
const LABEL_BAYAR = { tunai: 'Tunai', transfer: 'Transfer', qris: 'QRIS' };
const KEPALA = '<link rel="stylesheet" href="/aset/css/jurnal.css"><script src="/aset/js/baris-dinamis.js" defer></script>';

function hambatan(p) {
  if (!p) return 'Penjualan tidak ditemukan.';
  if (p.batal) return 'Penjualan yang sudah dibatalkan tidak bisa diedit.';
  if (db.prepare('SELECT 1 FROM pesanan_ambil WHERE penjualan_id = ?').get(p.id)) return 'Penjualan dari Pesanan Customer diubah lewat menu Pesanan Customer.';
  return null;
}

function barisLama(id) {
  return db.prepare(`SELECT x.produk_id, SUM(x.jumlah) jumlah, MAX(x.harga) harga, p.nama, p.satuan FROM penjualan_baris x
    JOIN produk p ON p.id = x.produk_id WHERE x.penjualan_id = ? GROUP BY x.produk_id ORDER BY MIN(x.id)`).all(id);
}

function formulir(req, res, sesi, id, k = null, galat = '') {
  const p = db.prepare('SELECT * FROM penjualan WHERE id = ?').get(id);
  const h = hambatan(p);
  if (h) return res.alih(`/admin/penjualan/${id}?galat=${encodeURIComponent(h)}`);
  const lama = barisLama(id);
  const jasa = db.prepare('SELECT nama, jumlah, harga FROM penjualan_jasa WHERE penjualan_id = ?').all(id);
  const produk = db.prepare(`SELECT p.id, p.nama, p.satuan, p.harga_jual,
      COALESCE((SELECT SUM(jumlah) FROM batch b WHERE b.produk_id = p.id AND (b.kedaluwarsa IS NULL OR b.kedaluwarsa >= ?)), 0) stok
    FROM produk p WHERE p.aktif = 1 ORDER BY p.nama`).all(p.tanggal);
  const dipakai = new Map(lama.map(b => [b.produk_id, b]));
  const opsi = (pilih) => '<option value="">Pilih Produk</option>' + produk.filter(x => x.stok > 0 || dipakai.has(x.id)).map(x =>
    `<option value="${x.id}"${Number(pilih) === x.id ? ' selected' : ''}>${esc(x.nama)} (${esc(x.satuan)}) · ${rupiah(dipakai.get(x.id)?.harga ?? x.harga_jual)}</option>`).join('');
  const isian = k ? [].concat(k.produk_id || []).map((pid, i) => ({ produk_id: pid, jumlah: [].concat(k.jumlah || [])[i] }))
    : lama.map(b => ({ produk_id: b.produk_id, jumlah: b.jumlah }));
  const satu = (v = {}) => `<fieldset class="baris-jurnal baris-jual">
      <legend class="sr-only">Barang</legend>
      <label class="medan baris-jurnal__akun"><span>Produk</span><select name="produk_id[]">${opsi(v.produk_id)}</select></label>
      <label class="medan"><span>Jumlah</span><input name="jumlah[]" inputmode="numeric" autocomplete="off" value="${esc(v.jumlah ?? '')}"></label>
      <button class="adm-kotak adm-kotak--bahaya baris-jurnal__hapus" type="button" aria-label="Hapus barang ini">${ikon('trash')}</button>
    </fieldset>`;
  const nilai = k || { diskon: String(p.diskon), cara: p.cara, dibayar: String(p.dibayar), pelanggan: p.pelanggan };
  const isi = `
    <div class="adm-judul"><h1>Edit Penjualan <span>${esc(p.nomor)}</span></h1><a class="tombol tombol--sekunder tombol--kembali" href="/admin/penjualan/${id}">Kembali</a></div>
    ${galat ? `<p class="pemberitahuan pemberitahuan--galat" role="alert">${esc(galat)}</p>` : ''}
    <p class="pemberitahuan">Tanggal ${esc(tgl(p.tanggal))} dan nomor nota tetap. Barang yang dikurangi kembali ke stok, barang yang ditambah diambil dari stok dengan urutan kedaluwarsa terdekat. Harga barang yang sudah ada di nota tetap memakai harga saat transaksi.</p>
    <form class="adm-panel formulir" method="post" action="/admin/penjualan/${id}/edit" data-konfirmasi="Simpan perubahan penjualan ${esc(p.nomor)}? Stok dan jurnal akan disesuaikan.">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      <h2 class="sub-judul">Barang</h2>
      <div class="baris-jurnal-wadah" data-baris-wadah>${(isian.length ? isian : [{}]).map(satu).join('')}</div>
      <template data-baris-templat>${satu()}</template>
      <div class="baris-aksi"><button class="tombol tombol--sekunder" type="button" data-baris-tambah>${ikon('plus')}Tambah Barang</button></div>
      ${jasa.length ? `<p class="petunjuk">Jasa layanan di nota ini tetap: ${jasa.map(j => `${esc(j.nama)} ${j.jumlah} × ${rupiah(j.harga)}`).join(', ')}.</p>` : ''}
      <div class="formulir__grid">
        <label class="medan"><span>Customer</span><input name="pelanggan" required maxlength="80" value="${esc(nilai.pelanggan || '')}"></label>
        <label class="medan"><span>Diskon (Rp)</span><input name="diskon" inputmode="numeric" value="${esc(nilai.diskon || '0')}"></label>
        <label class="medan"><span>Cara Bayar</span><select name="cara" data-tanpa-cari>${Object.entries(LABEL_BAYAR).map(([c, l]) => `<option value="${c}"${nilai.cara === c ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="medan"><span>Uang Diterima (Rp, Tunai)</span><input name="dibayar" inputmode="numeric" value="${esc(nilai.dibayar || '')}"></label>
        <label class="medan medan--lebar"><span>Alasan Perubahan</span><input name="alasan" required maxlength="200" value="${esc(k?.alasan || '')}"></label>
      </div>
      <div class="formulir__aksi"><button class="tombol tombol--primer">Simpan Perubahan</button></div>
    </form>`;
  res.html(halaman({ judul: 'Edit Penjualan', kini: '/admin/penjualan', sesi, isi, kepala: KEPALA }), galat ? 422 : 200);
}

function simpan(req, res, sesi, id) {
  const k = req.form.kolom;
  try {
    const alasan = koreksi.bacaAlasan(k);
    const cara = LABEL_BAYAR[k.cara] ? k.cara : null;
    if (!cara) throw new Error('Pilih cara bayar.');
    const pelanggan = String(k.pelanggan || '').trim().slice(0, 80);
    if (!pelanggan) throw new Error('Isi nama Customer.');
    const minta = new Map();
    const ids = [].concat(k.produk_id || []), jml = [].concat(k.jumlah || []);
    ids.forEach((pid, i) => { const n = angka(jml[i]); if (Number(pid) && n > 0) minta.set(Number(pid), (minta.get(Number(pid)) || 0) + n); });
    transaksi(() => {
      const p = db.prepare('SELECT * FROM penjualan WHERE id = ?').get(id);
      const h = hambatan(p);
      if (h) throw new Error(h);
      const jasa = db.prepare('SELECT jumlah, harga FROM penjualan_jasa WHERE penjualan_id = ?').all(id);
      const subJasa = jasa.reduce((n, j) => n + j.jumlah * j.harga, 0);
      if (!minta.size && !subJasa) throw new Error('Nota harus berisi minimal satu barang. Gunakan Batalkan Transaksi bila seluruh penjualan dibatalkan.');
      const hargaLama = new Map(barisLama(id).map(b => [b.produk_id, b.harga]));
      const sebelum = { total: p.total, diskon: p.diskon, cara: p.cara, barang: barisLama(id).map(b => [b.nama, b.jumlah]) };

      // 1. Kembalikan stok baris lama ke batch asalnya.
      const lamaBaris = db.prepare('SELECT batch_id, jumlah FROM penjualan_baris WHERE penjualan_id = ?').all(id);
      const tambah = db.prepare('UPDATE batch SET jumlah = jumlah + ? WHERE id = ?');
      for (const b of lamaBaris) tambah.run(b.jumlah, b.batch_id);
      db.prepare('DELETE FROM penjualan_baris WHERE penjualan_id = ?').run(id);

      // 2. Ambil ulang stok secara FEFO pada tanggal penjualan.
      const ambilBatch = db.prepare(`SELECT * FROM batch WHERE produk_id = ? AND jumlah > 0 AND (kedaluwarsa IS NULL OR kedaluwarsa >= ?)
        ORDER BY kedaluwarsa IS NULL, kedaluwarsa, id`);
      const baris = [];
      let subtotal = 0, perluResep = false;
      for (const [pid, n] of minta) {
        const pr = db.prepare('SELECT * FROM produk WHERE id = ?').get(pid);
        if (!pr || (!pr.aktif && !hargaLama.has(pid))) throw new Error('Ada produk yang tidak ditemukan.');
        if (WAJIB_RESEP.has(pr.golongan)) perluResep = true;
        const hargaJual = hargaLama.get(pid) ?? pr.harga_jual;
        let sisa = n;
        for (const b of ambilBatch.all(pid, p.tanggal)) {
          if (!sisa) break;
          const ambil = Math.min(sisa, b.jumlah);
          baris.push({ produk_id: pid, batch_id: b.id, jumlah: ambil, harga: hargaJual, hpp_satuan: b.harga_beli, konsinyasi: pr.konsinyasi, nama: pr.nama });
          sisa -= ambil;
        }
        if (sisa) throw new Error(`Stok ${pr.nama} tidak cukup (kurang ${sisa} ${pr.satuan}).`);
        subtotal += n * hargaJual;
      }
      if (perluResep && !db.prepare('SELECT 1 FROM resep WHERE penjualan_id = ?').get(id)) {
        throw new Error('Obat keras atau prekursor wajib disertai resep. Catat lewat transaksi Kasir baru agar data resep terisi.');
      }
      const hpp = baris.reduce((s, b) => s + b.jumlah * b.hpp_satuan, 0);
      subtotal += subJasa;
      const diskon = angka(k.diskon);
      if (diskon > subtotal) throw new Error('Diskon tidak boleh melebihi subtotal.');
      const total = subtotal - diskon;
      const dibayar = cara === 'tunai' ? angka(k.dibayar) : total;
      if (dibayar < total) throw new Error(`Uang diterima kurang dari total ${rupiah(total)}.`);
      const kurangi = db.prepare('UPDATE batch SET jumlah = jumlah - ? WHERE id = ? AND jumlah >= ?');
      const ins = db.prepare('INSERT INTO penjualan_baris (penjualan_id, produk_id, batch_id, jumlah, harga, hpp_satuan, konsinyasi) VALUES (?, ?, ?, ?, ?, ?, ?)');
      for (const b of baris) {
        if (!kurangi.run(b.jumlah, b.batch_id, b.jumlah).changes) throw new Error(`Stok ${b.nama} berubah. Ulangi.`);
        ins.run(id, b.produk_id, b.batch_id, b.jumlah, b.harga, b.hpp_satuan, b.konsinyasi);
      }

      // 3. Balik jurnal lama, catat jurnal pengganti dengan pola yang sama seperti Kasir.
      const lama = koreksi.balikSumber({ sumber: 'penjualan', sumberId: id, oleh: sesi.pengguna.id, alasan });
      const hppSendiri = baris.filter(b => !b.konsinyasi).reduce((s, b) => s + b.jumlah * b.hpp_satuan, 0);
      const hppTitip = hpp - hppSendiri;
      const jb = [{ akun: AKUN_BAYAR[cara], debit: total }, { akun: '4-101', kredit: subtotal - subJasa }, { akun: '4-104', kredit: subJasa }];
      if (diskon) jb.push({ akun: '4-103', debit: diskon });
      if (hppSendiri) jb.push({ akun: '5-101', debit: hppSendiri }, { akun: '1-104', kredit: hppSendiri });
      if (hppTitip) jb.push({ akun: '5-101', debit: hppTitip }, { akun: '2-102', kredit: hppTitip });
      const baru = subtotal || hpp ? catatJurnal({ tanggal: p.tanggal, keterangan: `Penjualan ${p.nomor}`, sumber: 'penjualan', sumberId: id,
        oleh: sesi.pengguna.id, baris: jb.filter(x => x.debit || x.kredit) }) : null;
      koreksi.tautkanPengganti(lama, baru);
      db.prepare('UPDATE penjualan SET subtotal = ?, diskon = ?, total = ?, hpp = ?, cara = ?, dibayar = ?, pelanggan = ?, jurnal_id = ? WHERE id = ?')
        .run(subtotal, diskon, total, hpp, cara, dibayar, pelanggan, baru, id);
      log(sesi.pengguna.id, 'penjualan.edit', { id, alasan, sebelum, sesudah: { total, diskon, cara, barang: barisLama(id).map(b => [b.nama, b.jumlah]) } });
    });
    res.alih(`/admin/penjualan/${id}?pesan=${encodeURIComponent('Perubahan tersimpan. Stok dan jurnal sudah disesuaikan.')}`);
  } catch (e) { formulir(req, res, sesi, id, k, e.message); }
}

function riwayatHtml(id) {
  const data = koreksi.riwayat('penjualan.edit', id);
  if (!data.length) return '';
  return `<section class="adm-panel"><h2 class="sub-judul">Riwayat Perubahan</h2><ul class="daftar-batch">${data.map(r =>
    `<li><span>${esc(tgl(r.waktu))} · ${esc(r.nama || 'Admin')}</span><span>${esc(r.rincian.alasan || '')}</span><strong>${rupiah(r.rincian.sebelum?.total)} menjadi ${rupiah(r.rincian.sesudah?.total)}</strong></li>`).join('')}</ul></section>`;
}

// ---------- Koreksi Tutup Kasir ----------
const tunaiHari = (t) => db.prepare("SELECT COALESCE(SUM(total),0) n FROM penjualan WHERE tanggal = ? AND cara = 'tunai' AND batal = 0").get(t).n;

function formTutup(req, res, sesi, id, k = null, galat = '') {
  const t = db.prepare('SELECT * FROM tutup_kasir WHERE id = ?').get(id);
  if (!t) return res.alih('/admin/penjualan/tutup');
  const tunai = tunaiHari(t.tanggal);
  const v = k || { modal_awal: String(t.modal_awal), kas_fisik: String(t.kas_fisik), catatan: t.catatan || '' };
  const isi = `
    <div class="adm-judul"><h1>Koreksi Tutup Kasir</h1><a class="tombol tombol--sekunder tombol--kembali" href="/admin/penjualan/tutup">Kembali</a></div>
    ${galat ? `<p class="pemberitahuan pemberitahuan--galat" role="alert">${esc(galat)}</p>` : ''}
    <form class="adm-panel formulir" method="post" action="/admin/penjualan/tutup/${id}/edit" data-konfirmasi="Simpan koreksi tutup kasir ${esc(tgl(t.tanggal))}? Jurnal selisih dihitung ulang.">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      <p class="petunjuk">Tanggal ${esc(tgl(t.tanggal))}. Penjualan tunai tercatat saat ini: <b>${rupiah(tunai)}</b>${tunai !== t.tunai_sistem ? ` (saat ditutup ${rupiah(t.tunai_sistem)}; ada penjualan yang diedit atau dibatalkan sesudahnya)` : ''}.</p>
      <div class="formulir__grid">
        <label class="medan"><span>Modal Awal Laci (Rp)</span><input name="modal_awal" inputmode="numeric" required value="${esc(v.modal_awal)}"></label>
        <label class="medan"><span>Uang Fisik di Laci (Rp)</span><input name="kas_fisik" inputmode="numeric" required value="${esc(v.kas_fisik)}"></label>
        <label class="medan medan--lebar"><span>Catatan (Wajib bila Ada Selisih)</span><input name="catatan" maxlength="200" value="${esc(v.catatan)}"></label>
        <label class="medan medan--lebar"><span>Alasan Perubahan</span><input name="alasan" required maxlength="200" value="${esc(k?.alasan || '')}"></label>
      </div>
      <div class="formulir__aksi"><button class="tombol tombol--primer">Simpan Koreksi</button></div>
    </form>`;
  res.html(halaman({ judul: 'Koreksi Tutup Kasir', kini: '/admin/penjualan', sesi, isi }), galat ? 422 : 200);
}

function simpanTutup(req, res, sesi, id) {
  const k = req.form.kolom;
  try {
    const alasan = koreksi.bacaAlasan(k);
    transaksi(() => {
      const t = db.prepare('SELECT * FROM tutup_kasir WHERE id = ?').get(id);
      if (!t) throw new Error('Data tutup kasir tidak ditemukan.');
      if (String(k.kas_fisik || '').trim() === '') throw new Error('Isi jumlah uang fisik di laci.');
      const modal = angka(k.modal_awal), fisik = angka(k.kas_fisik), tunai = tunaiHari(t.tanggal);
      const selisih = fisik - (modal + tunai);
      const catatan = String(k.catatan || '').trim().slice(0, 200);
      if (selisih && !catatan) throw new Error(`Ada selisih ${rupiah(Math.abs(selisih))}. Tulis penjelasannya di catatan.`);
      const lama = koreksi.balikSumber({ sumber: 'tutup_kasir', sumberId: id, oleh: sesi.pengguna.id, alasan });
      let baru = null;
      if (selisih < 0) baru = catatJurnal({ tanggal: t.tanggal, keterangan: `Selisih kurang kas ${t.tanggal}`, sumber: 'tutup_kasir', sumberId: id, oleh: sesi.pengguna.id, baris: [{ akun: '5-299', debit: -selisih }, { akun: '1-101', kredit: -selisih }] });
      if (selisih > 0) baru = catatJurnal({ tanggal: t.tanggal, keterangan: `Selisih lebih kas ${t.tanggal}`, sumber: 'tutup_kasir', sumberId: id, oleh: sesi.pengguna.id, baris: [{ akun: '1-101', debit: selisih }, { akun: '4-109', kredit: selisih }] });
      koreksi.tautkanPengganti(lama, baru);
      db.prepare('UPDATE tutup_kasir SET modal_awal = ?, tunai_sistem = ?, kas_fisik = ?, selisih = ?, catatan = ? WHERE id = ?').run(modal, tunai, fisik, selisih, catatan || null, id);
      log(sesi.pengguna.id, 'kasir.tutup_edit', { id, alasan, sebelum: { selisih: t.selisih }, sesudah: { selisih } });
    });
    res.alih('/admin/penjualan/tutup');
  } catch (e) { formTutup(req, res, sesi, id, k, e.message); }
}

module.exports = { formulir, simpan, hambatan, riwayatHtml, formTutup, simpanTutup };
