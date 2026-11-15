'use strict';
// Surat pesanan (SP) ke PBF dan kartu stok per produk.
const { db, transaksi, log, awalanUji } = require('../db');
const { halaman, halamanPolos } = require('../views/tata-letak');
const { esc, rupiah, tgl } = require('../views/util');
const { ikon } = require('../views/ikon');
const { hariIni } = require('./produk');
const { profil } = require('./pengaturan');

const angka = (v) => { const n = Number(String(v ?? '').replace(/[^\d]/g, '')); return Number.isFinite(n) ? Math.trunc(n) : 0; };
const JENIS = { reguler: 'Reguler', prekursor: 'Prekursor Farmasi', oot: 'Obat-Obat Tertentu (OOT)' };

function nomorSp(tanggal, jenis) {
  const kode = { reguler: 'SP', prekursor: 'SP-PREK', oot: 'SP-OOT' }[jenis];
  const [y, m] = tanggal.split('-');
  const n = db.prepare("SELECT COUNT(*) n FROM surat_pesanan WHERE jenis = ? AND substr(tanggal,1,7) = ?").get(jenis, `${y}-${m}`).n + 1;
  return awalanUji(`${String(n).padStart(3, '0')}/${kode}/AMB/${['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII'][Number(m) - 1]}/${y}`);
}

function daftar(req, res, sesi) {
  const sp = db.prepare(`SELECT s.*, p.nama supplier, (SELECT COUNT(*) FROM surat_pesanan_baris WHERE sp_id = s.id) n
                         FROM surat_pesanan s JOIN pemasok p ON p.id = s.pemasok_id ORDER BY s.id DESC LIMIT 100`).all();
  const isi = `
    <div class="adm-judul"><h1>Surat Pesanan</h1><div class="baris-aksi"><a class="tombol tombol--sekunder tombol--kembali" href="/admin/pembelian">Kembali</a><a class="tombol tombol--primer" href="/admin/pembelian/sp/baru">${ikon('plus')}Buat SP</a></div></div>
    <section class="adm-panel">${sp.length ? `<ul class="daftar-produk">${sp.map(s => `
      <li class="produk produk--tanpa-foto"><span class="produk__teks"><a class="tautan-judul" href="/admin/pembelian/sp/${s.id}"><b>${esc(s.nomor)}</b></a>
        <small>${esc(s.supplier)} · ${tgl(s.tanggal)} · ${s.n} item</small>
        <span class="produk__tanda"><span class="tanda ${s.jenis === 'reguler' ? 'tanda--titip' : 'tanda--keras'}">${JENIS[s.jenis]}</span></span></span></li>`).join('')}</ul>`
      : '<div class="kosong"><img src="/aset/img/logo-96.png" alt=""><h3>Belum Ada Surat Pesanan</h3><p>Buat SP ke PBF langsung dari saran pesanan ulang atau pilih produk sendiri.</p><a class="tombol tombol--primer" href="/admin/pembelian/sp/baru?dari=saran">Buat dari Saran Pesanan</a></div>'}</section>`;
  res.html(halaman({ judul: 'Surat Pesanan', kini: '/admin/pembelian', sesi, isi }));
}

function formulir(req, res, sesi, galat = '', d = {}) {
  const pemasok = db.prepare('SELECT * FROM pemasok WHERE aktif = 1 ORDER BY nama').all();
  const produk = db.prepare("SELECT id, kode, nama, satuan, golongan FROM produk WHERE aktif = 1 AND konsinyasi = 0 ORDER BY nama").all();
  let awal = (d.produk_id || []).map((p, i) => ({ produk_id: p, jumlah: d.jumlah?.[i] }));
  if (!awal.length && req.query?.get('dari') === 'saran') {
    awal = db.prepare(`SELECT p.id produk_id, MAX(p.stok_minimum * 2 - COALESCE((SELECT SUM(jumlah) FROM batch WHERE produk_id = p.id), 0), 1) jumlah
                       FROM produk p WHERE p.aktif = 1 AND p.konsinyasi = 0 AND COALESCE((SELECT SUM(jumlah) FROM batch WHERE produk_id = p.id), 0) <= p.stok_minimum
                       ORDER BY p.nama LIMIT 40`).all();
  }
  const baris = (v = {}) => `
      <fieldset class="baris-beli baris-sp">
        <legend class="sr">Barang Dipesan</legend>
        <label class="medan baris-beli__produk"><span>Produk</span><select name="produk_id[]" required><option value="">Pilih Produk</option>${produk.map(p => `<option value="${p.id}" data-kode="${esc(p.kode || '')}"${Number(v.produk_id) === p.id ? ' selected' : ''}>${esc(p.nama)} (${esc(p.satuan)})</option>`).join('')}</select></label>
        <label class="medan"><span>Jumlah</span><input name="jumlah[]" inputmode="numeric" required value="${esc(v.jumlah || '')}"></label>
        <label class="medan"><span>Keterangan</span><input name="keterangan[]" maxlength="80" placeholder="Opsional"></label>
        <button class="adm-kotak adm-kotak--bahaya baris-beli__hapus" type="button" aria-label="Hapus barang ini">${ikon('trash')}</button>
      </fieldset>`;
  const isi = `
    <div class="adm-judul"><h1>Buat Surat Pesanan</h1><a class="tombol tombol--sekunder tombol--kembali" href="/admin/pembelian/sp">Kembali</a></div>
    ${galat ? `<p class="pemberitahuan pemberitahuan--galat" role="alert">${esc(galat)}</p>` : ''}
    <form class="adm-panel formulir" method="post" action="/admin/pembelian/sp/baru" id="form-beli" data-konfirmasi="Terbitkan surat pesanan ini?">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}"><input type="hidden" id="cara-bayar" value="sp"><span id="medan-tempo" hidden></span>
      <div class="formulir__grid">
        <label class="medan"><span>Supplier (PBF)</span><select name="pemasok_id"><option value="">Supplier Baru…</option>${pemasok.map(s => `<option value="${s.id}"${Number(d.pemasok_id) === s.id ? ' selected' : ''}>${esc(s.nama)}</option>`).join('')}</select></label>
        <label class="medan" id="medan-pemasok-baru"><span>Nama Supplier Baru</span><input name="pemasok_baru" maxlength="80" value="${esc(d.pemasok_baru || '')}"></label>
        <label class="medan"><span>Alamat Supplier</span><input name="alamat" maxlength="160" value="${esc(d.alamat || '')}" placeholder="Diisi bila belum tersimpan"></label>
        <label class="medan"><span>Jenis SP</span><select name="jenis">${Object.entries(JENIS).map(([k, t]) => `<option value="${k}"${(d.jenis || 'reguler') === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      </div>
      <p class="petunjuk">SP prekursor dan OOT dibuat terpisah dari SP reguler, mencantumkan jumlah dalam angka dan huruf, serta ditandatangani apoteker penanggung jawab.</p>
      <div class="medan--lebar">
        <div class="kartu__kepala"><h2 class="sub-judul">Barang Dipesan</h2><div class="baris-aksi"><button class="tombol tombol--sekunder" type="button" id="pindai-barcode" hidden>Pindai</button><button class="tombol tombol--sekunder" type="button" id="tambah-baris">${ikon('plus')}Tambah Barang</button></div></div>
        <div id="daftar-baris">${(awal.length ? awal : [{}]).map(baris).join('')}</div>
        <template id="templat-baris">${baris()}</template>
      </div>
      <label class="medan medan--lebar"><span>Catatan (Opsional)</span><input name="catatan" maxlength="200" value="${esc(d.catatan || '')}"></label>
      <div class="formulir__aksi"><button class="tombol tombol--primer" type="submit">Terbitkan SP</button></div>
    </form>
    <dialog class="dialog dialog--pindai" id="dialog-pindai"><div class="pindai-layar"><video id="video-pindai" playsinline muted autoplay></video><span class="pindai-garis" aria-hidden="true"></span></div><p id="status-pindai"></p><form method="dialog"><button class="tombol tombol--sekunder">Tutup</button></form></dialog>`;
  res.html(halaman({ judul: 'Buat Surat Pesanan', kini: '/admin/pembelian', sesi, isi, kepala: '<script src="/aset/js/barcode.js" defer></script><script src="/aset/js/pembelian.js" defer></script>' }), galat ? 422 : 200);
}

function simpan(req, res, sesi) {
  const k = req.form.kolom;
  try {
    const jenis = JENIS[k.jenis] ? k.jenis : 'reguler';
    const item = [].concat(k.produk_id || []).map((p, i) => ({ produk_id: Number(p), jumlah: angka([].concat(k.jumlah)[i]), ket: String([].concat(k.keterangan || [])[i] || '').trim().slice(0, 80) || null })).filter(x => x.produk_id);
    if (!item.length) throw new Error('Tambahkan minimal satu barang.');
    const id = transaksi(() => {
      let pid = Number(k.pemasok_id) || 0;
      const alamat = String(k.alamat || '').trim().slice(0, 160) || null;
      if (!pid) {
        const nama = String(k.pemasok_baru || '').trim().slice(0, 80);
        if (!nama) throw new Error('Pilih supplier atau isi nama supplier baru.');
        pid = db.prepare('SELECT id FROM pemasok WHERE nama = ?').get(nama)?.id ?? Number(db.prepare('INSERT INTO pemasok (nama, alamat) VALUES (?, ?)').run(nama, alamat).lastInsertRowid);
      }
      if (alamat) db.prepare('UPDATE pemasok SET alamat = ? WHERE id = ?').run(alamat, pid);
      for (const x of item) {
        const p = db.prepare('SELECT nama, golongan, konsinyasi FROM produk WHERE id = ? AND aktif = 1').get(x.produk_id);
        if (!p || p.konsinyasi) throw new Error('Ada produk yang tidak ditemukan atau berupa barang titipan.');
        if (x.jumlah <= 0) throw new Error(`Jumlah ${p.nama} harus lebih dari 0.`);
        if (jenis === 'reguler' && p.golongan === 'prekursor') throw new Error(`${p.nama} termasuk prekursor; buat SP jenis Prekursor Farmasi terpisah.`);
      }
      const t = hariIni();
      const r = db.prepare('INSERT INTO surat_pesanan (nomor, tanggal, pemasok_id, jenis, catatan, dibuat_oleh) VALUES (?, ?, ?, ?, ?, ?)').run(nomorSp(t, jenis), t, pid, jenis, String(k.catatan || '').slice(0, 200) || null, sesi.pengguna.id);
      const sid = Number(r.lastInsertRowid);
      for (const x of item) db.prepare('INSERT INTO surat_pesanan_baris (sp_id, produk_id, jumlah, keterangan) VALUES (?, ?, ?, ?)').run(sid, x.produk_id, x.jumlah, x.ket);
      log(sesi.pengguna.id, 'sp.terbit', { id: sid });
      return sid;
    });
    res.alih(`/admin/pembelian/sp/${id}`);
  } catch (e) { formulir(req, res, sesi, e.message, k); }
}

function dokumen(req, res, sesi, id) {
  const s = db.prepare('SELECT s.*, p.nama supplier, p.alamat supplier_alamat FROM surat_pesanan s JOIN pemasok p ON p.id = s.pemasok_id WHERE s.id = ?').get(id);
  if (!s) return res.alih('/admin/pembelian/sp');
  const b = db.prepare('SELECT b.*, p.nama, p.satuan FROM surat_pesanan_baris b JOIN produk p ON p.id = b.produk_id WHERE sp_id = ? ORDER BY b.id').all(id);
  const P = profil();
  const { terbilang } = require('./penjualan');
  const khusus = s.jenis !== 'reguler';
  const huruf = (n) => terbilang(n).replace(/ rupiah$/, '');
  res.html(halamanPolos({ judul: `SP ${s.nomor}`, kepala: '<link rel="stylesheet" href="/aset/css/dokumen.css">', isi: `
    <div class="dok-bilah"><a class="tombol tombol--sekunder tombol--kembali" href="/admin/pembelian/sp">Kembali</a><button class="tombol tombol--primer" type="button" id="cetak">Cetak / Simpan PDF</button></div>
    <article class="dok">
      <header class="dok__kop"><img src="/aset/img/logo-512.png" alt="" width="56" height="56"><div><b>${esc(P.nama)}</b>${P.alamat ? `<span>${esc(P.alamat)}</span>` : ''}${P.telepon ? `<span>Telp. ${esc(P.telepon)}</span>` : ''}${P.nib ? `<span>NIB ${esc(P.nib)}</span>` : ''}</div></header>
      <h1>SURAT PESANAN${khusus ? ` ${JENIS[s.jenis].toUpperCase()}` : ''}</h1>
      <p class="dok__nomor">Nomor: ${esc(s.nomor)}</p>
      <p class="dok__paragraf">Yang bertanda tangan di bawah ini:</p>
      <dl class="dok__meta"><dt>Nama</dt><dd>${esc(P.apoteker || '-')}</dd><dt>Jabatan</dt><dd>Apoteker Penanggung Jawab</dd>${P.sipa ? `<dt>Nomor SIPA</dt><dd>${esc(P.sipa)}</dd>` : ''}</dl>
      <p class="dok__paragraf">mengajukan pesanan kepada:</p>
      <dl class="dok__meta"><dt>Nama PBF</dt><dd>${esc(s.supplier)}</dd><dt>Alamat</dt><dd>${esc(s.supplier_alamat || '-')}</dd></dl>
      <table class="dok__tabel"><thead><tr><th>No.</th><th>Nama Obat / Barang</th><th class="kanan">Jumlah</th>${khusus ? '<th>Jumlah (Huruf)</th>' : ''}<th>Keterangan</th></tr></thead><tbody>
      ${b.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.nama)}</td><td class="kanan">${x.jumlah} ${esc(x.satuan)}</td>${khusus ? `<td>${esc(huruf(x.jumlah))}</td>` : ''}<td>${esc(x.keterangan || '')}</td></tr>`).join('')}
      </tbody></table>
      <p class="dok__paragraf">Obat tersebut akan digunakan untuk memenuhi kebutuhan pelayanan kefarmasian di ${esc(P.nama)}${P.alamat ? `, ${esc(P.alamat)}` : ''}.${s.catatan ? ' Catatan: ' + esc(s.catatan) : ''}</p>
      <div class="dok__ttd"><span>Jakarta, ${tgl(s.tanggal)}</span><span>Pemesan,</span>
        <span class="dok__ttd-ruang">${P.ttd ? `<img src="/foto/${esc(P.ttd)}" alt="Tanda tangan">` : ''}</span>
        <span class="dok__ttd-nama">${esc(P.apoteker || P.nama)}</span><span class="dok__ttd-jabatan">Apoteker Penanggung Jawab${P.sipa ? `<br>SIPA ${esc(P.sipa)}` : ''}</span></div>
      <p class="dok__kecil">Stempel apotek dibubuhkan setelah dicetak.</p>
    </article><script src="/aset/js/cetak.js"></script>` }));
}

// Kartu stok: semua mutasi produk menurut waktu, dengan saldo berjalan.
function kartuStok(req, res, sesi, id) {
  const p = db.prepare('SELECT * FROM produk WHERE id = ?').get(id);
  if (!p) return res.alih('/admin/produk');
  const m = db.prepare(`
    SELECT b.dibuat w, date(b.dibuat) t, 'Stok awal' ket, b.no_batch, b.kedaluwarsa, b.jumlah + COALESCE((SELECT SUM(jumlah) FROM penjualan_baris WHERE batch_id = b.id),0) + COALESCE((SELECT SUM(jumlah) FROM titipan_retur WHERE batch_id = b.id),0) - COALESCE((SELECT SUM(pb.jumlah) FROM penjualan_baris pb JOIN penjualan pj ON pj.id = pb.penjualan_id WHERE pb.batch_id = b.id AND pj.batal = 1),0) - COALESCE((SELECT SUM(selisih) FROM opname_baris WHERE batch_id = b.id),0) masuk, 0 keluar
      FROM batch b WHERE b.produk_id = ? AND b.sumber = 'awal'
    UNION ALL SELECT pb2.dibuat, pb.tanggal, 'Pembelian ' || s.nama || ' ' || pb.no_faktur, x.no_batch, x.kedaluwarsa, x.jumlah, 0
      FROM pembelian_baris x JOIN pembelian pb ON pb.id = x.pembelian_id JOIN pemasok s ON s.id = pb.pemasok_id JOIN batch pb2 ON pb2.id = x.batch_id WHERE x.produk_id = ?
    UNION ALL SELECT bt.dibuat, t.tanggal, 'Terima titipan ' || t.nomor, bt.no_batch, bt.kedaluwarsa, x.jumlah, 0
      FROM titipan_terima_baris x JOIN titipan_terima t ON t.id = x.terima_id JOIN batch bt ON bt.id = x.batch_id WHERE x.produk_id = ?
    UNION ALL SELECT pj.tanggal || ' ' || pj.waktu, pj.tanggal, 'Penjualan ' || pj.nomor, b.no_batch, b.kedaluwarsa, 0, x.jumlah
      FROM penjualan_baris x JOIN penjualan pj ON pj.id = x.penjualan_id JOIN batch b ON b.id = x.batch_id WHERE x.produk_id = ?
    UNION ALL SELECT pj.tanggal || ' ' || pj.waktu || 'z', pj.tanggal, 'Batal ' || pj.nomor, b.no_batch, b.kedaluwarsa, x.jumlah, 0
      FROM penjualan_baris x JOIN penjualan pj ON pj.id = x.penjualan_id JOIN batch b ON b.id = x.batch_id WHERE x.produk_id = ? AND pj.batal = 1
    UNION ALL SELECT r.tanggal || ' 23:59', r.tanggal, 'Retur ke agent ' || r.nomor, b.no_batch, b.kedaluwarsa, 0, r.jumlah
      FROM titipan_retur r JOIN batch b ON b.id = r.batch_id WHERE r.produk_id = ?
    UNION ALL SELECT o.dibuat, o.tanggal, CASE o.jenis WHEN 'musnah' THEN 'Pemusnahan ' ELSE 'Stok opname ' END || o.nomor, b.no_batch, b.kedaluwarsa, MAX(x.selisih, 0), MAX(-x.selisih, 0)
      FROM opname_baris x JOIN opname o ON o.id = x.opname_id JOIN batch b ON b.id = x.batch_id WHERE x.produk_id = ? AND x.selisih <> 0
    UNION ALL SELECT r.dibuat, r.tanggal, 'Retur ke Supplier ' || r.nomor, b.no_batch, b.kedaluwarsa, 0, x.jumlah
      FROM retur_pemasok_baris x JOIN retur_pemasok r ON r.id = x.retur_id JOIN batch b ON b.id = x.batch_id WHERE x.produk_id = ?
    ORDER BY 1`).all(id, id, id, id, id, id, id, id);
  let saldo = 0;
  const baris = m.map(x => { saldo += x.masuk - x.keluar; return { ...x, saldo }; });
  const sistem = db.prepare('SELECT COALESCE(SUM(jumlah),0) n FROM batch WHERE produk_id = ?').get(id).n;
  const P = profil();
  res.html(halamanPolos({ judul: `Kartu Stok ${p.nama}`, kepala: '<link rel="stylesheet" href="/aset/css/dokumen.css">', isi: `
    <div class="dok-bilah"><a class="tombol tombol--sekunder tombol--kembali" href="/admin/produk/${id}">Kembali</a><button class="tombol tombol--primer" type="button" id="cetak">Cetak / Simpan PDF</button></div>
    <article class="dok dok--lebar">
      <header class="dok__kop"><img src="/aset/img/logo-512.png" alt="" width="56" height="56"><div><b>${esc(P.nama)}</b>${P.alamat ? `<span>${esc(P.alamat)}</span>` : ''}</div></header>
      <h1>KARTU STOK</h1>
      <dl class="dok__meta"><dt>Nama Barang</dt><dd>${esc(p.nama)}</dd><dt>Satuan</dt><dd>${esc(p.satuan)}</dd><dt>Stok Minimum</dt><dd>${p.stok_minimum}</dd><dt>Dicetak</dt><dd>${tgl(hariIni())}</dd></dl>
      <div class="dok__gulir"><table class="dok__tabel"><thead><tr><th>Tanggal</th><th>Keterangan</th><th>Batch</th><th>ED</th><th class="kanan">Masuk</th><th class="kanan">Keluar</th><th class="kanan">Sisa</th></tr></thead><tbody>
      ${baris.map(x => `<tr><td>${tgl(x.t)}</td><td>${esc(x.ket)}</td><td>${esc(x.no_batch || '-')}</td><td>${tgl(x.kedaluwarsa)}</td><td class="kanan">${x.masuk || ''}</td><td class="kanan">${x.keluar || ''}</td><td class="kanan">${x.saldo}</td></tr>`).join('') || '<tr><td colspan="7">Belum ada mutasi.</td></tr>'}
      </tbody></table></div>
      ${saldo !== sistem ? `<p class="dok__kecil">Catatan: saldo kartu (${saldo}) berbeda dengan stok sistem (${sistem}); periksa lewat stok opname.</p>` : `<p class="dok__kecil">Saldo akhir sesuai stok sistem: ${sistem} ${esc(p.satuan)}.</p>`}
    </article><script src="/aset/js/cetak.js"></script>` }));
}

module.exports = { daftar, formulir, simpan, dokumen, kartuStok };
