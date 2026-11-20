'use strict';
const { db, transaksi, catatJurnal, log, awalanUji } = require('../db');
const { halaman, halamanPolos } = require('../views/tata-letak');
const { esc, rupiah, tgl } = require('../views/util');
const { ikon } = require('../views/ikon');
const { hariIni } = require('./produk');
const { profil } = require('./pengaturan');

const angka = (v) => { const n = Number(String(v ?? '').replace(/[^\d]/g, '')); return Number.isFinite(n) ? Math.trunc(n) : 0; };
const tanggalSah = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') && !isNaN(new Date(v)) ? v : null);
const tambahHari = (t, n) => new Date(new Date(t + 'T00:00:00Z').getTime() + n * 864e5).toISOString().slice(0, 10);
const AKUN = { tunai: '1-101', transfer: '1-102' };

function nomor(awalan, tabel, tanggal) {
  const a = awalanUji(`${awalan}-${tanggal.replace(/-/g, '')}-`);
  const n = db.prepare(`SELECT COUNT(*) n FROM ${tabel} WHERE nomor LIKE ?`).get(a + '%').n + 1;
  return a + String(n).padStart(3, '0');
}

// Kewajiban ke agen = barang titipan terjual (harga agen) − setoran. Dihitung dari transaksi, bukan disimpan.
function ringkasAgen(agenId, dari = '0000-01-01', sampai = '9999-12-31') {
  const laku = db.prepare(`SELECT pr.id, pr.nama, pr.satuan, SUM(pb.jumlah) jumlah, SUM(pb.jumlah * pb.harga) omzet, SUM(pb.jumlah * pb.hpp_satuan) kewajiban
      FROM penjualan_baris pb JOIN penjualan p ON p.id = pb.penjualan_id JOIN produk pr ON pr.id = pb.produk_id
      WHERE pb.konsinyasi = 1 AND p.batal = 0 AND pr.agen_id = ? AND p.tanggal BETWEEN ? AND ? GROUP BY pr.id ORDER BY pr.nama`).all(agenId, dari, sampai);
  const totalKewajiban = db.prepare(`SELECT COALESCE(SUM(pb.jumlah * pb.hpp_satuan),0) n FROM penjualan_baris pb JOIN penjualan p ON p.id = pb.penjualan_id JOIN produk pr ON pr.id = pb.produk_id
      WHERE pb.konsinyasi = 1 AND p.batal = 0 AND pr.agen_id = ?`).get(agenId).n;
  const disetor = db.prepare('SELECT COALESCE(SUM(jumlah),0) n FROM titipan_setoran WHERE agen_id = ? AND batal = 0').get(agenId).n;
  const stok = db.prepare(`SELECT pr.id, pr.nama, pr.satuan, pr.harga_jual, b.id batch_id, b.no_batch, b.kedaluwarsa, b.jumlah, b.harga_beli harga_agen
      FROM batch b JOIN produk pr ON pr.id = b.produk_id WHERE pr.agen_id = ? AND pr.konsinyasi = 1 AND b.jumlah > 0 ORDER BY pr.nama, b.kedaluwarsa`).all(agenId);
  const setorTerakhir = db.prepare('SELECT MAX(tanggal) t FROM titipan_setoran WHERE agen_id = ? AND batal = 0').get(agenId).t;
  const terimaPertama = db.prepare('SELECT MIN(tanggal) t FROM titipan_terima WHERE agen_id = ?').get(agenId).t;
  return { laku, sisa: totalKewajiban - disetor, totalKewajiban, disetor, stok, setorTerakhir, terimaPertama };
}

function statusSetor(a, r) {
  if (r.sisa <= 0) return null;
  const acuan = r.setorTerakhir || r.terimaPertama || hariIni();
  const jatuh = tambahHari(acuan, a.jadwal_setor_hari);
  if (jatuh < hariIni()) return ['habis', `Setoran terlambat sejak ${tgl(jatuh)}`];
  if (jatuh <= tambahHari(hariIni(), 7)) return ['ed', `Jadwal setor ${tgl(jatuh)}`];
  return ['tipis', `Setor berikutnya ${tgl(jatuh)}`];
}

function daftar(req, res, sesi) {
  const agen = db.prepare('SELECT * FROM agen WHERE aktif = 1 ORDER BY nama').all().map(a => ({ ...a, r: ringkasAgen(a.id) }));
  const total = agen.reduce((s, a) => s + Math.max(0, a.r.sisa), 0);
  const nilaiStok = agen.reduce((s, a) => s + a.r.stok.reduce((x, b) => x + b.jumlah * b.harga_agen, 0), 0);
  const pesan = req.query.get('pesan');
  const isi = `
    <div class="adm-judul"><h1>Konsinyasi</h1><a class="tombol tombol--primer" href="/admin/konsinyasi/terima">${ikon('plus')}Terima Titipan</a></div>
    ${pesan ? `<p class="pemberitahuan" role="status">${esc(pesan)}</p>` : ''}
    <div class="stat3">
      <section class="adm-panel adm-stat"><span class="adm-stat__ikon">${ikon('hand')}</span><span>Agent Aktif</span><b>${agen.length}</b></section>
      <section class="adm-panel adm-stat"><span class="adm-stat__ikon">${ikon('wallet')}</span><span>Kewajiban ke Agent</span><b>${rupiah(total)}</b><small>Hasil penjualan titipan yang belum disetor</small></section>
      <section class="adm-panel adm-stat"><span class="adm-stat__ikon">${ikon('box')}</span><span>Nilai Stok Titipan</span><b>${rupiah(nilaiStok)}</b><small>Harga agent, bukan aset apotek</small></section>
    </div>
    <section class="adm-panel">${agen.length ? `<ul class="daftar-produk">${agen.map(a => { const st = statusSetor(a, a.r); return `
      <li class="produk produk--tanpa-foto"><span class="produk__teks"><a class="tautan-judul" href="/admin/konsinyasi/agen/${a.id}"><b>${esc(a.nama)}</b></a>
        <small>${a.r.stok.length ? `${a.r.stok.reduce((s, b) => s + b.jumlah, 0)} barang di rak` : 'Tidak ada stok titipan'} · setor tiap ${a.jadwal_setor_hari} hari</small>
        ${st ? `<span class="produk__tanda"><span class="tanda tanda--${st[0]}">${esc(st[1])}</span></span>` : ''}</span>
        <span class="produk__angka"><strong>${rupiah(Math.max(0, a.r.sisa))}</strong><small>belum disetor</small></span></li>`; }).join('')}</ul>`
      : '<div class="kosong"><img src="/aset/img/logo-96.png" alt=""><h3>Belum Ada Agent</h3><p>Pilih Terima Titipan untuk mencatat barang dan menambahkan agent.</p><a class="tombol tombol--primer" href="/admin/konsinyasi/terima">Terima Titipan</a></div>'}</section>`;
  res.html(halaman({ judul: 'Konsinyasi', kini: '/admin/konsinyasi', sesi, isi }));
}

function formTerima(res, sesi, d = {}, galat = '') {
  const agen = db.prepare('SELECT * FROM agen WHERE aktif = 1 ORDER BY nama').all();
  const produk = db.prepare('SELECT id, kode, nama, satuan, harga_beli, agen_id FROM produk WHERE aktif = 1 AND konsinyasi = 1 ORDER BY nama').all();
  const baris = (v = {}) => `
      <fieldset class="baris-beli">
        <legend class="sr">Barang Titipan</legend>
        <label class="medan baris-beli__produk"><span>Produk Titipan</span><select name="produk_id[]" required><option value="">Pilih Produk</option>${produk.map(p => `<option value="${p.id}" data-kode="${esc(p.kode || '')}" data-harga="${p.harga_beli}"${Number(v.produk_id) === p.id ? ' selected' : ''}>${esc(p.nama)} (${esc(p.satuan)})</option>`).join('')}</select></label>
        <label class="medan"><span>Jumlah</span><input name="jumlah[]" inputmode="numeric" required value="${esc(v.jumlah || '')}"></label>
        <label class="medan"><span>Harga Agent Satuan (Rp)</span><input name="harga[]" inputmode="numeric" required value="${esc(v.harga || '')}"></label>
        <label class="medan"><span>No. Batch</span><input name="no_batch[]" maxlength="40" value="${esc(v.no_batch || '')}"></label>
        <label class="medan"><span>Kedaluwarsa</span><input type="date" name="kedaluwarsa[]" value="${esc(v.kedaluwarsa || '')}"></label>
        <button class="adm-kotak adm-kotak--bahaya baris-beli__hapus" type="button" aria-label="Hapus barang ini">${ikon('trash')}</button>
      </fieldset>`;
  const lama = (d.produk_id || []).map((p, i) => ({ produk_id: p, jumlah: d.jumlah?.[i], harga: d.harga?.[i], no_batch: d.no_batch?.[i], kedaluwarsa: d.kedaluwarsa?.[i] }));
  const isi = `
    <div class="adm-judul"><h1>Terima Titipan</h1><a class="tombol tombol--sekunder tombol--kembali" href="/admin/konsinyasi">Kembali</a></div>
    ${galat ? `<p class="pemberitahuan pemberitahuan--galat" role="alert">${esc(galat)}</p>` : ''}
    ${produk.length ? '' : '<p class="pemberitahuan">Belum ada produk titipan. <a href="/admin/produk/baru">Tambah Produk</a> dan centang "Barang titipan agent" terlebih dahulu.</p>'}
    <form class="adm-panel formulir" method="post" action="/admin/konsinyasi/terima" id="form-beli" data-konfirmasi="Simpan penerimaan titipan? Stok titipan akan bertambah.">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      <h2 class="sub-judul">1. Tanggal dan Agent</h2>
      <div class="formulir__grid">
        <label class="medan"><span>Tanggal Terima</span><input type="date" name="tanggal" required value="${esc(d.tanggal || hariIni())}"></label>
        <label class="medan"><span>Agent</span><select name="pemasok_id"><option value="">Agent Baru…</option>${agen.map(a => `<option value="${a.id}"${Number(d.pemasok_id) === a.id ? ' selected' : ''}>${esc(a.nama)}</option>`).join('')}</select></label>
        <label class="medan" id="medan-pemasok-baru"><span>Nama Agent Baru</span><input name="pemasok_baru" maxlength="80" value="${esc(d.pemasok_baru || '')}"></label>
        <label class="medan"><span>Jadwal Setor (Hari)</span><input name="jadwal" inputmode="numeric" value="${esc(d.jadwal || '30')}"></label>
        <input type="hidden" name="cara_bayar" value="titip" id="cara-bayar"><span id="medan-tempo" hidden></span>
      </div>
      <div class="medan--lebar">
        <div class="kartu__kepala"><h2 class="sub-judul">2. Barang</h2><div class="baris-aksi"><button class="tombol tombol--sekunder" type="button" id="pindai-barcode" hidden>Pindai</button><button class="tombol tombol--sekunder" type="button" id="tambah-baris">${ikon('plus')}Tambah Barang</button></div></div>
        <div id="daftar-baris">${(lama.length ? lama : [{}]).map(v => baris(v)).join('')}</div>
        <template id="templat-baris">${baris()}</template>
      </div>
      <details class="medan--lebar rincian-lain"${d.telepon || d.catatan ? ' open' : ''}>
        <summary>Rincian Lain (Opsional): Telepon Agent, Catatan</summary>
        <div class="formulir__grid">
          <label class="medan"><span>Telepon Agent (Opsional)</span><input name="telepon" inputmode="tel" maxlength="30" value="${esc(d.telepon || '')}"></label>
        <label class="medan"><span>Catatan (Opsional)</span><input name="catatan" maxlength="200" value="${esc(d.catatan || '')}"></label>
        </div>
      </details>
      <div class="ringkas-total"><span>Nilai Titipan (Harga Agent)</span><strong id="perkiraan-total">Rp0</strong><small>Apotek mencatat kewajiban ke agent saat barang titipan terjual.</small></div>
      <div class="formulir__aksi"><a class="tombol tombol--sekunder" href="/admin/konsinyasi">Batal</a><button class="tombol tombol--primer" type="submit">Simpan Penerimaan</button></div>
    </form>`;
  res.html(halaman({ judul: 'Terima Titipan', kini: '/admin/konsinyasi', sesi, isi, kepala: '<script src="/aset/js/barcode.js" defer></script><script src="/aset/js/pembelian.js" defer></script>' }), galat ? 422 : 200);
}

function simpanTerima(req, res, sesi) {
  const k = req.form.kolom;
  try {
    const tanggal = tanggalSah(k.tanggal);
    if (!tanggal || tanggal > hariIni()) throw new Error('Tanggal terima tidak valid.');
    const item = [].concat(k.produk_id || []).map((pid, i) => ({
      produk_id: Number(pid), jumlah: angka([].concat(k.jumlah)[i]), harga: angka([].concat(k.harga)[i]),
      no_batch: String([].concat(k.no_batch || [])[i] || '').trim().slice(0, 40) || null, kedaluwarsa: tanggalSah([].concat(k.kedaluwarsa || [])[i]),
    })).filter(x => x.produk_id);
    if (!item.length) throw new Error('Tambahkan minimal satu barang.');
    const id = transaksi(() => {
      let agenId = Number(k.pemasok_id) || 0;
      if (!agenId) {
        const nama = String(k.pemasok_baru || '').trim().slice(0, 80);
        if (!nama) throw new Error('Pilih agent atau isi nama agent baru.');
        const ada = db.prepare('SELECT id FROM agen WHERE nama = ?').get(nama);
        agenId = ada ? ada.id : Number(db.prepare('INSERT INTO agen (nama, telepon, jadwal_setor_hari) VALUES (?, ?, ?)').run(nama, String(k.telepon || '').trim().slice(0, 30) || null, Math.min(180, Math.max(1, angka(k.jadwal) || 30))).lastInsertRowid);
      } else if (!db.prepare('SELECT 1 FROM agen WHERE id = ?').get(agenId)) throw new Error('Agent tidak ditemukan.');
      for (const x of item) {
        const p = db.prepare('SELECT * FROM produk WHERE id = ? AND aktif = 1').get(x.produk_id);
        if (!p || !p.konsinyasi) throw new Error('Hanya produk bertanda titipan yang bisa diterima di sini.');
        if (p.agen_id && p.agen_id !== agenId) throw new Error(`${p.nama} sudah terdaftar milik agent lain.`);
        if (x.jumlah <= 0) throw new Error(`Jumlah ${p.nama} harus lebih dari 0.`);
        if (x.harga > p.harga_jual) throw new Error(`Harga Agent ${p.nama} melebihi harga jual apotek.`);
        if (x.kedaluwarsa && x.kedaluwarsa <= tanggal) throw new Error(`Tanggal kedaluwarsa ${p.nama} sudah lewat.`);
      }
      const no = nomor('TT', 'titipan_terima', tanggal);
      const tid = Number(db.prepare('INSERT INTO titipan_terima (agen_id, nomor, tanggal, catatan, dibuat_oleh) VALUES (?, ?, ?, ?, ?)').run(agenId, no, tanggal, String(k.catatan || '').slice(0, 200) || null, sesi.pengguna.id).lastInsertRowid);
      for (const x of item) {
        const b = db.prepare("INSERT INTO batch (produk_id, no_batch, kedaluwarsa, jumlah, harga_beli, sumber) VALUES (?, ?, ?, ?, ?, 'konsinyasi')").run(x.produk_id, x.no_batch, x.kedaluwarsa, x.jumlah, x.harga);
        db.prepare('INSERT INTO titipan_terima_baris (terima_id, produk_id, batch_id, jumlah, harga_agen) VALUES (?, ?, ?, ?, ?)').run(tid, x.produk_id, Number(b.lastInsertRowid), x.jumlah, x.harga);
        db.prepare('UPDATE produk SET agen_id = ?, harga_beli = ? WHERE id = ?').run(agenId, x.harga, x.produk_id);
      }
      log(sesi.pengguna.id, 'konsinyasi.terima', { id: tid });
      return tid;
    });
    res.alih(`/admin/konsinyasi/terima/${id}/dokumen`);
  } catch (e) { formTerima(res, sesi, k, e.message); }
}

function agenRinci(req, res, sesi, id) {
  const a = db.prepare('SELECT * FROM agen WHERE id = ?').get(id);
  if (!a) return res.alih('/admin/konsinyasi');
  const dari = tanggalSah(req.query.get('dari')) || hariIni().slice(0, 8) + '01';
  const sampai = tanggalSah(req.query.get('sampai')) || hariIni();
  const r = ringkasAgen(id, dari, sampai);
  const st = statusSetor(a, ringkasAgen(id));
  const setoran = db.prepare('SELECT * FROM titipan_setoran WHERE agen_id = ? ORDER BY tanggal DESC LIMIT 20').all(id);
  const terima = db.prepare('SELECT t.*, (SELECT SUM(jumlah) FROM titipan_terima_baris WHERE terima_id = t.id) n FROM titipan_terima t WHERE agen_id = ? ORDER BY tanggal DESC LIMIT 20').all(id);
  const pesan = req.query.get('pesan'), galat = req.query.get('galat');
  const omzet = r.laku.reduce((s, x) => s + x.omzet, 0), kw = r.laku.reduce((s, x) => s + x.kewajiban, 0);
  const isi = `
    <div class="adm-judul"><h1>${esc(a.nama)}</h1><a class="tombol tombol--sekunder tombol--kembali" href="/admin/konsinyasi">Kembali</a></div>
    ${pesan ? `<p class="pemberitahuan" role="status">${esc(pesan)}</p>` : ''}${galat ? `<p class="pemberitahuan pemberitahuan--galat" role="alert">${esc(galat)}</p>` : ''}
    <div class="stat3">
      <section class="adm-panel adm-stat"><span>Belum Disetor</span><b>${rupiah(Math.max(0, r.sisa))}</b>${st ? `<small class="${st[0] === 'habis' ? 'turun' : ''}">${esc(st[1])}</small>` : ''}</section>
      <section class="adm-panel adm-stat"><span>Total Sudah Disetor</span><b>${rupiah(r.disetor)}</b></section>
      <section class="adm-panel adm-stat"><span>Stok di Rak</span><b>${r.stok.reduce((s, b) => s + b.jumlah, 0)}</b><small>${a.telepon ? 'Telp. ' + esc(a.telepon) : ''}</small></section>
    </div>
    <section class="adm-panel">
      <div class="kartu__kepala"><h2 class="sub-judul">Laporan Penjualan Titipan</h2><a class="tombol tombol--sekunder" href="/admin/konsinyasi/agen/${id}/laporan?dari=${dari}&sampai=${sampai}">Cetak Laporan</a></div>
      <form class="saringan saringan--periode" method="get"><label class="medan"><span>Dari</span><input type="date" name="dari" value="${dari}"></label><label class="medan"><span>Sampai</span><input type="date" name="sampai" value="${sampai}"></label><button class="tombol tombol--sekunder" type="submit">Tampilkan</button></form>
      ${r.laku.length ? `<ul class="daftar-batch">${r.laku.map(x => `<li><b>${esc(x.nama)}</b><span>${x.jumlah} ${esc(x.satuan)} laku</span><span>Omzet ${rupiah(x.omzet)}</span><strong>Hak agent ${rupiah(x.kewajiban)}</strong></li>`).join('')}</ul>
        <p class="petunjuk">Omzet ${rupiah(omzet)} · hak agent ${rupiah(kw)} · margin apotek <b>${rupiah(omzet - kw)}</b></p>` : '<p class="petunjuk">Belum ada barang titipan yang terjual pada periode ini.</p>'}
    </section>
    ${r.sisa > 0 ? `
    <form class="adm-panel formulir" method="post" action="/admin/konsinyasi/agen/${id}/setor" data-konfirmasi="Catat setoran ke ${esc(a.nama)} sebesar {jumlah}?">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      <h2 class="sub-judul">Setor ke Agent</h2>
      <div class="formulir__grid">
        <label class="medan"><span>Jumlah (Rp)</span><input name="jumlah" inputmode="numeric" required value="${r.sisa}"></label>
        <label class="medan"><span>Tanggal</span><input type="date" name="tanggal" required value="${hariIni()}"></label>
        <label class="medan"><span>Dari</span><select name="cara"><option value="tunai">Kas (Tunai)</option><option value="transfer">Bank (Transfer)</option></select></label>
      </div>
      <div class="formulir__aksi"><button class="tombol tombol--primer" type="submit">Catat Setoran</button></div>
    </form>` : ''}
    <section class="adm-panel">
      <h2 class="sub-judul">Stok Titipan</h2>
      ${r.stok.length ? `<ul class="daftar-batch">${r.stok.map(b => `<li><b>${esc(b.nama)}</b><span>${b.jumlah} ${esc(b.satuan)} · batch ${esc(b.no_batch || '-')} · ED ${tgl(b.kedaluwarsa)}</span><span>Harga Agent ${rupiah(b.harga_agen)}</span>
        <form class="retur-mini" method="post" action="/admin/konsinyasi/agen/${id}/retur" data-konfirmasi="Kembalikan ${esc(b.nama)} ke ${esc(a.nama)}? Stok di rak akan berkurang.">
          <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}"><input type="hidden" name="batch_id" value="${b.batch_id}">
          <label class="sr" for="retur-${b.batch_id}">Jumlah retur</label><input id="retur-${b.batch_id}" name="jumlah" inputmode="numeric" value="${b.jumlah}">
          <button class="tombol tombol--sekunder" type="submit">Retur</button></form></li>`).join('')}</ul>` : '<p class="petunjuk">Tidak ada stok titipan.</p>'}
    </section>
    <section class="adm-panel"><h2 class="sub-judul">Riwayat</h2><ul class="daftar-batch">
      ${terima.map(t => `<li><span>${tgl(t.tanggal)}</span><b>Terima ${esc(t.nomor)}</b><span>${t.n} barang</span><a class="tautan-kecil" href="/admin/konsinyasi/terima/${t.id}/dokumen">Tanda Terima</a>${require('./konsinyasi-edit').hambatanTerima(t.id) ? '' : `<a class="tautan-kecil" href="/admin/konsinyasi/terima/${t.id}/edit">Edit</a>`}</li>`).join('')}
      ${setoran.map(s => `<li><span>${tgl(s.tanggal)}</span><b>Setoran ${esc(s.nomor)}${s.batal ? ' (Dibatalkan)' : ''}</b><strong>${rupiah(s.jumlah)}</strong><a class="tautan-kecil" href="/admin/konsinyasi/setoran/${s.id}/dokumen">Bukti Setor</a><a class="tautan-kecil" href="/admin/konsinyasi/setoran/${s.id}/edit">${s.batal ? 'Rincian' : 'Edit'}</a></li>`).join('')}
      ${!terima.length && !setoran.length ? '<li>Belum ada riwayat.</li>' : ''}</ul></section>`;
  res.html(halaman({ judul: a.nama, kini: '/admin/konsinyasi', sesi, isi }));
}

function setor(req, res, sesi, id) {
  const k = req.form.kolom;
  try {
    const jumlah = angka(k.jumlah), tanggal = tanggalSah(k.tanggal), cara = k.cara === 'transfer' ? 'transfer' : 'tunai';
    const sid = transaksi(() => {
      const a = db.prepare('SELECT * FROM agen WHERE id = ?').get(id);
      if (!a) throw new Error('Agent tidak ditemukan.');
      const sisa = ringkasAgen(id).sisa;
      if (jumlah <= 0 || jumlah > sisa) throw new Error(`Jumlah setoran harus antara Rp1 dan ${rupiah(sisa)}.`);
      if (!tanggal || tanggal > hariIni()) throw new Error('Tanggal setoran tidak valid.');
      const no = nomor('ST', 'titipan_setoran', tanggal);
      const r = db.prepare('INSERT INTO titipan_setoran (agen_id, nomor, tanggal, jumlah, cara, dibuat_oleh) VALUES (?, ?, ?, ?, ?, ?)').run(id, no, tanggal, jumlah, cara, sesi.pengguna.id);
      catatJurnal({ tanggal, keterangan: `Setoran konsinyasi ${a.nama} ${no}`, sumber: 'setor_konsinyasi', sumberId: Number(r.lastInsertRowid), oleh: sesi.pengguna.id,
        baris: [{ akun: '2-102', debit: jumlah }, { akun: AKUN[cara], kredit: jumlah }] });
      log(sesi.pengguna.id, 'konsinyasi.setor', { id, jumlah });
      return Number(r.lastInsertRowid);
    });
    res.alih(`/admin/konsinyasi/setoran/${sid}/dokumen`);
  } catch (e) { res.alih(`/admin/konsinyasi/agen/${id}?galat=${encodeURIComponent(e.message)}`); }
}

function retur(req, res, sesi, id) {
  const k = req.form.kolom;
  try {
    transaksi(() => {
      const b = db.prepare('SELECT b.*, p.agen_id, p.nama FROM batch b JOIN produk p ON p.id = b.produk_id WHERE b.id = ?').get(Number(k.batch_id));
      if (!b || b.agen_id !== id) throw new Error('Batch tidak ditemukan untuk agent ini.');
      const n = angka(k.jumlah);
      if (n <= 0 || n > b.jumlah) throw new Error(`Jumlah retur ${b.nama} harus antara 1 dan ${b.jumlah}.`);
      db.prepare('UPDATE batch SET jumlah = jumlah - ? WHERE id = ?').run(n, b.id);
      db.prepare('INSERT INTO titipan_retur (agen_id, nomor, tanggal, produk_id, batch_id, jumlah, dibuat_oleh) VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, nomor('RT', 'titipan_retur', hariIni()), hariIni(), b.produk_id, b.id, n, sesi.pengguna.id);
      log(sesi.pengguna.id, 'konsinyasi.retur', { batch: b.id, n });
    });
    res.alih(`/admin/konsinyasi/agen/${id}?pesan=${encodeURIComponent('Retur tercatat. Stok titipan dikurangi.')}`);
  } catch (e) { res.alih(`/admin/konsinyasi/agen/${id}?galat=${encodeURIComponent(e.message)}`); }
}

// ---------- dokumen ----------
function bungkus(res, judul, kembali, tubuh) {
  const P = profil();
  const kop = `<header class="dok__kop"><img src="/aset/img/logo-512.png" alt="" width="56" height="56"><div><b>${esc(P.nama)}</b>${P.alamat ? `<span>${esc(P.alamat)}</span>` : ''}${P.telepon ? `<span>Telp. ${esc(P.telepon)}</span>` : ''}${P.sipa ? `<span>SIPA ${esc(P.sipa)}</span>` : ''}</div></header>`;
  const ttd = (kiri) => `<div class="dok__ttd-dua"><div class="dok__ttd"><span>${esc(kiri)}</span><span class="dok__ttd-ruang"></span><span class="dok__ttd-nama">&nbsp;</span></div>
    <div class="dok__ttd"><span>${esc(P.nama)}</span><span class="dok__ttd-ruang">${P.ttd ? `<img src="/foto/${esc(P.ttd)}" alt="Tanda tangan">` : ''}</span><span class="dok__ttd-nama">${esc(P.apoteker || P.nama)}</span><span class="dok__ttd-jabatan">${P.apoteker ? 'Apoteker Penanggung Jawab' : ''}</span></div></div>`;
  res.html(halamanPolos({ judul, kepala: '<link rel="stylesheet" href="/aset/css/dokumen.css">', isi: `
    <div class="dok-bilah"><a class="tombol tombol--sekunder tombol--kembali" href="${kembali}">Kembali</a><button class="tombol tombol--primer" type="button" id="cetak">Cetak / Simpan PDF</button></div>
    <article class="dok">${kop}${tubuh(ttd)}</article><script src="/aset/js/cetak.js"></script>` }));
}

function dokTerima(req, res, sesi, id) {
  const t = db.prepare('SELECT t.*, a.nama agen FROM titipan_terima t JOIN agen a ON a.id = t.agen_id WHERE t.id = ?').get(id);
  if (!t) return res.alih('/admin/konsinyasi');
  const b = db.prepare('SELECT tb.*, p.nama, p.satuan, p.harga_jual, bt.no_batch, bt.kedaluwarsa FROM titipan_terima_baris tb JOIN produk p ON p.id = tb.produk_id JOIN batch bt ON bt.id = tb.batch_id WHERE terima_id = ?').all(id);
  const total = b.reduce((s, x) => s + x.jumlah * x.harga_agen, 0);
  bungkus(res, `Tanda terima ${t.nomor}`, `/admin/konsinyasi/agen/${t.agen_id}`, (ttd) => `
    <h1>TANDA TERIMA BARANG TITIPAN</h1>
    <dl class="dok__meta"><dt>Nomor</dt><dd>${esc(t.nomor)}</dd><dt>Tanggal</dt><dd>${tgl(t.tanggal)}</dd><dt>Dari Agent</dt><dd>${esc(t.agen)}</dd></dl>
    <table class="dok__tabel"><thead><tr><th>Barang</th><th class="kanan">Jml</th><th>Batch / ED</th><th class="kanan">Harga Agent</th><th class="kanan">Nilai</th></tr></thead><tbody>
    ${b.map(x => `<tr><td>${esc(x.nama)}</td><td class="kanan">${x.jumlah} ${esc(x.satuan)}</td><td>${esc(x.no_batch || '-')} / ${tgl(x.kedaluwarsa)}</td><td class="kanan">${rupiah(x.harga_agen)}</td><td class="kanan">${rupiah(x.jumlah * x.harga_agen)}</td></tr>`).join('')}
    </tbody><tfoot><tr class="dok__total"><td colspan="4" class="dok__label">Total Nilai Titipan</td><td class="kanan">${rupiah(total)}</td></tr></tfoot></table>
    <p class="dok__kecil">Barang tetap milik agent sampai terjual. Hasil penjualan disetorkan sesuai harga agent; barang yang tidak laku dapat diretur.${t.catatan ? ' Catatan: ' + esc(t.catatan) : ''}</p>
    ${ttd('Yang menyerahkan,')}`);
}

function dokSetoran(req, res, sesi, id) {
  const s = db.prepare('SELECT s.*, a.nama agen FROM titipan_setoran s JOIN agen a ON a.id = s.agen_id WHERE s.id = ?').get(id);
  if (!s) return res.alih('/admin/konsinyasi');
  const sebelum = db.prepare('SELECT MAX(tanggal) t FROM titipan_setoran WHERE agen_id = ? AND id < ?').get(s.agen_id, id).t || '0000-01-01';
  const r = ringkasAgen(s.agen_id, tambahHari(sebelum === '0000-01-01' ? '2000-01-01' : sebelum, 1), s.tanggal);
  const { terbilang } = require('./penjualan');
  bungkus(res, `Bukti setoran ${s.nomor}`, `/admin/konsinyasi/agen/${s.agen_id}`, (ttd) => `
    <h1>BUKTI SETORAN KONSINYASI</h1>
    <dl class="dok__meta"><dt>Nomor</dt><dd>${esc(s.nomor)}</dd><dt>Tanggal</dt><dd>${tgl(s.tanggal)}</dd><dt>Kepada Agent</dt><dd>${esc(s.agen)}</dd><dt>Cara Bayar</dt><dd>${s.cara === 'tunai' ? 'Tunai' : 'Transfer'}</dd></dl>
    ${r.laku.length ? `<table class="dok__tabel"><thead><tr><th>Barang Terjual</th><th class="kanan">Jml</th><th class="kanan">Hak Agent</th></tr></thead><tbody>
    ${r.laku.map(x => `<tr><td>${esc(x.nama)}</td><td class="kanan">${x.jumlah} ${esc(x.satuan)}</td><td class="kanan">${rupiah(x.kewajiban)}</td></tr>`).join('')}</tbody></table>` : ''}
    <p class="dok__nominal">${rupiah(s.jumlah)}</p><p class="dok__kecil">Terbilang: ${esc(terbilang(s.jumlah))}</p>
    ${ttd('Diterima oleh Agent,')}`);
}

function dokLaporan(req, res, sesi, id) {
  const a = db.prepare('SELECT * FROM agen WHERE id = ?').get(id);
  if (!a) return res.alih('/admin/konsinyasi');
  const dari = tanggalSah(req.query.get('dari')) || hariIni().slice(0, 8) + '01', sampai = tanggalSah(req.query.get('sampai')) || hariIni();
  const r = ringkasAgen(id, dari, sampai);
  const omzet = r.laku.reduce((s, x) => s + x.omzet, 0), kw = r.laku.reduce((s, x) => s + x.kewajiban, 0);
  bungkus(res, `Laporan konsinyasi ${a.nama}`, `/admin/konsinyasi/agen/${id}`, (ttd) => `
    <h1>LAPORAN PENJUALAN KONSINYASI</h1>
    <dl class="dok__meta"><dt>Agent</dt><dd>${esc(a.nama)}</dd><dt>Periode</dt><dd>${tgl(dari)} – ${tgl(sampai)}</dd></dl>
    <table class="dok__tabel"><thead><tr><th>Barang</th><th class="kanan">Laku</th><th class="kanan">Hak Agent</th></tr></thead><tbody>
    ${r.laku.map(x => `<tr><td>${esc(x.nama)}</td><td class="kanan">${x.jumlah} ${esc(x.satuan)}</td><td class="kanan">${rupiah(x.kewajiban)}</td></tr>`).join('') || '<tr><td colspan="3">Tidak ada penjualan.</td></tr>'}
    </tbody><tfoot><tr class="dok__total"><td colspan="2" class="dok__label">Total Hak Agent</td><td class="kanan">${rupiah(kw)}</td></tr></tfoot></table>
    <h2 class="dok__sub">Sisa Stok Titipan</h2>
    <table class="dok__tabel"><tbody>${r.stok.map(b => `<tr><td>${esc(b.nama)}</td><td>${esc(b.no_batch || '-')} / ED ${tgl(b.kedaluwarsa)}</td><td class="kanan">${b.jumlah} ${esc(b.satuan)}</td></tr>`).join('') || '<tr><td>Tidak ada sisa stok.</td></tr>'}</tbody></table>
    <p class="dok__kecil">Saldo belum disetor per hari ini: ${rupiah(Math.max(0, ringkasAgen(id).sisa))}.</p>
    ${ttd('Agen,')}`);
  void omzet;
}

module.exports = { daftar, formTerima, simpanTerima, agenRinci, setor, retur, dokTerima, dokSetoran, dokLaporan, ringkasAgen, statusSetor };
