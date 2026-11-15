'use strict';
const fs = require('node:fs');
const { halaman } = require('../views/tata-letak');
const { esc } = require('../views/util');
const { log } = require('../db');
const cadangan = require('../cadangan');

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
        : `<p>Cadangan otomatis belum aktif. Pemilik perlu mengisi variabel lingkungan GDRIVE_CLIENT_ID, GDRIVE_CLIENT_SECRET, dan GDRIVE_REFRESH_TOKEN di Railway. GDRIVE_FOLDER_ID opsional.</p>`}
    </section>
    <section class="adm-panel formulir"><h2>Unduh Manual</h2>
      <p class="petunjuk">Berkas berisi seluruh data apotek, termasuk data resep dan pasien. Simpan di tempat aman dan jangan dibagikan.</p>
      <a class="tombol tombol--sekunder" href="/admin/pengaturan/cadangan/unduh">Unduh Salinan Database</a>
    </section>`;
  res.html(halaman({ judul: 'Cadangan Data', kini: '/admin/pengaturan', sesi, isi }));
}

function unduh(req, res, sesi) {
  if (sesi.pengguna.peran !== 'pemilik') return res.html('Hanya pemilik dapat mengelola cadangan.', 403);
  const f = cadangan.buatSalinan();
  try {
    log(sesi.pengguna.id, 'cadangan.unduh', null);
    res.unduh(fs.readFileSync(f), 'mitra-bunda-' + new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10) + '.db', 'application/x-sqlite3');
  } finally { try { fs.unlinkSync(f); } catch {} }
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

module.exports = { halamanCadangan, unduh, kirim };
