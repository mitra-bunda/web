'use strict';
const { db, transaksi, catatJurnal, log } = require('../db');
const { halaman } = require('../views/tata-letak');
const { esc, rupiah, tgl } = require('../views/util');
const { ikon } = require('../views/ikon');
const { hariIni } = require('./produk');
const harga = require('../harga');

const angka = (v) => { const n = Number(String(v ?? '').replace(/[^\d]/g, '')); return Number.isFinite(n) ? Math.trunc(n) : 0; };
const tanggalSah = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') && !isNaN(new Date(v)) ? v : null);
const tambahHari = (t, n) => new Date(new Date(t + 'T00:00:00Z').getTime() + n * 864e5).toISOString().slice(0, 10);
const AKUN_BAYAR = { tunai: '1-101', transfer: '1-102', utang: '2-101' };
const LABEL_BAYAR = { tunai: 'Tunai', transfer: 'Transfer', utang: 'Utang (Tempo)' };

function statusBayar(b) {
  if (b.terbayar >= b.total) return ['lunas', 'Lunas'];
  if (b.jatuh_tempo && b.jatuh_tempo < hariIni()) return ['habis', 'Lewat Jatuh Tempo'];
  if (b.jatuh_tempo && b.jatuh_tempo <= tambahHari(hariIni(), 7)) return ['ed', `Jatuh Tempo ${tgl(b.jatuh_tempo)}`];
  return ['tipis', 'Belum Lunas'];
}

function daftar(req, res, sesi) {
  const saring = req.query.get('saring') || '';
  let baris = db.prepare(`SELECT b.*, s.nama pemasok, (SELECT COUNT(*) FROM pembelian_baris WHERE pembelian_id = b.id) item
                          FROM pembelian b JOIN pemasok s ON s.id = b.pemasok_id ORDER BY b.tanggal DESC, b.id DESC LIMIT 200`).all();
  if (saring === 'utang') baris = baris.filter(b => b.terbayar < b.total);
  const utang = db.prepare('SELECT COALESCE(SUM(total - terbayar),0) n, COUNT(*) c FROM pembelian WHERE terbayar < total').get();
  const segera = db.prepare('SELECT COALESCE(SUM(total - terbayar),0) n, COUNT(*) c FROM pembelian WHERE terbayar < total AND jatuh_tempo <= ?').get(tambahHari(hariIni(), 7));
  const bulan = db.prepare('SELECT COALESCE(SUM(total),0) n FROM pembelian WHERE tanggal >= ?').get(hariIni().slice(0, 8) + '01').n;
  const pesan = req.query.get('pesan');

  const isi = `
    <div class="adm-judul">
      <h1>Pembelian</h1>
      <div class="baris-aksi">
        <a class="tombol tombol--sekunder" href="/admin/pembelian/saran">Saran Pesanan Ulang</a>
        <a class="tombol tombol--sekunder" href="/admin/pembelian/sp">Surat Pesanan</a>
        <a class="tombol tombol--primer" href="/admin/pembelian/baru">${ikon('plus')}Catat Pembelian</a>
      </div>
    </div>
    ${pesan ? `<p class="pemberitahuan" role="status">${esc(pesan)}</p>` : ''}
    <div class="stat3">
      <section class="adm-panel adm-stat"><span class="adm-stat__ikon">${ikon('truck')}</span><span>Pembelian Bulan Ini</span><b>${rupiah(bulan)}</b></section>
      <section class="adm-panel adm-stat"><span class="adm-stat__ikon">${ikon('wallet')}</span><span>Total Utang Supplier</span><b>${rupiah(utang.n)}</b><small class="${utang.c ? 'turun' : ''}">${utang.c} faktur belum lunas</small></section>
      <section class="adm-panel adm-stat"><span class="adm-stat__ikon">${ikon('clock')}</span><span>Jatuh Tempo ≤ 7 Hari</span><b>${rupiah(segera.n)}</b><small class="${segera.c ? 'turun' : ''}">${segera.c} faktur</small></section>
    </div>
    <nav class="tab" aria-label="Saring pembelian">
      <a href="/admin/pembelian"${saring ? '' : ' aria-current="page"'}>Semua</a>
      <a href="/admin/pembelian?saring=utang"${saring === 'utang' ? ' aria-current="page"' : ''}>Belum Lunas</a>
    </nav>
    <section class="adm-panel">
      ${baris.length ? `<ul class="daftar-produk">${baris.map(b => { const [k, t] = statusBayar(b); return `
        <li class="produk produk--tanpa-foto">
          <span class="produk__teks"><a class="tautan-judul" href="/admin/pembelian/${b.id}"><b>${esc(b.pemasok)}</b></a>
            <small>Faktur ${esc(b.no_faktur)} · ${tgl(b.tanggal)} · ${b.item} item</small>
            <span class="produk__tanda"><span class="tanda tanda--${k}">${esc(t)}</span><span class="tanda tanda--titip">${LABEL_BAYAR[b.cara_bayar]}</span></span></span>
          <span class="produk__angka"><strong>${rupiah(b.total)}</strong>${b.terbayar < b.total ? `<small>Sisa ${rupiah(b.total - b.terbayar)}</small>` : ''}</span>
        </li>`; }).join('')}</ul>`
        : `<div class="kosong"><img src="/aset/img/logo-96.png" alt=""><h3>${saring ? 'Tidak ada utang' : 'Belum ada pembelian'}</h3><p>${saring ? 'Semua faktur pemasok sudah lunas.' : 'Catat faktur dari pemasok; stok, harga beli, dan jurnal diperbarui otomatis.'}</p>${saring ? '' : '<a class="tombol tombol--primer" href="/admin/pembelian/baru">Catat Pembelian</a>'}</div>`}
    </section>`;
  res.html(halaman({ judul: 'Pembelian', kini: '/admin/pembelian', sesi, isi }));
}

function formulir(res, sesi, d = {}, galat = '') {
  const pemasok = db.prepare('SELECT * FROM pemasok WHERE aktif = 1 ORDER BY nama').all();
  const produk = db.prepare('SELECT id, nama, kode, satuan, harga_beli FROM produk WHERE aktif = 1 AND konsinyasi = 0 ORDER BY nama').all();
  const opsiProduk = (pilih) => `<option value="">Pilih Produk</option>${produk.map(p => `<option value="${p.id}" data-kode="${esc(p.kode || '')}" data-harga="${p.harga_beli}"${Number(pilih) === p.id ? ' selected' : ''}>${esc(p.nama)} (${esc(p.satuan)})</option>`).join('')}`;
  const baris = (i, v = {}) => `
      <fieldset class="baris-beli">
        <legend class="sr">Barang ${i + 1}</legend>
        <label class="medan baris-beli__produk"><span>Produk</span><select name="produk_id[]" required>${opsiProduk(v.produk_id)}</select></label>
        <label class="medan"><span>Jumlah</span><input name="jumlah[]" inputmode="numeric" required value="${esc(v.jumlah || '')}"></label>
        <label class="medan"><span>Harga Beli Satuan (Rp)</span><input name="harga[]" inputmode="numeric" required value="${esc(v.harga || '')}"></label>
        <label class="medan"><span>No. Batch</span><input name="no_batch[]" maxlength="40" value="${esc(v.no_batch || '')}"></label>
        <label class="medan"><span>Kedaluwarsa</span><input type="date" name="kedaluwarsa[]" value="${esc(v.kedaluwarsa || '')}"></label>
        <button class="adm-kotak adm-kotak--bahaya baris-beli__hapus" type="button" aria-label="Hapus barang ini">${ikon('trash')}</button>
      </fieldset>`;
  const lama = (d.produk_id || []).map((p, i) => ({ produk_id: p, jumlah: d.jumlah?.[i], harga: d.harga?.[i], no_batch: d.no_batch?.[i], kedaluwarsa: d.kedaluwarsa?.[i] }));
  const isi = `
    <div class="adm-judul"><h1>Catat Pembelian</h1><a class="tombol tombol--sekunder" href="/admin/pembelian">Kembali</a></div>
    ${galat ? `<p class="pemberitahuan pemberitahuan--galat" role="alert">${esc(galat)}</p>` : ''}
    ${produk.length ? '' : '<p class="pemberitahuan">Belum ada produk milik apotek. <a href="/admin/produk/baru">Tambah Produk</a> terlebih dahulu.</p>'}
    <form class="adm-panel formulir" method="post" action="/admin/pembelian/baru" data-konfirmasi="Simpan pembelian ini? Stok dan jurnal akan diperbarui." id="form-beli">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      <div class="formulir__grid">
        <label class="medan"><span>Supplier</span><select name="pemasok_id"><option value="">Supplier Baru…</option>${pemasok.map(s => `<option value="${s.id}" data-tempo="${s.tempo_hari}"${Number(d.pemasok_id) === s.id ? ' selected' : ''}>${esc(s.nama)}</option>`).join('')}</select></label>
        <label class="medan" id="medan-pemasok-baru"><span>Nama Supplier Baru</span><input name="pemasok_baru" maxlength="80" value="${esc(d.pemasok_baru || '')}" placeholder="Contoh: PT Sehat Farma"></label>
        <label class="medan"><span>No. Faktur</span><input name="no_faktur" required maxlength="40" value="${esc(d.no_faktur || '')}"></label>
        <label class="medan"><span>Tanggal Faktur</span><input type="date" name="tanggal" required value="${esc(d.tanggal || hariIni())}"></label>
        <label class="medan"><span>Cara Bayar</span><select name="cara_bayar" id="cara-bayar">${Object.entries(LABEL_BAYAR).map(([k, t]) => `<option value="${k}"${(d.cara_bayar || 'utang') === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
        <label class="medan" id="medan-tempo"><span>Jatuh Tempo</span><input type="date" name="jatuh_tempo" value="${esc(d.jatuh_tempo || tambahHari(hariIni(), 30))}"></label>
      </div>
      <div class="medan--lebar">
        <div class="kartu__kepala"><h2 class="sub-judul">Barang</h2>
          <div class="baris-aksi"><button class="tombol tombol--sekunder" type="button" id="pindai-barcode" hidden>${ikon('search')}Pindai Barcode</button><button class="tombol tombol--sekunder" type="button" id="tambah-baris">${ikon('plus')}Tambah Barang</button></div></div>
        <div id="daftar-baris">${(lama.length ? lama : [{}]).map((v, i) => baris(i, v)).join('')}</div>
        <template id="templat-baris">${baris(0)}</template>
      </div>
      <label class="medan medan--centang medan--lebar"><input type="checkbox" name="exc_ppn" value="1" id="exc-ppn" data-ppn="${harga.tarifPpn()}"${d.no_faktur && d.exc_ppn !== '1' ? '' : ' checked'}><span>Harga di Faktur Belum Termasuk PPN ${harga.tarifPpn()}% (PPN ditambahkan ke harga pokok)</span></label>
      <label class="medan medan--lebar"><span>Catatan (Opsional)</span><input name="catatan" maxlength="200" value="${esc(d.catatan || '')}"></label>
      <div class="ringkas-total"><span>Perkiraan Total</span><strong id="perkiraan-total">Rp0</strong><small>Total final dihitung ulang oleh sistem saat disimpan.</small></div>
      <div class="formulir__aksi"><a class="tombol tombol--sekunder" href="/admin/pembelian">Batal</a><button class="tombol tombol--primer" type="submit">Simpan Pembelian</button></div>
    </form>
    <dialog class="dialog dialog--pindai" id="dialog-pindai" aria-labelledby="judul-pindai">
      <h2 id="judul-pindai">Pindai Barcode</h2>
      <video id="video-pindai" playsinline muted></video>
      <p class="petunjuk" id="status-pindai">Arahkan kamera ke barcode produk.</p>
      <form method="dialog" class="dialog__aksi"><button class="tombol tombol--sekunder" value="batal">Tutup</button></form>
    </dialog>`;
  res.html(halaman({ judul: 'Catat pembelian', kini: '/admin/pembelian', sesi, isi, kepala: '<script src="/aset/js/pembelian.js" defer></script>' }), galat ? 422 : 200);
}

function simpan(req, res, sesi) {
  const k = req.form.kolom;
  try {
    const noFaktur = String(k.no_faktur || '').trim().slice(0, 40);
    const tanggal = tanggalSah(k.tanggal);
    const cara = AKUN_BAYAR[k.cara_bayar] ? k.cara_bayar : null;
    if (!noFaktur) throw new Error('No. faktur wajib diisi.');
    if (!tanggal || tanggal > hariIni()) throw new Error('Tanggal faktur tidak valid atau melebihi hari ini.');
    if (!cara) throw new Error('Pilih cara bayar.');
    const jatuhTempo = cara === 'utang' ? tanggalSah(k.jatuh_tempo) : null;
    if (cara === 'utang' && (!jatuhTempo || jatuhTempo < tanggal)) throw new Error('Jatuh tempo wajib diisi dan tidak boleh sebelum tanggal faktur.');

    const ids = [].concat(k.produk_id || []);
    const item = ids.map((pid, i) => ({
      produk_id: Number(pid), jumlah: angka([].concat(k.jumlah)[i]), harga: angka([].concat(k.harga)[i]),
      no_batch: String([].concat(k.no_batch || [])[i] || '').trim().slice(0, 40) || null,
      kedaluwarsa: tanggalSah([].concat(k.kedaluwarsa || [])[i]),
    })).filter(x => x.produk_id);
    if (!item.length) throw new Error('Tambahkan minimal satu barang.');
    const cariProduk = db.prepare('SELECT id, nama, konsinyasi FROM produk WHERE id = ? AND aktif = 1');
    for (const x of item) {
      const p = cariProduk.get(x.produk_id);
      if (!p) throw new Error('Ada produk yang tidak ditemukan.');
      if (p.konsinyasi) throw new Error(`${p.nama} adalah barang titipan; catat lewat menu Konsinyasi.`);
      if (x.jumlah <= 0) throw new Error(`Jumlah ${p.nama} harus lebih dari 0.`);
      if (x.kedaluwarsa && x.kedaluwarsa <= tanggal) throw new Error(`Tanggal kedaluwarsa ${p.nama} sudah lewat.`);
      x.nama = p.nama;
    }
    // apotek non-PKP: PPN dari PBF tidak bisa dikreditkan, jadi menambah harga pokok persediaan
    if (k.exc_ppn === '1') for (const x of item) x.harga = harga.denganPpn(x.harga);
    const total = item.reduce((s, x) => s + x.jumlah * x.harga, 0);

    const id = transaksi(() => {
      let pemasokId = Number(k.pemasok_id) || 0;
      if (!pemasokId) {
        const nama = String(k.pemasok_baru || '').trim().slice(0, 80);
        if (!nama) throw new Error('Pilih supplier atau isi nama supplier baru.');
        const ada = db.prepare('SELECT id FROM pemasok WHERE nama = ?').get(nama);
        pemasokId = ada ? ada.id : Number(db.prepare('INSERT INTO pemasok (nama) VALUES (?)').run(nama).lastInsertRowid);
      } else if (!db.prepare('SELECT 1 FROM pemasok WHERE id = ?').get(pemasokId)) throw new Error('Supplier tidak ditemukan.');
      const pemasok = db.prepare('SELECT nama FROM pemasok WHERE id = ?').get(pemasokId).nama;

      const r = db.prepare(`INSERT INTO pembelian (pemasok_id, no_faktur, tanggal, total, cara_bayar, jatuh_tempo, terbayar, catatan, dibuat_oleh)
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(pemasokId, noFaktur, tanggal, total, cara, jatuhTempo, cara === 'utang' ? 0 : total, String(k.catatan || '').slice(0, 200) || null, sesi.pengguna.id);
      const bid = Number(r.lastInsertRowid);
      const insBatch = db.prepare("INSERT INTO batch (produk_id, no_batch, kedaluwarsa, jumlah, harga_beli, sumber) VALUES (?, ?, ?, ?, ?, 'pembelian')");
      const insBaris = db.prepare('INSERT INTO pembelian_baris (pembelian_id, produk_id, batch_id, jumlah, harga, no_batch, kedaluwarsa) VALUES (?, ?, ?, ?, ?, ?, ?)');
      const updHarga = db.prepare('UPDATE produk SET harga_beli = ? WHERE id = ?');
      const updJual = db.prepare('UPDATE produk SET harga_jual = ? WHERE id = ? AND harga_otomatis = 1');
      const ambilMargin = db.prepare('SELECT margin FROM produk WHERE id = ?');
      for (const x of item) {
        const bt = insBatch.run(x.produk_id, x.no_batch, x.kedaluwarsa, x.jumlah, x.harga);
        insBaris.run(bid, x.produk_id, Number(bt.lastInsertRowid), x.jumlah, x.harga, x.no_batch, x.kedaluwarsa);
        if (x.harga > 0) { updHarga.run(x.harga, x.produk_id); updJual.run(harga.hargaJual(x.harga, ambilMargin.get(x.produk_id).margin), x.produk_id); }
      }
      if (total > 0) catatJurnal({ tanggal, keterangan: `Pembelian ${pemasok} faktur ${noFaktur}`, sumber: 'pembelian', sumberId: bid, oleh: sesi.pengguna.id,
        baris: [{ akun: '1-104', debit: total }, { akun: AKUN_BAYAR[cara], kredit: total }] });
      log(sesi.pengguna.id, 'pembelian.simpan', { id: bid, total });
      return bid;
    });
    res.alih(`/admin/pembelian/${id}?pesan=${encodeURIComponent('Pembelian tersimpan. Stok, harga pokok, harga jual otomatis, dan jurnal sudah diperbarui.')}`);
  } catch (e) {
    formulir(res, sesi, k, /UNIQUE/.test(e.message) ? 'No. faktur ini sudah pernah dicatat untuk pemasok yang sama.' : e.message);
  }
}

function rincian(req, res, sesi, id) {
  const b = db.prepare('SELECT b.*, s.nama pemasok FROM pembelian b JOIN pemasok s ON s.id = b.pemasok_id WHERE b.id = ?').get(id);
  if (!b) return res.alih('/admin/pembelian');
  const item = db.prepare('SELECT pb.*, p.nama, p.satuan FROM pembelian_baris pb JOIN produk p ON p.id = pb.produk_id WHERE pembelian_id = ?').all(id);
  const bayar = db.prepare('SELECT * FROM pembayaran_utang WHERE pembelian_id = ? ORDER BY tanggal').all(id);
  const sisa = b.total - b.terbayar;
  const [k, t] = statusBayar(b);
  const pesan = req.query.get('pesan'), galat = req.query.get('galat');
  const isi = `
    <div class="adm-judul"><h1>${esc(b.pemasok)} <span>${esc(b.no_faktur)}</span></h1><a class="tombol tombol--sekunder" href="/admin/pembelian">Kembali</a></div>
    ${pesan ? `<p class="pemberitahuan" role="status">${esc(pesan)}</p>` : ''}${galat ? `<p class="pemberitahuan pemberitahuan--galat" role="alert">${esc(galat)}</p>` : ''}
    <div class="stat3">
      <section class="adm-panel adm-stat"><span>Total Faktur</span><b>${rupiah(b.total)}</b><small>${tgl(b.tanggal)} · ${LABEL_BAYAR[b.cara_bayar]}</small></section>
      <section class="adm-panel adm-stat"><span>Sudah Dibayar</span><b>${rupiah(b.terbayar)}</b></section>
      <section class="adm-panel adm-stat"><span>Sisa Utang</span><b>${rupiah(sisa)}</b><small class="${k === 'lunas' ? '' : 'turun'}">${esc(t)}</small></section>
    </div>
    <section class="adm-panel">
      <h2 class="sub-judul">Barang Diterima</h2>
      <ul class="daftar-batch">${item.map(x => `<li><b>${esc(x.nama)}</b><span>${x.jumlah} ${esc(x.satuan)} × ${rupiah(x.harga)}</span><span>Batch ${esc(x.no_batch || '—')} · ED ${tgl(x.kedaluwarsa)}</span><strong>${rupiah(x.jumlah * x.harga)}</strong></li>`).join('')}</ul>
      ${b.catatan ? `<p class="petunjuk">Catatan: ${esc(b.catatan)}</p>` : ''}
    </section>
    ${bayar.length ? `<section class="adm-panel"><h2 class="sub-judul">Riwayat Pembayaran</h2><ul class="daftar-batch">${bayar.map(p => `<li><span>${tgl(p.tanggal)}</span><span>${LABEL_BAYAR[p.cara]}</span><strong>${rupiah(p.jumlah)}</strong></li>`).join('')}</ul></section>` : ''}
    ${sisa > 0 ? `
    <form class="adm-panel formulir" method="post" action="/admin/pembelian/${b.id}/bayar" data-konfirmasi="Catat pembayaran utang ke ${esc(b.pemasok)}?">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      <h2 class="sub-judul">Bayar Utang</h2>
      <div class="formulir__grid">
        <label class="medan"><span>Jumlah (Rp)</span><input name="jumlah" inputmode="numeric" required value="${sisa}"></label>
        <label class="medan"><span>Tanggal</span><input type="date" name="tanggal" required value="${hariIni()}"></label>
        <label class="medan"><span>Dari</span><select name="cara"><option value="tunai">Kas (Tunai)</option><option value="transfer">Bank (Transfer)</option></select></label>
      </div>
      <div class="formulir__aksi"><button class="tombol tombol--primer" type="submit">Catat Pembayaran</button></div>
    </form>` : ''}`;
  res.html(halaman({ judul: `Pembelian ${b.no_faktur}`, kini: '/admin/pembelian', sesi, isi }));
}

function bayar(req, res, sesi, id) {
  const k = req.form.kolom;
  try {
    const jumlah = angka(k.jumlah), tanggal = tanggalSah(k.tanggal), cara = k.cara === 'transfer' ? 'transfer' : 'tunai';
    transaksi(() => {
      const b = db.prepare('SELECT b.*, s.nama pemasok FROM pembelian b JOIN pemasok s ON s.id = b.pemasok_id WHERE b.id = ?').get(id);
      if (!b) throw new Error('Pembelian tidak ditemukan.');
      const sisa = b.total - b.terbayar;
      if (jumlah <= 0 || jumlah > sisa) throw new Error(`Jumlah harus antara Rp1 dan ${rupiah(sisa)}.`);
      if (!tanggal || tanggal < b.tanggal || tanggal > hariIni()) throw new Error('Tanggal pembayaran tidak valid.');
      const r = db.prepare('INSERT INTO pembayaran_utang (pembelian_id, tanggal, jumlah, cara, dibuat_oleh) VALUES (?, ?, ?, ?, ?)').run(id, tanggal, jumlah, cara, sesi.pengguna.id);
      db.prepare('UPDATE pembelian SET terbayar = terbayar + ? WHERE id = ?').run(jumlah, id);
      catatJurnal({ tanggal, keterangan: `Bayar utang ${b.pemasok} faktur ${b.no_faktur}`, sumber: 'bayar_utang', sumberId: Number(r.lastInsertRowid), oleh: sesi.pengguna.id,
        baris: [{ akun: '2-101', debit: jumlah }, { akun: AKUN_BAYAR[cara], kredit: jumlah }] });
      log(sesi.pengguna.id, 'pembelian.bayar', { id, jumlah });
    });
    res.alih(`/admin/pembelian/${id}?pesan=${encodeURIComponent('Pembayaran tercatat.')}`);
  } catch (e) { res.alih(`/admin/pembelian/${id}?galat=${encodeURIComponent(e.message)}`); }
}

// Saran pesanan ulang: target stok = maks(stok minimum × 2, rata-rata jual harian × 14 hari)
function saran(req, res, sesi) {
  const adaJual = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='penjualan_baris'").get();
  const jual30 = adaJual
    ? db.prepare(`SELECT pb.produk_id, SUM(pb.jumlah) n FROM penjualan_baris pb JOIN penjualan p ON p.id = pb.penjualan_id
                  WHERE p.batal = 0 AND p.tanggal >= ? GROUP BY pb.produk_id`).all(tambahHari(hariIni(), -30))
    : [];
  const peta = new Map(jual30.map(r => [r.produk_id, r.n]));
  const produk = db.prepare(`SELECT p.id, p.nama, p.satuan, p.harga_beli, p.stok_minimum,
      COALESCE((SELECT SUM(jumlah) FROM batch WHERE produk_id = p.id), 0) stok,
      (SELECT s.nama FROM pembelian_baris pb JOIN pembelian b ON b.id = pb.pembelian_id JOIN pemasok s ON s.id = b.pemasok_id WHERE pb.produk_id = p.id ORDER BY b.tanggal DESC LIMIT 1) pemasok
    FROM produk p WHERE p.aktif = 1 AND p.konsinyasi = 0`).all();
  const saranList = produk.map(p => {
    const harian = (peta.get(p.id) || 0) / 30;
    const target = Math.max(p.stok_minimum * 2, Math.ceil(harian * 14));
    const pesan = Math.max(0, target - p.stok);
    const hariHabis = harian > 0 ? Math.floor(p.stok / harian) : null;
    return { ...p, harian, pesan, hariHabis };
  }).filter(p => p.pesan > 0 && (p.stok <= p.stok_minimum || (p.hariHabis !== null && p.hariHabis <= 7)))
    .sort((a, b) => (a.hariHabis ?? 999) - (b.hariHabis ?? 999) || a.stok - b.stok);
  const total = saranList.reduce((s, p) => s + p.pesan * p.harga_beli, 0);
  const grup = {};
  for (const p of saranList) (grup[p.pemasok || 'Pemasok belum diketahui'] ||= []).push(p);
  const isi = `
    <div class="adm-judul"><h1>Saran Pesanan Ulang</h1><a class="tombol tombol--sekunder" href="/admin/pembelian">Kembali</a></div>
    <p class="petunjuk">Produk di bawah stok minimum atau diperkirakan habis dalam 7 hari. Jumlah saran mengisi stok untuk ±14 hari penjualan (minimal 2× stok minimum).</p>
    ${saranList.length ? `
    <div class="stat3"><section class="adm-panel adm-stat"><span>Produk Perlu Dipesan</span><b>${saranList.length}</b></section><section class="adm-panel adm-stat"><span>Perkiraan Biaya</span><b>${rupiah(total)}</b></section></div>
    ${Object.entries(grup).map(([s, l]) => `
    <section class="adm-panel"><h2 class="sub-judul">${esc(s)}</h2>
      <ul class="daftar-batch">${l.map(p => `<li><b>${esc(p.nama)}</b><span>Stok ${p.stok} ${esc(p.satuan)} (min. ${p.stok_minimum})</span><span>${p.hariHabis !== null ? `Habis ±${p.hariHabis} hari` : 'Belum ada data penjualan'}</span><strong>Pesan ${p.pesan} ${esc(p.satuan)}</strong></li>`).join('')}</ul>
    </section>`).join('')}
    <div class="baris-aksi"><a class="tombol tombol--primer" href="/admin/pembelian/sp/baru?dari=saran">Buat SP dari Saran</a><a class="tombol tombol--sekunder" href="/admin/pembelian/baru">Catat Pembelian</a></div>`
    : `<section class="adm-panel"><div class="kosong"><img src="/aset/img/logo-96.png" alt=""><h3>Stok Aman</h3><p>Belum ada produk yang perlu dipesan ulang.</p></div></section>`}`;
  res.html(halaman({ judul: 'Saran pesanan ulang', kini: '/admin/pembelian', sesi, isi }));
}

module.exports = { daftar, formulir, simpan, rincian, bayar, saran };
