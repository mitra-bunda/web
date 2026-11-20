'use strict';
const { randomUUID } = require('node:crypto');
const { db, transaksi, catatJurnal, log } = require('../db');
const { halaman } = require('../views/tata-letak');
const { esc, rupiah, tgl } = require('../views/util');
const { hariIni } = require('./produk');
const laporan = require('./laporan-keuangan');
const koreksi = require('../koreksi');

const DASAR = '/admin/keuangan';
const DANA = { '1-101': 'Kas', '1-102': 'Bank' };
const BEBAN = { '5-201': 'Gaji', '5-202': 'Sewa', '5-203': 'Listrik dan air', '5-299': 'Lain-lain' };
const JENIS = {
  biaya: 'Biaya operasional', modal: 'Setoran modal', prive: 'Prive', mutasi: 'Mutasi kas dan bank',
};
// Label tab memakai Title Case; nilai JENIS tetap dipakai sebagai kategori data.
const judulTab = (t) => t.replace(/(^|\s)(\S)/g, (m, s, h) => s + h.toUpperCase()).replace(/ (Dan|Atau|Di|Ke|Dari|Untuk|Yang) /g, (m) => m.toLowerCase());
const SUMBER = new Map([
  ['penerimaan_pesanan', 'Penerimaan transfer pesanan'], ['pengembalian_pesanan', 'Pengembalian dana pesanan'],
  ['penjualan', 'Penjualan'], ['batal_penjualan', 'Pembatalan penjualan'], ['tutup_kasir', 'Tutup kasir'],
  ['pembelian', 'Pembelian'], ['bayar_utang', 'Pembayaran utang'],
  ['konsinyasi', 'Konsinyasi'], ['setor_konsinyasi', 'Setoran konsinyasi'],
]);
const KOLOM = [['Tanggal', 'tgl'], ['Kategori'], ['Keterangan'], ['Kas (Rp)', 'rp'], ['Bank (Rp)', 'rp'],
  ['Masuk (Rp)', 'rp'], ['Keluar (Rp)', 'rp'], ['Bukti', 'bukti']];

function daftar(req, res, sesi, ekspor = false) {
  const p = laporan.periode(req.query);
  const ringkas = req.query.get('ringkas') ?? 'harian';
  const kategori = req.query.get('kategori') ?? '';
  if (!p || !['harian', 'bulanan'].includes(ringkas) || (kategori && ![...Object.values(JENIS), ...SUMBER.values(), 'Lain-lain'].includes(kategori))) {
    return res.html(halaman({ judul: 'Keuangan', kini: DASAR, sesi, isi:
      '<p class="pemberitahuan pemberitahuan--galat" role="alert">Periode atau kategori tidak valid.</p><a class="tombol tombol--sekunder tombol--kembali" href="/admin/keuangan">Kembali ke Keuangan</a>' }), 400);
  }
  const baris = [];
  const ringkasan = new Map();
  const total = ['Total', '', '', 0, 0, 0, 0, ''];
  for (const j of db.prepare(`
    SELECT j.id, substr(j.tanggal, 1, 10) tanggal, j.sumber, j.keterangan, m.jenis, m.id manual_id,
      SUM(CASE WHEN b.akun_kode = '1-101' THEN b.debit - b.kredit ELSE 0 END) kas,
      SUM(CASE WHEN b.akun_kode = '1-102' THEN b.debit - b.kredit ELSE 0 END) bank
    FROM jurnal j JOIN jurnal_baris b ON b.jurnal_id = j.id
    LEFT JOIN kas_manual m ON j.sumber = 'kas_manual' AND m.id = j.sumber_id
    WHERE substr(j.tanggal, 1, 10) BETWEEN ? AND ? AND b.akun_kode IN ('1-101', '1-102')
      AND j.sumber <> 'pembalik' AND NOT EXISTS (SELECT 1 FROM jurnal_revisi r WHERE r.jurnal_lama = j.id)
    GROUP BY j.id ORDER BY j.tanggal DESC, j.id DESC`).iterate(p.awal, p.akhir)) {
    const label = JENIS[j.jenis] || SUMBER.get(j.sumber) || 'Lain-lain';
    if (kategori && label !== kategori) continue;
    const neto = j.kas + j.bank;
    const masuk = Math.max(neto, 0);
    const keluar = Math.max(-neto, 0);
    baris.push([j.tanggal, label, j.keterangan, j.kas, j.bank, masuk, keluar, j.manual_id ? `KM-${j.manual_id}` : '']);
    total[3] += j.kas;
    total[4] += j.bank;
    total[5] += masuk;
    total[6] += keluar;
    const kunci = ringkas === 'harian' ? j.tanggal : j.tanggal.slice(0, 7);
    const agregat = ringkasan.get(kunci) || [kunci, 0, 0, 0];
    agregat[1] += masuk;
    agregat[2] += keluar;
    agregat[3] += neto;
    ringkasan.set(kunci, agregat);
  }
  const query = new URLSearchParams({ ...p, ringkas, kategori });
  const cakupan = `${tgl(p.awal)} – ${tgl(p.akhir)}${kategori ? ' · ' + kategori : ''}`;
  const kolomRingkasan = [[ringkas === 'harian' ? 'Tanggal' : 'Bulan', ringkas === 'harian' ? 'tgl' : ''],
    ['Masuk (Rp)', 'rp'], ['Keluar (Rp)', 'rp'], ['Arus Bersih (Rp)', 'rp']];
  const dataRingkasan = [...ringkasan.values()];
  if (ekspor && req.query.get('laporan') === 'ringkasan') {
    return laporan.csv(res, `ringkasan-${ringkas}-${p.awal}-${p.akhir}`, kolomRingkasan, dataRingkasan);
  }
  if (ekspor) return laporan.csv(res, `keuangan-${p.awal}-${p.akhir}`, KOLOM, baris, total);
  const pesan = req.query.get('pesan');
  const isi = `
    ${laporan.judulLaporan('Keuangan', cakupan, DASAR + '/ekspor.csv?' + query,
      `<a href="${DASAR}/baru" class="tombol tombol--primer">Catat Transaksi</a>
        <a href="/admin/akuntansi" class="tombol tombol--sekunder">Laporan Akuntansi</a>
        <a href="${DASAR}/ekspor.csv?${esc(query)}&amp;laporan=ringkasan" class="tombol tombol--sekunder">Unduh CSV Ringkasan</a>`)}
    ${pesan === 'tersimpan' ? '<p class="pemberitahuan tanpa-cetak" role="status">Transaksi tersimpan dan jurnal telah dicatat.</p>' : ''}
    ${laporan.saring(DASAR, laporan.medanTanggal('awal', 'Dari Tanggal', p.awal) +
      laporan.medanTanggal('akhir', 'Sampai Tanggal', p.akhir) +
      `<label class="medan"><span>Ringkasan</span><select name="ringkas">
      ${opsi({ harian: 'Harian', bulanan: 'Bulanan' }, ringkas)}</select></label>
      <label class="medan"><span>Kategori</span><select name="kategori"><option value="">Semua Kategori</option>
      ${opsi(Object.fromEntries([...Object.values(JENIS), ...SUMBER.values(), 'Lain-lain'].map(n => [n, n])), kategori)}</select></label>`)}
    ${laporan.tabel(ringkas === 'harian' ? 'Ringkasan Harian' : 'Ringkasan Bulanan', kolomRingkasan, dataRingkasan)}
    ${laporan.tabel('Buku Kas dan Bank', KOLOM, baris, total)}
    <p class="petunjuk">Mutasi antara kas dan bank muncul pada kedua akun dan tidak menambah pemasukan atau pengeluaran.</p>`;
  res.html(halaman({ judul: 'Keuangan', kini: DASAR, sesi, isi, kepala: laporan.KEPALA }));
}

function opsi(data, nilai) {
  return Object.entries(data).map(([k, label]) =>
    `<option value="${esc(k)}"${nilai === k ? ' selected' : ''}>${esc(label)}</option>`).join('');
}

function formulir(req, res, sesi, k = {}, galat, editId = null) {
  const jenis = Object.hasOwn(JENIS, k.jenis) ? k.jenis : 'biaya';
  const aksi = editId ? `${DASAR}/${editId}/edit` : `${DASAR}/baru`;
  const judul = JENIS[jenis];
  const akun = (nama, label, data, nilai) =>
    `<label class="medan"><span>${label}</span><select name="${nama}" required>${opsi(data, k[nama] ?? nilai)}</select></label>`;
  const isi = `
    <div class="adm-judul"><h1>${editId ? `Edit Transaksi KM-${editId}` : 'Catat Transaksi'}</h1><a class="tombol tombol--sekunder tombol--kembali" href="${editId ? `${DASAR}/bukti/${editId}` : DASAR}">Kembali</a></div>
    ${editId ? '' : `<nav class="tab" aria-label="Jenis transaksi">${Object.entries(JENIS).map(([key, label]) =>
      `<a href="${DASAR}/baru?jenis=${key}"${key === jenis ? ' aria-current="page"' : ''}>${judulTab(label)}</a>`).join('')}</nav>`}
    ${galat ? `<p class="pemberitahuan pemberitahuan--galat" role="alert">${esc(galat)}</p>` : ''}
    <form class="adm-panel formulir" method="post" action="${aksi}" data-konfirmasi="${editId ? 'Simpan perubahan? Jurnal lama dibalik otomatis dan jurnal baru dicatat.' : 'Simpan transaksi dan catat jurnal otomatis?'}">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      <input type="hidden" name="kunci" value="${esc(k.kunci || randomUUID())}">
      <input type="hidden" name="jenis" value="${jenis}">
      <h2 class="sub-judul">${judul}</h2>
      <div class="formulir__grid">
        ${laporan.medanTanggal('tanggal', 'Tanggal Transaksi', k.tanggal ?? hariIni())}
        ${akun('dana', jenis === 'modal' ? 'Setor ke' : 'Sumber dana', DANA, '1-101')}
        ${jenis === 'biaya' ? akun('beban', 'Kategori biaya', BEBAN, '5-201') : ''}
        ${jenis === 'mutasi' ? akun('tujuan', 'Tujuan dana', DANA, '1-102') : ''}
        <label class="medan"><span>Jumlah (Rp)</span><input name="jumlah" inputmode="numeric" pattern="[0-9]+" maxlength="16" required value="${esc(k.jumlah)}"></label>
        <label class="medan medan--lebar"><span>Catatan (Opsional)</span><input name="catatan" maxlength="200" value="${esc(k.catatan)}"></label>
        ${editId ? `<label class="medan medan--lebar"><span>Alasan Perubahan</span><input name="alasan" required maxlength="200" value="${esc(k.alasan)}"></label>` : ''}
      </div>
      <div class="formulir__aksi"><button class="tombol tombol--primer">${editId ? 'Simpan Perubahan' : 'Simpan Transaksi'}</button></div>
    </form>`;
  res.html(halaman({ judul: editId ? `Edit Transaksi KM-${editId}` : 'Catat Transaksi', kini: DASAR, sesi, isi, kepala: laporan.GERAK }), galat ? 400 : 200);
}

// Validasi isian dan pemetaan akun, dipakai Catat Transaksi dan Edit Transaksi.
function urai(k) {
  const jumlah = Number(k.jumlah);
  const salah = (pesan) => ({ galat: pesan });
  if (!Object.hasOwn(JENIS, k.jenis) || !Object.hasOwn(DANA, k.dana)) return salah('Jenis transaksi atau sumber dana tidak valid.');
  if (!laporan.tanggalSah(k.tanggal) || k.tanggal > hariIni()) return salah('Tanggal transaksi harus valid dan tidak boleh melewati hari ini.');
  if (!/^\d+$/.test(k.jumlah || '') || !Number.isSafeInteger(jumlah) || jumlah <= 0) return salah('Jumlah harus berupa bilangan bulat rupiah lebih dari nol.');
  if (k.jenis === 'biaya' && !Object.hasOwn(BEBAN, k.beban)) return salah('Pilih kategori biaya yang tersedia.');
  if (k.jenis === 'mutasi' && (!Object.hasOwn(DANA, k.tujuan) || k.dana === k.tujuan)) return salah('Sumber dan tujuan dana harus berbeda.');
  const catatan = String(k.catatan ?? '').trim();
  if (catatan.length > 200) return salah('Catatan maksimal 200 karakter.');
  const [debit, kredit] = {
    biaya: [k.beban, k.dana], modal: [k.dana, '3-101'], prive: ['3-102', k.dana], mutasi: [k.tujuan, k.dana],
  }[k.jenis];
  const label = k.jenis === 'biaya' ? `Biaya operasional – ${BEBAN[k.beban]}`
    : k.jenis === 'mutasi' ? `Mutasi ${DANA[k.dana]} ke ${DANA[k.tujuan]}` : JENIS[k.jenis];
  return { jumlah, catatan, debit, kredit, keterangan: catatan ? `${label} · ${catatan}` : label };
}

// Isian formulir dari data tersimpan.
function isianDari(m) {
  const k = { jenis: m.jenis, tanggal: m.tanggal, jumlah: String(m.jumlah), catatan: m.catatan };
  if (m.jenis === 'biaya') Object.assign(k, { beban: m.akun_debit, dana: m.akun_kredit });
  if (m.jenis === 'modal') k.dana = m.akun_debit;
  if (m.jenis === 'prive') k.dana = m.akun_kredit;
  if (m.jenis === 'mutasi') Object.assign(k, { tujuan: m.akun_debit, dana: m.akun_kredit });
  return k;
}

function formulirEdit(req, res, sesi, id) {
  const m = db.prepare('SELECT * FROM kas_manual WHERE id = ?').get(id);
  if (!m) return res.alih(DASAR);
  if (m.batal) return res.alih(`${DASAR}/bukti/${id}`);
  formulir(req, res, sesi, isianDari(m), null, id);
}

function simpanEdit(req, res, sesi, id) {
  const m = db.prepare('SELECT * FROM kas_manual WHERE id = ?').get(id);
  if (!m) return res.alih(DASAR);
  const k = { ...req.form.kolom, jenis: m.jenis };
  const u = urai(k);
  if (u.galat) return formulir(req, res, sesi, k, u.galat, id);
  try {
    const alasan = koreksi.bacaAlasan(k);
    transaksi(() => {
      const kini = db.prepare('SELECT * FROM kas_manual WHERE id = ?').get(id);
      if (kini.batal) throw new Error('Transaksi ini sudah dibatalkan.');
      const lama = koreksi.balikSumber({ sumber: 'kas_manual', sumberId: id, oleh: sesi.pengguna.id, alasan });
      db.prepare('UPDATE kas_manual SET tanggal = ?, akun_debit = ?, akun_kredit = ?, jumlah = ?, catatan = ? WHERE id = ?')
        .run(k.tanggal, u.debit, u.kredit, u.jumlah, u.catatan, id);
      const baru = catatJurnal({ tanggal: k.tanggal, keterangan: u.keterangan, sumber: 'kas_manual', sumberId: id, oleh: sesi.pengguna.id,
        baris: [{ akun: u.debit, debit: u.jumlah }, { akun: u.kredit, kredit: u.jumlah }] });
      koreksi.tautkanPengganti(lama, baru);
      log(sesi.pengguna.id, 'keuangan.edit', { id, alasan, sebelum: { tanggal: kini.tanggal, jumlah: kini.jumlah, debit: kini.akun_debit, kredit: kini.akun_kredit },
        sesudah: { tanggal: k.tanggal, jumlah: u.jumlah, debit: u.debit, kredit: u.kredit } });
    });
    res.alih(`${DASAR}/bukti/${id}?pesan=diubah`);
  } catch (e) { formulir(req, res, sesi, k, e.message, id); }
}

function batal(req, res, sesi, id) {
  try {
    const alasan = koreksi.bacaAlasan(req.form.kolom);
    transaksi(() => {
      const m = db.prepare('SELECT * FROM kas_manual WHERE id = ?').get(id);
      if (!m || m.batal) throw new Error('Transaksi tidak ditemukan atau sudah dibatalkan.');
      koreksi.balikSumber({ sumber: 'kas_manual', sumberId: id, oleh: sesi.pengguna.id, alasan });
      db.prepare('UPDATE kas_manual SET batal = 1 WHERE id = ?').run(id);
      log(sesi.pengguna.id, 'keuangan.batal', { id, alasan, jumlah: m.jumlah });
    });
    res.alih(`${DASAR}/bukti/${id}?pesan=batal`);
  } catch (e) { res.alih(`${DASAR}/bukti/${id}?galat=${encodeURIComponent(e.message)}`); }
}

function simpan(req, res, sesi) {
  const k = req.form.kolom;
  const jumlah = Number(k.jumlah);
  const gagal = (pesan) => formulir(req, res, sesi, k, pesan);
  if (!Object.hasOwn(JENIS, k.jenis) || !Object.hasOwn(DANA, k.dana)) return gagal('Jenis transaksi atau sumber dana tidak valid.');
  if (!laporan.tanggalSah(k.tanggal) || k.tanggal > hariIni()) return gagal('Tanggal transaksi harus valid dan tidak boleh melewati hari ini.');
  if (!/^\d+$/.test(k.jumlah || '') || !Number.isSafeInteger(jumlah) || jumlah <= 0) return gagal('Jumlah harus berupa bilangan bulat rupiah lebih dari nol.');
  if (k.jenis === 'biaya' && !Object.hasOwn(BEBAN, k.beban)) return gagal('Pilih kategori biaya yang tersedia.');
  if (k.jenis === 'mutasi' && (!Object.hasOwn(DANA, k.tujuan) || k.dana === k.tujuan)) return gagal('Sumber dan tujuan dana harus berbeda.');
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(k.kunci || '')) {
    return formulir(req, res, sesi, { ...k, kunci: undefined }, 'Formulir tidak valid. Coba simpan kembali.');
  }
  const catatan = String(k.catatan ?? '').trim();
  if (catatan.length > 200) return gagal('Catatan maksimal 200 karakter.');
  const [debit, kredit] = {
    biaya: [k.beban, k.dana], modal: [k.dana, '3-101'], prive: ['3-102', k.dana], mutasi: [k.tujuan, k.dana],
  }[k.jenis];
  const label = k.jenis === 'biaya' ? `Biaya operasional – ${BEBAN[k.beban]}`
    : k.jenis === 'mutasi' ? `Mutasi ${DANA[k.dana]} ke ${DANA[k.tujuan]}` : JENIS[k.jenis];
  const oleh = sesi.pengguna.id;
  const id = transaksi(() => {
    const sudah = db.prepare('SELECT * FROM kas_manual WHERE kunci = ?').get(k.kunci);
    if (sudah) {
      const sama = sudah.dibuat_oleh === oleh && sudah.tanggal === k.tanggal && sudah.jenis === k.jenis &&
        sudah.akun_debit === debit && sudah.akun_kredit === kredit && sudah.jumlah === jumlah && sudah.catatan === catatan;
      return sama ? sudah.id : null;
    }
    const hasil = db.prepare(`INSERT INTO kas_manual (tanggal, jenis, akun_debit, akun_kredit, jumlah, catatan, kunci, dibuat_oleh)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(k.tanggal, k.jenis, debit, kredit, jumlah, catatan, k.kunci, oleh);
    const sumberId = Number(hasil.lastInsertRowid);
    catatJurnal({ tanggal: k.tanggal, keterangan: catatan ? `${label} · ${catatan}` : label,
      sumber: 'kas_manual', sumberId, oleh, baris: [{ akun: debit, debit: jumlah }, { akun: kredit, kredit: jumlah }] });
    log(oleh, 'keuangan.simpan', { id: sumberId, jenis: k.jenis, jumlah });
    return sumberId;
  });
  if (id === null) return formulir(req, res, sesi, { ...k, kunci: undefined }, 'Formulir ini sudah digunakan. Periksa data sebelum menyimpan lagi.');
  res.alih(`${DASAR}/bukti/${id}?pesan=tersimpan`);
}

function bukti(req, res, sesi, id) {
  const m = db.prepare(`SELECT m.*, d.nama debit, k.nama kredit FROM kas_manual m
    JOIN akun d ON d.kode = m.akun_debit JOIN akun k ON k.kode = m.akun_kredit WHERE m.id = ?`).get(id);
  if (!m) return res.alih(DASAR);
  const judul = m.jenis === 'modal' ? 'Bukti kas atau bank masuk'
    : m.jenis === 'mutasi' ? 'Bukti mutasi kas dan bank' : 'Bukti kas atau bank keluar';
  const isi = `
    ${laporan.judulLaporan(judul, `Nomor KM-${m.id} · ${tgl(m.tanggal)}`, null,
      `<a class="tombol tombol--sekunder tombol--kembali" href="${DASAR}">Kembali</a>`)}
    ${req.query.get('pesan') === 'tersimpan' ? '<p class="pemberitahuan tanpa-cetak" role="status">Transaksi tersimpan dan jurnal telah dicatat.</p>' : ''}
    ${req.query.get('pesan') === 'diubah' ? '<p class="pemberitahuan tanpa-cetak" role="status">Perubahan tersimpan. Jurnal lama dibalik dan jurnal baru dicatat.</p>' : ''}
    ${req.query.get('pesan') === 'batal' ? '<p class="pemberitahuan tanpa-cetak" role="status">Transaksi dibatalkan. Jurnalnya sudah dibalik.</p>' : ''}
    ${req.query.get('galat') ? `<p class="pemberitahuan pemberitahuan--galat tanpa-cetak" role="alert">${esc(req.query.get('galat'))}</p>` : ''}
    ${m.batal ? '<p class="pemberitahuan" role="status">Transaksi ini sudah dibatalkan dan tidak dihitung di laporan.</p>' : `<div class="baris-aksi tanpa-cetak">
      <a class="tombol tombol--primer" href="${DASAR}/${m.id}/edit">Edit Transaksi</a></div>`}
    <section class="adm-panel laporan-panel"><h2 class="sub-judul">${JENIS[m.jenis]}</h2>
      <dl><dt>Jumlah</dt><dd>${rupiah(m.jumlah)}</dd><dt>Akun debit</dt><dd>${esc(m.debit)}</dd>
        <dt>Akun kredit</dt><dd>${esc(m.kredit)}</dd><dt>Catatan</dt><dd>${esc(m.catatan || '-')}</dd></dl></section>
    ${riwayatHtml(koreksi.riwayat(['keuangan.edit', 'keuangan.batal'], m.id))}
    ${m.batal ? '' : `<form class="adm-panel formulir tanpa-cetak" method="post" action="${DASAR}/${m.id}/batal" data-konfirmasi="Batalkan transaksi KM-${m.id} sebesar ${rupiah(m.jumlah)}? Jurnalnya akan dibalik.">
      <h2 class="sub-judul">Batalkan Transaksi</h2>
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      <label class="medan"><span>Alasan Pembatalan</span><input name="alasan" required maxlength="200"></label>
      <div class="formulir__aksi"><button class="tombol tombol--sekunder">Batalkan Transaksi</button></div></form>`}`;
  res.html(halaman({ judul, kini: DASAR, sesi, isi, kepala: laporan.KEPALA }));
}

function riwayatHtml(data) {
  if (!data.length) return '';
  return `<section class="adm-panel laporan-panel"><h2 class="sub-judul">Riwayat Perubahan</h2><ul class="daftar-batch">${data.map(r =>
    `<li><span>${esc(tgl(r.waktu))} · ${esc(r.nama || 'Admin')}</span><strong>${r.rincian.sesudah ? 'Diubah' : 'Dibatalkan'}</strong><span>${esc(r.rincian.alasan || '')}</span></li>`).join('')}</ul></section>`;
}

module.exports = { daftar, formulir, simpan, bukti, formulirEdit, simpanEdit, batal, riwayatHtml };

