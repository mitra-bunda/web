'use strict';
const { db, transaksi, catatJurnal, log, awalanUji } = require('../db');
const { halaman, halamanPolos } = require('../views/tata-letak');
const { esc, rupiah, tgl } = require('../views/util');
const { ikon } = require('../views/ikon');
const { hariIni, WAJIB_RESEP, simpanFoto, hapusFoto, gambarProduk } = require('./produk');
const { profil } = require('./pengaturan');

const angka = (v) => { const n = Number(String(v ?? '').replace(/[^\d]/g, '')); return Number.isFinite(n) ? Math.trunc(n) : 0; };
const tanggalSah = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') && !isNaN(new Date(v)) ? v : null);
const AKUN_BAYAR = { tunai: '1-101', transfer: '1-102', qris: '1-102' };
const LABEL_BAYAR = { tunai: 'Tunai', transfer: 'Transfer', qris: 'QRIS' };
const jamWib = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(11, 16);


function nomorBaru(tanggal) {
  const awal = awalanUji(`MB-${tanggal.replace(/-/g, '')}-`);
  const n = db.prepare('SELECT COUNT(*) n FROM penjualan WHERE nomor LIKE ?').get(awal + '%').n + 1;
  return awal + String(n).padStart(4, '0');
}

// ---------- kasir ----------
function kasir(req, res, sesi, galat = '', isian = {}) {
  const produk = db.prepare(`SELECT p.id, p.nama, p.kode, p.satuan, p.harga_jual, p.golongan, p.konsinyasi, p.foto, p.bentuk,
      COALESCE((SELECT SUM(jumlah) FROM batch b WHERE b.produk_id = p.id AND (b.kedaluwarsa IS NULL OR b.kedaluwarsa >= ?)), 0) stok
    FROM produk p WHERE p.aktif = 1 ORDER BY p.nama COLLATE NOCASE`).all(hariIni());
  const isi = `
    <div class="adm-judul"><h1>Kasir</h1>
      <div class="baris-aksi"><a class="tombol tombol--sekunder" href="/admin/penjualan/riwayat">Riwayat</a><a class="tombol tombol--sekunder" href="/admin/penjualan/tutup">Tutup Kasir</a></div></div>
    ${galat ? `<p class="pemberitahuan pemberitahuan--galat" role="alert">${esc(galat)}</p>` : ''}
    <form class="kasir" method="post" action="/admin/penjualan" enctype="multipart/form-data" id="form-kasir" data-konfirmasi="Simpan transaksi ini? Stok dan jurnal akan diperbarui.">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      <section class="adm-panel kasir__produk" aria-labelledby="judul-cari">
        <h2 class="sr" id="judul-cari">Pilih Produk</h2>
        <div class="kasir__cari">
          <label class="medan medan--cari"><span class="sr">Cari produk</span>${ikon('search')}<input type="search" id="cari-produk" placeholder="Cari nama atau kode" autocomplete="off"></label>
          <button class="adm-kotak" type="button" id="pindai-barcode" aria-label="Pindai barcode" hidden>${ikon('scan')}</button>
        </div>
        <ul class="kasir__daftar" id="daftar-produk">${produk.map(p => `
          <li><button type="button" class="kasir__item" aria-label="Tambah ${esc(p.nama)} ke keranjang, ${rupiah(p.harga_jual)}, ${p.stok > 0 ? `stok ${p.stok} ${esc(p.satuan)}` : 'stok habis'}${WAJIB_RESEP.has(p.golongan) ? ', wajib resep' : ''}" data-id="${p.id}" data-nama="${esc(p.nama)}" data-kode="${esc(p.kode || '')}" data-harga="${p.harga_jual}" data-stok="${p.stok}" data-satuan="${esc(p.satuan)}" data-resep="${WAJIB_RESEP.has(p.golongan) ? 1 : 0}"${p.stok > 0 ? '' : ' disabled'}>
            <span class="produk__foto"><img src="${esc(gambarProduk(p))}" alt="" loading="lazy"></span>
            <span class="kasir__nama"><b>${esc(p.nama)}</b><small>${p.stok > 0 ? `Stok ${p.stok} ${esc(p.satuan)}` : 'Stok habis'}${WAJIB_RESEP.has(p.golongan) ? ' · Wajib resep' : ''}${p.konsinyasi ? ' · Titipan' : ''}</small></span>
            <strong>${rupiah(p.harga_jual)}</strong>
          </button></li>`).join('')}</ul>
        ${produk.length ? '' : '<p class="petunjuk">Belum ada produk. <a href="/admin/produk/baru">Tambah Produk</a>.</p>'}
      </section>
      <section class="adm-panel kasir__keranjang" aria-labelledby="judul-keranjang">
        <div class="kartu__kepala"><h2 id="judul-keranjang">Keranjang</h2><span class="chip" id="jumlah-item">0 item</span></div>
        <ul class="keranjang" id="keranjang" aria-live="polite"></ul>
        <p class="petunjuk" id="keranjang-kosong">Ketuk produk atau pindai barcode untuk menambahkannya. Untuk jasa saja, isi jumlah di Tambah Jasa Layanan.</p>
        <template id="templat-keranjang"><li class="keranjang__baris">
          <input type="hidden" name="produk_id[]"><span class="keranjang__nama"><b></b><small></small></span>
          <span class="langkah-jumlah"><button type="button" class="adm-kotak" data-ubah="-1" aria-label="Kurangi">−</button><input name="jumlah[]" inputmode="numeric" aria-label="Jumlah"><button type="button" class="adm-kotak" data-ubah="1" aria-label="Tambah">+</button></span>
          <strong class="keranjang__sub"></strong></li></template>

        ${(() => { const jasa = db.prepare('SELECT * FROM layanan WHERE harga IS NOT NULL ORDER BY urutan, id').all(); return jasa.length ? `<details class="kasir__jasa"${jasa.some(j => angka([].concat(isian.layanan_jumlah || [])[jasa.indexOf(j)])) ? ' open' : ''}><summary>Tambah Jasa Layanan</summary><ul class="daftar-jasa">${jasa.map((j, i) => `<li>
          <input type="hidden" name="layanan_id[]" value="${j.id}"><span><b>${esc(j.nama)}</b><small>${j.harga ? rupiah(j.harga) : 'Gratis'}</small></span>
          <label class="medan"><span class="sr">Jumlah ${esc(j.nama)}</span><input name="layanan_jumlah[]" inputmode="numeric" maxlength="3" value="${esc([].concat(isian.layanan_jumlah || [])[i] || '')}" placeholder="0" data-harga-jasa="${j.harga}"></label></li>`).join('')}</ul></details>` : ''; })()}
        <fieldset class="resep" id="isian-resep" hidden>
          <legend>Data Resep (Wajib untuk Obat Keras/prekursor)</legend>
          <label class="medan"><span>Nama Dokter</span><input name="dokter" maxlength="80" value="${esc(isian.dokter || '')}"></label>
          <label class="medan"><span>Nama Pasien</span><input name="pasien" maxlength="80" value="${esc(isian.pasien || '')}"></label>
          <label class="medan"><span>Tanggal Resep</span><input type="date" name="tanggal_resep" value="${esc(isian.tanggal_resep || hariIni())}"></label>
          <label class="medan"><span>Foto Resep</span><input type="file" name="foto_resep" accept="image/jpeg,image/png,image/webp" capture="environment"></label>
        </fieldset>

        <div class="formulir__grid kasir__bayar">
          <label class="medan"><span>Diskon (Rp)</span><input name="diskon" inputmode="numeric" value="0" id="diskon"></label>
          <label class="medan"><span>Cara Bayar</span><select name="cara" id="cara">${Object.entries(LABEL_BAYAR).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label>
          <label class="medan" id="medan-dibayar"><span>Uang Diterima (Rp)</span><input name="dibayar" inputmode="numeric" id="dibayar"></label>
          <label class="medan"><span>Nama Customer</span><input name="pelanggan" required maxlength="80" list="daftar-pelanggan"></label>
          <label class="medan"><span>Nomor WhatsApp Customer Terdaftar (Opsional)</span><input name="member_wa" type="tel" maxlength="24" inputmode="tel"></label>
          <datalist id="daftar-pelanggan">${db.prepare('SELECT nama FROM pelanggan WHERE aktif = 1 ORDER BY nama').all().map(c => `<option value="${esc(c.nama)}">`).join('')}</datalist>
        </div>
        <dl class="ringkas-total ringkas-total--kasir"><dt>Total</dt><dd id="total">Rp0</dd><dt id="label-kembali">Kembalian</dt><dd id="kembali">Rp0</dd></dl>
        <button class="tombol tombol--primer tombol--penuh" type="submit" id="tombol-bayar" disabled>Bayar</button>
      </section>
    </form>
    <div class="ke-keranjang" id="ke-keranjang" hidden>
      <a class="ke-keranjang__info" href="#judul-keranjang"><span id="ke-keranjang-teks">0 item</span><span class="ke-keranjang__total">Total <b id="ke-keranjang-total">Rp0</b></span></a>
      <button class="ke-keranjang__bayar" type="submit" form="form-kasir" id="bilah-bayar" disabled>Bayar</button>
    </div>
    <dialog class="dialog dialog--pindai" id="dialog-pindai" aria-labelledby="judul-pindai"><h2 id="judul-pindai">Pindai Barcode</h2><div class="pindai-layar"><video id="video-pindai" playsinline muted autoplay></video><span class="pindai-garis" aria-hidden="true"></span></div><p class="petunjuk" id="status-pindai"></p><form method="dialog" class="dialog__aksi"><button class="tombol tombol--sekunder" value="batal">Tutup</button></form></dialog>`;
  res.html(halaman({ judul: 'Kasir', kini: '/admin/penjualan', sesi, isi, kepala: '<script src="/aset/js/barcode.js" defer></script><script src="/aset/js/kasir.js" defer></script>' }), galat ? 422 : 200);
}

function simpan(req, res, sesi) {
  const { kolom: k, berkas } = req.form;
  let foto = null;
  try {
    const ids = [].concat(k.produk_id || []), jml = [].concat(k.jumlah || []);
    const minta = new Map();
    ids.forEach((id, i) => { const pid = Number(id), n = angka(jml[i]); if (pid && n > 0) minta.set(pid, (minta.get(pid) || 0) + n); });
    const jasaIds = [].concat(k.layanan_id || []), jasaJml = [].concat(k.layanan_jumlah || []);
    const jasa = [];
    jasaIds.forEach((lid, i) => { const n = angka(jasaJml[i]); if (!n) return;
      const l = db.prepare('SELECT * FROM layanan WHERE id = ? AND harga IS NOT NULL').get(Number(lid));
      if (!l) throw new Error('Layanan tidak ditemukan atau belum diberi harga.');
      if (n > 99) throw new Error('Jumlah layanan terlalu besar.');
      jasa.push({ id: l.id, nama: l.nama, jumlah: n, harga: l.harga }); });
    if (!minta.size && !jasa.length) throw new Error('Keranjang masih kosong.');
    const cara = LABEL_BAYAR[k.cara] ? k.cara : null;
    if (!cara) throw new Error('Pilih cara bayar.');
    const tanggal = hariIni();

    const id = transaksi(() => catatPenjualan({ minta, cara, tanggal, k, berkas, sesi, jasa, simpanResep: berkasFoto => (foto = simpanFoto(berkasFoto)) }));
    res.alih(`/admin/penjualan/${id}`);
  } catch (e) {
    hapusFoto(foto);
    kasir(req, res, sesi, e.message, k);
  }
}

// Dipanggil di dalam transaksi agar stok, jurnal, dan status pesanan konsisten.
function catatPenjualan({ minta, cara, tanggal, k, berkas, sesi, simpanResep, pesanan, jasa = [] }) {
  const baris = []; let subtotal = 0, hpp = 0, perluResep = false;
  const ambilBatch = db.prepare(`SELECT * FROM batch WHERE produk_id = ? AND jumlah > 0 AND (kedaluwarsa IS NULL OR kedaluwarsa >= ?)
                                 ORDER BY kedaluwarsa IS NULL, kedaluwarsa, id`);
  for (const [pid, n] of minta) {
    const p = db.prepare('SELECT * FROM produk WHERE id = ? AND aktif = 1').get(pid);
    if (!p) throw new Error('Ada produk yang tidak ditemukan.');
    if (pesanan && !require('./pesanan').bolehPesan(p)) throw new Error('Produk tidak dapat dipesan lagi.');
    if (WAJIB_RESEP.has(p.golongan)) perluResep = true;
    const batches = ambilBatch.all(pid, tanggal);
    const dipesan = require('./pesanan').dipesan(pid, pesanan?.id);
    if (dipesan && batches.reduce((total, b) => total + b.jumlah, 0) - dipesan < n) {
      throw new Error(`Stok ${p.nama} sedang dicadangkan untuk pesanan Customer.`);
    }
    let sisa = n;
    for (const b of batches) {            // FEFO: kedaluwarsa terdekat keluar lebih dulu
      if (!sisa) break;
      const ambil = Math.min(sisa, b.jumlah);
      baris.push({ produk_id: pid, batch_id: b.id, jumlah: ambil, harga: pesanan?.harga ?? p.harga_jual, hpp_satuan: b.harga_beli, konsinyasi: p.konsinyasi, nama: p.nama });
      sisa -= ambil;
    }
    if (sisa) throw new Error(`Stok ${p.nama} tidak cukup (kurang ${sisa} ${p.satuan}). Batch kedaluwarsa tidak bisa dijual.`);
    subtotal += n * (pesanan?.harga ?? p.harga_jual);
  }
  hpp = baris.reduce((s, b) => s + b.jumlah * b.hpp_satuan, 0);
  const subJasa = jasa.reduce((jumlah, item) => jumlah + item.jumlah * item.harga, 0);
  subtotal += subJasa;
  const diskon = angka(k.diskon);
  if (diskon > subtotal) throw new Error('Diskon tidak boleh melebihi subtotal.');
  const total = subtotal - diskon;
  const dibayar = cara === 'tunai' ? angka(k.dibayar) : total;
  if (dibayar < total) throw new Error(`Uang diterima kurang dari total ${rupiah(total)}.`);

  let resep = null;
  if (perluResep) {
    const dokter = String(k.dokter || '').trim().slice(0, 80), pasien = String(k.pasien || '').trim().slice(0, 80);
    if (!dokter || !pasien) throw new Error('Ada obat keras/prekursor: nama dokter dan pasien wajib diisi.');
    resep = { dokter, pasien, tanggal_resep: tanggalSah(k.tanggal_resep) };
  }

  // Pesanan online memakai identitas member yang tertaut, bukan nama kosong dari formulir kasir.
  const pelanggan = pesanan ? `Customer Online #${pesanan.member_id}` : String(k.pelanggan || '').trim().slice(0, 80);
  if (!pelanggan) throw new Error('Pilih atau isi Customer sebelum menyimpan penjualan.');
  const nomor = nomorBaru(tanggal);
  const r = db.prepare(`INSERT INTO penjualan (nomor, tanggal, waktu, subtotal, diskon, total, hpp, cara, dibayar, pelanggan, dibuat_oleh)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(nomor, tanggal, jamWib(), subtotal, diskon, total, hpp, cara, dibayar, pelanggan, sesi.pengguna.id);
  const jid = Number(r.lastInsertRowid);
  const waMember = String(k.member_wa || '').trim();
  if (!pesanan && waMember) {
    const nomorWa = require('./member').nomorWhatsApp(waMember);
    const m = nomorWa ? db.prepare('SELECT id FROM member WHERE whatsapp = ?').get(nomorWa) : null;
    if (!m) throw new Error('Nomor WhatsApp Customer tidak terdaftar sebagai member.');
    db.prepare('UPDATE penjualan SET member_id = ? WHERE id = ?').run(m.id, jid);
    db.prepare('INSERT INTO penjualan_member (penjualan_id, member_id) VALUES (?, ?)').run(jid, m.id);
  }
  const insJasa = db.prepare('INSERT INTO penjualan_jasa (penjualan_id, layanan_id, nama, jumlah, harga) VALUES (?, ?, ?, ?, ?)');
  for (const j of jasa) insJasa.run(jid, j.id, j.nama, j.jumlah, j.harga);
  const kurangi = db.prepare('UPDATE batch SET jumlah = jumlah - ? WHERE id = ? AND jumlah >= ?');
  const ins = db.prepare('INSERT INTO penjualan_baris (penjualan_id, produk_id, batch_id, jumlah, harga, hpp_satuan, konsinyasi) VALUES (?, ?, ?, ?, ?, ?, ?)');
  for (const b of baris) {
    if (!kurangi.run(b.jumlah, b.batch_id, b.jumlah).changes) throw new Error(`Stok ${b.nama} berubah. Ulangi transaksi.`);
    ins.run(jid, b.produk_id, b.batch_id, b.jumlah, b.harga, b.hpp_satuan, b.konsinyasi);
  }
  if (resep) {
    const foto = simpanResep(berkas.foto_resep);
    db.prepare('INSERT INTO resep (penjualan_id, dokter, pasien, tanggal_resep, foto) VALUES (?, ?, ?, ?, ?)').run(jid, resep.dokter, resep.pasien, resep.tanggal_resep, foto);
  }
  // Barang sendiri: HPP mengurangi persediaan. Barang titipan: "HPP" = kewajiban ke agen (utang konsinyasi).
  const hppSendiri = baris.filter(b => !b.konsinyasi).reduce((s, b) => s + b.jumlah * b.hpp_satuan, 0);
  const hppTitip = hpp - hppSendiri;
  const jb = [{ akun: AKUN_BAYAR[cara], debit: total }, { akun: '4-101', kredit: subtotal - subJasa }, { akun: '4-104', kredit: subJasa }];
  if (diskon) jb.push({ akun: '4-103', debit: diskon });
  if (hppSendiri) jb.push({ akun: '5-101', debit: hppSendiri }, { akun: '1-104', kredit: hppSendiri });
  if (hppTitip) jb.push({ akun: '5-101', debit: hppTitip }, { akun: '2-102', kredit: hppTitip });
  const jurnalId = subtotal || hpp ? catatJurnal({ tanggal, keterangan: `Penjualan ${nomor}`, sumber: 'penjualan', sumberId: jid, oleh: sesi.pengguna.id, baris: jb.filter(x => x.debit || x.kredit) }) : null;
  db.prepare('UPDATE penjualan SET jurnal_id = ? WHERE id = ?').run(jurnalId, jid);
  const tetap = db.prepare('SELECT alamat FROM pelanggan WHERE nama = ? AND aktif = 1').get(String(k.pelanggan || '').trim());
  if (tetap?.alamat) db.prepare('UPDATE penjualan SET pelanggan_alamat = ? WHERE id = ?').run(tetap.alamat, jid);
  log(sesi.pengguna.id, 'penjualan.simpan', { id: jid, total });
  return jid;
}

// ---------- rincian, nota, invoice, kuitansi ----------
function ambil(id) {
  const p = db.prepare('SELECT * FROM penjualan WHERE id = ?').get(id);
  if (!p) return null;
  p.baris = db.prepare(`SELECT p.nama, p.satuan, SUM(pb.jumlah) jumlah, pb.harga, GROUP_CONCAT(COALESCE(b.no_batch,'-'), ', ') batch
                        FROM penjualan_baris pb JOIN produk p ON p.id = pb.produk_id JOIN batch b ON b.id = pb.batch_id
                        WHERE pb.penjualan_id = ? GROUP BY pb.produk_id, pb.harga ORDER BY MIN(pb.id)`).all(id);
  p.baris.push(...db.prepare("SELECT nama, 'kali' satuan, jumlah, harga, '-' batch FROM penjualan_jasa WHERE penjualan_id = ? ORDER BY id").all(id));
  p.resep = db.prepare('SELECT * FROM resep WHERE penjualan_id = ?').get(id);
  return p;
}

function rincian(req, res, sesi, id) {
  const p = ambil(id);
  if (!p) return res.alih('/admin/penjualan/riwayat');
  const pesan = req.query.get('pesan'), galat = req.query.get('galat');
  const rincianHpp = db.prepare(`SELECT pr.nama, b.no_batch, x.jumlah, x.hpp_satuan
    FROM penjualan_baris x JOIN produk pr ON pr.id = x.produk_id JOIN batch b ON b.id = x.batch_id
    WHERE x.penjualan_id = ? ORDER BY x.id`).all(id);
  const terkait = db.prepare(`SELECT m.whatsapp, pm.bukti, pm.status, pm.alasan_tolak FROM penjualan_member pm
    JOIN member m ON m.id = pm.member_id WHERE pm.penjualan_id = ?`).get(id);
  const akunMember = p.batal ? '' : terkait ? `
    <section class="adm-panel"><h2 class="sub-judul">Akun Customer</h2><p>${esc(terkait.whatsapp)}</p>
    ${terkait.bukti ? `<a class="tombol tombol--sekunder" href="/admin/penjualan/${id}/bukti-transfer" target="_blank" rel="noopener">Lihat Bukti Transfer</a>` : ''}
    ${terkait.status === 'ditinjau' ? `<form method="post" action="/admin/penjualan/${id}/bukti-transfer" data-konfirmasi="Simpan hasil pemeriksaan bukti transfer?">
    <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
    <label class="medan"><span>Hasil Pemeriksaan Bukti</span><select name="status" required><option value="">Pilih Hasil</option><option value="diterima">Terima Bukti</option><option value="ditolak">Tolak Bukti</option></select></label>
    <label class="medan"><span>Alasan Penolakan (Wajib Jika Ditolak)</span><textarea name="alasan" maxlength="160"></textarea></label>
    <button class="tombol tombol--primer">Simpan Hasil</button></form>` : terkait.status ? `<p>Bukti ${esc(terkait.status)}.</p>${terkait.alasan_tolak ? `<p>${esc(terkait.alasan_tolak)}</p>` : ''}` : ''}
    </section>` : `<form class="adm-panel formulir" method="post" action="/admin/penjualan/${id}/member" data-konfirmasi="Tautkan transaksi ke akun Customer ini?">
    <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
    <h2 class="sub-judul">Tautkan Akun Customer</h2>
    <label class="medan"><span>Nomor WhatsApp Terdaftar</span><input type="tel" name="whatsapp" maxlength="24" required></label>
    <button class="tombol tombol--sekunder">Tautkan Transaksi</button></form>`;
  const isi = `
    <div class="adm-judul"><h1>Penjualan <span>${esc(p.nomor)}</span></h1><a class="tombol tombol--primer" href="/admin/penjualan">${ikon('plus')}Transaksi Baru</a></div>
    ${pesan ? `<p class="pemberitahuan" role="status">${esc(pesan)}</p>` : ''}${galat ? `<p class="pemberitahuan pemberitahuan--galat" role="alert">${esc(galat)}</p>` : ''}
    ${p.batal ? `<p class="pemberitahuan pemberitahuan--galat">Transaksi dibatalkan: ${esc(p.alasan_batal)}</p>` : ''}
    <div class="stat3">
      <section class="adm-panel adm-stat"><span>Total</span><b>${rupiah(p.total)}</b><small>${LABEL_BAYAR[p.cara]}</small></section>
      ${p.cara === 'tunai' ? `<section class="adm-panel adm-stat"><span>Kembalian</span><b>${rupiah(p.dibayar - p.total)}</b><small>Diterima ${rupiah(p.dibayar)}</small></section>` : ''}
      <section class="adm-panel adm-stat"><span>Waktu</span><b>${esc(p.waktu)}</b><small>${tgl(p.tanggal)}</small></section>
    </div>
    <section class="adm-panel">
      <div class="baris-aksi dokumen-aksi">
        <a class="tombol tombol--primer" href="/admin/penjualan/${p.id}/nota">Nota</a>
        <a class="tombol tombol--sekunder" href="/admin/penjualan/${p.id}/invoice">Invoice</a>
        <a class="tombol tombol--sekunder" href="/admin/penjualan/${p.id}/kuitansi">Kuitansi</a>
        <a class="tombol tombol--sekunder" href="/admin/penjualan/${p.id}/etiket">Etiket Obat</a>
        ${p.resep ? `<a class="tombol tombol--sekunder" href="/admin/penjualan/${p.id}/salinan-resep">Salinan Resep</a>` : ''}
        <a class="tombol tombol--sekunder" href="/admin/penjualan/${p.id}/surat-jalan">Surat Jalan</a>
      </div>
      <ul class="daftar-batch">${p.baris.map(b => `<li><b>${esc(b.nama)}</b><span>${b.jumlah} ${esc(b.satuan)} × ${rupiah(b.harga)}</span><span>Batch ${esc(b.batch)}</span><strong>${rupiah(b.jumlah * b.harga)}</strong></li>`).join('')}</ul>
      ${p.diskon ? `<p class="petunjuk">Diskon ${rupiah(p.diskon)}</p>` : ''}
      <details><summary>Rincian HPP dan Laba Kotor</summary>
        <p>Penjualan bersih ${rupiah(p.total)} · HPP ${rupiah(p.hpp)} · Laba kotor ${rupiah(p.total - p.hpp)}</p>
        <ul class="daftar-batch">${rincianHpp.map(b => `<li><b>${esc(b.nama)}</b><span>Batch ${esc(b.no_batch || '-')}</span><span>${b.jumlah} × ${rupiah(b.hpp_satuan)}</span><strong>${rupiah(b.jumlah * b.hpp_satuan)}</strong></li>`).join('')}</ul>
      </details>
      ${p.resep ? `<p class="petunjuk">Resep dr. ${esc(p.resep.dokter)} untuk ${esc(p.resep.pasien)}${p.resep.foto ? ` · <a href="/foto/${esc(p.resep.foto)}">Lihat Foto Resep</a>` : ''}</p>` : ''}
    </section>
    ${akunMember}
    ${p.batal || p.tanggal !== hariIni() || db.prepare('SELECT 1 FROM pesanan_ambil WHERE penjualan_id = ?').get(id) ? '' : `
    <form class="adm-panel formulir" method="post" action="/admin/penjualan/${p.id}/batal" data-konfirmasi="Batalkan transaksi ${esc(p.nomor)}? Stok dikembalikan dan jurnal dibalik.">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      <h2 class="sub-judul">Batalkan Transaksi</h2>
      <label class="medan"><span>Alasan Pembatalan</span><input name="alasan" required maxlength="160"></label>
      <div class="formulir__aksi"><button class="tombol tombol--sekunder adm-kotak--bahaya" type="submit">Batalkan Transaksi</button></div>
    </form>`}`;
  res.html(halaman({ judul: `Penjualan ${p.nomor}`, kini: '/admin/penjualan', sesi, isi }));
}

const terbilang = (n) => {
  const s = ['', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh', 'sebelas'];
  const f = (x) => x < 12 ? s[x] : x < 20 ? f(x - 10) + ' belas' : x < 100 ? f(Math.floor(x / 10)) + ' puluh ' + f(x % 10)
    : x < 200 ? 'seratus ' + f(x - 100) : x < 1000 ? f(Math.floor(x / 100)) + ' ratus ' + f(x % 100)
    : x < 2000 ? 'seribu ' + f(x - 1000) : x < 1e6 ? f(Math.floor(x / 1000)) + ' ribu ' + f(x % 1000)
    : x < 1e9 ? f(Math.floor(x / 1e6)) + ' juta ' + f(x % 1e6) : f(Math.floor(x / 1e9)) + ' miliar ' + f(x % 1e9);
  const t = f(n).replace(/\s+/g, ' ').trim();
  return (t ? t[0].toUpperCase() + t.slice(1) : 'Nol') + ' rupiah';
};

function dokumen(req, res, sesi, id, jenis, kembali = `/admin/penjualan/${id}`, customer = false) {
  const p = ambil(id);
  if (!p) return res.alih('/admin/penjualan/riwayat');
  if (!customer && (jenis === 'invoice' || jenis === 'kuitansi') && !p.pelanggan) return formPihak(res, sesi, p, jenis);
  const pembayaranCustomer = customer && jenis === 'invoice'
    ? db.prepare('SELECT status FROM penjualan_member WHERE penjualan_id = ?').get(id)
    : null;
  const statusPembayaran = customer && jenis === 'invoice'
    ? (p.cara === 'tunai' || pembayaranCustomer?.status === 'diterima'
      ? 'Pembayaran tercatat' : p.cara === 'qris' ? 'Transaksi QRIS tercatat di kasir' : 'Menunggu verifikasi pembayaran')
    : null;
  const PROFIL = profil();
  const kop = `<header class="dok__kop"><img src="/aset/img/logo-512.png" alt="" width="56" height="56"><div><b>${esc(PROFIL.nama)}</b>${PROFIL.alamat ? `<span>${esc(PROFIL.alamat)}</span>` : ''}${PROFIL.telepon ? `<span>Telp. ${esc(PROFIL.telepon)}</span>` : ''}${PROFIL.apoteker ? `<span>Apoteker: ${esc(PROFIL.apoteker)}</span>` : ''}${PROFIL.sipa ? `<span>SIPA ${esc(PROFIL.sipa)}</span>` : ''}</div></header>`;
  const tabel = `<table class="dok__tabel"><thead><tr><th>Barang</th><th class="kanan">Jml</th><th class="kanan">Harga</th><th class="kanan">Jumlah</th></tr></thead><tbody>
    ${p.baris.map(b => `<tr><td>${esc(b.nama)}</td><td class="kanan">${b.jumlah} ${esc(b.satuan)}</td><td class="kanan">${rupiah(b.harga)}</td><td class="kanan">${rupiah(b.jumlah * b.harga)}</td></tr>`).join('')}
    </tbody><tfoot>
    ${p.diskon ? `<tr><td colspan="3" class="dok__label">Subtotal</td><td class="kanan">${rupiah(p.subtotal)}</td></tr><tr><td colspan="3" class="dok__label">Diskon</td><td class="kanan">−${rupiah(p.diskon)}</td></tr>` : ''}
    <tr class="dok__total"><td colspan="3" class="dok__label">Total</td><td class="kanan">${rupiah(p.total)}</td></tr>
    ${p.cara === 'tunai' && jenis === 'nota' ? `<tr><td colspan="3" class="dok__label">Tunai</td><td class="kanan">${rupiah(p.dibayar)}</td></tr><tr><td colspan="3" class="dok__label">Kembalian</td><td class="kanan">${rupiah(p.dibayar - p.total)}</td></tr>` : ''}
    </tfoot></table>`;
  const catatanPajak = '<p class="dok__kecil">Harga sudah final. Penjual bukan Pengusaha Kena Pajak sehingga tidak memungut PPN.</p>';
  const ttd = `<div class="dok__ttd"><span>Jakarta, ${tgl(p.tanggal)}</span><span>Hormat kami,</span>
    <span class="dok__ttd-ruang">${PROFIL.ttd ? `<img src="/foto/${esc(PROFIL.ttd)}" alt="Tanda tangan ${esc(PROFIL.apoteker)}">` : ''}</span>
    <span class="dok__ttd-nama">${esc(PROFIL.apoteker || PROFIL.nama)}</span><span class="dok__ttd-jabatan">${PROFIL.apoteker ? 'Apoteker Penanggung Jawab' : ''}</span></div>`;
  const judulJenis = { nota: 'Nota penjualan', invoice: 'Invoice', kuitansi: 'Kuitansi' }[jenis];
  let tubuh;
  if (jenis === 'kuitansi') {
    tubuh = `${kop}<h1>KUITANSI</h1><p class="dok__nomor">No. ${esc(p.nomor)}</p>
      <dl class="dok__kuitansi"><dt>Telah Terima dari</dt><dd>${esc(p.pelanggan)}${p.pelanggan_alamat ? `<br><small>${esc(p.pelanggan_alamat)}</small>` : ''}</dd>
      <dt>Uang Sejumlah</dt><dd><i>${esc(terbilang(p.total))}</i></dd>
      <dt>Untuk Pembayaran</dt><dd>Pembelian obat dan barang sesuai nota ${esc(p.nomor)}</dd>
      <dt>Cara Bayar</dt><dd>${LABEL_BAYAR[p.cara]}</dd></dl>
      <p class="dok__nominal">${rupiah(p.total)}</p>${ttd}`;
  } else {
    tubuh = `${kop}<h1>${jenis === 'invoice' ? 'INVOICE' : 'NOTA PENJUALAN'}</h1>
      <dl class="dok__meta"><dt>Nomor</dt><dd>${esc(p.nomor)}</dd><dt>Tanggal</dt><dd>${tgl(p.tanggal)} ${esc(p.waktu)}</dd>
      ${p.pelanggan ? `<dt>Kepada</dt><dd>${esc(p.pelanggan)}${p.pelanggan_alamat ? `<br><small>${esc(p.pelanggan_alamat)}</small>` : ''}</dd>` : ''}<dt>Pembayaran</dt><dd>${LABEL_BAYAR[p.cara]}${jenis === 'invoice' && !customer ? ' (lunas)' : ''}</dd></dl>
      ${statusPembayaran ? `<p class="dok__kecil">Status: ${statusPembayaran}. Dokumen ini bukan kuitansi pembayaran.</p>` : ''}${tabel}${jenis === 'invoice' ? `<p class="dok__kecil">Terbilang: ${esc(terbilang(p.total))}</p>${ttd}` : '<p class="dok__kecil dok__tengah">Terima kasih. Semoga lekas sehat.</p>'}${catatanPajak}`;
  }
  res.html(halamanPolos({ judul: `${judulJenis} ${p.nomor}`, isi: `
    <div class="dok-bilah"><a class="tombol tombol--sekunder tombol--kembali" href="${esc(kembali)}">Kembali</a><button class="tombol tombol--primer" type="button" id="cetak">Cetak / Simpan PDF</button></div>
    <article class="dok dok--${jenis}${p.batal ? ' dok--batal' : ''}">${p.batal ? '<p class="dok__cap">DIBATALKAN</p>' : ''}${tubuh}</article>
    <script src="/aset/js/cetak.js"></script>`, kepala: '<link rel="stylesheet" href="/aset/css/dokumen.css">' }));
}

function batal(req, res, sesi, id) {
  const alasan = String(req.form.kolom.alasan || '').trim().slice(0, 160);
  try {
    if (!alasan) throw new Error('Alasan pembatalan wajib diisi.');
    transaksi(() => {
      const p = db.prepare('SELECT * FROM penjualan WHERE id = ?').get(id);
      if (!p || p.batal) throw new Error('Transaksi tidak ditemukan atau sudah dibatalkan.');
      if (db.prepare('SELECT 1 FROM pesanan_ambil WHERE penjualan_id = ?').get(id)) {
        throw new Error('Gunakan menu Pesanan Customer untuk mencatat pengembalian dana pesanan ini.');
      }
      if (p.tanggal !== hariIni()) throw new Error('Hanya transaksi hari ini yang bisa dibatalkan.');
      if (db.prepare('SELECT 1 FROM tutup_kasir WHERE tanggal = ?').get(p.tanggal)) throw new Error('Kasir hari ini sudah ditutup.');
      require('./karantina').catat('penjualan', id,
        db.prepare('SELECT batch_id, jumlah FROM penjualan_baris WHERE penjualan_id = ?').all(id),
        alasan, sesi.pengguna.id);
      if (p.jurnal_id) {
        const asal = db.prepare('SELECT akun_kode, debit, kredit FROM jurnal_baris WHERE jurnal_id = ?').all(p.jurnal_id);
        catatJurnal({ tanggal: hariIni(), keterangan: `Pembatalan penjualan ${p.nomor}`, sumber: 'batal_penjualan', sumberId: id, oleh: sesi.pengguna.id,
          baris: asal.map(b => ({ akun: b.akun_kode, debit: b.kredit, kredit: b.debit })) });
      }
      db.prepare('UPDATE penjualan SET batal = 1, alasan_batal = ? WHERE id = ?').run(alasan, id);
      log(sesi.pengguna.id, 'penjualan.batal', { id, alasan });
    });
    res.alih(`/admin/penjualan/${id}?pesan=${encodeURIComponent('Transaksi dibatalkan. Barang retur dikarantina.')}`);
  } catch (e) { res.alih(`/admin/penjualan/${id}?galat=${encodeURIComponent(e.message)}`); }
}

function formPihak(res, sesi, p, jenis, galat = '') {
  const label = jenis === 'kuitansi' ? 'kuitansi' : 'invoice';
  const isi = `
    <div class="adm-judul"><h1>Lawan Transaksi</h1><a class="tombol tombol--sekunder tombol--kembali" href="/admin/penjualan/${p.id}">Kembali</a></div>
    ${galat ? `<p class="pemberitahuan pemberitahuan--galat" role="alert">${esc(galat)}</p>` : ''}
    <form class="adm-panel formulir" method="post" action="/admin/penjualan/${p.id}/pihak" data-konfirmasi="Terbitkan ${label} atas nama ini? Nama tidak dapat diubah setelah diterbitkan.">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}"><input type="hidden" name="jenis" value="${jenis}">
      <p class="petunjuk">Sebelum ${label} ${esc(p.nomor)} (${rupiah(p.total)}) diterbitkan, isi nama pembeli atau instansi yang menerima dokumen ini.</p>
      <div class="formulir__grid">
        <label class="medan"><span>Customer Tetap</span><select name="pelanggan_id"><option value="">Isi Manual di Bawah…</option>${db.prepare('SELECT id, nama FROM pelanggan WHERE aktif = 1 ORDER BY nama').all().map(c => `<option value="${c.id}">${esc(c.nama)}</option>`).join('')}</select></label>
        <label class="medan"><span>Nama Lawan Transaksi</span><input name="pelanggan" minlength="3" maxlength="80" value="${esc(p.resep?.pasien || '')}" autocomplete="name"></label>
        <label class="medan medan--lebar"><span>Alamat (Opsional)</span><input name="alamat" maxlength="160"></label>
        <label class="medan medan--centang medan--lebar"><input type="checkbox" name="simpan_tetap" value="1"><span>Simpan sebagai Customer Tetap</span></label>
      </div>
      <div class="formulir__aksi"><button class="tombol tombol--primer" type="submit">Terbitkan ${label}</button></div>
    </form>`;
  res.html(halaman({ judul: 'Lawan Transaksi', kini: '/admin/penjualan', sesi, isi }), galat ? 422 : 200);
}

function simpanPihak(req, res, sesi, id) {
  const k = req.form.kolom;
  const jenis = k.jenis === 'kuitansi' ? 'kuitansi' : 'invoice';
  const p = ambil(id);
  if (!p) return res.alih('/admin/penjualan/riwayat');
  if (p.pelanggan) return res.alih(`/admin/penjualan/${id}/${jenis}`);
  const tetap = Number(k.pelanggan_id) ? db.prepare('SELECT * FROM pelanggan WHERE id = ? AND aktif = 1').get(Number(k.pelanggan_id)) : null;
  const nama = tetap ? tetap.nama : String(k.pelanggan || '').trim().slice(0, 80);
  const alamat = tetap ? tetap.alamat : String(k.alamat || '').trim().slice(0, 160) || null;
  if (nama.length < 3) return formPihak(res, sesi, p, jenis, 'Pilih pelanggan tetap atau isi nama lawan transaksi (minimal 3 huruf).');
  if (!tetap && k.simpan_tetap === '1') db.prepare('INSERT OR IGNORE INTO pelanggan (nama, alamat) VALUES (?, ?)').run(nama, alamat);
  db.prepare('UPDATE penjualan SET pelanggan = ?, pelanggan_alamat = ? WHERE id = ? AND pelanggan IS NULL').run(nama, alamat, id);
  log(sesi.pengguna.id, 'penjualan.pihak', { id, nama });
  res.alih(`/admin/penjualan/${id}/${jenis}`);
}

// ---------- riwayat & buku resep ----------
function riwayat(req, res, sesi) {
  const tanggal = tanggalSah(req.query.get('tanggal')) || hariIni();
  const baris = db.prepare(`SELECT p.*, (SELECT COUNT(*) FROM penjualan_baris WHERE penjualan_id = p.id) item, r.id resep
                            FROM penjualan p LEFT JOIN resep r ON r.penjualan_id = p.id WHERE p.tanggal = ? ORDER BY p.id DESC`).all(tanggal);
  const sah = baris.filter(b => !b.batal);
  const jumlah = (c) => sah.filter(b => !c || b.cara === c).reduce((s, b) => s + b.total, 0);
  const isi = `
    <div class="adm-judul"><h1>Riwayat Penjualan</h1><a class="tombol tombol--primer" href="/admin/penjualan">${ikon('plus')}Transaksi Baru</a></div>
    <form class="adm-panel saringan saringan--tanggal" method="get"><label class="medan"><span>Tanggal</span><input type="date" name="tanggal" value="${tanggal}" max="${hariIni()}"></label><button class="tombol tombol--sekunder" type="submit">Tampilkan</button></form>
    <nav class="tab" aria-label="Penjualan"><a href="/admin/penjualan/riwayat" aria-current="page">Transaksi</a><a href="/admin/penjualan/resep">Buku Resep</a><a href="/admin/penjualan/kepatuhan">Prekursor, OOT, dan Obat Keras</a><a href="/admin/invoice">Invoice Manual</a></nav>
    <div class="stat3">
      <section class="adm-panel adm-stat"><span>Omzet ${tgl(tanggal)}</span><b>${rupiah(jumlah())}</b><small>${sah.length} transaksi</small></section>
      <section class="adm-panel adm-stat"><span>Tunai</span><b>${rupiah(jumlah('tunai'))}</b></section>
      <section class="adm-panel adm-stat"><span>Transfer + QRIS</span><b>${rupiah(jumlah('transfer') + jumlah('qris'))}</b></section>
    </div>
    <section class="adm-panel">${baris.length ? `<ul class="daftar-produk">${baris.map(b => `
      <li class="produk produk--tanpa-foto"><span class="produk__teks"><a class="tautan-judul" href="/admin/penjualan/${b.id}"><b>${esc(b.nomor)}</b></a>
        <small>${esc(b.waktu)} · ${b.item} produk${b.pelanggan ? ' · ' + esc(b.pelanggan) : ''}</small>
        <span class="produk__tanda"><span class="tanda tanda--titip">${LABEL_BAYAR[b.cara]}</span>${b.resep ? '<span class="tanda tanda--keras">Resep</span>' : ''}${b.batal ? '<span class="tanda tanda--habis">Dibatalkan</span>' : ''}</span></span>
        <span class="produk__angka"><strong>${rupiah(b.total)}</strong></span></li>`).join('')}</ul>`
      : '<div class="kosong"><img src="/aset/img/logo-96.png" alt=""><h3>Belum Ada Transaksi</h3><p>Transaksi pada tanggal ini akan tampil di sini.</p></div>'}</section>`;
  res.html(halaman({ judul: 'Riwayat Penjualan', kini: '/admin/penjualan', sesi, isi }));
}

function bukuResep(req, res, sesi) {
  const baris = db.prepare(`SELECT r.*, p.nomor, p.tanggal, p.id pid, p.batal,
      (SELECT GROUP_CONCAT(pr.nama || ' (' || pb.jumlah || ')', '; ') FROM penjualan_baris pb JOIN produk pr ON pr.id = pb.produk_id WHERE pb.penjualan_id = p.id) obat
    FROM resep r JOIN penjualan p ON p.id = r.penjualan_id ORDER BY p.tanggal DESC, p.id DESC LIMIT 300`).all();
  const isi = `
    <div class="adm-judul"><h1>Buku Resep</h1><a class="tombol tombol--sekunder" href="/admin/penjualan/resep.csv">Ekspor Excel</a></div>
    <nav class="tab" aria-label="Penjualan"><a href="/admin/penjualan/riwayat">Transaksi</a><a href="/admin/penjualan/resep" aria-current="page">Buku Resep</a><a href="/admin/penjualan/kepatuhan">Prekursor, OOT, dan Obat Keras</a><a href="/admin/invoice">Invoice Manual</a></nav>
    <section class="adm-panel">${baris.length ? `<ul class="daftar-produk">${baris.map(r => `
      <li class="produk produk--tanpa-foto"><span class="produk__teks"><a class="tautan-judul" href="/admin/penjualan/${r.pid}"><b>${esc(r.pasien)}</b></a>
        <small>dr. ${esc(r.dokter)} · resep ${tgl(r.tanggal_resep)} · ditebus ${tgl(r.tanggal)} · ${esc(r.nomor)}</small><small>${esc(r.obat || '')}</small>
        <span class="produk__tanda">${r.foto ? `<a class="tanda tanda--titip" href="/foto/${esc(r.foto)}">Foto Resep</a>` : '<span class="tanda tanda--ed">Tanpa Foto</span>'}${r.batal ? '<span class="tanda tanda--habis">Dibatalkan</span>' : ''}</span></span></li>`).join('')}</ul>`
      : '<div class="kosong"><img src="/aset/img/logo-96.png" alt=""><h3>Belum Ada Resep</h3><p>Penjualan obat keras atau prekursor akan tercatat otomatis di sini.</p></div>'}</section>`;
  res.html(halaman({ judul: 'Buku Resep', kini: '/admin/penjualan', sesi, isi }));
}

function resepCsv(req, res) {
  const sel = (v) => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const baris = db.prepare(`SELECT p.tanggal, p.nomor, r.tanggal_resep, r.dokter, r.pasien, pr.nama, pb.jumlah, pr.satuan, b.no_batch, p.batal
    FROM resep r JOIN penjualan p ON p.id = r.penjualan_id JOIN penjualan_baris pb ON pb.penjualan_id = p.id JOIN produk pr ON pr.id = pb.produk_id JOIN batch b ON b.id = pb.batch_id
    ORDER BY p.tanggal, p.id`).all();
  const isi = ['Tanggal tebus;No. nota;Tanggal resep;Dokter;Pasien;Obat;Jumlah;Satuan;Batch;Status']
    .concat(baris.map(r => [r.tanggal, r.nomor, r.tanggal_resep, r.dokter, r.pasien, r.nama, r.jumlah, r.satuan, r.no_batch, r.batal ? 'Dibatalkan' : 'Sah'].map(sel).join(';'))).join('\r\n');
  res.unduh('﻿' + isi, `buku-resep-${hariIni()}.csv`, 'text/csv; charset=utf-8');
}

// ---------- tutup kasir ----------
function tunaiHari(tanggal) {
  return db.prepare("SELECT COALESCE(SUM(total),0) n FROM penjualan WHERE tanggal = ? AND cara = 'tunai' AND batal = 0").get(tanggal).n;
}
function tutup(req, res, sesi, galat = '') {
  const t = hariIni();
  const sudah = db.prepare('SELECT * FROM tutup_kasir WHERE tanggal = ?').get(t);
  const riwayatTutup = db.prepare('SELECT * FROM tutup_kasir ORDER BY tanggal DESC LIMIT 14').all();
  const tunai = tunaiHari(t);
  const isi = `
    <div class="adm-judul"><h1>Tutup Kasir</h1><a class="tombol tombol--sekunder tombol--kembali" href="/admin/penjualan">Kembali ke Kasir</a></div>
    ${galat ? `<p class="pemberitahuan pemberitahuan--galat" role="alert">${esc(galat)}</p>` : ''}
    ${sudah ? `<p class="pemberitahuan" role="status">Kasir ${tgl(t)} sudah ditutup. Selisih ${sudah.selisih >= 0 ? 'lebih' : 'kurang'} ${rupiah(Math.abs(sudah.selisih))}.</p>` : `
    <form class="adm-panel formulir" method="post" action="/admin/penjualan/tutup" data-konfirmasi="Tutup kasir hari ini? Transaksi hari ini tidak bisa dibatalkan setelahnya." id="form-tutup">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      <p class="petunjuk">Penjualan tunai tercatat hari ini: <b>${rupiah(tunai)}</b>. Hitung uang di laci, lalu isi di bawah.</p>
      <div class="formulir__grid">
        <label class="medan"><span>Modal Awal Laci (Rp)</span><input name="modal_awal" inputmode="numeric" required value="0" data-tunai="${tunai}"></label>
        <label class="medan"><span>Uang Fisik di Laci (Rp)</span><input name="kas_fisik" inputmode="numeric" required></label>
        <label class="medan medan--lebar"><span>Catatan (Wajib bila Ada Selisih)</span><input name="catatan" maxlength="200"></label>
      </div>
      <div class="formulir__aksi"><button class="tombol tombol--primer" type="submit">Tutup Kasir</button></div>
    </form>`}
    <section class="adm-panel"><h2 class="sub-judul">Riwayat Tutup Kasir</h2>
      ${riwayatTutup.length ? `<ul class="daftar-batch">${riwayatTutup.map(r => `<li><b>${tgl(r.tanggal)}</b><span>Seharusnya ${rupiah(r.modal_awal + r.tunai_sistem)}</span><span>Fisik ${rupiah(r.kas_fisik)}</span><strong class="${r.selisih ? 'teks-bahaya' : ''}">${r.selisih ? (r.selisih > 0 ? '+' : '−') + rupiah(Math.abs(r.selisih)) : 'Pas'}</strong></li>`).join('')}</ul>` : '<p class="petunjuk">Belum ada riwayat.</p>'}
    </section>`;
  res.html(halaman({ judul: 'Tutup Kasir', kini: '/admin/penjualan', sesi, isi }), galat ? 422 : 200);
}
function simpanTutup(req, res, sesi) {
  const k = req.form.kolom;
  try {
    const t = hariIni();
    transaksi(() => {
      if (db.prepare('SELECT 1 FROM tutup_kasir WHERE tanggal = ?').get(t)) throw new Error('Kasir hari ini sudah ditutup.');
      const modal = angka(k.modal_awal), fisik = angka(k.kas_fisik), tunai = tunaiHari(t);
      if (String(k.kas_fisik || '').trim() === '') throw new Error('Isi jumlah uang fisik di laci.');
      const selisih = fisik - (modal + tunai);
      const catatan = String(k.catatan || '').trim().slice(0, 200);
      if (selisih && !catatan) throw new Error(`Ada selisih ${rupiah(Math.abs(selisih))}. Tulis penjelasannya di catatan.`);
      const r = db.prepare('INSERT INTO tutup_kasir (tanggal, modal_awal, tunai_sistem, kas_fisik, selisih, catatan, dibuat_oleh) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(t, modal, tunai, fisik, selisih, catatan || null, sesi.pengguna.id);
      if (selisih < 0) catatJurnal({ tanggal: t, keterangan: `Selisih kurang kas ${t}`, sumber: 'tutup_kasir', sumberId: Number(r.lastInsertRowid), oleh: sesi.pengguna.id, baris: [{ akun: '5-299', debit: -selisih }, { akun: '1-101', kredit: -selisih }] });
      if (selisih > 0) catatJurnal({ tanggal: t, keterangan: `Selisih lebih kas ${t}`, sumber: 'tutup_kasir', sumberId: Number(r.lastInsertRowid), oleh: sesi.pengguna.id, baris: [{ akun: '1-101', debit: selisih }, { akun: '4-109', kredit: selisih }] });
      log(sesi.pengguna.id, 'kasir.tutup', { selisih });
    });
    res.alih('/admin/penjualan/tutup');
  } catch (e) { tutup(req, res, sesi, e.message); }
}

module.exports = { ambil, catatPenjualan, simpanPihak, kasir, simpan, rincian, dokumen, batal, riwayat, bukuResep, resepCsv, tutup, simpanTutup, terbilang };

