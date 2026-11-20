'use strict';
const { db } = require('../db');
const { halaman } = require('../views/tata-letak');
const { esc, tgl, rupiah } = require('../views/util');
const { hariIni } = require('./produk');
const laporan = require('./laporan-keuangan');
const { saldoModal } = require('./modal-awal');
const { alokasi } = require('../biaya-pembelian');

const DASAR = '/admin/akuntansi';
const TANGGAL = 'substr(j.tanggal, 1, 10)';
const NAMA = {
  'jurnal-umum': 'Jurnal Umum', 'buku-besar': 'Buku Besar', 'laba-rugi': 'Laporan Laba Rugi',
  neraca: 'Neraca', 'arus-kas': 'Laporan Arus Kas', calk: 'Catatan atas Laporan Keuangan',
  margin: 'Margin Penjualan', 'peredaran-bruto': 'Rekap Peredaran Bruto Bulanan', spt: 'Bahan SPT Tahunan',
};
const NILAI = [['Pos'], ['Jumlah (Rp)', 'rp']];
const DATA_JURNAL = `FROM jurnal j JOIN jurnal_baris b ON b.jurnal_id = j.id JOIN akun a ON a.kode = b.akun_kode`;

const SUMBER_JURNAL = ['manual', 'pembalik', 'saldo_awal', 'koreksi_modal_awal'];
// Saldo awal: jurnal sebelum tanggal awal ditambah koreksi saldo awal yang dicatat tepat pada tanggal awal.
const PEMBUKA = `(j.sumber = 'saldo_awal' OR (b.akun_kode = '3-101' AND j.sumber = 'koreksi_modal_awal'))`;

function tautanSumber(j) {
  if (SUMBER_JURNAL.includes(j.sumber)) return '/admin/akuntansi/jurnal/' + j.id;
  const id = j.sumber === 'bayar_utang' ? j.pembelian_id : j.sumber_id;
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const jalur = {
    pembelian: '/admin/pembelian/', bayar_utang: '/admin/pembelian/',
    penjualan: '/admin/penjualan/', batal_penjualan: '/admin/penjualan/',
    kas_manual: '/admin/keuangan/bukti/', setor_konsinyasi: '/admin/konsinyasi/setoran/',
    stok_awal: '/admin/produk/',
  }[j.sumber];
  if (!jalur) return null;
  return jalur + id + (j.sumber === 'setor_konsinyasi' ? '/dokumen' : j.sumber === 'stok_awal' ? '/kartu-stok' : '');
}

function jurnalUmum({ awal, akhir, riwayat }) {
  const kolom = [['Tanggal', 'tgl'], ['No. Jurnal'], ['Keterangan'], ['Akun'], ['Debit (Rp)', 'rp'], ['Kredit (Rp)', 'rp']];
  const data = db.prepare(`SELECT ${TANGGAL} tanggal, j.id, j.keterangan, j.sumber, j.sumber_id,
    CASE WHEN j.sumber = 'bayar_utang' THEN (SELECT pembelian_id FROM pembayaran_utang WHERE id = j.sumber_id) END pembelian_id, a.kode, a.nama, b.debit, b.kredit
    ${DATA_JURNAL} WHERE ${TANGGAL} BETWEEN ? AND ?
    ${riwayat ? '' : `AND j.sumber <> 'pembalik' AND NOT EXISTS (SELECT 1 FROM jurnal_revisi r WHERE r.jurnal_lama = j.id)`}
    ORDER BY ${TANGGAL}, j.id, b.id`).all(awal, akhir);
  return {
    sumber: new Map(data.map(j => [j.id, tautanSumber(j)])),
    kolom, baris: data.map(j => [j.tanggal, j.id, j.keterangan, `${j.kode} · ${j.nama}`, j.debit, j.kredit]),
    total: ['Total', '', '', '', data.reduce((n, j) => n + j.debit, 0), data.reduce((n, j) => n + j.kredit, 0)],
    catatan: riwayat ? 'Menampilkan juga jurnal yang sudah dikoreksi beserta jurnal pembaliknya.' : null,
  };
}

function bukuBesar({ awal, akhir }, akun) {
  const kolom = [['Tanggal', 'tgl'], ['No. Jurnal'], ['Keterangan'], ['Debit (Rp)', 'rp'], ['Kredit (Rp)', 'rp'], ['Saldo (Rp)', 'rp']];
  const arah = akun.saldo_normal === 'debit' ? 1 : -1;
  const pembuka = db.prepare(`SELECT COALESCE(SUM(b.debit - b.kredit), 0) nilai ${DATA_JURNAL}
    WHERE b.akun_kode = ? AND (${TANGGAL} < ? OR (${PEMBUKA} AND ${TANGGAL} = ?))`).get(akun.kode, awal, awal).nilai * arah;
  let saldo = pembuka;
  let debit = 0;
  let kredit = 0;
  const baris = [['', '', 'Saldo awal', 0, 0, pembuka]];
  for (const j of db.prepare(`SELECT ${TANGGAL} tanggal, j.id, j.keterangan, b.debit, b.kredit ${DATA_JURNAL}
    WHERE b.akun_kode = ? AND ${TANGGAL} BETWEEN ? AND ? AND NOT (${PEMBUKA} AND ${TANGGAL} = ?)
    ORDER BY ${TANGGAL}, j.id, b.id`).iterate(akun.kode, awal, akhir, awal)) {
    debit += j.debit;
    kredit += j.kredit;
    saldo += (j.debit - j.kredit) * arah;
    baris.push([j.tanggal, j.id, j.keterangan, j.debit, j.kredit, saldo]);
  }
  return { kolom, baris, total: ['', '', 'Saldo akhir dan mutasi periode', debit, kredit, saldo],
    catatan: `Akun ${akun.kode} · ${akun.nama}. Saldo normal ${akun.saldo_normal}.` };
}

function saldoAkun(awal, akhir) {
  return db.prepare(`SELECT a.kode, a.nama, a.jenis, SUM(b.debit - b.kredit) saldo
    ${DATA_JURNAL} WHERE ${TANGGAL} BETWEEN ? AND ? GROUP BY a.kode ORDER BY a.kode`).all(awal, akhir);
}

function labaRugi({ awal, akhir }) {
  const akun = saldoAkun(awal, akhir);
  const pendapatan = akun.filter(a => a.jenis === 'pendapatan');
  const beban = akun.filter(a => a.jenis === 'beban');
  const jumlahPendapatan = -pendapatan.reduce((n, a) => n + a.saldo, 0);
  const hpp = beban.find(a => a.kode === '5-101')?.saldo ?? 0;
  const operasi = beban.filter(a => !['5-101', '5-205'].includes(a.kode));
  const pajak = beban.find(a => a.kode === '5-205')?.saldo ?? 0;
  const sebelumPajak = jumlahPendapatan - hpp - operasi.reduce((n, a) => n + a.saldo, 0);
  return { kolom: NILAI, baris: [
    ...pendapatan.map(a => [a.nama, -a.saldo]),
    ['Jumlah pendapatan bersih', jumlahPendapatan], ['Harga pokok penjualan', hpp], ['Laba (rugi) bruto', jumlahPendapatan - hpp],
    ...operasi.map(a => [a.nama, a.saldo]), ['Laba (rugi) sebelum pajak', sebelumPajak], ['Beban PPh final tercatat', pajak],
  ], total: ['Laba (rugi) bersih', sebelumPajak - pajak] };
}

function neraca({ awal, akhir }) {
  const akun = saldoAkun('0001-01-01', akhir);
  const baris = [];
  const kelompok = (jenis, arah) => {
    const data = akun.filter(a => a.jenis === jenis);
    baris.push(...data.map(a => [a.nama, arah * a.saldo]));
    return arah * data.reduce((n, a) => n + a.saldo, 0);
  };
  const aset = kelompok('aset', 1);
  baris.push(['Jumlah aset', aset]);
  const liabilitas = kelompok('liabilitas', -1);
  baris.push(['Jumlah liabilitas', liabilitas]);
  const modal = kelompok('ekuitas', -1);
  const labaPeriode = labaRugi({ awal, akhir }).total[1];
  const labaKumulatif = -akun.filter(a => ['pendapatan', 'beban'].includes(a.jenis)).reduce((n, a) => n + a.saldo, 0);
  baris.push(['Akumulasi laba (rugi) sebelum periode', labaKumulatif - labaPeriode],
    ['Laba (rugi) periode berjalan', labaPeriode], ['Jumlah ekuitas', modal + labaKumulatif],
    ['Jumlah liabilitas dan ekuitas', liabilitas + modal + labaKumulatif]);
  return { kolom: NILAI, baris, total: ['Selisih neraca', aset - liabilitas - modal - labaKumulatif] };
}

function arusKas({ awal, akhir }) {
  const pembuka = db.prepare(`SELECT COALESCE(SUM(b.debit - b.kredit), 0) nilai ${DATA_JURNAL}
    WHERE b.akun_kode IN ('1-101', '1-102') AND (${TANGGAL} < ? OR (j.sumber = 'saldo_awal' AND ${TANGGAL} = ?))`).get(awal, awal).nilai;
  const arus = db.prepare(`
    SELECT SUM(CASE WHEN a.kode IN ('1-101', '1-102') THEN b.debit - b.kredit ELSE 0 END) kas,
      SUM(CASE WHEN a.jenis = 'ekuitas' THEN b.kredit - b.debit ELSE 0 END) pendanaan,
      SUM(CASE WHEN a.kode = '1-201' THEN b.kredit - b.debit ELSE 0 END) investasi
    ${DATA_JURNAL} WHERE ${TANGGAL} BETWEEN ? AND ? AND NOT (j.sumber = 'saldo_awal' AND ${TANGGAL} = ?)
    GROUP BY j.id HAVING kas <> 0`).all(awal, akhir, awal);
  const kelompok = { operasi: [0, 0], investasi: [0, 0], pendanaan: [0, 0] };
  const catat = (nilai, data) => { data[0] += Math.max(nilai, 0); data[1] += Math.max(-nilai, 0); };
  for (const j of arus) {
    // Batasi klasifikasi pada kas yang benar-benar berpindah, termasuk perolehan aset yang sebagian dibiayai utang.
    const bagian = (nilai, kas) => Math.sign(nilai) === Math.sign(kas) ? Math.sign(kas) * Math.min(Math.abs(nilai), Math.abs(kas)) : 0;
    const pendanaan = bagian(j.pendanaan, j.kas);
    const investasi = bagian(j.investasi, j.kas - pendanaan);
    catat(pendanaan, kelompok.pendanaan);
    catat(investasi, kelompok.investasi);
    catat(j.kas - pendanaan - investasi, kelompok.operasi);
  }
  const perubahan = Object.values(kelompok).reduce((n, [masuk, keluar]) => n + masuk - keluar, 0);
  return {
    kolom: [['Aktivitas'], ['Masuk (Rp)', 'rp'], ['Keluar (Rp)', 'rp'], ['Arus Bersih atau Saldo (Rp)', 'rp']],
    baris: [
      ['Saldo awal kas dan bank', 0, 0, pembuka],
      ...Object.entries(kelompok).map(([nama, [masuk, keluar]]) => [`Aktivitas ${nama}`, masuk, keluar, masuk - keluar]),
      ['Perubahan bersih kas dan bank', ...[0, 1].map(i => Object.values(kelompok).reduce((n, k) => n + k[i], 0)), perubahan],
    ],
    total: ['Saldo akhir kas dan bank', 0, 0, pembuka + perubahan],
    catatan: 'Metode langsung berdasarkan jurnal kas dan bank. Mutasi internal dan transaksi tanpa arus kas dikeluarkan. Pelunasan utang dikelompokkan sebagai aktivitas operasi.',
  };
}

function calk(p) {
  const a = new Map(saldoAkun('0001-01-01', p.akhir).map(x => [x.kode, x.saldo]));
  const nilai = (kode, arah = 1) => (a.get(kode) || 0) * arah;
  const kolom = [['Catatan'], ['Rincian'], ['Saldo (Rp)', 'rp']];
  return { kolom, baris: [
    ['1. Informasi umum', 'Apotek Mitra Bunda menjalankan usaha apotek sebagai usaha perorangan.', null],
    ['2. Dasar penyusunan', 'Format catatan mengacu pada Bab 6 SAK EMKM. Angka berasal dari jurnal dalam rupiah. Pemilik perlu meninjau kelengkapan pengungkapan dan mengesahkan pernyataan kepatuhan.', null],
    ['2. Kebijakan pengukuran', 'Jurnal mencatat transaksi dengan dasar akrual dan biaya historis. Pembelian persediaan dicatat sebesar biaya perolehan. Beban pokok diakui ketika barang terjual sesuai jurnal penjualan.', null],
    ['2. Pendapatan dan beban', 'Pendapatan dan beban disajikan dari akun jurnal terkait. Komisi konsinyasi disajikan sesuai pencatatan jurnal.', null],
    ['3. Kas dan bank', 'Kas', nilai('1-101')], ['3. Kas dan bank', 'Bank', nilai('1-102')],
    ['4. Piutang dan persediaan', 'Piutang usaha', nilai('1-103')], ['4. Piutang dan persediaan', 'Persediaan obat dan barang', nilai('1-104')],
    ['5. Aset tetap', 'Peralatan tercatat', nilai('1-201')],
    ['6. Liabilitas', 'Utang usaha', nilai('2-101', -1)], ['6. Liabilitas', 'Utang konsinyasi', nilai('2-102', -1)],
    ['6. Liabilitas', 'Utang pajak', nilai('2-103', -1)],
    ['7. Ekuitas', 'Modal pemilik', nilai('3-101', -1)], ['7. Ekuitas', 'Prive (pengurang ekuitas)', nilai('3-102', -1)],
    ['8. Hasil usaha', 'Laba (rugi) bersih periode berjalan', labaRugi(p).total[1]],
  ] };
}

function peredaranBruto({ tahun }) {
  const data = db.prepare(`WITH transaksi AS (
    SELECT substr(j.tanggal, 1, 7) bulan, j.sumber,
      SUM(CASE WHEN a.kode IN ('1-101', '1-102', '1-103') THEN b.debit - b.kredit ELSE 0 END) tagihan,
      SUM(CASE WHEN a.kode IN ('4-101', '4-104') THEN b.kredit - b.debit ELSE 0 END) penjualan,
      SUM(CASE WHEN a.kode = '4-103' THEN b.debit - b.kredit ELSE 0 END) diskon,
      SUM(CASE WHEN a.kode = '4-102' THEN b.kredit - b.debit ELSE 0 END) komisi,
      SUM(CASE WHEN a.kode = '2-102' THEN b.kredit - b.debit ELSE 0 END) bagian_agen
    ${DATA_JURNAL} WHERE ${TANGGAL} BETWEEN ? AND ? GROUP BY j.id
  ) SELECT bulan, SUM(penjualan) penjualan, SUM(diskon) diskon,
      SUM(CASE WHEN komisi <> 0 OR (bagian_agen <> 0 AND (diskon <> 0 OR sumber LIKE 'penjualan%'))
        THEN CASE
          WHEN tagihan + diskon - penjualan > 0 THEN MAX(0, MIN(komisi + bagian_agen, tagihan + diskon - penjualan))
          WHEN tagihan + diskon - penjualan < 0 THEN MIN(0, MAX(komisi + bagian_agen, tagihan + diskon - penjualan))
          ELSE 0 END
        ELSE 0 END) titipan
    FROM transaksi GROUP BY bulan`).all(tahun + '-01-01', tahun + '-12-31');
  // Rekonstruksi bagian titipan dari komisi dan kewajiban agen yang tercermin
  // di kas, bank, atau piutang. Batasi penambahan pada nilai di luar akun penjualan.
  const peta = new Map(data.map(r => [r.bulan, r]));
  const batas = 500_000_000;
  const kolom = [['Bulan'], ['Penjualan Bruto (Rp)', 'rp'], ['Diskon (Rp)', 'rp'], ['Penjualan Titipan Tambahan (Rp)', 'rp'],
    ['Omzet Internal Setelah Diskon (Rp)', 'rp'], ['Peredaran Bruto Fiskal (Rp)', 'rp'], ['Dasar Perkiraan (Rp)', 'rp'], ['Perkiraan PPh Final 0,5% (Rp)', 'rp']];
  const total = ['Total tahun', 0, 0, 0, 0, 0, 0, 0];
  let kumulatif = 0;
  const baris = Array.from({ length: 12 }, (_, i) => {
    const bulan = tahun + '-' + String(i + 1).padStart(2, '0');
    const { penjualan, diskon, titipan } = peta.get(bulan) || { penjualan: 0, diskon: 0, titipan: 0 };
    const fiskal = penjualan + titipan;
    const sebelum = Math.max(0, kumulatif - batas);
    kumulatif += fiskal;
    const dasar = Math.max(0, kumulatif - batas) - sebelum;
    const pajak = Math.round(dasar / 200);
    const r = [bulan, penjualan, diskon, titipan, fiskal - diskon, fiskal, dasar, pajak];
    for (let k = 1; k < r.length; k++) total[k] += r[k];
    return r;
  });
  return { kolom, baris, total,
    catatan: 'Omzet internal memakai akun 4-101 dikurangi 4-103 dan mencakup nilai jual barang titipan. Perkiraan fiskal memakai omzet sebelum diskon dan ambang kumulatif Rp500 juta untuk wajib pajak orang pribadi (Pasal 60 PP 55/2022 sebagaimana diubah dengan PP 20/2026). Estimasi memakai data apotek dan mengasumsikan wajib pajak memenuhi syarat tarif final. Angka negatif menunjukkan koreksi estimasi kumulatif. Periksa kelayakan, kelengkapan omzet seluruh usaha, serta perlakuan konsinyasi sesuai perjanjian sebelum menghitung setoran.',
  };
}

function marginPenjualan({ awal, akhir }, kelompok) {
  const data = db.prepare(`SELECT p.id, p.diskon, b.produk_id, b.jumlah, b.harga, b.hpp_satuan,
      pr.nama, k.nama kategori
    FROM penjualan p JOIN penjualan_baris b ON b.penjualan_id = p.id
    JOIN produk pr ON pr.id = b.produk_id LEFT JOIN kategori k ON k.id = pr.kategori_id
    WHERE p.batal = 0 AND p.tanggal BETWEEN ? AND ? ORDER BY p.id, b.id`).all(awal, akhir);
  const hasil = new Map();
  for (let i = 0; i < data.length;) {
    let akhirNota = i + 1;
    while (data[akhirNota]?.id === data[i].id) akhirNota++;
    const nota = data.slice(i, akhirNota);
    const potongan = alokasi(data[i].diskon, nota.map(b => b.jumlah * b.harga));
    nota.forEach((b, k) => {
      const kategori = b.kategori || 'Tanpa kategori';
      const kode = kelompok === 'kategori' ? kategori : b.produk_id;
      const angka = hasil.get(kode) || [kelompok === 'kategori' ? kategori : b.nama, 0, 0, 0];
      angka[1] += b.jumlah * b.harga;
      angka[2] += potongan[k];
      angka[3] += b.jumlah * b.hpp_satuan;
      hasil.set(kode, angka);
    });
    i = akhirNota;
  }
  const ringkas = ([nama, bruto, diskon, hpp]) => {
    const neto = bruto - diskon;
    return [nama, bruto, diskon, neto, hpp, neto - hpp, neto ? Math.round((neto - hpp) / neto * 10000) / 100 : null];
  };
  const nilai = [...hasil.values()];
  const total = nilai.reduce((a, [, bruto, diskon, hpp]) => ['Total', a[1] + bruto, a[2] + diskon, a[3] + hpp], ['Total', 0, 0, 0]);
  return { kolom: [[kelompok === 'kategori' ? 'Kategori' : 'Produk'], ['Penjualan Bruto (Rp)', 'rp'], ['Diskon (Rp)', 'rp'],
    ['Penjualan Bersih (Rp)', 'rp'], ['HPP (Rp)', 'rp'], ['Laba Kotor (Rp)', 'rp'], ['Margin (%)']],
    baris: nilai.map(ringkas), total: ringkas(total),
    catatan: 'Diskon nota dialokasikan berdasarkan nilai jual tiap baris. HPP memakai biaya historis saat penjualan. Transaksi batal dikeluarkan. Pengelompokan memakai kategori produk saat ini.' };
}

// Bahan SPT Tahunan orang pribadi: peredaran bruto dan perkiraan PPh final per bulan, harta dan utang per 31 Desember.
function bahanSpt({ tahun }) {
  const pb = peredaranBruto({ tahun });
  const akhir = tahun + '-12-31' > hariIni() ? hariIni() : tahun + '-12-31';
  const saldo = saldoAkun('0001-01-01', akhir).filter(a => a.saldo);
  const harta = saldo.filter(a => a.jenis === 'aset'), utang = saldo.filter(a => a.jenis === 'liabilitas');
  const baris = [
    ...pb.baris.map(r => [`Peredaran bruto ${r[0]}`, r[5]]),
    ['Jumlah peredaran bruto setahun', pb.total[5]],
    ...pb.baris.filter(r => r[7]).map(r => [`Perkiraan PPh final ${r[0]}`, r[7]]),
    ['Jumlah perkiraan PPh final setahun', pb.total[7]],
    ...harta.map(a => [`Harta: ${a.nama} per ${akhir}`, a.saldo]),
    ['Jumlah harta usaha', harta.reduce((n, a) => n + a.saldo, 0)],
    ...utang.map(a => [`Utang: ${a.nama} per ${akhir}`, -a.saldo]),
    ['Jumlah utang usaha', -utang.reduce((n, a) => n + a.saldo, 0)],
  ];
  return { kolom: NILAI, baris, catatan: 'Bahan pengisian SPT Tahunan PPh Orang Pribadi: lampiran peredaran bruto dan PPh final per bulan, serta daftar harta dan utang usaha. Harta dan utang pribadi di luar usaha apotek tidak tercatat di sini dan perlu ditambahkan sendiri. Angka PPh merupakan perkiraan; cocokkan dengan bukti setor.' };
}

const LAPORAN = {
  'jurnal-umum': jurnalUmum, 'buku-besar': bukuBesar, 'laba-rugi': labaRugi, neraca,
  'arus-kas': arusKas, calk, margin: marginPenjualan, 'peredaran-bruto': peredaranBruto, spt: bahanSpt,
};

function tampil(req, res, sesi, nama = 'jurnal-umum', ekspor = false) {
  const judul = NAMA[nama];
  const jalur = DASAR + '/' + nama;
  const pajak = nama === 'peredaran-bruto' || nama === 'spt';
  const p = pajak ? { tahun: req.query.get('tahun') ?? hariIni().slice(0, 4) } : laporan.periode(req.query);
  if (!Object.hasOwn(NAMA, nama) || !p || (pajak && !/^(?!0000)\d{4}$/.test(p.tahun))) {
    return res.html(halaman({ judul: 'Akuntansi', kini: DASAR, sesi, isi:
      '<p class="pemberitahuan pemberitahuan--galat" role="alert">Jenis laporan atau periode tidak valid.</p><a class="tombol tombol--sekunder tombol--kembali" href="/admin/akuntansi">Kembali ke Akuntansi</a>' }), 400);
  }
  const akun = nama === 'buku-besar' ? db.prepare('SELECT * FROM akun ORDER BY kode').all() : [];
  const kode = req.query.get('akun') ?? akun[0]?.kode;
  const pilihan = akun.find(a => a.kode === kode);
  if (nama === 'buku-besar' && !pilihan) {
    return res.html(halaman({ judul, kini: DASAR, sesi, isi:
      '<p class="pemberitahuan pemberitahuan--galat" role="alert">Akun tidak ditemukan.</p><a class="tombol tombol--sekunder tombol--kembali" href="/admin/akuntansi/buku-besar">Kembali ke Buku Besar</a>' }), 400);
  }
  const kelompok = req.query.get('kelompok') === 'kategori' ? 'kategori' : 'produk';
  if (nama === 'jurnal-umum' && req.query.get('riwayat') === '1') p.riwayat = '1';
  const data = LAPORAN[nama](p, nama === 'margin' ? kelompok : pilihan);
  const modal = nama === 'jurnal-umum' || (nama === 'buku-besar' && pilihan?.kode === '3-101')
    ? Array.from(new Set([p.awal.slice(0, 8) + '01', ...db.prepare(`WITH RECURSIVE bulan(tanggal) AS (
      SELECT date(?, 'start of month', '+1 month')
      UNION ALL SELECT date(tanggal, '+1 month') FROM bulan WHERE date(tanggal, '+1 month') <= ?
    ) SELECT tanggal FROM bulan WHERE tanggal <= ?`).all(p.awal, p.akhir, p.akhir).map(b => b.tanggal)])) : [];
  const saldoAwal = modal.map(tanggal => [tanggal, saldoModal(tanggal)]);
  const kolomModal = [['Awal Bulan', 'tgl'], ['Saldo Awal Modal (Rp)', 'rp']];

  const query = new URLSearchParams(p);
  if (pilihan) query.set('akun', pilihan.kode);
  if (nama === 'margin') query.set('kelompok', kelompok);
  if (ekspor && saldoAwal.length && req.query.get('bagian') === 'saldo-awal') return laporan.csv(res, 'saldo-awal-modal-' + p.awal, kolomModal, saldoAwal);
  if (ekspor) return laporan.csv(res, `${nama}-${p.tahun ?? p.akhir}`, data.kolom, data.baris, data.total);
  const cakupan = pajak ? `Tahun ${p.tahun}` : `${tgl(p.awal)} – ${tgl(p.akhir)}${pilihan ? ' · ' + pilihan.nama : ''}`;
  const medan = pajak
    ? `<label class="medan"><span>Tahun Pajak</span><input name="tahun" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" value="${esc(p.tahun)}" required></label>`
    : laporan.medanTanggal('awal', 'Dari Tanggal', p.awal) + laporan.medanTanggal('akhir', 'Sampai Tanggal', p.akhir);
  const medanAkun = pilihan ? `<label class="medan"><span>Akun</span><select name="akun">${akun.map(a =>
    `<option value="${esc(a.kode)}"${a === pilihan ? ' selected' : ''}>${esc(a.kode)} · ${esc(a.nama)}</option>`).join('')}</select></label>` : '';
  const isi = `
    ${laporan.judulLaporan(judul, cakupan, jalur + '/ekspor.csv?' + query,
      `<a class="tombol tombol--sekunder" href="/admin/keuangan">Keuangan</a>`)}
    <div class="baris-aksi tanpa-cetak"><a class="tombol tombol--primer" href="${DASAR}/jurnal/baru">Tambah Jurnal</a>
      <a class="tombol tombol--sekunder" href="${DASAR}/saldo-awal">Saldo Awal Bulan</a>
      <a class="tombol tombol--sekunder" href="${DASAR}/tutup-bulan">Tutup Bulan</a>
      ${nama === 'jurnal-umum' ? `<a class="tombol tombol--sekunder" href="${jalur}?${esc(new URLSearchParams({ awal: p.awal, akhir: p.akhir, ...(p.riwayat ? {} : { riwayat: '1' }) }).toString())}">${p.riwayat ? 'Sembunyikan Riwayat Koreksi' : 'Tampilkan Riwayat Koreksi'}</a>` : ''}</div>
    <nav class="tab tanpa-cetak" aria-label="Laporan akuntansi">${Object.entries(NAMA).map(([key, label]) =>
      `<a href="${DASAR}/${key}"${key === nama ? ' aria-current="page"' : ''}>${label}</a>`).join('')}</nav>
    ${laporan.saring(jalur, medan + medanAkun + (nama === 'margin' ? `<label class="medan"><span>Kelompokkan Menurut</span><select name="kelompok"><option value="produk">Produk</option><option value="kategori"${kelompok === 'kategori' ? ' selected' : ''}>Kategori</option></select></label>` : ''))}
    ${saldoAwal.length ? `<section class="adm-panel laporan-panel"><p>Saldo modal dibawa otomatis dari jurnal. Catat koreksi jika saldo awal perlu disesuaikan.</p>
      <ul class="daftar-batch">${saldoAwal.map(([tglAwal, saldo]) => `<li><span>${tgl(tglAwal)}</span><strong>${rupiah(saldo)}</strong>${tglAwal <= hariIni() ? `<a class="tautan-kecil" href="${DASAR}/saldo-awal?bulan=${tglAwal.slice(0, 7)}">Ubah Saldo Awal</a>` : ''}</li>`).join('')}</ul>
      <div class="baris-aksi tanpa-cetak"><a class="tombol tombol--sekunder" href="${jalur}/ekspor.csv?${esc(query.toString())}&amp;bagian=saldo-awal">Unduh CSV Saldo Awal Modal</a></div></section>` : ''}
    ${data.catatan ? `<section class="adm-panel laporan-panel"><p class="petunjuk">${esc(data.catatan)}</p>
      ${pajak ? '<a href="https://jdih.kemenkeu.go.id/dok/pp-20-tahun-2026/summary">Ketentuan PPh final di JDIH Kementerian Keuangan</a>' : ''}</section>` : ''}
    ${laporan.tabel(nama === 'neraca' || nama === 'calk' ? 'Posisi per ' + tgl(p.akhir) : judul, data.kolom, data.baris, data.total, data.sumber)}`;
  res.html(halaman({ judul, kini: DASAR, sesi, isi, kepala: laporan.KEPALA }));
}

module.exports = { tampil, peredaranBruto, tautanSumber };
