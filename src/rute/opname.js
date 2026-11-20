'use strict';
// Stok opname (penyesuaian fisik vs sistem per batch) dan pemusnahan obat kedaluwarsa.
// Opname: selisih kurang = 5-206 vs 1-104; selisih lebih = 1-104 vs 5-206 (dinilai harga beli batch).
// Pemusnahan: 5-204 Beban kedaluwarsa dan rusak vs 1-104. Barang titipan (konsinyasi) tidak termasuk.
const { db, transaksi, catatJurnal, log, awalanUji } = require('../db');
const { halaman, halamanPolos } = require('../views/tata-letak');
const { esc, rupiah, tgl } = require('../views/util');
const { ikon } = require('../views/ikon');
const { hariIni } = require('./produk');
const { profil } = require('./pengaturan');
const koreksi = require('../koreksi');

const arr = (v) => (Array.isArray(v) ? v : v === undefined ? [] : [v]);
const CARA = { dibakar: 'Dibakar', ditimbun: 'Ditimbun', dihancurkan: 'Dihancurkan dan dilarutkan', pihak_ketiga: 'Diserahkan ke pihak ketiga berizin' };
const LABEL = { opname: 'Stok Opname', musnah: 'Pemusnahan' };

function nomorBaru(jenis, tanggal) {
  const awal = awalanUji(`${jenis === 'musnah' ? 'BAP' : 'SO'}/${tanggal.slice(0, 4)}${tanggal.slice(5, 7)}/`);
  const n = db.prepare('SELECT COUNT(*) n FROM opname WHERE nomor LIKE ?').get(awal + '%').n + 1;
  return awal + String(n).padStart(3, '0');
}

function daftar(req, res, sesi) {
  const baris = db.prepare(`SELECT o.*, (SELECT COUNT(*) FROM opname_baris WHERE opname_id = o.id) item,
    (SELECT COUNT(*) FROM opname_baris WHERE opname_id = o.id AND selisih <> 0) beda FROM opname o ORDER BY o.id DESC LIMIT 100`).all();
  const ed = db.prepare(`SELECT COUNT(*) c, COALESCE(SUM(b.jumlah * b.harga_beli),0) n FROM batch b JOIN produk p ON p.id = b.produk_id
    WHERE p.konsinyasi = 0 AND b.jumlah > 0 AND b.kedaluwarsa IS NOT NULL AND b.kedaluwarsa < ?`).get(hariIni());
  const pesan = req.query.get('pesan');
  const isi = `
    <div class="adm-judul"><h1>Stok Opname</h1>
      <div class="baris-aksi"><a class="tombol tombol--sekunder" href="/admin/opname/musnah">Pemusnahan Obat ED</a>
      <a class="tombol tombol--primer" href="/admin/opname/baru">${ikon('plus')}Mulai Stok Opname</a></div></div>
    ${pesan ? `<p class="pemberitahuan" role="status">${esc(pesan)}</p>` : ''}
    <section class="adm-panel adm-stat"><span class="adm-stat__ikon">${ikon('clock')}</span><span>Batch Kedaluwarsa Belum Dimusnahkan</span><b>${ed.c} batch</b><small>Nilai pokok ${rupiah(ed.n)}</small></section>
    <section class="adm-panel">
      ${baris.length ? `<ul class="daftar-produk">${baris.map(o => `
        <li class="produk produk--tanpa-foto"><span class="produk__teks"><a class="tautan-judul" href="/admin/opname/${o.id}/cetak"><b>${LABEL[o.jenis]} ${esc(o.nomor)}</b></a>
          <small>${tgl(o.tanggal)}${o.lokasi ? ' · ' + esc(o.lokasi) : ''} · ${o.item} batch${o.jenis === 'opname' ? `, ${o.beda} berselisih` : ''}</small>
          ${o.batal_oleh ? '<span class="produk__tanda"><span class="tanda tanda--habis">Dibatalkan</span></span>' : o.membatalkan ? '<span class="produk__tanda"><span class="tanda tanda--titip">Dokumen Pembatalan</span></span>' : `<a class="tautan-kecil" href="/admin/opname/${o.id}/batal">Batalkan</a>`}</span>
          <span class="produk__angka"><strong>${rupiah(o.nilai)}</strong><small>${o.jenis === 'musnah' ? 'Beban kedaluwarsa' : 'Selisih bersih'}</small></span></li>`).join('')}</ul>`
        : `<div class="kosong"><img src="/aset/img/logo-96.png" alt=""><h3>Belum Ada Stok Opname</h3><p>Hitung stok fisik per rak atau kategori, lalu sistem menyesuaikan stok dan mencatat jurnalnya.</p><a class="tombol tombol--primer" href="/admin/opname/baru">Mulai Stok Opname</a></div>`}
    </section>`;
  res.html(halaman({ judul: 'Stok Opname', kini: '/admin/opname', sesi, isi }));
}

function ambilBatch({ kategori, q, kedaluwarsa }) {
  const syarat = ['p.konsinyasi = 0', 'p.aktif = 1']; const nilai = [];
  if (kedaluwarsa) { syarat.push('b.jumlah > 0 AND b.kedaluwarsa IS NOT NULL AND b.kedaluwarsa < ?'); nilai.push(hariIni()); }
  else syarat.push('b.jumlah > 0');
  if (kategori) { syarat.push('p.kategori_id = ?'); nilai.push(kategori); }
  if (q) { syarat.push('(p.nama LIKE ? OR p.kode = ?)'); nilai.push('%' + q + '%', q); }
  return db.prepare(`SELECT b.id, b.no_batch, b.kedaluwarsa, b.jumlah, b.harga_beli, p.nama, p.satuan, p.golongan FROM batch b JOIN produk p ON p.id = b.produk_id
    WHERE ${syarat.join(' AND ')} ORDER BY p.nama, b.kedaluwarsa LIMIT 300`).all(...nilai);
}

function formOpname(req, res, sesi, galat = '') {
  const kategori = Number(req.query?.get('kategori')) || null;
  const q = String(req.query?.get('q') || '').trim().slice(0, 60);
  const kat = db.prepare('SELECT id, nama FROM kategori ORDER BY nama').all();
  const batch = ambilBatch({ kategori, q });
  const isi = `
    <div class="adm-judul"><h1>Stok Opname</h1></div>
    ${galat ? `<p class="pemberitahuan pemberitahuan--galat" role="alert">${esc(galat)}</p>` : ''}
    <form method="get" action="/admin/opname/baru" class="adm-panel formulir">
      <div class="baris-2"><label class="medan"><span>Kategori atau Rak</span><select name="kategori"><option value="">Semua Kategori</option>${kat.map(k => `<option value="${k.id}"${k.id === kategori ? ' selected' : ''}>${esc(k.nama)}</option>`).join('')}</select></label>
      <label class="medan"><span>Cari Produk</span><input name="q" value="${esc(q)}" maxlength="60"></label></div>
      <button class="tombol tombol--sekunder" type="submit">Tampilkan Batch</button></form>
    <form method="post" action="/admin/opname" class="adm-panel formulir" data-konfirmasi="Simpan hasil stok opname? Stok sistem akan disesuaikan dengan jumlah fisik dan jurnal selisih dicatat.">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      <p class="petunjuk">Isi jumlah fisik hanya untuk batch yang sudah dihitung. Batch yang dikosongkan tidak diubah. Barang titipan tidak termasuk.</p>
      <div class="baris-2"><label class="medan"><span>Tanggal</span><input type="date" name="tanggal" value="${hariIni()}" required></label>
      <label class="medan"><span>Lokasi atau Rak</span><input name="lokasi" maxlength="60" value="${esc(kat.find(k => k.id === kategori)?.nama || '')}"></label></div>
      <label class="medan"><span>Petugas Penghitung</span><input name="saksi" maxlength="120" required></label>
      ${batch.length ? `<ul class="daftar-opname">${batch.map(b => `<li>
        <span><b>${esc(b.nama)}</b><small>Batch ${esc(b.no_batch || '-')} · ED ${tgl(b.kedaluwarsa)} · Sistem ${b.jumlah} ${esc(b.satuan)}</small></span>
        <input type="hidden" name="batch_id[]" value="${b.id}">
        <label class="medan"><span>Fisik</span><input name="fisik[]" inputmode="numeric" maxlength="6" aria-label="Jumlah fisik ${esc(b.nama)}"></label></li>`).join('')}</ul>
        <button class="tombol tombol--primer" type="submit">Simpan Stok Opname</button>`
        : '<div class="kosong"><h3>Tidak Ada Batch</h3><p>Tidak ada batch berstok untuk saringan ini.</p></div>'}
    </form>`;
  res.html(halaman({ judul: 'Stok Opname', kini: '/admin/opname', sesi, isi }), galat ? 422 : 200);
}

function formMusnah(req, res, sesi, galat = '') {
  const batch = ambilBatch({ kedaluwarsa: true });
  const isi = `
    <div class="adm-judul"><h1>Pemusnahan Obat Kedaluwarsa</h1></div>
    ${galat ? `<p class="pemberitahuan pemberitahuan--galat" role="alert">${esc(galat)}</p>` : ''}
    <form method="post" action="/admin/opname/musnah" class="adm-panel formulir" data-konfirmasi="Musnahkan batch terpilih? Stok menjadi nol dan nilainya dicatat sebagai beban kedaluwarsa.">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      <p class="petunjuk">Pemusnahan disaksikan petugas lain dan dibuatkan berita acara. Obat keras, prekursor, dan OOT mengikuti ketentuan pelaporan yang berlaku.</p>
      <div class="baris-2"><label class="medan"><span>Tanggal</span><input type="date" name="tanggal" value="${hariIni()}" required></label>
      <label class="medan"><span>Cara Pemusnahan</span><select name="cara">${Object.entries(CARA).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label></div>
      <label class="medan"><span>Lokasi Pemusnahan</span><input name="lokasi" maxlength="80" required></label>
      <label class="medan"><span>Saksi (Nama dan Jabatan)</span><input name="saksi" maxlength="160" required></label>
      ${batch.length ? `<ul class="daftar-opname">${batch.map(b => `<li>
        <label class="pilih"><input type="checkbox" name="batch_id[]" value="${b.id}" checked>
        <span><b>${esc(b.nama)}</b><small>Batch ${esc(b.no_batch || '-')} · ED ${tgl(b.kedaluwarsa)} · ${b.jumlah} ${esc(b.satuan)} · ${rupiah(b.jumlah * b.harga_beli)}</small></span></label></li>`).join('')}</ul>
        <button class="tombol tombol--primer" type="submit">Musnahkan dan Buat Berita Acara</button>`
        : '<div class="kosong"><h3>Tidak Ada Obat Kedaluwarsa</h3><p>Semua batch berstok masih dalam masa pakai.</p></div>'}
    </form>`;
  res.html(halaman({ judul: 'Pemusnahan Obat Kedaluwarsa', kini: '/admin/opname', sesi, isi }), galat ? 422 : 200);
}

const tanggalSah = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') && !isNaN(new Date(v)) && v <= hariIni() ? v : null);

function simpan(jenis) {
  return (req, res, sesi) => {
    const k = req.form.kolom;
    const gagal = (m) => (jenis === 'musnah' ? formMusnah : formOpname)({ ...req, query: new URLSearchParams() }, res, sesi, m);
    try {
      const tanggal = tanggalSah(k.tanggal);
      if (!tanggal) throw new Error('Tanggal tidak valid atau di masa depan.');
      const saksi = String(k.saksi || '').trim().slice(0, 160);
      if (saksi.length < 3) throw new Error(jenis === 'musnah' ? 'Isi nama saksi pemusnahan.' : 'Isi nama petugas penghitung.');
      const lokasi = String(k.lokasi || '').trim().slice(0, 80) || null;
      if (jenis === 'musnah' && !lokasi) throw new Error('Isi lokasi pemusnahan.');
      if (jenis === 'musnah' && !CARA[k.cara]) throw new Error('Pilih cara pemusnahan.');
      const ids = arr(k.batch_id).map(Number); const fisik = arr(k.fisik);
      const isian = [];
      ids.forEach((id, i) => {
        if (jenis === 'musnah') return isian.push({ id, fisik: 0 });
        const v = String(fisik[i] ?? '').trim();
        if (v === '') return;
        if (!/^\d{1,6}$/.test(v)) throw new Error('Jumlah fisik harus bilangan bulat 0 atau lebih.');
        isian.push({ id, fisik: Number(v) });
      });
      if (!isian.length) throw new Error(jenis === 'musnah' ? 'Pilih minimal satu batch.' : 'Isi jumlah fisik minimal satu batch.');
      let oid;
      transaksi(() => {
        const nomor = nomorBaru(jenis, tanggal);
        oid = Number(db.prepare('INSERT INTO opname (nomor, jenis, tanggal, lokasi, saksi, cara, dibuat_oleh) VALUES (?, ?, ?, ?, ?, ?, ?)')
          .run(nomor, jenis, tanggal, lokasi, saksi, jenis === 'musnah' ? k.cara : null, sesi.pengguna.id).lastInsertRowid);
        const ins = db.prepare('INSERT INTO opname_baris (opname_id, produk_id, batch_id, sistem, fisik, selisih, harga_beli) VALUES (?, ?, ?, ?, ?, ?, ?)');
        let kurang = 0, lebih = 0;
        for (const x of isian) {
          const b = db.prepare('SELECT b.*, p.konsinyasi FROM batch b JOIN produk p ON p.id = b.produk_id WHERE b.id = ?').get(x.id);
          if (!b || b.konsinyasi) throw new Error('Batch tidak ditemukan atau berupa barang titipan.');
          if (jenis === 'musnah' && !(b.kedaluwarsa && b.kedaluwarsa < hariIni() && b.jumlah > 0)) throw new Error('Hanya batch kedaluwarsa berstok yang dapat dimusnahkan.');
          const selisih = x.fisik - b.jumlah;
          ins.run(oid, b.produk_id, b.id, b.jumlah, x.fisik, selisih, b.harga_beli);
          if (selisih) db.prepare('UPDATE batch SET jumlah = ? WHERE id = ?').run(x.fisik, b.id);
          if (selisih < 0) kurang += -selisih * b.harga_beli; else lebih += selisih * b.harga_beli;
        }
        const baris = [];
        if (jenis === 'musnah') { if (kurang) baris.push({ akun: '5-204', debit: kurang }, { akun: '1-104', kredit: kurang }); }
        else {
          if (kurang) baris.push({ akun: '5-206', debit: kurang }, { akun: '1-104', kredit: kurang });
          if (lebih) baris.push({ akun: '1-104', debit: lebih }, { akun: '5-206', kredit: lebih });
        }
        let jid = null;
        if (baris.length) jid = catatJurnal({ tanggal, keterangan: `${LABEL[jenis]} ${nomor}`, sumber: jenis === 'musnah' ? 'pemusnahan' : 'stok_opname', sumberId: oid, oleh: sesi.pengguna.id, baris });
        db.prepare('UPDATE opname SET nilai = ?, jurnal_id = ? WHERE id = ?').run(jenis === 'musnah' ? kurang : lebih - kurang, jid, oid);
        log(sesi.pengguna.id, jenis === 'musnah' ? 'pemusnahan.simpan' : 'opname.simpan', { id: oid, kurang, lebih });
      });
      res.alih(`/admin/opname/${oid}/cetak`);
    } catch (e) { gagal(e.message); }
  };
}

// Pembatalan: dokumen SO baru yang membalik selisih tiap batch, dan jurnal dokumen asal dibalik.
function formBatal(req, res, sesi, id, galat = '') {
  const o = db.prepare('SELECT * FROM opname WHERE id = ?').get(id);
  if (!o) return res.alih('/admin/opname');
  const baris = db.prepare(`SELECT x.*, p.nama, p.satuan, b.jumlah kini FROM opname_baris x JOIN produk p ON p.id = x.produk_id JOIN batch b ON b.id = x.batch_id
    WHERE x.opname_id = ? AND x.selisih <> 0 ORDER BY p.nama`).all(id);
  const bisa = !o.batal_oleh && !o.membatalkan;
  const isi = `
    <div class="adm-judul"><h1>Batalkan ${LABEL[o.jenis]} <span>${esc(o.nomor)}</span></h1><a class="tombol tombol--sekunder tombol--kembali" href="/admin/opname">Kembali</a></div>
    ${galat ? `<p class="pemberitahuan pemberitahuan--galat" role="alert">${esc(galat)}</p>` : ''}
    ${bisa ? '' : '<p class="pemberitahuan">Dokumen ini sudah dibatalkan atau merupakan dokumen pembatalan.</p>'}
    <section class="adm-panel"><p class="petunjuk">Stok tiap batch dikembalikan ke jumlah sebelum ${esc(o.nomor)} (${esc(tgl(o.tanggal))}) dengan dokumen pembatalan baru, dan jurnalnya dibalik. Untuk mengoreksi hasil hitung, batalkan lalu lakukan stok opname ulang.</p>
      <ul class="daftar-batch">${baris.map(x => `<li><b>${esc(x.nama)}</b><span>Selisih ${x.selisih > 0 ? '+' : ''}${x.selisih} ${esc(x.satuan)}</span><span>Stok kini ${x.kini} menjadi ${x.kini - x.selisih}</span></li>`).join('') || '<li>Tidak ada selisih yang perlu dibalik.</li>'}</ul></section>
    ${bisa ? `<form class="adm-panel formulir" method="post" action="/admin/opname/${id}/batal" data-konfirmasi="Batalkan ${esc(o.nomor)}? Stok dan jurnal dikembalikan.">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      <label class="medan"><span>Alasan Pembatalan</span><input name="alasan" required maxlength="200"></label>
      <div class="formulir__aksi"><button class="tombol tombol--primer">Batalkan ${LABEL[o.jenis]}</button></div></form>` : ''}`;
  res.html(halaman({ judul: `Batalkan ${o.nomor}`, kini: '/admin/opname', sesi, isi }), galat ? 422 : 200);
}

function simpanBatal(req, res, sesi, id) {
  try {
    const alasan = koreksi.bacaAlasan(req.form.kolom);
    let baru;
    transaksi(() => {
      const o = db.prepare('SELECT * FROM opname WHERE id = ?').get(id);
      if (!o || o.batal_oleh || o.membatalkan) throw new Error('Dokumen ini tidak bisa dibatalkan.');
      const baris = db.prepare('SELECT x.*, b.jumlah kini, p.nama FROM opname_baris x JOIN batch b ON b.id = x.batch_id JOIN produk p ON p.id = x.produk_id WHERE x.opname_id = ? AND x.selisih <> 0').all(id);
      const t = hariIni();
      const nomor = nomorBaru('opname', t);
      baru = Number(db.prepare('INSERT INTO opname (nomor, jenis, tanggal, lokasi, saksi, catatan, membatalkan, dibuat_oleh) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(nomor, 'opname', t, o.lokasi, sesi.pengguna.nama || 'Admin', `Pembatalan ${o.nomor}: ${alasan}`, id, sesi.pengguna.id).lastInsertRowid);
      const ins = db.prepare('INSERT INTO opname_baris (opname_id, produk_id, batch_id, sistem, fisik, selisih, harga_beli) VALUES (?, ?, ?, ?, ?, ?, ?)');
      for (const x of baris) {
        const jadi = x.kini - x.selisih;
        if (jadi < 0) throw new Error(`Stok ${x.nama} sudah terpakai sehingga pembatalan akan membuat stok minus. Lakukan stok opname ulang.`);
        ins.run(baru, x.produk_id, x.batch_id, x.kini, jadi, -x.selisih, x.harga_beli);
        db.prepare('UPDATE batch SET jumlah = ? WHERE id = ?').run(jadi, x.batch_id);
      }
      koreksi.balikSumber({ sumber: o.jenis === 'musnah' ? 'pemusnahan' : 'stok_opname', sumberId: id, oleh: sesi.pengguna.id, alasan });
      db.prepare('UPDATE opname SET batal_oleh = ? WHERE id = ?').run(baru, id);
      log(sesi.pengguna.id, o.jenis === 'musnah' ? 'pemusnahan.batal' : 'opname.batal', { id, dokumen: baru, alasan });
    });
    res.alih(`/admin/opname?pesan=${encodeURIComponent('Dokumen dibatalkan. Stok dan jurnal sudah dikembalikan.')}`);
  } catch (e) { formBatal(req, res, sesi, id, e.message); }
}

function cetak(req, res, sesi, id) {
  const o = db.prepare('SELECT * FROM opname WHERE id = ?').get(id);
  if (!o) return res.alih('/admin/opname');
  const baris = db.prepare(`SELECT x.*, p.nama, p.satuan, b.no_batch, b.kedaluwarsa FROM opname_baris x JOIN produk p ON p.id = x.produk_id JOIN batch b ON b.id = x.batch_id WHERE x.opname_id = ? ORDER BY p.nama`).all(id);
  const P = profil();
  const musnah = o.jenis === 'musnah';
  const tabel = musnah
    ? `<thead><tr><th>Nama Barang</th><th>Batch</th><th>ED</th><th class="kanan">Jumlah</th><th class="kanan">Nilai</th></tr></thead><tbody>
       ${baris.map(x => `<tr><td>${esc(x.nama)}</td><td>${esc(x.no_batch || '-')}</td><td>${tgl(x.kedaluwarsa)}</td><td class="kanan">${x.sistem} ${esc(x.satuan)}</td><td class="kanan">${rupiah(x.sistem * x.harga_beli)}</td></tr>`).join('')}</tbody>
       <tfoot><tr class="dok__total"><td colspan="4" class="dok__label">Total</td><td class="kanan">${rupiah(o.nilai)}</td></tr></tfoot>`
    : `<thead><tr><th>Nama Barang</th><th>Batch</th><th class="kanan">Sistem</th><th class="kanan">Fisik</th><th class="kanan">Selisih</th><th class="kanan">Nilai</th></tr></thead><tbody>
       ${baris.map(x => `<tr><td>${esc(x.nama)}</td><td>${esc(x.no_batch || '-')}</td><td class="kanan">${x.sistem}</td><td class="kanan">${x.fisik}</td><td class="kanan">${x.selisih > 0 ? '+' : ''}${x.selisih}</td><td class="kanan">${rupiah(x.selisih * x.harga_beli)}</td></tr>`).join('')}</tbody>
       <tfoot><tr class="dok__total"><td colspan="5" class="dok__label">Selisih Bersih</td><td class="kanan">${rupiah(o.nilai)}</td></tr></tfoot>`;
  const pembuka = musnah
    ? `<p>Pada tanggal ${tgl(o.tanggal)} di ${esc(o.lokasi)}, telah dilakukan pemusnahan obat dan barang kedaluwarsa milik ${esc(P.nama)} dengan cara ${esc((CARA[o.cara] || o.cara || '').toLowerCase())}, disaksikan oleh ${esc(o.saksi)}, dengan rincian sebagai berikut.</p>`
    : `<p>Pada tanggal ${tgl(o.tanggal)}${o.lokasi ? ` untuk ${esc(o.lokasi)}` : ''}, telah dilakukan penghitungan fisik persediaan oleh ${esc(o.saksi)} dengan hasil sebagai berikut.</p>`;
  res.html(halamanPolos({ judul: `${LABEL[o.jenis]} ${o.nomor}`, kepala: '<link rel="stylesheet" href="/aset/css/dokumen.css">', isi: `
    <div class="dok-bilah"><a class="tombol tombol--sekunder tombol--kembali" href="/admin/opname">Kembali</a><button class="tombol tombol--primer" type="button" id="cetak">Cetak / Simpan PDF</button></div>
    <article class="dok dok--lebar">
      <header class="dok__kop"><img src="/aset/img/logo-512.png" alt="" width="56" height="56"><div><b>${esc(P.nama)}</b>${P.alamat ? `<span>${esc(P.alamat)}</span>` : ''}${P.apoteker ? `<span>Apoteker: ${esc(P.apoteker)}</span>` : ''}${P.sipa ? `<span>SIPA ${esc(P.sipa)}</span>` : ''}</div></header>
      <h1>${musnah ? 'BERITA ACARA PEMUSNAHAN' : 'BERITA ACARA STOK OPNAME'}</h1>
      <p class="dok__nomor">No. ${esc(o.nomor)}</p>
      ${pembuka}
      <div class="dok__gulir"><table class="dok__tabel">${tabel}</table></div>
      <p class="dok__kecil">Nilai dihitung dari harga pokok per batch.</p>
      <div class="dok__ttd-dua"><div class="dok__ttd"><span>${musnah ? 'Saksi' : 'Petugas Penghitung'}</span><span class="dok__ttd-ruang"></span><span class="dok__ttd-nama">${esc(o.saksi)}</span></div>
      <div class="dok__ttd"><span>Apoteker Penanggung Jawab</span><span class="dok__ttd-ruang">${P.ttd ? `<img src="/foto/${esc(P.ttd)}" alt="Tanda tangan ${esc(P.apoteker)}">` : ''}</span><span class="dok__ttd-nama">${esc(P.apoteker || P.nama)}</span></div></div>
    </article><script src="/aset/js/cetak.js"></script>` }));
}

module.exports = { formBatal, simpanBatal, daftar, formOpname, formMusnah, simpanOpname: simpan('opname'), simpanMusnah: simpan('musnah'), cetak };
