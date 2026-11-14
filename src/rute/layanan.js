'use strict';
// Pengaturan layanan jasa dan harganya untuk situs publik. Harga kosong = tidak ditampilkan, 0 = Gratis.
const { db, log, transaksi } = require('../db');
const { halaman } = require('../views/tata-letak');
const { esc, rupiah } = require('../views/util');

const IKON = { kolesterol: 'Kolesterol', glukosa: 'Gula Darah', urat: 'Asam Urat', tensi: 'Tekanan Darah', konsultasi: 'Konsultasi', resep: 'Resep' };
const arr = (v) => [].concat(v ?? []);
const hargaDari = (v) => { const t = String(v ?? '').trim(); if (t === '') return null; const bersih = t.replace(/^rp\s*/i, '').replace(/[.\s]/g, ''); return /^\d{1,10}$/.test(bersih) && Number(bersih) <= 1e9 ? Number(bersih) : NaN; };

function daftar(req, res, sesi, galat = '') {
  const semua = db.prepare('SELECT * FROM layanan ORDER BY urutan, id').all();
  const pesan = req.query.get('pesan');
  const pilihIkon = (nilai) => Object.entries(IKON).map(([k, v]) => `<option value="${k}"${k === nilai ? ' selected' : ''}>${v}</option>`).join('');
  const isi = `
    <div class="adm-judul"><h1>Layanan dan Harga</h1><a class="tombol tombol--sekunder" href="/#layanan" target="_blank" rel="noopener">Lihat di Situs</a></div>
    ${pesan ? `<p class="pemberitahuan" role="status">${esc(pesan)}</p>` : ''}${galat ? `<p class="pemberitahuan pemberitahuan--galat" role="alert">${esc(galat)}</p>` : ''}
    <form method="post" action="/admin/layanan" class="adm-panel formulir" data-konfirmasi="Simpan perubahan layanan dan harga? Situs publik langsung diperbarui.">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      <p class="petunjuk">Kosongkan harga bila tidak ingin menampilkannya di situs. Isi 0 untuk layanan gratis.</p>
      ${semua.map(l => `<fieldset class="medan-grup kartu-layanan"><legend>${esc(l.nama)}</legend>
        <input type="hidden" name="id[]" value="${l.id}">
        <div class="baris-2"><label class="medan"><span>Nama Layanan</span><input name="nama[]" maxlength="60" value="${esc(l.nama)}" required></label>
        <label class="medan"><span>Harga (Rp)</span><input name="harga[]" inputmode="numeric" maxlength="12" value="${l.harga ?? ''}" placeholder="Kosong = tidak ditampilkan"></label></div>
        <label class="medan"><span>Deskripsi</span><input name="deskripsi[]" maxlength="160" value="${esc(l.deskripsi)}"></label>
        <div class="baris-2"><label class="medan"><span>Ikon</span><select name="ikon[]">${pilihIkon(l.ikon)}</select></label>
        <label class="medan"><span>Tampil di Situs</span><select name="tampil[]"><option value="1"${l.tampil ? ' selected' : ''}>Tampilkan</option><option value="0"${l.tampil ? '' : ' selected'}>Sembunyikan</option></select></label></div>
        <p class="petunjuk">Saat ini: ${l.harga === null ? 'harga tidak ditampilkan' : l.harga === 0 ? 'Gratis' : rupiah(l.harga)}${l.tampil ? '' : ', disembunyikan'}.</p>
      </fieldset>`).join('')}
      <button class="tombol tombol--primer" type="submit">Simpan Semua</button>
    </form>
    <form method="post" action="/admin/layanan/baru" class="adm-panel formulir">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}"><h2>Tambah Layanan</h2>
      <div class="baris-2"><label class="medan"><span>Nama Layanan</span><input name="nama" maxlength="60" required></label>
      <label class="medan"><span>Harga (Rp)</span><input name="harga" inputmode="numeric" maxlength="12"></label></div>
      <label class="medan"><span>Deskripsi</span><input name="deskripsi" maxlength="160"></label>
      <label class="medan"><span>Ikon</span><select name="ikon">${pilihIkon('konsultasi')}</select></label>
      <button class="tombol tombol--sekunder" type="submit">Tambah Layanan</button>
    </form>`;
  res.html(halaman({ judul: 'Layanan dan Harga', kini: '/admin/layanan', sesi, isi }), galat ? 422 : 200);
}

function simpan(req, res, sesi) {
  const k = req.form.kolom;
  const ids = arr(k.id).map(Number);
  try {
    const data = ids.map((id, i) => {
      const nama = String(arr(k.nama)[i] || '').trim().slice(0, 60);
      const harga = hargaDari(arr(k.harga)[i]);
      if (nama.length < 3) throw new Error('Nama layanan minimal 3 huruf.');
      if (Number.isNaN(harga)) throw new Error(`Harga ${nama} tidak valid.`);
      return { id, nama, harga, deskripsi: String(arr(k.deskripsi)[i] || '').trim().slice(0, 160), ikon: IKON[arr(k.ikon)[i]] ? arr(k.ikon)[i] : 'konsultasi', tampil: arr(k.tampil)[i] === '0' ? 0 : 1 };
    });
    const upd = db.prepare('UPDATE layanan SET nama = ?, deskripsi = ?, harga = ?, ikon = ?, tampil = ? WHERE id = ?');
    try { transaksi(() => { for (const d of data) upd.run(d.nama, d.deskripsi, d.harga, d.ikon, d.tampil, d.id); }); }
    catch (e) { throw /UNIQUE/.test(e.message) ? new Error('Nama layanan tidak boleh sama.') : e; }
    log(sesi.pengguna.id, 'layanan.simpan', { jumlah: data.length });
    res.alih('/admin/layanan?pesan=' + encodeURIComponent('Layanan dan harga tersimpan.'));
  } catch (e) { daftar(req, res, sesi, e.message); }
}

function tambah(req, res, sesi) {
  const k = req.form.kolom;
  const nama = String(k.nama || '').trim().slice(0, 60); const harga = hargaDari(k.harga);
  if (nama.length < 3 || Number.isNaN(harga)) return daftar(req, res, sesi, 'Isi nama (minimal 3 huruf) dan harga yang valid.');
  try {
    const urut = db.prepare('SELECT COALESCE(MAX(urutan),0) + 1 n FROM layanan').get().n;
    db.prepare('INSERT INTO layanan (nama, deskripsi, harga, ikon, urutan) VALUES (?, ?, ?, ?, ?)').run(nama, String(k.deskripsi || '').trim().slice(0, 160), harga, IKON[k.ikon] ? k.ikon : 'konsultasi', urut);
  } catch { return daftar(req, res, sesi, 'Nama layanan sudah ada.'); }
  log(sesi.pengguna.id, 'layanan.tambah', { nama });
  res.alih('/admin/layanan?pesan=' + encodeURIComponent('Layanan ditambahkan.'));
}

module.exports = { daftar, simpan, tambah };
