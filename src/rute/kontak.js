'use strict';
const { db, log } = require('../db');
const { halaman } = require('../views/tata-letak');
const { esc } = require('../views/util');
const { ikon } = require('../views/ikon');

const teks = (v, n) => String(v || '').trim().slice(0, n) || null;

function halamanKontak(req, res, sesi, galat = '') {
  const tab = req.query.get('tab') === 'agen' ? 'agen' : 'pelanggan';
  const pesan = req.query.get('pesan');
  const pelanggan = db.prepare('SELECT * FROM pelanggan WHERE aktif = 1 ORDER BY nama').all();
  const agen = db.prepare('SELECT * FROM agen WHERE aktif = 1 ORDER BY nama').all();
  const daftar = tab === 'agen' ? agen : pelanggan;
  const isi = `
    <div class="adm-judul"><h1>Pelanggan dan agen</h1></div>
    ${pesan ? `<p class="pemberitahuan" role="status">${esc(pesan)}</p>` : ''}${galat ? `<p class="pemberitahuan pemberitahuan--galat" role="alert">${esc(galat)}</p>` : ''}
    <nav class="tab" aria-label="Jenis kontak"><a href="/admin/kontak"${tab === 'pelanggan' ? ' aria-current="page"' : ''}>Pelanggan (${pelanggan.length})</a><a href="/admin/kontak?tab=agen"${tab === 'agen' ? ' aria-current="page"' : ''}>Agen (${agen.length})</a></nav>
    <form class="adm-panel formulir" method="post" action="/admin/kontak?tab=${tab}">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}"><input type="hidden" name="tab" value="${tab}">
      <h2 class="sub-judul">${tab === 'agen' ? 'Tambah agen tetap' : 'Tambah pelanggan tetap'}</h2>
      <div class="formulir__grid">
        <label class="medan"><span>Nama ${tab === 'agen' ? 'agen / perusahaan' : 'pelanggan / instansi'}</span><input name="nama" required minlength="3" maxlength="80"></label>
        ${tab === 'agen' ? '<label class="medan"><span>Jadwal setor (hari)</span><input name="jadwal" inputmode="numeric" value="30"></label>'
          : '<label class="medan"><span>Jenis</span><select name="jenis"><option value="perorangan">Perorangan</option><option value="perusahaan">Perusahaan / instansi</option></select></label>'}
        <label class="medan"><span>Telepon</span><input name="telepon" inputmode="tel" maxlength="30"></label>
        ${tab === 'agen' ? '' : '<label class="medan medan--lebar"><span>Alamat</span><input name="alamat" maxlength="160"></label>'}
      </div>
      <div class="formulir__aksi"><button class="tombol tombol--primer" type="submit">${ikon('plus')}Simpan</button></div>
    </form>
    <section class="adm-panel">${daftar.length ? `<ul class="daftar-batch">${daftar.map(d => `<li><b>${esc(d.nama)}</b>${d.jenis ? `<span>${d.jenis === 'perusahaan' ? 'Perusahaan / instansi' : 'Perorangan'}</span>` : `<span>Setor tiap ${d.jadwal_setor_hari} hari</span>`}${d.telepon ? `<span>${esc(d.telepon)}</span>` : ''}${d.alamat ? `<span>${esc(d.alamat)}</span>` : ''}${tab === 'agen' ? `<a class="tautan-kecil" href="/admin/konsinyasi/agen/${d.id}">Lihat</a>` : ''}</li>`).join('')}</ul>`
      : `<p class="petunjuk">Belum ada ${tab === 'agen' ? 'agen' : 'pelanggan tetap'}.</p>`}</section>`;
  res.html(halaman({ judul: 'Pelanggan dan agen', kini: '/admin/pengaturan', sesi, isi }), galat ? 422 : 200);
}

function simpanKontak(req, res, sesi) {
  const k = req.form.kolom;
  const tab = k.tab === 'agen' ? 'agen' : 'pelanggan';
  const nama = teks(k.nama, 80);
  try {
    if (!nama || nama.length < 3) throw new Error('Nama minimal 3 huruf.');
    if (tab === 'agen') db.prepare('INSERT INTO agen (nama, telepon, jadwal_setor_hari) VALUES (?, ?, ?)').run(nama, teks(k.telepon, 30), Math.min(180, Math.max(1, Number(k.jadwal) || 30)));
    else db.prepare('INSERT INTO pelanggan (nama, jenis, alamat, telepon) VALUES (?, ?, ?, ?)').run(nama, k.jenis === 'perusahaan' ? 'perusahaan' : 'perorangan', teks(k.alamat, 160), teks(k.telepon, 30));
    log(sesi.pengguna.id, 'kontak.tambah', { tab, nama });
    res.alih(`/admin/kontak?tab=${tab}&pesan=${encodeURIComponent(nama + ' tersimpan.')}`);
  } catch (e) {
    req.query.set('tab', tab);
    halamanKontak(req, res, sesi, /UNIQUE/.test(e.message) ? `${nama} sudah terdaftar.` : e.message);
  }
}

module.exports = { halamanKontak, simpanKontak };
