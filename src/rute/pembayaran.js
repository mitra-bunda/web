'use strict';
// Metode Pembayaran: rekening bank dan QRIS apotek yang diisi manual oleh admin, lalu ditampilkan kepada
// Customer saat pesanan menunggu pembayaran atau transaksi kasir menunggu bukti transfer.
// Disimpan di tabel pengaturan: bayar.rekening (JSON), bayar.qris (nama berkas di FOTO_DIR), bayar.catatan.
const { transaksi, pengaturan, setelPengaturan, log } = require('../db');
const { halaman } = require('../views/tata-letak');
const { esc, rupiah } = require('../views/util');
const { simpanFoto, hapusFoto, kirimFoto } = require('./produk');

const MAKS = 5;

function metodeBayar() {
  let rekening = [];
  try { rekening = JSON.parse(pengaturan('bayar.rekening', '[]')); } catch {}
  if (!Array.isArray(rekening)) rekening = [];
  return { rekening, qris: pengaturan('bayar.qris', ''), qrisNama: pengaturan('bayar.qris_nama', ''), catatan: pengaturan('bayar.catatan', '') };
}
const adaMetode = (m = metodeBayar()) => m.rekening.length > 0 || !!m.qris;

// Blok informasi pembayaran untuk halaman Customer.
function infoBayar({ total = 0, nomor = '' } = {}) {
  const m = metodeBayar();
  if (!adaMetode(m)) return '';
  return `<div class="m-bayar">
  <p class="m-bayar__judul">Cara Pembayaran${total ? `<b>${rupiah(total)}</b>` : ''}</p>
  ${m.rekening.length ? `<ul class="m-bayar__rek">${m.rekening.map(r => `<li><span>${esc(r.bank)}</span><b>${esc(r.nomor)}</b><small>a.n. ${esc(r.nama)}</small>
    <button type="button" class="m-salin" data-salin="${esc(r.nomor.replace(/\D/g, ''))}">Salin Nomor</button></li>`).join('')}</ul>` : ''}
  ${m.qris ? `<figure class="m-bayar__qris"><img src="/gambar/qris/${esc(m.qris)}" alt="Kode QRIS ${esc(m.qrisNama || 'apotek')}" width="320" height="320" loading="lazy">
    <figcaption>Pindai QRIS${m.qrisNama ? ` a.n. ${esc(m.qrisNama)}` : ''} dengan aplikasi bank atau dompet digital. <a href="/gambar/qris/${esc(m.qris)}" download="qris-apotek">Unduh QRIS</a></figcaption></figure>` : ''}
  <p class="m-bayar__catatan">${nomor ? `Tulis <b>${esc(nomor)}</b> di berita transfer bila memungkinkan. ` : ''}${m.catatan ? esc(m.catatan) : 'Pastikan nominal sesuai total, lalu unggah foto bukti transfer di bawah.'}</p>
</div>`;
}

function tampil(req, res, sesi, { galat = '', pesan = String(req.query?.get('pesan') || '').slice(0, 200), status = 200 } = {}) {
  const m = metodeBayar();
  const baris = Array.from({ length: MAKS }, (_, i) => m.rekening[i] || { bank: '', nomor: '', nama: '' });
  const isi = `
    <div class="adm-judul"><h1>Metode Pembayaran</h1></div>
    ${pesan ? `<p class="pemberitahuan" role="status">${esc(pesan)}</p>` : ''}
    ${galat ? `<p class="pemberitahuan pemberitahuan--galat" role="alert">${esc(galat)}</p>` : ''}
    <p class="petunjuk">Rekening dan QRIS di halaman ini ditampilkan kepada Customer saat pesanan menunggu pembayaran dan saat transaksi kasir menunggu bukti transfer. Periksa kembali nomor rekening sebelum menyimpan.</p>
    <form class="adm-panel formulir" method="post" action="/admin/pengaturan/pembayaran" data-konfirmasi="Simpan rekening dan catatan pembayaran? Customer akan melihat data ini.">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      <h2 class="sub-judul">Rekening Bank</h2>
      <p class="petunjuk">Isi hingga ${MAKS} rekening. Kosongkan baris yang tidak dipakai.</p>
      ${baris.map((r, i) => `<fieldset class="rekening-baris"><legend>Rekening ${i + 1}</legend>
        <label class="medan"><span>Nama Bank</span><input name="bank[]" maxlength="40" value="${esc(r.bank)}" placeholder="Contoh: BRI"></label>
        <label class="medan"><span>Nomor Rekening</span><input name="nomor[]" maxlength="30" inputmode="numeric" value="${esc(r.nomor)}"></label>
        <label class="medan"><span>Atas Nama</span><input name="nama[]" maxlength="60" value="${esc(r.nama)}"></label></fieldset>`).join('')}
      <h2 class="sub-judul">Catatan Pembayaran</h2>
      <label class="medan"><span>Catatan untuk Customer (Opsional)</span><textarea name="catatan" maxlength="200" placeholder="Contoh: Transfer sesuai total hingga digit terakhir agar mudah diperiksa.">${esc(m.catatan)}</textarea></label>
      <div class="formulir__aksi"><button class="tombol tombol--primer" type="submit">Simpan Rekening</button></div>
    </form>
    <form class="adm-panel formulir" method="post" action="/admin/pengaturan/pembayaran/qris" enctype="multipart/form-data" data-konfirmasi="Simpan gambar QRIS ini? Customer akan memindai QRIS ini untuk membayar.">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      <h2 class="sub-judul">QRIS</h2>
      <p class="petunjuk">Unggah gambar QRIS statis dari bank atau penyedia pembayaran apotek. Gunakan JPG, PNG, atau WebP hingga 5 MB. Pastikan seluruh kode terlihat jelas.</p>
      ${m.qris ? `<span class="pratinjau-foto"><img src="/gambar/qris/${esc(m.qris)}" alt="QRIS yang sedang dipakai"></span>` : '<p class="petunjuk">Belum ada QRIS.</p>'}
      <label class="medan"><span>Nama Merchant QRIS (Opsional)</span><input name="qris_nama" maxlength="60" value="${esc(m.qrisNama)}"></label>
      <label class="medan"><span>Gambar QRIS</span><input type="file" name="qris" accept="image/jpeg,image/png,image/webp"></label>
      <div class="formulir__aksi"><button class="tombol tombol--primer" type="submit">Simpan QRIS</button></div>
    </form>
    ${m.qris ? `<form class="adm-panel formulir" method="post" action="/admin/pengaturan/pembayaran/qris-hapus" data-konfirmasi="Hapus QRIS? Customer tidak akan melihat QRIS lagi.">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}"><button class="tombol tombol--sekunder" type="submit">Hapus QRIS</button></form>` : ''}`;
  res.html(halaman({ judul: 'Metode Pembayaran', kini: '/admin/pengaturan', sesi, isi }), status);
}

const daftar = (v) => (Array.isArray(v) ? v : v === undefined ? [] : [v]).map(x => String(x || '').trim());

function simpan(req, res, sesi) {
  const k = req.form.kolom;
  const bank = daftar(k.bank), nomor = daftar(k.nomor), nama = daftar(k.nama);
  const rekening = [];
  for (let i = 0; i < Math.min(MAKS, Math.max(bank.length, nomor.length, nama.length)); i++) {
    const r = { bank: bank[i] || '', nomor: nomor[i] || '', nama: nama[i] || '' };
    if (!r.bank && !r.nomor && !r.nama) continue;
    if (!r.bank || !r.nomor || !r.nama) return tampil(req, res, sesi, { galat: `Lengkapi nama bank, nomor rekening, dan atas nama pada Rekening ${i + 1}.`, status: 400 });
    if (!/^[0-9][0-9 .-]{4,28}$/.test(r.nomor)) return tampil(req, res, sesi, { galat: `Nomor rekening pada Rekening ${i + 1} hanya boleh berisi angka, spasi, titik, atau tanda hubung.`, status: 400 });
    rekening.push({ bank: r.bank.slice(0, 40), nomor: r.nomor.slice(0, 30), nama: r.nama.slice(0, 60) });
  }
  const catatan = String(k.catatan || '').trim().slice(0, 200);
  transaksi(() => {
    setelPengaturan('bayar.rekening', JSON.stringify(rekening));
    setelPengaturan('bayar.catatan', catatan);
    log(sesi.pengguna.id, 'pengaturan.pembayaran', { rekening: rekening.length });
  });
  res.alih('/admin/pengaturan/pembayaran?pesan=' + encodeURIComponent('Rekening dan catatan pembayaran disimpan.'));
}

function simpanQris(req, res, sesi) {
  const nama = String(req.form.kolom.qris_nama || '').trim().slice(0, 60);
  const lama = pengaturan('bayar.qris', '');
  let baru = null;
  try {
    const f = req.form.berkas.qris;
    baru = f?.data.length ? simpanFoto(f) : null;
    if (!baru && !lama) return tampil(req, res, sesi, { galat: 'Pilih gambar QRIS terlebih dahulu.', status: 400 });
    transaksi(() => {
      if (baru) setelPengaturan('bayar.qris', baru);
      setelPengaturan('bayar.qris_nama', nama);
      log(sesi.pengguna.id, 'pengaturan.qris', null);
    });
  } catch (e) {
    hapusFoto(baru);
    return tampil(req, res, sesi, { galat: e.message, status: 400 });
  }
  if (baru && lama) try { hapusFoto(lama); } catch {}
  res.alih('/admin/pengaturan/pembayaran?pesan=' + encodeURIComponent('QRIS disimpan.'));
}

function hapusQris(req, res, sesi) {
  const lama = pengaturan('bayar.qris', '');
  transaksi(() => { setelPengaturan('bayar.qris', ''); log(sesi.pengguna.id, 'pengaturan.qris_hapus', null); });
  if (lama) try { hapusFoto(lama); } catch {}
  res.alih('/admin/pengaturan/pembayaran?pesan=' + encodeURIComponent('QRIS dihapus.'));
}

// Gambar QRIS dibuka hanya untuk berkas QRIS yang sedang dipakai.
function gambarQris(req, res, nama) {
  const q = pengaturan('bayar.qris', '');
  if (!q || nama !== q) { res.writeHead(404); return res.end(); }
  kirimFoto(req, res, q);
}

module.exports = { metodeBayar, adaMetode, infoBayar, tampil, simpan, simpanQris, hapusQris, gambarQris };
