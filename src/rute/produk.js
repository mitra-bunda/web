'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { db, transaksi, catatJurnal, log } = require('../db');
const { halaman } = require('../views/tata-letak');
const { esc, rupiah, tgl } = require('../views/util');
const { ikon } = require('../views/ikon');

const DIR_FOTO = process.env.FOTO_DIR || path.join(__dirname, '..', '..', 'data', 'foto');
fs.mkdirSync(DIR_FOTO, { recursive: true });
const HARI_ED = 90;
const harga = require('../harga');
const GOLONGAN = { bebas: 'Obat bebas', bebas_terbatas: 'Obat bebas terbatas', keras: 'Obat keras (wajib resep)', prekursor: 'Prekursor/OOT (wajib resep)', non_obat: 'Bukan obat' };
const WAJIB_RESEP = new Set(['keras', 'prekursor']);
const BENTUK = { tablet: 'Tablet / strip', kapsul: 'Kapsul / botol tablet', sirup: 'Sirup', cair: 'Cairan / antiseptik', tetes: 'Tetes', salep: 'Salep / krim / gel', sachet: 'Sachet', minyak: 'Minyak / roll on', botol: 'Botol / tube lain', plester: 'Plester / koyo', alat: 'Alat kesehatan' };
const gambarProduk = (p) => p.foto ? `/foto/${p.foto}` : `/aset/img/produk/${BENTUK[p.bentuk] ? p.bentuk : 'tablet'}.svg`;
// Obat keras/prekursor tidak boleh diiklankan ke publik, jadi tidak pernah tampil di situs.
// Kategori yang namanya menandakan obat wajib resep juga tidak boleh tampil, walau golongan produknya salah isi.
const KATEGORI_TERLARANG = /keras|prekursor|obat-obat tertentu|\boot\b|psikotropika|narkotika/i;
const bolehTampil = (p) => !WAJIB_RESEP.has(p.golongan) && !p.oot && !KATEGORI_TERLARANG.test(p.kategori || '');
// Saringan setara untuk query SQL publik (dipakai /produk dan /gambar/produk).
const SQL_BOLEH_PUBLIK = `p.golongan NOT IN ('keras', 'prekursor') AND COALESCE(p.oot, 0) = 0
  AND NOT EXISTS (SELECT 1 FROM kategori kt WHERE kt.id = p.kategori_id AND (LOWER(kt.nama) LIKE '%keras%' OR LOWER(kt.nama) LIKE '%prekursor%'
    OR LOWER(kt.nama) LIKE '%obat-obat tertentu%' OR LOWER(kt.nama) LIKE '%psikotropika%' OR LOWER(kt.nama) LIKE '%narkotika%' OR LOWER(kt.nama) = 'oot' OR LOWER(kt.nama) LIKE '% oot%' OR LOWER(kt.nama) LIKE 'oot %'))`;

const angka = (v) => { const n = Number(String(v ?? '').replace(/[^\d-]/g, '')); return Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : 0; };
const hariIni = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); // WIB

function jenisGambar(b) {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP') return 'webp';
  return null;
}
function simpanFoto(berkas) {
  if (!berkas) return null;
  if (berkas.data.length > 5 * 1024 * 1024) throw new Error('Foto maksimal 5 MB.');
  const j = jenisGambar(berkas.data);
  if (!j) throw new Error('Foto harus berformat JPG, PNG, atau WEBP.');
  const nama = crypto.randomBytes(12).toString('hex') + '.' + j;
  fs.writeFileSync(path.join(DIR_FOTO, nama), berkas.data);
  return nama;
}
function hapusFoto(nama) { if (nama && /^[a-f0-9]{24}\.(png|jpg|webp)$/.test(nama)) fs.rmSync(path.join(DIR_FOTO, nama), { force: true }); }

const SQL_DAFTAR = `
SELECT p.*, k.nama kategori,
  COALESCE((SELECT SUM(jumlah) FROM batch b WHERE b.produk_id = p.id), 0) stok,
  (SELECT MIN(kedaluwarsa) FROM batch b WHERE b.produk_id = p.id AND jumlah > 0 AND kedaluwarsa IS NOT NULL) ed_terdekat
FROM produk p LEFT JOIN kategori k ON k.id = p.kategori_id
WHERE p.aktif = 1`;

function status(p) {
  const tanda = [];
  if (p.stok <= 0) tanda.push(['habis', 'Stok Habis']);
  else if (p.stok <= p.stok_minimum) tanda.push(['tipis', 'Stok Menipis']);
  if (p.ed_terdekat) {
    const sisa = Math.floor((new Date(p.ed_terdekat) - new Date(hariIni())) / 864e5);
    if (sisa < 0) tanda.push(['habis', 'Ada Batch Kedaluwarsa']);
    else if (sisa <= HARI_ED) tanda.push(['ed', `ED ${sisa} Hari Lagi`]);
  }
  if (WAJIB_RESEP.has(p.golongan)) tanda.push(['keras', p.oot ? 'OOT, Wajib Resep' : 'Wajib Resep']);
  if (p.konsinyasi) tanda.push(['titip', 'Titipan']);
  return tanda;
}

function daftar(req, res, sesi) {
  const q = String(req.query.get('q') || '').trim();
  const kat = Number(req.query.get('kategori')) || 0;
  const saring = req.query.get('saring') || '';
  const pilihanVisibilitas = req.query.get('visibilitas');
  const visibilitas = ['ditampilkan', 'disembunyikan'].includes(pilihanVisibilitas) ? pilihanVisibilitas : '';
  const filter = new URLSearchParams();
  if (q) filter.set('q', q);
  if (kat) filter.set('kategori', kat);
  if (saring) filter.set('saring', saring);
  if (visibilitas) filter.set('visibilitas', visibilitas);
  let sql = SQL_DAFTAR; const arg = [];
  if (q) { sql += ' AND (p.nama LIKE ? OR p.kode LIKE ?)'; arg.push(`%${q}%`, `%${q}%`); }
  if (kat) { sql += ' AND p.kategori_id = ?'; arg.push(kat); }
  sql += ' ORDER BY p.nama COLLATE NOCASE';
  let baris = db.prepare(sql).all(...arg);
  if (saring === 'tipis') baris = baris.filter(p => p.stok <= p.stok_minimum);
  if (saring === 'ed') baris = baris.filter(p => status(p).some(t => t[0] === 'ed' || t[1] === 'Ada batch kedaluwarsa'));
  if (visibilitas) {
    baris = baris.filter(p => Boolean(p.tampil && bolehTampil(p)) === (visibilitas === 'ditampilkan'));
  }
  const kategori = db.prepare('SELECT * FROM kategori ORDER BY nama').all();
  const pesan = req.query.get('pesan');

  const kartu = baris.map(p => `
    <li class="produk produk--pilih">
      ${bolehTampil(p) ? `<label class="produk__cek"><input type="checkbox" class="pilih-produk" name="id[]" value="${p.id}" form="form-massal" aria-label="Pilih ${esc(p.nama)}"></label>` : '<span class="produk__cek" aria-hidden="true"></span>'}
      <span class="produk__foto"><img src="${esc(gambarProduk(p))}" alt="" loading="lazy"></span>
      <span class="produk__teks">
        <b>${esc(p.nama)}</b>
        <small>${esc(p.kategori || 'Tanpa kategori')}${p.kode ? ' · ' + esc(p.kode) : ''}</small>
        <span class="produk__tanda">${status(p).map(([k, t]) => `<span class="tanda tanda--${k}">${esc(t)}</span>`).join('')}${p.tampil && bolehTampil(p) ? '<span class="tanda tanda--lunas">Tampil di Situs</span>' : ''}</span>
      </span>
      <span class="produk__angka"><strong>${rupiah(p.harga_jual)}</strong><small>Margin ${String(harga.marginNyata(p.harga_beli, p.harga_jual)).replace('.', ',')}% · Stok ${p.stok} ${esc(p.satuan)}</small></span>
 <span class="produk__aksi">
        ${bolehTampil(p) ? `<form method="post" action="/admin/produk/${p.id}/tampil" data-konfirmasi="${esc(p.tampil ? `Sembunyikan ${p.nama} dari katalog publik?` : `Tampilkan ${p.nama} di katalog publik?`)}"><input type="hidden" name="_csrf" value="${esc(sesi.csrf)}"><input type="hidden" name="filter" value="${esc(filter.toString())}"><button class="tombol tombol--sekunder tombol--kecil" type="submit" aria-pressed="${p.tampil ? 'true' : 'false'}">${p.tampil ? 'Sembunyikan' : 'Tampilkan'}</button></form>` : ''}
        <a class="adm-kotak" href="/admin/produk/${p.id}" aria-label="Ubah ${esc(p.nama)}">${ikon('edit')}</a>
        <form method="post" action="/admin/produk/${p.id}/hapus" data-konfirmasi="Hapus produk ${esc(p.nama)}? Riwayat transaksinya tetap tersimpan.">
          <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
          <button class="adm-kotak adm-kotak--bahaya" type="submit" aria-label="Hapus ${esc(p.nama)}">${ikon('trash')}</button>
        </form>
      </span>
    </li>`).join('');

  const isi = `
    <div class="adm-judul">
      <h1 id="awal-produk" tabindex="-1">Produk <span>${baris.length}</span></h1>
      <div class="baris-aksi">
        <a class="tombol tombol--sekunder" href="/admin/produk/dead-stock">Dead Stock</a>
        <a class="tombol tombol--sekunder" href="/admin/produk/ekspor.csv">Ekspor Excel</a>
        <form method="post" action="/admin/produk/impor-katalog" data-konfirmasi="Impor sekitar 330 produk? Produk baru masuk dengan stok 0 dan tersembunyi dari situs. Periksa harga sebelum menampilkannya."><input type="hidden" name="_csrf" value="${esc(sesi.csrf)}"><button class="tombol tombol--sekunder" type="submit">Impor Katalog Umum</button></form>
        <a class="tombol tombol--primer" href="/admin/produk/baru">${ikon('plus')}Tambah Produk</a>
      </div>
    </div>
    ${pesan ? `<p class="pemberitahuan" role="status">${esc(pesan)}</p>` : ''}
    <details class="adm-filter-produk"${q || kat || saring || visibilitas ? ' open' : ''}>
      <summary>Filter Produk</summary>
    <form class="adm-panel saringan saringan-produk" method="get" action="/admin/produk" role="search">
      <label class="medan medan--cari"><span class="sr">Cari produk</span>${ikon('search')}<input type="search" name="q" value="${esc(q)}" placeholder="Cari nama atau kode…" autocomplete="off"></label>
      <label class="medan"><span class="sr">Kategori</span><select name="kategori"><option value="">Semua Kategori</option>${kategori.map(k => `<option value="${k.id}"${k.id === kat ? ' selected' : ''}>${esc(k.nama)}</option>`).join('')}</select></label>
      <label class="medan"><span class="sr">Saring</span><select name="saring"><option value="">Semua Stok</option><option value="tipis"${saring === 'tipis' ? ' selected' : ''}>Stok Menipis</option><option value="ed"${saring === 'ed' ? ' selected' : ''}>Hampir Kedaluwarsa</option></select></label>
      <label class="medan"><span class="sr">Status Tampil di Situs</span><select name="visibilitas">
        <option value="">Semua Status Situs</option>
        <option value="ditampilkan"${visibilitas === 'ditampilkan' ? ' selected' : ''}>Ditampilkan</option>
        <option value="disembunyikan"${visibilitas === 'disembunyikan' ? ' selected' : ''}>Disembunyikan</option>
      </select></label>
      <button class="tombol tombol--sekunder" type="submit">Terapkan</button>
    </form>
    </details>
    <section class="adm-panel">
      ${baris.some(bolehTampil) ? `<form class="massal" id="form-massal" method="post" action="/admin/produk/tampil-massal" data-konfirmasi="Ubah status tampil di situs untuk semua produk yang dicentang? Obat keras dan prekursor tetap tidak tampil.">
        <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}"><input type="hidden" name="filter" value="${esc(filter.toString())}">
        <label class="massal__semua"><input type="checkbox" id="pilih-semua" aria-controls="daftar-produk"><span>Pilih Semua (${baris.filter(bolehTampil).length} dari ${baris.length})</span></label>
        ${baris.length > baris.filter(bolehTampil).length ? `<small class="massal__catatan">${baris.length - baris.filter(bolehTampil).length} produk wajib resep tidak dapat ditampilkan di situs.</small>` : ''}
        <span class="massal__jumlah" id="jumlah-dipilih" aria-live="polite">0 dipilih</span>
        <div class="massal__aksi"><button class="tombol tombol--sekunder tombol--kecil" type="submit" name="aksi" value="tampilkan">Tampilkan</button><button class="tombol tombol--sekunder tombol--kecil" type="submit" name="aksi" value="sembunyikan">Sembunyikan</button></div>
      </form>` : ''}
      ${baris.length ? `<ul class="daftar-produk" id="daftar-produk">${kartu}</ul>` : `
      <div class="kosong"><img src="/aset/img/logo-96.png" alt=""><h3>${q || kat || saring || visibilitas ? 'Produk tidak ditemukan' : 'Belum ada produk'}</h3>
      <p>${q || kat || saring || visibilitas ? 'Coba kata kunci lain atau ubah filter.' : 'Tambahkan produk untuk mulai mencatat stok.'}</p>
      <a class="tombol tombol--primer" href="/admin/produk/baru">Tambah Produk</a></div>`}
    </section>`;
  res.html(halaman({ judul: 'Produk', kini: '/admin/produk', sesi, isi, kepala: '<script src="/aset/js/produk-massal.js" defer></script>' }));
}

function formulir(res, sesi, p, galat) {
  const baru = !p.id;
  const kategori = db.prepare('SELECT * FROM kategori ORDER BY nama').all();
  const batch = baru ? [] : db.prepare('SELECT * FROM batch WHERE produk_id = ? AND jumlah > 0 ORDER BY kedaluwarsa').all(p.id);
  const v = (k) => esc(p[k] ?? '');
  const isi = `
    <div class="adm-judul"><h1>${baru ? 'Tambah Produk' : 'Ubah Produk'}</h1><a class="tombol tombol--sekunder tombol--kembali" href="/admin/produk">Kembali</a></div>
    ${galat ? `<p class="pemberitahuan pemberitahuan--galat" role="alert">${esc(galat)}</p>` : ''}
    <form class="adm-panel formulir" method="post" action="${baru ? '/admin/produk/baru' : `/admin/produk/${p.id}`}" enctype="multipart/form-data">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      <div class="formulir__foto">
        <span class="pratinjau-foto" id="pratinjau-foto"><img src="${esc(gambarProduk(p))}" alt=""></span>
        <label class="tombol tombol--sekunder">Pilih Foto<input class="sr" type="file" name="foto" accept="image/jpeg,image/png,image/webp" capture="environment" id="masukan-foto"></label>
        <small>JPG, PNG, atau WEBP, maks. 5 MB.</small>
      </div>
      <div class="formulir__grid">
        <label class="medan medan--lebar"><span>Nama Produk</span><input name="nama" required maxlength="120" value="${v('nama')}"></label>
        <div class="medan medan--barcode"><label for="kode-produk">Kode atau Barcode</label><div class="medan__gabung"><input id="kode-produk" name="kode" maxlength="40" value="${v('kode')}" inputmode="numeric"><button class="tombol tombol--sekunder" type="button" id="pindai-kode" hidden>${ikon('scan')}Pindai</button></div><small class="petunjuk">Angka di bawah garis barcode kemasan, misalnya 8997220249055.</small></div>
        <label class="medan"><span>Kategori</span><select name="kategori_id"><option value="">Tanpa Kategori</option>${kategori.map(k => `<option value="${k.id}"${k.id === Number(p.kategori_id) ? ' selected' : ''}>${esc(k.nama)}</option>`).join('')}</select></label>
        <label class="medan"><span>Golongan</span><select name="golongan">${Object.entries(GOLONGAN).map(([k, t]) => `<option value="${k}"${(p.golongan || 'bebas') === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
        <label class="medan"><span>Bentuk (untuk Gambar Bawaan)</span><select name="bentuk">${Object.entries(BENTUK).map(([k, t]) => `<option value="${k}"${(p.bentuk || 'tablet') === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
        <label class="medan"><span>Satuan</span><input name="satuan" maxlength="20" value="${v('satuan') || 'pcs'}"></label>
        <label class="medan"><span>Stok Minimum</span><input name="stok_minimum" inputmode="numeric" value="${v('stok_minimum') || 0}"></label>
        <fieldset class="medan--lebar harga-otomatis" id="harga-otomatis" data-ppn="${harga.tarifPpn()}" data-bulat="${harga.pembulatan()}" data-margin-default="${harga.marginDefault()}">
          <legend>Harga dan Margin</legend>
          <div class="formulir__grid">
            <label class="medan"><span>Harga Beli dari PBF (Rp)</span><input name="harga_beli" inputmode="numeric" required value="${v('harga_beli')}" id="h-beli"></label>
            <label class="medan medan--centang"><input type="checkbox" name="tambah_ppn" value="1" id="h-ppn"${baru ? ' checked' : ''}><span>Belum Termasuk PPN ${harga.tarifPpn()}%</span></label>
            <label class="medan"><span>Margin (%)</span><input name="margin" inputmode="decimal" value="${esc(p.margin ?? harga.marginDefault())}" id="h-margin"></label>
            <label class="medan medan--centang"><input type="checkbox" name="harga_otomatis" value="1" id="h-otomatis"${baru || Number(p.harga_otomatis) ? ' checked' : ''}><span>Hitung Harga Jual Otomatis</span></label>
            <label class="medan"><span>Harga Jual (Rp)</span><input name="harga_jual" inputmode="numeric" required value="${v('harga_jual')}" id="h-jual"></label>
            <p class="medan petunjuk" id="h-rincian" aria-live="polite"></p>
          </div>
        </fieldset>
        <label class="medan medan--centang"><input type="checkbox" name="oot" value="1"${p.oot ? ' checked' : ''}><span>Obat-Obat Tertentu (OOT), hanya untuk Obat Keras</span></label>
        <label class="medan medan--centang"><input type="checkbox" name="konsinyasi" value="1"${p.konsinyasi ? ' checked' : ''}><span>Barang Titipan Agent (Konsinyasi)</span></label>
        <label class="medan medan--centang"><input type="checkbox" name="tampil" value="1"${p.tampil === undefined || Number(p.tampil) ? ' checked' : ''}><span>Tampilkan di Situs (obat keras/prekursor tidak pernah ditampilkan)</span></label>
      </div>
      ${baru ? `
      <fieldset class="formulir__grid">
        <legend>Stok Awal (Opsional)</legend>
        <label class="medan"><span>Jumlah</span><input name="stok_awal" inputmode="numeric" value="0"></label>
        <label class="medan"><span>No. Batch</span><input name="no_batch" maxlength="40"></label>
        <label class="medan"><span>Tanggal Kedaluwarsa</span><input type="date" name="kedaluwarsa"></label>
        <p class="medan--lebar petunjuk">Stok awal produk milik apotek otomatis dicatat di jurnal sebagai persediaan dan modal pemilik. Barang titipan tidak dijurnal sebagai persediaan.</p>
      </fieldset>` : `
      <div class="medan--lebar"><div class="kartu__kepala"><h2 class="sub-judul">Batch Tersedia</h2><a class="tombol tombol--sekunder" href="/admin/produk/${p.id}/kartu-stok">Kartu Stok</a></div>
      ${batch.length ? `<ul class="daftar-batch">${batch.map(b => `<li><b>${esc(b.no_batch || 'Tanpa no. batch')}</b><span>ED ${tgl(b.kedaluwarsa)}</span><span>${b.jumlah} ${v('satuan')}</span></li>`).join('')}</ul>` : '<p class="petunjuk">Belum ada stok. Stok bertambah lewat menu Pembelian atau Konsinyasi.</p>'}</div>`}
      <div class="formulir__aksi"><a class="tombol tombol--sekunder" href="/admin/produk">Batal</a><button class="tombol tombol--primer" type="submit">Simpan Produk</button></div>
    </form>`;
  res.html(halaman({ judul: baru ? 'Tambah Produk' : 'Ubah Produk', kini: '/admin/produk', sesi, isi, kepala: '<script src="/aset/js/harga.js" defer></script><script src="/aset/js/barcode.js" defer></script><script src="/aset/js/produk-barcode.js" defer></script>' }), galat ? 422 : 200);
}

function bacaIsian(k) {
  const d = {
    nama: String(k.nama || '').trim().slice(0, 120),
    kode: String(k.kode || '').trim().slice(0, 40) || null,
    kategori_id: Number(k.kategori_id) || null,
    satuan: String(k.satuan || 'pcs').trim().slice(0, 20) || 'pcs',
    stok_minimum: angka(k.stok_minimum),
    harga_beli: angka(k.harga_beli),
    harga_jual: angka(k.harga_jual),
    margin: k.margin === undefined || String(k.margin).trim() === '' ? null : Math.max(0, Math.min(500, Number(String(k.margin).replace(',', '.')) || 0)),
    harga_otomatis: k.harga_otomatis === '1' ? 1 : 0,
    konsinyasi: k.konsinyasi === '1' ? 1 : 0,
    golongan: GOLONGAN[k.golongan] ? k.golongan : 'bebas',
    oot: k.oot === '1' && k.golongan === 'keras' ? 1 : 0,
    bentuk: BENTUK[k.bentuk] ? k.bentuk : 'tablet',
    tampil: k.tampil === '1' ? 1 : 0,
  };
  if (!d.nama) throw new Error('Nama produk wajib diisi.');
  // harga beli disimpan sebagai harga pokok (sudah termasuk PPN masukan), lalu harga jual dihitung di server
  if (k.tambah_ppn === '1') d.harga_beli = harga.denganPpn(d.harga_beli);
  if (d.harga_otomatis) d.harga_jual = harga.hargaJual(d.harga_beli, d.margin);
  if (d.harga_jual < d.harga_beli) throw new Error('Harga jual tidak boleh lebih rendah dari harga beli.');
  return d;
}

function simpanBaru(req, res, sesi) {
  const { kolom, berkas } = req.form;
  let d; try { d = bacaIsian(kolom); } catch (e) { return formulir(res, sesi, kolom, e.message); }
  let foto = null;
  try {
    foto = simpanFoto(berkas.foto);
    const stok = angka(kolom.stok_awal);
    const ed = /^\d{4}-\d{2}-\d{2}$/.test(kolom.kedaluwarsa || '') ? kolom.kedaluwarsa : null;
    const id = transaksi(() => {
      const r = db.prepare(`INSERT INTO produk (kode, nama, kategori_id, satuan, harga_beli, harga_jual, stok_minimum, foto, konsinyasi, golongan, bentuk, tampil, margin, harga_otomatis)
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(d.kode, d.nama, d.kategori_id, d.satuan, d.harga_beli, d.harga_jual, d.stok_minimum, foto, d.konsinyasi, d.golongan, d.bentuk, d.tampil, d.margin, d.harga_otomatis);
      const pid = Number(r.lastInsertRowid);
      db.prepare('UPDATE produk SET oot = ? WHERE id = ?').run(d.oot, pid);
      if (stok > 0) {
        db.prepare("INSERT INTO batch (produk_id, no_batch, kedaluwarsa, jumlah, harga_beli, sumber) VALUES (?, ?, ?, ?, ?, 'awal')")
          .run(pid, String(kolom.no_batch || '').trim() || null, ed, stok, d.harga_beli);
        if (!d.konsinyasi && d.harga_beli > 0) {
          const nilai = stok * d.harga_beli;
          catatJurnal({ tanggal: hariIni(), keterangan: `Stok awal ${d.nama} (${stok} ${d.satuan})`, sumber: 'stok_awal', sumberId: pid, oleh: sesi.pengguna.id,
            baris: [{ akun: '1-104', debit: nilai }, { akun: '3-101', kredit: nilai }] });
        }
      }
      log(sesi.pengguna.id, 'produk.tambah', { id: pid, nama: d.nama });
      return pid;
    });
    res.alih(`/admin/produk?pesan=${encodeURIComponent(`Produk ${d.nama} tersimpan.`)}#p${id}`);
  } catch (e) {
    hapusFoto(foto);
    const pesan = /UNIQUE/.test(e.message) ? 'Kode produk sudah dipakai produk lain.' : e.message;
    formulir(res, sesi, kolom, pesan);
  }
}

function ubah(req, res, sesi, id) {
  const lama = db.prepare('SELECT * FROM produk WHERE id = ? AND aktif = 1').get(id);
  if (!lama) return res.alih('/admin/produk?pesan=' + encodeURIComponent('Produk tidak ditemukan.'));
  const { kolom, berkas } = req.form;
  let d; try { d = bacaIsian(kolom); } catch (e) { return formulir(res, sesi, { ...kolom, id, foto: lama.foto }, e.message); }
  let foto = null;
  try {
    foto = simpanFoto(berkas.foto);
    db.prepare(`UPDATE produk SET kode=?, nama=?, kategori_id=?, satuan=?, harga_beli=?, harga_jual=?, stok_minimum=?, konsinyasi=?, golongan=?, bentuk=?, tampil=?, margin=?, harga_otomatis=?, foto=COALESCE(?, foto) WHERE id=?`)
      .run(d.kode, d.nama, d.kategori_id, d.satuan, d.harga_beli, d.harga_jual, d.stok_minimum, d.konsinyasi, d.golongan, d.bentuk, d.tampil, d.margin, d.harga_otomatis, foto, id);
    db.prepare('UPDATE produk SET oot = ? WHERE id = ?').run(d.oot, id);
    if (foto) hapusFoto(lama.foto);
    log(sesi.pengguna.id, 'produk.ubah', { id });
    res.alih(`/admin/produk?pesan=${encodeURIComponent(`Perubahan ${d.nama} tersimpan.`)}`);
  } catch (e) {
    hapusFoto(foto);
    formulir(res, sesi, { ...kolom, id, foto: lama.foto }, /UNIQUE/.test(e.message) ? 'Kode produk sudah dipakai produk lain.' : e.message);
  }
}

function hapus(req, res, sesi, id) {
  // diarsipkan, bukan dihapus permanen, agar riwayat penjualan dan jurnal tetap utuh
  const p = db.prepare('SELECT nama FROM produk WHERE id = ?').get(id);
  db.prepare('UPDATE produk SET aktif = 0, kode = NULL WHERE id = ?').run(id);
  log(sesi.pengguna.id, 'produk.hapus', { id });
  res.alih('/admin/produk?pesan=' + encodeURIComponent(p ? `Produk ${p.nama} dihapus.` : 'Produk dihapus.'));
}

function tampil(req, res, sesi, id) {
  db.prepare('UPDATE produk SET tampil = 1 - tampil WHERE id = ?').run(id);
  log(sesi.pengguna.id, 'produk.tampil', { id });
  const p = db.prepare('SELECT nama, tampil FROM produk WHERE id = ?').get(id);
  const kiriman = new URLSearchParams(req.form.kolom.filter || '');
  const kembali = new URLSearchParams();
  for (const nama of ['q', 'kategori', 'saring', 'visibilitas']) {
    const nilai = kiriman.get(nama);
    if (nilai) kembali.set(nama, nilai);
  }
  kembali.set('pesan', p ? `${p.nama} ${p.tampil ? 'ditampilkan di' : 'disembunyikan dari'} situs.` : 'Produk tidak ditemukan.');
  res.alih('/admin/produk?' + kembali);
}

// Tampilkan/sembunyikan banyak produk sekaligus. Obat keras dan prekursor tidak pernah ditampilkan di situs.
function tampilMassal(req, res, sesi) {
  const k = req.form.kolom;
  const aksi = k.aksi === 'tampilkan' ? 1 : k.aksi === 'sembunyikan' ? 0 : null;
  const ids = [...new Set([].concat(k.id || []).map(v => String(v).trim()))];
  const kiriman = new URLSearchParams(k.filter || '');
  const kembali = new URLSearchParams();
  for (const nama of ['q', 'kategori', 'saring', 'visibilitas']) { const v = kiriman.get(nama); if (v) kembali.set(nama, v); }
  const selesai = (pesan) => { kembali.set('pesan', pesan); res.alih('/admin/produk?' + kembali); };
  if (aksi === null) return selesai('Pilih Tampilkan atau Sembunyikan.');
  if (!ids.length) return selesai('Centang minimal satu produk.');
  if (ids.length > 5000 || ids.some(v => !/^\d{1,9}$/.test(v))) return selesai('Pilihan produk tidak valid. Muat ulang halaman.');
  let diubah = 0, dilewati = 0;
  transaksi(() => {
    const cari = db.prepare('SELECT p.id, p.golongan, p.oot, p.tampil, k.nama kategori FROM produk p LEFT JOIN kategori k ON k.id = p.kategori_id WHERE p.id = ? AND p.aktif = 1');
    const ubah = db.prepare('UPDATE produk SET tampil = ? WHERE id = ?');
    for (const v of ids) {
      const p = cari.get(Number(v));
      if (!p) continue;
      if (aksi === 1 && !bolehTampil(p)) { dilewati++; continue; }
      if (p.tampil !== aksi) { ubah.run(aksi, p.id); diubah++; }
    }
    log(sesi.pengguna.id, 'produk.tampil_massal', { aksi: aksi ? 'tampilkan' : 'sembunyikan', jumlah: diubah });
  });
  selesai(`${diubah} produk ${aksi ? 'ditampilkan di' : 'disembunyikan dari'} situs.${dilewati ? ` ${dilewati} obat keras atau prekursor dilewati karena tidak boleh tampil di situs.` : ''}`);
}

function imporKatalog(req, res, sesi) {
  const { produk } = require('../data/katalog-awal.json');
  let n = 0;
  transaksi(() => {
    const kat = (nama) => db.prepare('SELECT id FROM kategori WHERE nama = ?').get(nama)?.id
      ?? Number(db.prepare('INSERT INTO kategori (nama) VALUES (?)').run(nama).lastInsertRowid);
    const ada = db.prepare('SELECT 1 FROM produk WHERE nama = ? AND aktif = 1');
    const ins = db.prepare(`INSERT INTO produk (nama, kategori_id, satuan, harga_beli, harga_jual, stok_minimum, golongan, bentuk, tampil)
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const p of produk) {
      if (ada.get(p.nama)) continue;
      ins.run(p.nama, kat(p.kategori), p.satuan, p.harga_beli, p.harga_jual, 5, p.golongan, p.bentuk, 0); // disembunyikan dulu; admin menampilkan setelah harga dan stok diperiksa
      n++;
    }
    log(sesi.pengguna.id, 'produk.impor_katalog', { n });
  });
  res.alih('/admin/produk?pesan=' + encodeURIComponent(n ? `${n} produk katalog ditambahkan dengan stok 0 dan disembunyikan dari situs. Periksa harga, catat stok lewat Pembelian, lalu klik Tampilkan.` : 'Semua produk katalog sudah ada.'));
}

function eksporCsv(req, res) {
  const baris = db.prepare(SQL_DAFTAR + ' ORDER BY p.nama').all();
  const sel = (v) => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const isi = ['Kode;Nama;Kategori;Satuan;Harga beli;Harga jual;Stok;Stok minimum;ED terdekat;Titipan']
    .concat(baris.map(p => [p.kode, p.nama, p.kategori, p.satuan, p.harga_beli, p.harga_jual, p.stok, p.stok_minimum, p.ed_terdekat, p.konsinyasi ? 'Ya' : 'Tidak'].map(sel).join(';')))
    .join('\r\n');
  res.unduh('﻿' + isi, `produk-${hariIni()}.csv`, 'text/csv; charset=utf-8');
}

function kirimFoto(req, res, nama, cache = 'private, max-age=86400') {
  if (!/^[a-f0-9]{24}\.(png|jpg|webp)$/.test(nama)) { res.writeHead(404); return res.end(); }
  const f = path.join(DIR_FOTO, nama);
  if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' }[nama.split('.').pop()], 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff' });
  fs.createReadStream(f).pipe(res);
}

module.exports = { SQL_BOLEH_PUBLIK, BENTUK, gambarProduk, bolehTampil, tampil, tampilMassal, imporKatalog, GOLONGAN, WAJIB_RESEP, simpanFoto, hapusFoto, jenisGambar, daftar, formulir, simpanBaru, ubah, hapus, eksporCsv, kirimFoto, status, SQL_DAFTAR, hariIni, HARI_ED };

