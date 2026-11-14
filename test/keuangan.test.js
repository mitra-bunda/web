'use strict';
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { before, after, test } = require('node:test');
const { siap, tutup, minta, form, masuk } = require('./bantu');

let db, transaksi, catatJurnal, kuki, csrf;
const tahun = '2025';
const awal = tahun + '-02-01';
const akhir = tahun + '-02-28';
const periode = 'awal=' + awal + '&akhir=' + akhir;
const DASAR = '/admin/keuangan';
const AKUNTANSI = '/admin/akuntansi';

before(async () => {
  await siap();
  ({ db, transaksi, catatJurnal } = require('../src/db'));
  ({ kuki, csrf } = await masuk());
});
after(tutup);

const ambil = (jalur) => minta(jalur, { headers: { cookie: kuki } });
const simpan = (data) => minta(DASAR + '/baru', {
  method: 'POST',
  headers: { cookie: kuki },
  body: form({ _csrf: csrf, tanggal: awal, dana: '1-101', jumlah: '15000', kunci: randomUUID(), ...data }),
});
const csv = async (jalur) => {
  const respons = await ambil(jalur);
  assert.equal(respons.status, 200);
  assert.match(respons.headers.get('content-disposition'), /attachment; filename="[^"]+\.csv"/);
  const byte = Buffer.from(await respons.arrayBuffer());
  assert.equal(byte.subarray(0, 3).toString('hex'), 'efbbbf');
  return byte.subarray(3).toString('utf8');
};

test('empat jenis transaksi membuat jurnal otomatis yang seimbang dan bukti cetak', async () => {
  const contoh = [
    [{ jenis: 'modal', tanggal: tahun + '-01-30', jumlah: '100000' }, '1-101', '3-101'],
    [{ jenis: 'biaya', beban: '5-202', catatan: 'Sewa; "Februari" <tag>' }, '5-202', '1-101'],
    [{ jenis: 'prive', dana: '1-102', jumlah: '5000' }, '3-102', '1-102'],
    [{ jenis: 'mutasi', tujuan: '1-102', jumlah: '20000' }, '1-102', '1-101'],
    [{ jenis: 'mutasi', dana: '1-102', tujuan: '1-101', jumlah: '1000' }, '1-101', '1-102'],
  ];
  for (const [data, debit, kredit] of contoh) {
    const r = await simpan(data);
    assert.equal(r.status, 303);
    const lokasi = r.headers.get('location');
    const id = Number(lokasi.match(/bukti\/(\d+)/)[1]);
    const baris = db.prepare(`SELECT b.akun_kode, b.debit, b.kredit FROM jurnal j JOIN jurnal_baris b ON b.jurnal_id = j.id
      WHERE j.sumber = 'kas_manual' AND j.sumber_id = ? ORDER BY b.id`).all(id);
    const nilai = Number(data.jumlah || '15000');
    assert.deepEqual(baris.map(b => [b.akun_kode, b.debit, b.kredit]), [[debit, nilai, 0], [kredit, 0, nilai]]);
    const bukti = await (await ambil(lokasi)).text();
    assert.match(bukti, /Nomor KM-/);
    assert.match(bukti, /data-cetak/);
  }
  const web = await (await ambil(DASAR + '?' + periode)).text();
  assert.match(web, /Sewa; &quot;Februari&quot; &lt;tag&gt;/);
  assert.match(web, /\/admin\/keuangan\/bukti\/2/);
  const ekspor = await csv(DASAR + '/ekspor.csv?' + periode);
  assert.match(ekspor, /"Biaya operasional – Sewa · Sewa; ""Februari"" <tag>"/);
  assert.match(ekspor, /Total;;;-34000;14000;0;20000;/);
  const ringkasan = await csv(DASAR + '/ekspor.csv?' + periode + '&ringkas=bulanan&laporan=ringkasan');
  assert.match(ringkasan, /2025-02;0;20000;-20000/);
  const filter = await csv(DASAR + '/ekspor.csv?' + periode + '&kategori=Prive');
  assert.match(filter, /Prive;Prive;0;-5000;0;5000/);
  assert.doesNotMatch(filter, /Sewa/);
});

test('validasi server, CSRF, dan pengiriman ulang menjaga konsistensi kas dan jurnal', async () => {
  const jumlahManual = () => db.prepare('SELECT COUNT(*) n FROM kas_manual').get().n;
  const semula = jumlahManual();
  for (const tidakValid of [
    { jumlah: '-10' }, { jumlah: '1.5' }, { jumlah: '9007199254740992' }, { jumlah: '0' }, { tanggal: '2025-02-30' },
    { jenis: 'mutasi', tujuan: '1-101' }, { dana: '2-101' }, { jenis: 'biaya', beban: '5-101' },
    { jenis: 'constructor' },
  ]) assert.equal((await simpan({ jenis: 'modal', ...tidakValid })).status, 400);
  assert.equal((await simpan({ jenis: 'modal', _csrf: '' })).status, 403);
  assert.equal(jumlahManual(), semula);
  const data = { jenis: 'modal', tanggal: tahun + '-03-01', jumlah: '1200', kunci: randomUUID() };
  const [a, b] = await Promise.all([simpan(data), simpan(data)]);
  assert.equal(a.status, 303);
  assert.equal(a.headers.get('location'), b.headers.get('location'));
  assert.equal((await simpan({ ...data, jumlah: '1201' })).status, 400);
  assert.equal(jumlahManual(), semula + 1);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM jurnal WHERE sumber = 'kas_manual'").get().n, semula + 1);
});

test('laporan periode merekonsiliasi saldo awal, laba, neraca, dan arus kas', async () => {
  const jurnal = (tanggal, keterangan, sumber, baris) => transaksi(() => catatJurnal({ tanggal, keterangan, sumber, baris }));
  jurnal(tahun + '-01-30', 'Stok pembuka', 'stok_awal', [{ akun: '1-104', debit: 50000 }, { akun: '3-101', kredit: 50000 }]);
  jurnal(awal + ' 14:20:00', '=Uji CSV', 'penjualan', [
    { akun: '1-101', debit: 80000 }, { akun: '4-101', kredit: 80000 },
    { akun: '5-101', debit: 30000 }, { akun: '1-104', kredit: 30000 },
  ]);
  jurnal(akhir, 'Pembelian peralatan secara campuran', 'peralatan', [
    { akun: '1-201', debit: 20000 }, { akun: '1-102', kredit: 10000 }, { akun: '2-101', kredit: 10000 },
  ]);
  const j = await csv(AKUNTANSI + '/jurnal-umum/ekspor.csv?' + periode);
  assert.match(j, /2025-02-01;\d+;'=Uji CSV/);
  assert.match(j, /Total;;;;171000;171000/);
  const buku = await csv(AKUNTANSI + '/buku-besar/ekspor.csv?' + periode + '&akun=1-101');
  assert.match(buku, /;;Saldo awal;0;0;100000/);
  assert.match(buku, /;;Saldo akhir dan mutasi periode;81000;35000;146000/);
  const laba = await csv(AKUNTANSI + '/laba-rugi/ekspor.csv?' + periode);
  assert.match(laba, /Laba \(rugi\) bersih;35000/);
  const neraca = await csv(AKUNTANSI + '/neraca/ekspor.csv?' + periode);
  assert.match(neraca, /Jumlah aset;190000/);
  assert.match(neraca, /Jumlah liabilitas dan ekuitas;190000/);
  assert.match(neraca, /Selisih neraca;0/);
  const arus = await csv(AKUNTANSI + '/arus-kas/ekspor.csv?' + periode);
  assert.match(arus, /Aktivitas operasi;80000;15000;65000/);
  assert.match(arus, /Aktivitas investasi;0;10000;-10000/);
  assert.match(arus, /Aktivitas pendanaan;0;5000;-5000/);
  assert.match(arus, /Saldo akhir kas dan bank;0;0;150000/);
  const calk = await csv(AKUNTANSI + '/calk/ekspor.csv?' + periode);
  assert.match(calk, /Dasar penyusunan;Format catatan mengacu pada Bab 6 SAK EMKM/);
  assert.match(calk, /Liabilitas;Utang usaha;10000/);
});

test('rekap PPh memisahkan diskon, memasukkan titipan sekali, dan menerapkan ambang tahunan', async () => {
  const jurnal = (bulan, sumber, baris) => transaksi(() => catatJurnal({ tanggal: `2026-${bulan}-01`, keterangan: sumber, sumber, baris }));
  jurnal('01', 'penjualan', [{ akun: '1-101', debit: 489000000 }, { akun: '4-103', debit: 1000000 }, { akun: '4-101', kredit: 490000000 }]);
  jurnal('02', 'penjualan', [
    { akun: '1-102', debit: 39000000 }, { akun: '4-103', debit: 1000000 }, { akun: '4-101', kredit: 30000000 },
    { akun: '4-102', kredit: 2000000 }, { akun: '2-102', kredit: 8000000 },
  ]);
  jurnal('02', 'setor_konsinyasi', [{ akun: '2-102', debit: 8000000 }, { akun: '1-102', kredit: 8000000 }]);
  // Penjualan titipan yang sudah dibukukan bruto tidak ditambahkan kembali.
  jurnal('03', 'penjualan', [
    { akun: '1-101', debit: 5000000 }, { akun: '4-101', kredit: 5000000 },
    { akun: '5-101', debit: 4000000 }, { akun: '2-102', kredit: 4000000 },
  ]);
  const data = await csv(AKUNTANSI + '/peredaran-bruto/ekspor.csv?tahun=2026');
  assert.match(data, /2026-01;490000000;1000000;0;489000000;490000000;0;0/);
  assert.match(data, /2026-02;30000000;1000000;10000000;39000000;40000000;30000000;150000/);
  assert.match(data, /2026-03;5000000;0;0;5000000;5000000;5000000;25000/);
  assert.match(data, /Total tahun;525000000;2000000;10000000;533000000;535000000;35000000;175000/);
});

test('seluruh laporan dapat dicetak dan diekspor, dengan akses admin dan filter valid', async () => {
  const jalur = [DASAR, AKUNTANSI, ...['jurnal-umum', 'buku-besar', 'laba-rugi', 'neraca', 'arus-kas', 'calk', 'peredaran-bruto']
    .map(nama => AKUNTANSI + '/' + nama)];
  for (const p of jalur) {
    assert.equal((await minta(p)).status, 303);
    const r = await ambil(p);
    assert.equal(r.status, 200);
    const html = await r.text();
    assert.match(html, /\/aset\/css\/cetak\.css/);
    assert.match(html, /\/aset\/js\/cetak-laporan\.js/);
    assert.match(html, /\/ekspor\.csv\?/);
    assert.doesNotMatch(html, /\sstyle=|\sonclick=|<style[ >]|<script>/);
  }
  const formulir = await (await ambil(DASAR + '/baru')).text();
  assert.match(formulir, /gerak-keuangan\.css/);
  const css = await minta('/aset/css/gerak-keuangan.css');
  assert.equal(css.status, 200);
  assert.match(css.headers.get('content-type'), /text\/css/);
  const gerak = await css.text();
  assert.doesNotMatch(gerak, /prefers-reduced-motion/); // animasi selalu aktif (keputusan pemilik)
  assert.match(gerak, /dialog-keuangan 200ms/);
  assert.match(gerak, /tirai-keuangan 200ms/);
  assert.equal((await ambil(AKUNTANSI + '/buku-besar?akun=tidak-ada')).status, 400);
  assert.equal((await ambil(AKUNTANSI + '/peredaran-bruto?tahun=abcd')).status, 400);
  assert.equal((await ambil(DASAR + '?awal=2026-02-30')).status, 400);
});

test('faktur dengan PPN dan pembulatan tetap cocok dengan persediaan dan jurnal', async () => {
  const pid = db.prepare("INSERT INTO produk (nama, harga_jual) VALUES ('Barang faktur uji', 2000)").run().lastInsertRowid;
  const isi = { _csrf: csrf, pemasok_baru: 'Pemasok uji PPN', no_faktur: 'PPN-001', tanggal: awal,
    cara_bayar: 'utang', jatuh_tempo: akhir, 'produk_id[]': pid, 'jumlah[]': 3, 'harga[]': 1000,
    mode_ppn: 'terpisah', ppn: '330', ongkir: '2', diskon_faktur: '1', total_faktur: '3331', margin: '20' };
  const kirim = (data) => minta('/admin/pembelian/baru', { method: 'POST', headers: { cookie: kuki }, body: form(data) });
  assert.equal((await kirim({ ...isi, total_faktur: '3332' })).status, 422);
  const respons = await kirim(isi);
  assert.equal(respons.status, 303);
  assert.equal(db.prepare('SELECT SUM(jumlah * harga_beli) n FROM batch WHERE produk_id = ?').get(pid).n, 3331);
  assert.equal(db.prepare('SELECT harga_jual FROM produk WHERE id = ?').get(pid).harga_jual, 2000);
  const lokasi = respons.headers.get('location').split('?')[0];
  const detail = await (await ambil(lokasi)).text();
  assert.match(detail, /Rp330/);
  assert.match(detail, /Saran Jual Rp1\.389/);
  const jurnal = await (await ambil(AKUNTANSI + '/jurnal-umum?' + periode)).text();
  assert.ok(jurnal.includes('href="' + lokasi + '"'));
});

test('saldo awal modal dibawa ke bulan baru dan dapat dikoreksi sekali dengan jurnal berimbang', async () => {
  const bulan = '2025-04-01';
  const h = await (await ambil(AKUNTANSI + '/modal-awal?bulan=' + bulan)).text();
  const saldo = h.match(/name="saldo_sebelum" value="(\d+)"/)[1];
  const kunci = h.match(/name="kunci" value="([^"]+)"/)[1];
  const data = { _csrf: csrf, tanggal: bulan, saldo_sebelum: saldo, kunci, target: Number(saldo) + 1000, lawan: '1-102', alasan: 'Saldo pembuka bank uji' };
  const kirim = () => minta(AKUNTANSI + '/modal-awal', { method: 'POST', headers: { cookie: kuki }, body: form(data) });
  assert.equal((await kirim()).status, 303);
  assert.equal((await kirim()).status, 303);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM koreksi_modal_awal WHERE kunci=?').get(kunci).n, 1);
  const ekspor = await csv(AKUNTANSI + '/jurnal-umum/ekspor.csv?awal=2025-04-01&akhir=2025-05-31&bagian=saldo-awal');
  assert.ok(ekspor.includes('2025-04-01;' + data.target));
  assert.ok(ekspor.includes('2025-05-01;' + data.target));
});

test('margin mengalokasikan diskon nota dan memakai HPP historis', async () => {
  const produk = db.prepare("INSERT INTO produk (nama, harga_beli) VALUES ('Barang margin uji', 9000)").run().lastInsertRowid;
  const batch = db.prepare('INSERT INTO batch (produk_id, jumlah) VALUES (?, 0)').run(produk).lastInsertRowid;
  const nota = db.prepare(`INSERT INTO penjualan (nomor,tanggal,waktu,subtotal,diskon,total,hpp,cara,dibayar)
    VALUES ('MARGIN-UJI', ?, '10:00', 2000, 300, 1700, 1000, 'tunai', 1700)`).run(awal).lastInsertRowid;
  db.prepare(`INSERT INTO penjualan_baris (penjualan_id,produk_id,batch_id,jumlah,harga,hpp_satuan)
    VALUES (?, ?, ?, 2, 1000, 500)`).run(nota, produk, batch);
  const hasil = await csv(AKUNTANSI + '/margin/ekspor.csv?' + periode);
  assert.match(hasil, /Barang margin uji;2000;300;1700;1000;700;41.18/);
  db.prepare('UPDATE penjualan SET batal = 1 WHERE id = ?').run(nota);
  assert.doesNotMatch(await csv(AKUNTANSI + '/margin/ekspor.csv?' + periode), /Barang margin uji/);
});
