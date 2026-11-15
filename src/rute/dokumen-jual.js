'use strict';
// Dokumen tambahan penjualan: etiket obat (putih = obat dalam, biru = obat luar), salinan resep, surat jalan.
// Aturan pakai hanya diisi apoteker; aplikasi tidak menyarankan dosis.
const { db, log } = require('../db');
const { halaman, halamanPolos } = require('../views/tata-letak');
const { esc, tgl } = require('../views/util');
const { profil } = require('./pengaturan');
const { ambil } = require('./penjualan');

const kop = (P) => `<header class="dok__kop"><img src="/aset/img/logo-512.png" alt="" width="56" height="56"><div><b>${esc(P.nama)}</b>${P.alamat ? `<span>${esc(P.alamat)}</span>` : ''}${P.telepon ? `<span>Telp. ${esc(P.telepon)}</span>` : ''}${P.apoteker ? `<span>Apoteker: ${esc(P.apoteker)}</span>` : ''}${P.sipa ? `<span>SIPA ${esc(P.sipa)}</span>` : ''}</div></header>`;
const cetak = (res, judul, kembali, isi, kelas = '') => res.html(halamanPolos({ judul, kepala: '<link rel="stylesheet" href="/aset/css/dokumen.css">', isi: `
  <div class="dok-bilah"><a class="tombol tombol--sekunder tombol--kembali" href="${kembali}">Kembali</a><button class="tombol tombol--primer" type="button" id="cetak">Cetak / Simpan PDF</button></div>
  ${kelas === 'polos' ? isi : `<article class="dok dok--lebar">${isi}</article>`}<script src="/aset/js/cetak.js"></script>` }));

const barisProduk = (id) => db.prepare(`SELECT pb.produk_id, p.nama, p.satuan, p.golongan, SUM(pb.jumlah) jumlah, e.jenis, e.aturan, e.keterangan
  FROM penjualan_baris pb JOIN produk p ON p.id = pb.produk_id LEFT JOIN etiket e ON e.penjualan_id = pb.penjualan_id AND e.produk_id = pb.produk_id
  WHERE pb.penjualan_id = ? GROUP BY pb.produk_id ORDER BY MIN(pb.id)`).all(id);

function formEtiket(req, res, sesi, id, galat = '') {
  const p = ambil(id); if (!p) return res.alih('/admin/penjualan/riwayat');
  const b = barisProduk(id);
  const isi = `<div class="adm-judul"><h1>Etiket Obat <span>${esc(p.nomor)}</span></h1></div>
    ${galat ? `<p class="pemberitahuan pemberitahuan--galat" role="alert">${esc(galat)}</p>` : ''}
    <form method="post" action="/admin/penjualan/${id}/etiket" class="adm-panel formulir">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      <p class="petunjuk">Diisi oleh apoteker sesuai resep atau hasil konsultasi. Kosongkan aturan pakai untuk produk yang tidak perlu etiket.</p>
      ${b.map(x => `<fieldset class="medan-grup"><legend>${esc(x.nama)} (${x.jumlah} ${esc(x.satuan)})</legend>
        <input type="hidden" name="produk_id[]" value="${x.produk_id}">
        <div class="baris-2"><label class="medan"><span>Jenis Etiket</span><select name="jenis[]"><option value="dalam"${x.jenis !== 'luar' ? ' selected' : ''}>Putih, Obat Dalam</option><option value="luar"${x.jenis === 'luar' ? ' selected' : ''}>Biru, Obat Luar</option></select></label>
        <label class="medan"><span>Aturan Pakai</span><input name="aturan[]" maxlength="60" value="${esc(x.aturan || '')}"></label></div>
        <label class="medan"><span>Keterangan (Opsional)</span><input name="keterangan[]" maxlength="80" value="${esc(x.keterangan || '')}"></label></fieldset>`).join('')}
      <div class="baris-aksi"><a class="tombol tombol--sekunder tombol--kembali" href="/admin/penjualan/${id}">Kembali</a><button class="tombol tombol--primer" type="submit">Simpan dan Cetak Etiket</button></div>
    </form>`;
  res.html(halaman({ judul: 'Etiket Obat', kini: '/admin/penjualan', sesi, isi }), galat ? 422 : 200);
}

function simpanEtiket(req, res, sesi, id) {
  const p = ambil(id); if (!p) return res.alih('/admin/penjualan/riwayat');
  const k = req.form.kolom; const arr = (v) => [].concat(v ?? []);
  const ids = arr(k.produk_id).map(Number), jenis = arr(k.jenis), aturan = arr(k.aturan), ket = arr(k.keterangan);
  const sah = new Set(barisProduk(id).map(x => x.produk_id));
  const hapus = db.prepare('DELETE FROM etiket WHERE penjualan_id = ? AND produk_id = ?');
  const simpan = db.prepare('INSERT INTO etiket (penjualan_id, produk_id, jenis, aturan, keterangan) VALUES (?, ?, ?, ?, ?) ON CONFLICT(penjualan_id, produk_id) DO UPDATE SET jenis = excluded.jenis, aturan = excluded.aturan, keterangan = excluded.keterangan');
  let n = 0;
  ids.forEach((pid, i) => {
    if (!sah.has(pid)) return;
    const a = String(aturan[i] || '').trim().slice(0, 60);
    if (!a) return hapus.run(id, pid);
    simpan.run(id, pid, jenis[i] === 'luar' ? 'luar' : 'dalam', a, String(ket[i] || '').trim().slice(0, 80) || null); n++;
  });
  if (!n) return formEtiket(req, res, sesi, id, 'Isi aturan pakai minimal satu produk.');
  log(sesi.pengguna.id, 'etiket.simpan', { penjualan_id: id, jumlah: n });
  res.alih(`/admin/penjualan/${id}/etiket/cetak`);
}

function cetakEtiket(req, res, sesi, id) {
  const p = ambil(id); if (!p) return res.alih('/admin/penjualan/riwayat');
  const P = profil();
  const b = barisProduk(id).filter(x => x.aturan);
  if (!b.length) return res.alih(`/admin/penjualan/${id}/etiket`);
  const pasien = p.resep?.pasien || p.pelanggan || '';
  const isi = `<div class="etiket-lembar">${b.map(x => `<section class="etiket${x.jenis === 'luar' ? ' etiket--luar' : ''}">
    <div class="etiket__kop"><img src="/aset/img/logo-512.png" alt=""><div><b>${esc(P.nama)}</b><br><small>${esc(P.alamat || '')}</small></div></div>
    <small>No. ${esc(p.nomor)} · ${tgl(p.tanggal)}${P.apoteker ? ` · Apt. ${esc(P.apoteker)}` : ''}</small>
    <span>Nama: ${esc(pasien) || '..................................'}</span>
    <b>${esc(x.nama)} (${x.jumlah} ${esc(x.satuan)})</b>
    <p class="etiket__aturan">${esc(x.aturan)}</p>
    ${x.keterangan ? `<span>${esc(x.keterangan)}</span>` : ''}
    <p class="etiket__jenis">${x.jenis === 'luar' ? 'OBAT LUAR, TIDAK BOLEH DIMINUM' : 'OBAT DALAM'}</p></section>`).join('')}</div>`;
  cetak(res, `Etiket ${p.nomor}`, `/admin/penjualan/${id}`, isi, 'polos');
}

function salinanResep(req, res, sesi, id) {
  const p = ambil(id); if (!p || !p.resep) return res.alih(`/admin/penjualan/${id}`);
  const P = profil(); const b = barisProduk(id);
  const isi = `${kop(P)}<h1>SALINAN RESEP</h1>
    <dl class="dok__meta"><dt>No. Resep</dt><dd>${esc(p.nomor)}</dd><dt>Dari Dokter</dt><dd>${esc(p.resep.dokter)}</dd><dt>Tanggal Resep</dt><dd>${tgl(p.resep.tanggal_resep || p.tanggal)}</dd>
      <dt>Untuk</dt><dd>${esc(p.resep.pasien)}</dd><dt>Tanggal Dibuat</dt><dd>${tgl(p.tanggal)}</dd></dl>
    <ol class="dok__resep">${b.map(x => `<li><b>R/</b> ${esc(x.nama)} No. ${x.jumlah} ${esc(x.satuan)}<br><span>S ${esc(x.aturan || '....................')}</span><em>det</em></li>`).join('')}</ol>
    <p class="dok__kecil">det = sudah diserahkan seluruhnya. Salinan ini hanya berlaku di apotek dan tidak dapat dipakai untuk menebus obat keras tanpa resep asli bila diwajibkan.</p>
    <div class="dok__ttd"><span>p.c.c.</span><span class="dok__ttd-ruang">${P.ttd ? `<img src="/foto/${esc(P.ttd)}" alt="Tanda tangan ${esc(P.apoteker)}">` : ''}</span>
      <span class="dok__ttd-nama">${esc(P.apoteker || P.nama)}</span><span class="dok__ttd-jabatan">${P.sipa ? 'SIPA ' + esc(P.sipa) : 'Apoteker Penanggung Jawab'}</span></div>`;
  log(sesi.pengguna.id, 'resep.salinan', { penjualan_id: id });
  cetak(res, `Salinan Resep ${p.nomor}`, `/admin/penjualan/${id}`, isi);
}

function suratJalan(req, res, sesi, id) {
  const p = ambil(id); if (!p) return res.alih('/admin/penjualan/riwayat');
  const P = profil();
  const isi = `${kop(P)}<h1>SURAT JALAN</h1><p class="dok__nomor">No. SJ/${esc(p.nomor)}</p>
    <dl class="dok__meta"><dt>Tanggal</dt><dd>${tgl(p.tanggal)}</dd><dt>Kepada</dt><dd>${esc(p.pelanggan || '..........................................')}${p.pelanggan_alamat ? `<br><small>${esc(p.pelanggan_alamat)}</small>` : ''}</dd><dt>Dasar</dt><dd>Nota ${esc(p.nomor)}</dd></dl>
    <table class="dok__tabel"><thead><tr><th>No.</th><th>Nama Barang</th><th class="kanan">Jumlah</th><th>Batch</th></tr></thead><tbody>
    ${p.baris.map((b, i) => `<tr><td>${i + 1}</td><td>${esc(b.nama)}</td><td class="kanan">${b.jumlah} ${esc(b.satuan)}</td><td>${esc(b.batch)}</td></tr>`).join('')}</tbody></table>
    <p class="dok__kecil">Barang diterima dalam keadaan baik dan jumlah sesuai.</p>
    <div class="dok__ttd-dua"><div class="dok__ttd"><span>Penerima</span><span class="dok__ttd-ruang"></span><span class="dok__ttd-nama">(..............................)</span></div>
      <div class="dok__ttd"><span>Pengirim</span><span class="dok__ttd-ruang"></span><span class="dok__ttd-nama">${esc(P.nama)}</span></div></div>`;
  cetak(res, `Surat Jalan ${p.nomor}`, `/admin/penjualan/${id}`, isi);
}

module.exports = { formEtiket, simpanEtiket, cetakEtiket, salinanResep, suratJalan };
