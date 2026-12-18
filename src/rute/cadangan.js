'use strict';
const { halaman } = require('../views/tata-letak');
const { esc } = require('../views/util');
const { db, log } = require('../db');
const cadangan = require('../cadangan');
const platform = require('../platform');
const KATA_PULIH = 'PULIHKAN';

function halamanCadangan(req, res, sesi) {
  if (sesi.pengguna.peran !== 'pemilik') return res.html('Hanya pemilik dapat mengelola cadangan.', 403);
  const t = cadangan.terakhir();
  const f = cadangan.fotoTerakhir();
  const wib = (w) => new Date(new Date(w).getTime() + 7 * 3600e3).toISOString().slice(0, 16).replace('T', ' ') + ' WIB';
  const pesan = req.query.get('pesan'), galat = req.query.get('galat');
  const waktu = t ? new Date(new Date(t.waktu).getTime() + 7 * 3600e3).toISOString().slice(0, 16).replace('T', ' ') + ' WIB' : '';
  const isi = `
    <div class="adm-judul"><h1>Cadangan Data</h1></div>
    ${pesan ? `<p class="pemberitahuan" role="status">${esc(pesan)}</p>` : ''}${galat ? `<p class="pemberitahuan pemberitahuan--galat" role="alert">${esc(galat)}</p>` : ''}
    <section class="adm-panel formulir"><h2>Google Drive</h2>
      ${cadangan.aktif()
        ? `<p>Cadangan otomatis aktif setiap hari mulai pukul ${esc(process.env.CADANGAN_JAM || '2')}.00 WIB.</p>
           ${t && t.status !== 'berhasil' ? `<p class="pemberitahuan pemberitahuan--galat" role="alert">Cadangan terakhir gagal: ${esc(t.pesan)}</p>` : ''}
           <p class="petunjuk">Database: ${t ? `terakhir ${waktu}, ${t.status === 'berhasil' ? 'berhasil' : 'gagal'}. ${esc(t.status === 'berhasil' ? t.pesan : '')}` : 'belum ada cadangan yang tercatat. Cadangan pertama dibuat otomatis beberapa menit setelah aplikasi menyala, atau tekan Cadangkan Sekarang.'}</p>
           <p class="petunjuk">Jadwal berikutnya: ${esc(wib(cadangan.jadwalBerikutnya()))}.</p>
           <p class="petunjuk">Foto: ${f ? `terakhir ${wib(f.waktu)}, ${f.status === 'berhasil' ? 'berhasil' : 'gagal'}. ${esc(f.pesan)}` : 'belum ada foto yang dicadangkan.'}</p>
           <p class="petunjuk">Semua cadangan disimpan tanpa dihapus otomatis. Foto disimpan di folder Mitra Bunda Foto dan tetap ada walaupun fotonya dihapus dari aplikasi.</p>
           <form method="post" action="/admin/pengaturan/cadangan" data-konfirmasi="Kirim salinan database dan foto baru ke Google Drive sekarang?"><input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
           <button class="tombol tombol--primer" type="submit">Cadangkan Sekarang</button></form>`
        : `<p>Cadangan otomatis belum aktif. Pemilik perlu mengisi variabel lingkungan GDRIVE_CLIENT_ID, GDRIVE_CLIENT_SECRET, dan GDRIVE_REFRESH_TOKEN di pengaturan server (Railway atau Cloudflare). GDRIVE_FOLDER_ID opsional.</p>`}
    </section>
    <section class="adm-panel formulir"><h2>Unduh Manual</h2>
      <p class="petunjuk">Berkas berisi seluruh data apotek, termasuk data resep dan pasien. Simpan di tempat aman dan jangan dibagikan.</p>
      <a class="tombol tombol--sekunder" href="/admin/pengaturan/cadangan/unduh">Unduh Salinan Database</a>
    </section>${bagianPulihkan(sesi)}`;
  res.html(halaman({ judul: 'Cadangan Data', kini: '/admin/pengaturan', sesi, isi }));
}

function unduh(req, res, sesi) {
  if (sesi.pengguna.peran !== 'pemilik') return res.html('Hanya pemilik dapat mengelola cadangan.', 403);
  const s = cadangan.salinanDb();
  log(sesi.pengguna.id, 'cadangan.unduh', null);
  res.unduh(s.isi, 'mitra-bunda-' + new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10) + '.' + s.ekstensi, s.mime);
}

async function kirim(req, res, sesi) {
  if (sesi.pengguna.peran !== 'pemilik') return res.html('Hanya pemilik dapat mengelola cadangan.', 403);
  try {
    const hasil = await cadangan.cadangkanSemua();
    log(sesi.pengguna.id, 'cadangan.drive', { foto: hasil.foto && hasil.foto.baru });
    if (hasil.foto && hasil.foto.galat) return res.alih('/admin/pengaturan/cadangan?galat=' + encodeURIComponent('Database berhasil dicadangkan, tetapi foto gagal: ' + hasil.foto.galat));
    res.alih('/admin/pengaturan/cadangan?pesan=' + encodeURIComponent(`Cadangan berhasil dikirim ke Google Drive (${hasil.foto ? hasil.foto.baru : 0} foto baru).`));
  } catch (e) { res.alih('/admin/pengaturan/cadangan?galat=' + encodeURIComponent(e.message)); }
}

// ---------- Pulihkan Data (server Cloudflare) ----------
function bagianPulihkan(sesi) {
  if (!platform.cloudflare) return '';
  const fotoKurang = (() => { try { return require('../pulihkan').hitungFotoKurang(); } catch { return 0; } })();
  const csrf = `<input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">`;
  const konfirmasi = `<label class="medan"><span>Ketik ${KATA_PULIH} untuk Melanjutkan</span><input name="kata" autocomplete="off" required maxlength="20"></label>
      <label class="medan"><span>Kata Sandi Admin</span><input type="password" name="sandi" autocomplete="current-password" required></label>`;
  return `
    <section class="adm-panel formulir"><h2>Pulihkan Data</h2>
      <p class="petunjuk">Seluruh data di server ini diganti dengan isi cadangan, termasuk akun admin. Setelah selesai, semua pengguna perlu masuk lagi dengan nama pengguna dan kata sandi yang tersimpan di cadangan. Bila pemulihan gagal, data saat ini tidak berubah.</p>
      ${cadangan.aktif() ? `<form method="post" action="/admin/pengaturan/cadangan/pulihkan-drive" data-konfirmasi="Ganti seluruh data dengan cadangan terbaru dari Google Drive?">${csrf}
        <h3>Dari Cadangan Terbaru di Google Drive</h3>${konfirmasi}
        <button class="tombol tombol--primer" type="submit">Pulihkan dari Google Drive</button></form>` : ''}
      <form method="post" action="/admin/pengaturan/cadangan/pulihkan" enctype="multipart/form-data" data-konfirmasi="Ganti seluruh data dengan isi berkas cadangan ini?">${csrf}
        <h3>Dari Berkas Cadangan</h3>
        <label class="medan"><span>Berkas Cadangan (.db atau .json.gz)</span><input type="file" name="berkas" accept=".db,.gz,.json" required></label>
        ${konfirmasi}
        <button class="tombol tombol--sekunder" type="submit">Pulihkan dari Berkas</button></form>
    </section>
    ${cadangan.aktif() ? `<section class="adm-panel formulir"><h2>Pulihkan Foto</h2>
      <p class="petunjuk">${fotoKurang ? `${fotoKurang} foto tercatat di cadangan tetapi belum ada di server ini.` : 'Semua foto yang tercatat di cadangan sudah ada di server ini.'} Foto diambil dari folder Mitra Bunda Foto di Google Drive, paling banyak 40 foto setiap kali tombol ditekan.</p>
      ${fotoKurang ? `<form method="post" action="/admin/pengaturan/cadangan/pulihkan-foto">${csrf}<button class="tombol tombol--primer" type="submit">Pulihkan Foto dari Google Drive</button></form>` : ''}
    </section>` : ''}`;
}

function periksaPulih(req, sesi) {
  if (sesi.pengguna.peran !== 'pemilik') return 'Hanya pemilik dapat memulihkan data.';
  const k = req.form.kolom;
  if (String(k.kata || '').trim() !== KATA_PULIH) return `Ketik ${KATA_PULIH} dengan huruf kapital untuk melanjutkan.`;
  const p = db.prepare('SELECT hash FROM pengguna WHERE id = ?').get(sesi.pengguna.id);
  if (!p || !require('../auth').cocokSandi(String(k.sandi || ''), p.hash)) return 'Kata sandi admin salah.';
  return '';
}
const galatKe = (res, pesan) => res.alih('/admin/pengaturan/cadangan?galat=' + encodeURIComponent(pesan));

async function pulihkan(req, res, sesi, dariDrive) {
  if (!platform.cloudflare) return galatKe(res, 'Pemulihan dari halaman ini hanya tersedia di server Cloudflare.');
  const salah = periksaPulih(req, sesi); if (salah) return galatKe(res, salah);
  const P = require('../pulihkan');
  let h;
  try {
    if (dariDrive) h = await P.pulihkanDariDrive();
    else {
      const b = req.form.berkas.berkas;
      if (!b) return galatKe(res, 'Pilih berkas cadangan lebih dulu.');
      h = P.pulihkanDariBuffer(b.data);
    }
  } catch (e) { return galatKe(res, `Pemulihan gagal, data tidak berubah. ${e.message}`); }
  log(null, 'cadangan.pulihkan', { oleh: sesi.pengguna.nama, sumber: h.berkas || 'unggahan', tabel: h.tabel, baris: h.baris, dilewati: h.dilewati });
  res.alih('/masuk');
}

async function pulihkanFoto(req, res, sesi) {
  if (!platform.cloudflare || sesi.pengguna.peran !== 'pemilik') return galatKe(res, 'Hanya pemilik di server Cloudflare.');
  try {
    const h = await require('../pulihkan').pulihkanFotoDrive();
    const pesan = `${h.baru} foto dipulihkan.${h.sisa ? ` ${h.sisa} foto belum, tekan tombol lagi.` : ''}${h.gagal.length ? ` Gagal: ${h.gagal.slice(0, 3).join('; ')}.` : ''}`;
    res.alih('/admin/pengaturan/cadangan?' + (h.gagal.length ? 'galat=' : 'pesan=') + encodeURIComponent(pesan));
  } catch (e) { galatKe(res, e.message); }
}

module.exports = { halamanCadangan, unduh, kirim, pulihkan, pulihkanFoto };
