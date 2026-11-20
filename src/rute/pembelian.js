'use strict';
const { randomBytes } = require('node:crypto');
const { db, transaksi, catatJurnal, log, awalanUji } = require('../db');
const { halaman } = require('../views/tata-letak');
const { esc, rupiah, tgl } = require('../views/util');
const { ikon } = require('../views/ikon');
const { bilangan, alokasi } = require('../biaya-pembelian');
const { hariIni } = require('./produk');
const harga = require('../harga');
const koreksi = require('../koreksi');

const tanggalSah = (v) => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(v + 'T00:00:00Z');
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === v ? v : null;
};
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
        : `<div class="kosong"><img src="/aset/img/logo-96.png" alt=""><h3>${saring ? 'Tidak ada utang' : 'Belum ada pembelian'}</h3><p>${saring ? 'Semua faktur Supplier sudah lunas.' : 'Catat faktur dari Supplier; stok, harga beli, dan jurnal diperbarui otomatis.'}</p>${saring ? '' : '<a class="tombol tombol--primer" href="/admin/pembelian/baru">Catat Pembelian</a>'}</div>`}
    </section>`;
  res.html(halaman({ judul: 'Pembelian', kini: '/admin/pembelian', sesi, isi }));
}

function formulir(res, sesi, d = {}, galat = '', editId = null) {
  const pemasok = db.prepare('SELECT * FROM pemasok WHERE aktif = 1 ORDER BY nama').all();
  const produk = db.prepare('SELECT id, nama, kode, satuan, harga_beli FROM produk WHERE aktif = 1 AND konsinyasi = 0 ORDER BY nama').all();
  const opsiProduk = (pilih) => `<option value="">Pilih Produk</option>${produk.map(p => `<option value="${p.id}" data-kode="${esc(p.kode || '')}" data-harga="${p.harga_beli}"${Number(pilih) === p.id ? ' selected' : ''}>${esc(p.nama)} (${esc(p.satuan)})</option>`).join('')}`;
  const baris = (i, v = {}) => `
      <fieldset class="baris-beli">
        <legend class="sr">Barang ${i + 1}</legend>
        <label class="medan baris-beli__produk"><span>Produk</span><select name="produk_id[]" required>${opsiProduk(v.produk_id)}</select></label>
        <label class="medan"><span>Jumlah</span><input name="jumlah[]" inputmode="numeric" required value="${esc(v.jumlah || '')}"></label>
        <label class="medan"><span>Harga Beli Satuan (Rp)</span><input name="harga[]" inputmode="numeric" required value="${esc(v.harga || '')}"></label>
        <label class="medan"><span>PPN Baris (Rp, Opsional)</span><input name="ppn_baris[]" inputmode="numeric" value="${esc(v.ppn || '')}"></label>
        <label class="medan"><span>No. Batch</span><input name="no_batch[]" maxlength="40" value="${esc(v.no_batch || '')}"></label>
        <label class="medan"><span>Kedaluwarsa</span><input type="date" name="kedaluwarsa[]" value="${esc(v.kedaluwarsa || '')}"></label>
        <button class="adm-kotak adm-kotak--bahaya baris-beli__hapus" type="button" aria-label="Hapus barang ini">${ikon('trash')}</button>
      </fieldset>`;
  const lama = (d.produk_id || []).map((p, i) => ({ produk_id: p, jumlah: d.jumlah?.[i], harga: d.harga?.[i], ppn: d.ppn_baris?.[i], no_batch: d.no_batch?.[i], kedaluwarsa: d.kedaluwarsa?.[i] }));
  const isi = `
    <div class="adm-judul"><h1>${editId ? 'Edit Pembelian' : 'Catat Pembelian'}</h1><a class="tombol tombol--sekunder tombol--kembali" href="/admin/pembelian${editId ? '/' + editId : ''}">Kembali</a></div>
    ${editId ? '<p class="pemberitahuan">Saat disimpan, stok dari faktur lama diganti dengan isian baru, harga pokok diperbarui, dan jurnal lama dibalik lalu dicatat ulang.</p>' : ''}
    ${galat ? `<p class="pemberitahuan pemberitahuan--galat" role="alert">${esc(galat)}</p>` : ''}
    ${produk.length ? '' : '<p class="pemberitahuan">Belum ada produk milik apotek. <a href="/admin/produk/baru">Tambah Produk</a> terlebih dahulu.</p>'}
    <form class="adm-panel formulir" method="post" action="/admin/pembelian/${editId ? editId + '/edit' : 'baru'}" data-konfirmasi="${editId ? 'Simpan perubahan pembelian? Stok, harga pokok, dan jurnal akan disesuaikan.' : 'Simpan pembelian ini? Stok dan jurnal akan diperbarui.'}" id="form-beli">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      <h2 class="sub-judul">1. Tanggal dan Supplier</h2>
      <div class="formulir__grid">
        <label class="medan"><span>Tanggal Faktur</span><input type="date" name="tanggal" required value="${esc(d.tanggal || hariIni())}"></label>
        <label class="medan"><span>Supplier</span><select name="pemasok_id"><option value="">Supplier Baru…</option>${pemasok.map(s => `<option value="${s.id}" data-tempo="${s.tempo_hari}"${Number(d.pemasok_id) === s.id ? ' selected' : ''}>${esc(s.nama)}</option>`).join('')}</select></label>
        <label class="medan" id="medan-pemasok-baru"><span>Nama Supplier Baru</span><input name="pemasok_baru" maxlength="80" value="${esc(d.pemasok_baru || '')}" placeholder="Contoh: PT Sehat Farma"></label>
      </div>
      <div class="medan--lebar">
        <div class="kartu__kepala"><h2 class="sub-judul">2. Barang</h2>
          <div class="baris-aksi"><button class="tombol tombol--sekunder" type="button" id="pindai-barcode" hidden>${ikon('scan')}Pindai Barcode</button><button class="tombol tombol--sekunder" type="button" id="tambah-baris">${ikon('plus')}Tambah Barang</button></div></div>
        <div id="daftar-baris">${(lama.length ? lama : [{}]).map((v, i) => baris(i, v)).join('')}</div>
        <template id="templat-baris">${baris(0)}</template>
      </div>
      <h2 class="sub-judul">3. Pembayaran</h2>
      <div class="formulir__grid">
        <label class="medan"><span>Cara Bayar</span><select name="cara_bayar" id="cara-bayar">${Object.entries(LABEL_BAYAR).map(([k, t]) => `<option value="${k}"${(d.cara_bayar || 'utang') === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
        <label class="medan" id="medan-tempo"><span>Jatuh Tempo</span><input type="date" name="jatuh_tempo" value="${esc(d.jatuh_tempo || tambahHari(hariIni(), 30))}"></label>
      </div>
      <div class="ringkas-total"><span>Perkiraan Total</span><strong id="perkiraan-total">Rp0</strong><small>Total final dihitung ulang oleh sistem saat disimpan.</small></div>
      <details class="medan--lebar rincian-lain" ${d.no_faktur || d.ppn || d.diskon_faktur || d.ongkir || d.catatan || d.margin ? 'open' : ''}>
        <summary>Rincian Lain (Opsional): No. Faktur, PPN, Diskon, Ongkir, Catatan</summary>
        <div class="formulir__grid">
          <label class="medan"><span>No. Faktur Supplier (Opsional)</span><input name="no_faktur" maxlength="40" value="${esc(d.no_faktur || '')}"></label>
        </div>
        <div class="formulir__grid">
          <label class="medan"><span>Harga Barang pada Faktur</span><select name="mode_ppn">
            <option value="termasuk"${d.mode_ppn === 'terpisah' ? '' : ' selected'}>Harga Final atau Sudah Termasuk PPN</option>
            <option value="terpisah"${d.mode_ppn === 'terpisah' ? ' selected' : ''}>PPN Ditagih Terpisah</option>
          </select></label>
          ${[['ppn','PPN pada Faktur (Rp)'],['diskon_faktur','Diskon Faktur (Rp)'],['ongkir','Ongkir dari Pemasok (Rp)'],['total_faktur','Total pada Faktur (Rp)'],['margin','Target Margin Kotor (%)']].map(([nama, label]) =>
            `<label class="medan"><span>${label}</span><input name="${nama}" inputmode="${nama === 'margin' ? 'decimal' : 'numeric'}" value="${esc(d[nama] || '')}"></label>`).join('')}
        </div>
        <p class="petunjuk">Isi PPN sesuai faktur. PPN yang sudah termasuk harga hanya dicatat sebagai rincian. Untuk faktur campuran, isi PPN per barang agar hanya dialokasikan ke barang yang dikenai.</p>
        <label class="medan medan--lebar"><span>Catatan (Opsional)</span><input name="catatan" maxlength="200" value="${esc(d.catatan || '')}"></label>
      </details>
      ${editId ? `<label class="medan medan--lebar"><span>Alasan Perubahan</span><input name="alasan" required maxlength="200" value="${esc(d.alasan || '')}"></label>` : ''}
      <div class="formulir__aksi"><a class="tombol tombol--sekunder" href="/admin/pembelian${editId ? '/' + editId : ''}">Batal</a><button class="tombol tombol--primer" type="submit">${editId ? 'Simpan Perubahan' : 'Simpan Pembelian'}</button></div>
    </form>`;
  res.html(halaman({ judul: editId ? 'Edit Pembelian' : 'Catat Pembelian', kini: '/admin/pembelian', sesi, isi, kepala: '<script src="/aset/js/barcode.js" defer></script><script src="/aset/js/pembelian.js" defer></script>' }), galat ? 422 : 200);
}

// Validasi dan perhitungan faktur, dipakai Catat Pembelian dan Edit Pembelian.
function uraiPembelian(k) {
  const noFaktur = String(k.no_faktur || '').trim().slice(0, 40) || awalanUji(`INT-${randomBytes(12).toString('hex')}`);
  const tanggal = tanggalSah(k.tanggal);
  const cara = AKUN_BAYAR[k.cara_bayar] ? k.cara_bayar : null;
  if (!tanggal || tanggal > hariIni()) throw new Error('Tanggal faktur tidak valid atau melebihi hari ini.');
  if (!cara) throw new Error('Pilih cara bayar.');
  const jatuhTempo = cara === 'utang' ? tanggalSah(k.jatuh_tempo) : null;
  if (cara === 'utang' && (!jatuhTempo || jatuhTempo < tanggal)) throw new Error('Jatuh tempo wajib diisi dan tidak boleh sebelum tanggal faktur.');

  const ids = [].concat(k.produk_id || []);
  if (ids.some(pid => !/^\d+$/.test(String(pid ?? '').trim()) || !Number.isSafeInteger(Number(pid)) || Number(pid) <= 0)) throw new Error('Setiap baris harus memilih produk yang valid.');
  const item = ids.map((pid, i) => ({
    produk_id: Number(pid), jumlah: bilangan([].concat(k.jumlah)[i], 'Jumlah'), harga: bilangan([].concat(k.harga)[i], 'Harga beli'),
    ppnInput: [].concat(k.ppn_baris || [])[i],
    no_batch: String([].concat(k.no_batch || [])[i] || '').trim().slice(0, 40) || null,
    kedaluwarsa: tanggalSah([].concat(k.kedaluwarsa || [])[i]),
  }));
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
  const mode = k.mode_ppn || 'termasuk';
  if (!['termasuk', 'terpisah'].includes(mode)) throw new Error('Pilih perlakuan PPN faktur.');
  const diskon = bilangan(k.diskon_faktur, 'Diskon faktur');
  const ongkir = bilangan(k.ongkir, 'Ongkir');
  const bobot = item.map(x => x.jumlah * x.harga);
  const bruto = bobot.reduce((a, b) => a + b, 0);
  if (bobot.some(b => !Number.isSafeInteger(b)) || !Number.isSafeInteger(bruto) || diskon > bruto) throw new Error('Nilai barang atau diskon faktur tidak valid.');
  const potongan = alokasi(diskon, bobot);
  const neto = bobot.map((b, i) => b - potongan[i]);
  const manual = item.some(x => String(x.ppnInput ?? '').trim() !== '');
  const porsiPpn = manual ? item.map(x => bilangan(x.ppnInput, 'PPN baris')) : alokasi(bilangan(k.ppn, 'PPN faktur'), neto);
  const ppn = porsiPpn.reduce((a, b) => a + b, 0);
  if (!Number.isSafeInteger(ppn) || (manual && k.ppn && ppn !== bilangan(k.ppn, 'PPN faktur'))) throw new Error('Jumlah PPN per barang harus sama dengan PPN faktur.');
  if (mode === 'termasuk' && porsiPpn.some((n, i) => n > neto[i])) throw new Error('PPN yang sudah termasuk tidak boleh melebihi nilai barang setelah diskon.');
  const kirim = alokasi(ongkir, neto);
  const total = bruto - diskon + ongkir + (mode === 'terpisah' ? ppn : 0);
  if (!Number.isSafeInteger(total) || (k.total_faktur && total !== bilangan(k.total_faktur, 'Total faktur'))) throw new Error('Total hitungan tidak cocok dengan total faktur pemasok.');
  const marginTeks = String(k.margin || '').trim().replace(',', '.');
  const margin = Number(marginTeks);
  if (marginTeks && (!/^\d{1,2}(?:\.\d{1,2})?$/.test(marginTeks) || margin >= 100)) throw new Error('Target margin harus antara 0 dan kurang dari 100%.');
  const target = Math.round(margin * 100);
  return { noFaktur, tanggal, cara, jatuhTempo, item, mode, diskon, ongkir, ppn, porsiPpn, potongan, neto, kirim, total, marginTeks, target };
}

// Menulis baris barang, batch stok, rincian biaya, dan harga pokok untuk pembelian bid.
function tulisBarang(bid, f) {
  const { item, mode, ppn, diskon, ongkir, marginTeks, target, potongan, porsiPpn, neto, kirim } = f;
  const insBatch = db.prepare("INSERT INTO batch (produk_id, no_batch, kedaluwarsa, jumlah, harga_beli, sumber) VALUES (?, ?, ?, ?, ?, 'pembelian')");
  const insBaris = db.prepare('INSERT INTO pembelian_baris (pembelian_id, produk_id, batch_id, jumlah, harga, no_batch, kedaluwarsa) VALUES (?, ?, ?, ?, ?, ?, ?)');
  const updHarga = db.prepare('UPDATE produk SET harga_beli = ? WHERE id = ?');
  db.prepare('INSERT INTO pembelian_biaya (pembelian_id, mode_ppn, ppn, diskon, ongkir, target_margin) VALUES (?, ?, ?, ?, ?, ?)').run(bid, mode, ppn, diskon, ongkir, marginTeks ? target : null);
  const rincianBiaya = db.prepare('INSERT INTO pembelian_baris_biaya VALUES (?, ?, ?, ?, ?)');
  for (const [i, x] of item.entries()) {
    const biaya = neto[i] + kirim[i] + (mode === 'terpisah' ? porsiPpn[i] : 0);
    const dasar = Math.floor(biaya / x.jumlah);
    const sisa = biaya % x.jumlah;
    // Dua lapisan biaya bila pembulatan diperlukan, dengan nomor batch dan ED yang sama.
    let barisUtama;
    for (const [jumlah, harga] of [[x.jumlah - sisa, dasar], [sisa, dasar + 1]]) {
      if (!jumlah) continue;
      const b = insBatch.run(x.produk_id, x.no_batch, x.kedaluwarsa, jumlah, harga);
      const baris = insBaris.run(bid, x.produk_id, Number(b.lastInsertRowid), jumlah, harga, x.no_batch, x.kedaluwarsa);
      barisUtama ??= Number(baris.lastInsertRowid);
    }
    rincianBiaya.run(barisUtama, potongan[i], porsiPpn[i], kirim[i], biaya);
    const pokok = Math.ceil(biaya / x.jumlah);
    updHarga.run(pokok, x.produk_id);
    // produk dengan "Hitung Harga Jual Otomatis" langsung mengikuti harga pokok terbaru
    const pr = db.prepare('SELECT margin, harga_otomatis FROM produk WHERE id = ?').get(x.produk_id);
    if (pr.harga_otomatis) db.prepare('UPDATE produk SET harga_jual = ? WHERE id = ?').run(harga.hargaJual(pokok, pr.margin), x.produk_id);
  }
}

function pemasokDari(k) {
  let pemasokId = Number(k.pemasok_id) || 0;
  if (!pemasokId) {
    const nama = String(k.pemasok_baru || '').trim().slice(0, 80);
    if (!nama) throw new Error('Pilih supplier atau isi nama supplier baru.');
    const ada = db.prepare('SELECT id FROM pemasok WHERE nama = ?').get(nama);
    pemasokId = ada ? ada.id : Number(db.prepare('INSERT INTO pemasok (nama) VALUES (?)').run(nama).lastInsertRowid);
  } else if (!db.prepare('SELECT 1 FROM pemasok WHERE id = ?').get(pemasokId)) throw new Error('Supplier tidak ditemukan.');
  return { pemasokId, pemasok: db.prepare('SELECT nama FROM pemasok WHERE id = ?').get(pemasokId).nama };
}

function simpan(req, res, sesi) {
  const k = req.form.kolom;
  try {
    const f = uraiPembelian(k);
    const { noFaktur, tanggal, cara, jatuhTempo, total } = f;
    const id = transaksi(() => {
      const { pemasokId, pemasok } = pemasokDari(k);

      const r = db.prepare(`INSERT INTO pembelian (pemasok_id, no_faktur, tanggal, total, cara_bayar, jatuh_tempo, terbayar, catatan, dibuat_oleh)
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(pemasokId, noFaktur, tanggal, total, cara, jatuhTempo, cara === 'utang' ? 0 : total, String(k.catatan || '').slice(0, 200) || null, sesi.pengguna.id);
      const bid = Number(r.lastInsertRowid);
      tulisBarang(bid, f);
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

// Barang faktur hanya bisa diganti bila stoknya belum keluar (belum terjual, diretur, diopname, atau dimusnahkan).
function hambatanEdit(id) {
  if (db.prepare('SELECT 1 FROM retur_pemasok WHERE pembelian_id = ?').get(id)) return 'Faktur ini sudah punya retur ke Supplier. Perubahan barang tidak bisa dilakukan.';
  const terpakai = db.prepare(`SELECT p.nama FROM pembelian_baris pb JOIN batch bt ON bt.id = pb.batch_id JOIN produk p ON p.id = pb.produk_id
    WHERE pb.pembelian_id = ? AND bt.jumlah <> pb.jumlah LIMIT 1`).get(id);
  if (terpakai) return `Stok ${terpakai.nama} dari faktur ini sudah terpakai (terjual, diopname, atau dimusnahkan). Gunakan Retur ke Supplier atau Stok Opname untuk koreksi barang.`;
  return null;
}

// Isian formulir dari pembelian tersimpan. Harga satuan faktur direkonstruksi dari biaya yang dialokasikan.
function isianPembelian(id) {
  const b = db.prepare('SELECT * FROM pembelian WHERE id = ?').get(id);
  const biaya = db.prepare('SELECT * FROM pembelian_biaya WHERE pembelian_id = ?').get(id);
  const rows = db.prepare(`SELECT pb.*, bb.diskon bdiskon, bb.ppn bppn, bb.ongkir bongkir, bb.biaya FROM pembelian_baris pb
    LEFT JOIN pembelian_baris_biaya bb ON bb.baris_id = pb.id WHERE pb.pembelian_id = ? ORDER BY pb.id`).all(id);
  const item = [];
  for (const x of rows) {
    const lanjutan = item.length && x.biaya === null && biaya && item.at(-1).produk_id === x.produk_id;
    if (lanjutan) { item.at(-1).jumlah += x.jumlah; continue; }
    item.push({ produk_id: x.produk_id, jumlah: x.jumlah, harga: x.harga, no_batch: x.no_batch, kedaluwarsa: x.kedaluwarsa, r: x });
  }
  for (const it of item) {
    const x = it.r;
    if (x.biaya !== null && biaya) {
      const neto = x.biaya - x.bongkir - (biaya.mode_ppn === 'terpisah' ? x.bppn : 0);
      it.harga = Math.round((neto + x.bdiskon) / it.jumlah);
    }
  }
  return {
    pemasok_id: String(b.pemasok_id), no_faktur: b.no_faktur, tanggal: b.tanggal, cara_bayar: b.cara_bayar, jatuh_tempo: b.jatuh_tempo || '',
    catatan: b.catatan || '', mode_ppn: biaya?.mode_ppn, ppn: biaya?.ppn ? String(biaya.ppn) : '', diskon_faktur: biaya?.diskon ? String(biaya.diskon) : '',
    ongkir: biaya?.ongkir ? String(biaya.ongkir) : '', margin: biaya?.target_margin != null ? String(biaya.target_margin / 100) : '',
    produk_id: item.map(i => String(i.produk_id)), jumlah: item.map(i => String(i.jumlah)), harga: item.map(i => String(i.harga)),
    no_batch: item.map(i => i.no_batch || ''), kedaluwarsa: item.map(i => i.kedaluwarsa || ''), ppn_baris: item.map(() => ''),
  };
}

function formulirEdit(req, res, sesi, id) {
  if (!db.prepare('SELECT 1 FROM pembelian WHERE id = ?').get(id)) return res.alih('/admin/pembelian');
  const h = hambatanEdit(id);
  if (h) return res.alih(`/admin/pembelian/${id}?galat=${encodeURIComponent(h)}`);
  formulir(res, sesi, isianPembelian(id), '', id);
}

function simpanEdit(req, res, sesi, id) {
  const k = req.form.kolom;
  try {
    const alasan = koreksi.bacaAlasan(k);
    const lamaB = db.prepare('SELECT * FROM pembelian WHERE id = ?').get(id);
    if (!lamaB) return res.alih('/admin/pembelian');
    const f = uraiPembelian({ ...k, no_faktur: String(k.no_faktur || '').trim() || lamaB.no_faktur });
    const { noFaktur, tanggal, cara, jatuhTempo, total } = f;
    transaksi(() => {
      const h = hambatanEdit(id);
      if (h) throw new Error(h);
      const dibayar = db.prepare('SELECT COALESCE(SUM(jumlah), 0) n FROM pembayaran_utang WHERE pembelian_id = ?').get(id).n;
      if (dibayar && cara !== 'utang') throw new Error('Faktur ini sudah punya pembayaran utang. Cara bayar harus tetap Utang (Tempo).');
      if (dibayar > total) throw new Error(`Total baru ${rupiah(total)} lebih kecil dari pembayaran yang sudah tercatat ${rupiah(dibayar)}.`);
      const { pemasokId, pemasok } = pemasokDari(k);
      const sebelum = isianPembelian(id);
      const lama = koreksi.balikSumber({ sumber: 'pembelian', sumberId: id, oleh: sesi.pengguna.id, alasan });
      const baris = db.prepare('SELECT id, batch_id FROM pembelian_baris WHERE pembelian_id = ?').all(id);
      // Stok faktur lama dikeluarkan; batch tetap ada sebagai jejak, isinya dinolkan.
      for (const x of baris) {
        if (x.batch_id) db.prepare('UPDATE batch SET jumlah = 0 WHERE id = ?').run(x.batch_id);
        db.prepare('DELETE FROM pembelian_baris_biaya WHERE baris_id = ?').run(x.id);
      }
      db.prepare('DELETE FROM pembelian_baris WHERE pembelian_id = ?').run(id);
      db.prepare('DELETE FROM pembelian_biaya WHERE pembelian_id = ?').run(id);
      db.prepare(`UPDATE pembelian SET pemasok_id = ?, no_faktur = ?, tanggal = ?, total = ?, cara_bayar = ?, jatuh_tempo = ?, terbayar = ?, catatan = ? WHERE id = ?`)
        .run(pemasokId, noFaktur, tanggal, total, cara, jatuhTempo, cara === 'utang' ? dibayar : total, String(k.catatan || '').slice(0, 200) || null, id);
      tulisBarang(id, f);
      const baru = total > 0 ? catatJurnal({ tanggal, keterangan: `Pembelian ${pemasok} faktur ${noFaktur}`, sumber: 'pembelian', sumberId: id, oleh: sesi.pengguna.id,
        baris: [{ akun: '1-104', debit: total }, { akun: AKUN_BAYAR[cara], kredit: total }] }) : null;
      koreksi.tautkanPengganti(lama, baru);
      log(sesi.pengguna.id, 'pembelian.edit', { id, alasan, sebelum: { total: lamaB.total, tanggal: lamaB.tanggal, cara: lamaB.cara_bayar, barang: sebelum.produk_id.length }, sesudah: { total, tanggal, cara } });
    });
    res.alih(`/admin/pembelian/${id}?pesan=${encodeURIComponent('Perubahan tersimpan. Stok, harga pokok, dan jurnal sudah disesuaikan.')}`);
  } catch (e) {
    formulir(res, sesi, k, /UNIQUE/.test(e.message) ? 'No. faktur ini sudah pernah dicatat untuk pemasok yang sama.' : e.message, id);
  }
}

function rincian(req, res, sesi, id) {
  const b = db.prepare('SELECT b.*, s.nama pemasok FROM pembelian b JOIN pemasok s ON s.id = b.pemasok_id WHERE b.id = ?').get(id);
  if (!b) return res.alih('/admin/pembelian');
  const item = db.prepare('SELECT pb.*, p.nama, p.satuan, bb.diskon, bb.ppn, bb.ongkir, bb.biaya, (SELECT MAX(q.harga) FROM pembelian_baris q WHERE q.pembelian_id = pb.pembelian_id AND q.produk_id = pb.produk_id) biaya_satuan_max FROM pembelian_baris pb JOIN produk p ON p.id = pb.produk_id LEFT JOIN pembelian_baris_biaya bb ON bb.baris_id = pb.id WHERE pb.pembelian_id = ? ORDER BY pb.id').all(id);
  const bayar = db.prepare('SELECT * FROM pembayaran_utang WHERE pembelian_id = ? ORDER BY tanggal').all(id);
  const biaya = db.prepare('SELECT * FROM pembelian_biaya WHERE pembelian_id = ?').get(id);
  const targetMargin = biaya?.target_margin ?? null;
  const sisa = b.total - b.terbayar;
  const [k, t] = statusBayar(b);
  const pesan = req.query.get('pesan'), galat = req.query.get('galat');
  const isi = `
    <div class="adm-judul"><h1>${esc(b.pemasok)} <span>${esc(b.no_faktur)}</span></h1><div class="baris-aksi">${!hambatanEdit(b.id) ? `<a class="tombol tombol--primer" href="/admin/pembelian/${b.id}/edit">Edit Pembelian</a>` : !hambatanHarga(b.id) ? `<a class="tombol tombol--primer" href="/admin/pembelian/${b.id}/koreksi-harga">Koreksi Harga</a>` : ''}<a class="tombol tombol--sekunder" href="/admin/pembelian/${b.id}/retur">Retur ke Supplier</a><a class="tombol tombol--sekunder tombol--kembali" href="/admin/pembelian">Kembali</a></div></div>
    ${(() => { const rr = db.prepare('SELECT id, nomor, tanggal, total FROM retur_pemasok WHERE pembelian_id = ? ORDER BY id').all(b.id); return rr.length ? `<p class="pemberitahuan">Retur: ${rr.map(x => `<a href="/admin/retur/${x.id}/cetak">${esc(x.nomor)}</a> (${tgl(x.tanggal)}, ${rupiah(x.total)})`).join(', ')}</p>` : ''; })()}
    ${pesan ? `<p class="pemberitahuan" role="status">${esc(pesan)}</p>` : ''}${galat ? `<p class="pemberitahuan pemberitahuan--galat" role="alert">${esc(galat)}</p>` : ''}
    <div class="stat3">
      <section class="adm-panel adm-stat"><span>Total Faktur</span><b>${rupiah(b.total)}</b><small>${tgl(b.tanggal)} · ${LABEL_BAYAR[b.cara_bayar]}</small></section>
      <section class="adm-panel adm-stat"><span>Sudah Dibayar</span><b>${rupiah(b.terbayar)}</b></section>
      <section class="adm-panel adm-stat"><span>Sisa Utang</span><b>${rupiah(sisa)}</b><small class="${k === 'lunas' ? '' : 'turun'}">${esc(t)}</small></section>
    </div>
    <section class="adm-panel">
      <h2 class="sub-judul">Barang Diterima</h2>
      ${biaya ? `<p>PPN: <b>${rupiah(biaya.ppn)}</b> (${biaya.mode_ppn === 'terpisah' ? 'ditambahkan' : 'termasuk harga'}) · Diskon: <b>${rupiah(biaya.diskon)}</b> · Ongkir: <b>${rupiah(biaya.ongkir)}</b></p>` : ''}
      ${targetMargin !== null ? `<p>Saran harga untuk margin ${targetMargin / 100}%. Buka produk untuk menyetujui harga jual secara manual.</p>` : ''}
      <ul class="daftar-batch">${item.map(x => `<li><b>${esc(x.nama)}</b><span>${x.jumlah} ${esc(x.satuan)} × ${rupiah(x.harga)}</span><span>Batch ${esc(x.no_batch || '-')} · ED ${tgl(x.kedaluwarsa)}</span><strong>${rupiah(x.jumlah * x.harga)}</strong>${x.biaya === null ? '' : `<small>Alokasi faktur: diskon ${rupiah(x.diskon)}, PPN ${rupiah(x.ppn)}, ongkir ${rupiah(x.ongkir)}. Biaya baris faktur ${rupiah(x.biaya)}.</small>`}${targetMargin !== null && x.biaya !== null ? `<a href="/admin/produk/${x.produk_id}">Saran Jual ${rupiah(Math.ceil(x.biaya_satuan_max * 10000 / (10000 - targetMargin)))}</a>` : ''}</li>`).join('')}</ul>
      ${b.catatan ? `<p class="petunjuk">Catatan: ${esc(b.catatan)}</p>` : ''}
    </section>
    ${riwayatPerubahan(koreksi.riwayat('pembelian.edit', b.id))}
    ${bayar.length ? `<section class="adm-panel"><h2 class="sub-judul">Riwayat Pembayaran</h2><ul class="daftar-batch">${bayar.map(p => `<li><span>${tgl(p.tanggal)}</span><span>${LABEL_BAYAR[p.cara]}</span><strong>${rupiah(p.jumlah)}</strong></li>`).join('')}</ul></section>` : ''}
    ${sisa > 0 ? `
    <form class="adm-panel formulir" method="post" action="/admin/pembelian/${b.id}/bayar" data-konfirmasi="Catat pembayaran utang ke ${esc(b.pemasok)} sebesar {jumlah}?">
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
    const jumlah = bilangan(k.jumlah, 'Jumlah pembayaran'), tanggal = tanggalSah(k.tanggal), cara = k.cara === 'transfer' ? 'transfer' : 'tunai';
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
    <div class="adm-judul"><h1>Saran Pesanan Ulang</h1><a class="tombol tombol--sekunder tombol--kembali" href="/admin/pembelian">Kembali</a></div>
    <p class="petunjuk">Produk di bawah stok minimum atau diperkirakan habis dalam 7 hari. Jumlah saran mengisi stok untuk ±14 hari penjualan (minimal 2× stok minimum).</p>
    ${saranList.length ? `
    <div class="stat3"><section class="adm-panel adm-stat"><span>Produk Perlu Dipesan</span><b>${saranList.length}</b></section><section class="adm-panel adm-stat"><span>Perkiraan Biaya</span><b>${rupiah(total)}</b></section></div>
    ${Object.entries(grup).map(([s, l]) => `
    <section class="adm-panel"><h2 class="sub-judul">${esc(s)}</h2>
      <ul class="daftar-batch">${l.map(p => `<li><b>${esc(p.nama)}</b><span>Stok ${p.stok} ${esc(p.satuan)} (min. ${p.stok_minimum})</span><span>${p.hariHabis !== null ? `Habis ±${p.hariHabis} hari` : 'Belum ada data penjualan'}</span><strong>Pesan ${p.pesan} ${esc(p.satuan)}</strong></li>`).join('')}</ul>
    </section>`).join('')}
    <div class="baris-aksi"><a class="tombol tombol--primer" href="/admin/pembelian/sp/baru?dari=saran">Buat SP dari Saran</a><a class="tombol tombol--sekunder" href="/admin/pembelian/baru">Catat Pembelian</a></div>`
    : `<section class="adm-panel"><div class="kosong"><img src="/aset/img/logo-96.png" alt=""><h3>Stok Aman</h3><p>Belum ada produk yang perlu dipesan ulang.</p></div></section>`}`;
  res.html(halaman({ judul: 'Saran Pesanan Ulang', kini: '/admin/pembelian', sesi, isi }));
}

// ---------- Koreksi harga faktur yang stoknya sudah terpakai ----------
function hambatanHarga(id) {
  if (db.prepare('SELECT 1 FROM retur_pemasok WHERE pembelian_id = ?').get(id)) return 'Faktur ini sudah punya retur ke Supplier.';
  return null;
}

// Barang faktur per produk dengan harga satuan faktur (sebelum alokasi diskon, ongkir, dan PPN).
function itemHarga(id) {
  const isian = isianPembelian(id);
  const hargaFaktur = new Map(isian.produk_id.map((pid, i) => [Number(pid), Number(isian.harga[i])]));
  return db.prepare(`SELECT pb.produk_id, p.nama, p.satuan, SUM(pb.jumlah) jumlah, COALESCE(SUM(bb.ppn), 0) ppn FROM pembelian_baris pb
    JOIN produk p ON p.id = pb.produk_id LEFT JOIN pembelian_baris_biaya bb ON bb.baris_id = pb.id
    WHERE pb.pembelian_id = ? GROUP BY pb.produk_id ORDER BY MIN(pb.id)`).all(id).map(x => ({ ...x, harga: hargaFaktur.get(x.produk_id) ?? 0 }));
}

function formHarga(req, res, sesi, id, k = null, galat = '') {
  const b = db.prepare('SELECT b.*, s.nama pemasok FROM pembelian b JOIN pemasok s ON s.id = b.pemasok_id WHERE b.id = ?').get(id);
  if (!b) return res.alih('/admin/pembelian');
  const h = hambatanHarga(id);
  if (h) return res.alih(`/admin/pembelian/${id}?galat=${encodeURIComponent(h)}`);
  const item = itemHarga(id);
  const biaya = db.prepare('SELECT * FROM pembelian_biaya WHERE pembelian_id = ?').get(id);
  const isi = `
    <div class="adm-judul"><h1>Koreksi Harga <span>${esc(b.no_faktur)}</span></h1><a class="tombol tombol--sekunder tombol--kembali" href="/admin/pembelian/${id}">Kembali</a></div>
    ${galat ? `<p class="pemberitahuan pemberitahuan--galat" role="alert">${esc(galat)}</p>` : ''}
    <p class="pemberitahuan">Sebagian stok faktur ini sudah terpakai, jadi jumlah barang tidak bisa diubah. Harga satuan bisa dikoreksi: stok yang masih ada dinilai ulang, HPP barang yang sudah terjual disesuaikan lewat jurnal, dan ${b.cara_bayar === 'utang' ? 'utang Supplier' : 'kas atau bank'} ikut menyesuaikan.</p>
    ${biaya && (biaya.diskon || biaya.ongkir || biaya.ppn) ? `<p class="petunjuk">Diskon ${rupiah(biaya.diskon)}, ongkir ${rupiah(biaya.ongkir)}, dan PPN ${rupiah(biaya.ppn)} (${biaya.mode_ppn === 'terpisah' ? 'ditagih terpisah' : 'termasuk harga'}) tetap, lalu dibagi ulang ke tiap barang sesuai harga baru.</p>` : ''}
    <form class="adm-panel formulir" method="post" action="/admin/pembelian/${id}/koreksi-harga" data-konfirmasi="Simpan koreksi harga faktur ${esc(b.no_faktur)}? Nilai stok, HPP, dan jurnal disesuaikan.">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      ${item.map((x, i) => `<input type="hidden" name="produk_id[]" value="${x.produk_id}">
        <label class="medan"><span>${esc(x.nama)} · ${x.jumlah} ${esc(x.satuan)} · Harga Satuan di Faktur (Rp)</span><input name="harga[]" inputmode="numeric" required value="${esc(k ? [].concat(k.harga || [])[i] ?? '' : x.harga)}"></label>`).join('')}
      <label class="medan"><span>Alasan Perubahan</span><input name="alasan" required maxlength="200" value="${esc(k?.alasan || '')}"></label>
      <div class="formulir__aksi"><button class="tombol tombol--primer">Simpan Koreksi Harga</button></div>
    </form>`;
  res.html(halaman({ judul: 'Koreksi Harga Pembelian', kini: '/admin/pembelian', sesi, isi }), galat ? 422 : 200);
}

function simpanHarga(req, res, sesi, id) {
  const k = req.form.kolom;
  try {
    const alasan = koreksi.bacaAlasan(k);
    const ids = [].concat(k.produk_id || []).map(Number), hrg = [].concat(k.harga || []);
    transaksi(() => {
      const b = db.prepare('SELECT b.*, s.nama pemasok FROM pembelian b JOIN pemasok s ON s.id = b.pemasok_id WHERE b.id = ?').get(id);
      if (!b) throw new Error('Pembelian tidak ditemukan.');
      const h = hambatanHarga(id);
      if (h) throw new Error(h);
      const hargaBaru = new Map(ids.map((pid, i) => [pid, bilangan(hrg[i], 'Harga satuan')]));
      const item = itemHarga(id);
      if (item.some(x => !hargaBaru.has(x.produk_id))) throw new Error('Isi harga untuk semua barang.');
      // Biaya faktur dibagi ulang dengan aturan yang sama seperti saat Catat Pembelian.
      const bh = db.prepare('SELECT * FROM pembelian_biaya WHERE pembelian_id = ?').get(id) || { mode_ppn: 'termasuk', diskon: 0, ongkir: 0, ppn: 0 };
      const terpisah = bh.mode_ppn === 'terpisah';
      const bobot = item.map(x => x.jumlah * hargaBaru.get(x.produk_id));
      const bruto = bobot.reduce((a, n) => a + n, 0);
      if (bh.diskon > bruto) throw new Error('Diskon faktur melebihi nilai barang setelah koreksi.');
      const potongan = alokasi(bh.diskon, bobot);
      const neto = bobot.map((n, i) => n - potongan[i]);
      if (!terpisah && item.some((x, i) => x.ppn > neto[i])) throw new Error('PPN yang sudah termasuk harga melebihi nilai barang setelah koreksi.');
      const kirim = alokasi(bh.ongkir, neto);
      const biayaItem = new Map(item.map((x, i) => [x.produk_id, { biaya: neto[i] + kirim[i] + (terpisah ? x.ppn : 0), diskon: potongan[i], ongkir: kirim[i], ppn: x.ppn, jumlah: x.jumlah }]));
      const total = bruto - bh.diskon + bh.ongkir + (terpisah ? bh.ppn : 0);
      const selisih = total - b.total;
      if (!selisih && item.every(x => x.harga === hargaBaru.get(x.produk_id))) throw new Error('Tidak ada harga yang berubah.');
      if (b.cara_bayar === 'utang' && total < b.terbayar) throw new Error(`Total baru tidak boleh lebih kecil dari pembayaran yang sudah tercatat (${rupiah(b.terbayar)}).`);

      let persediaan = 0, hpp = 0, lain = 0;
      for (const row of db.prepare('SELECT pb.*, bt.jumlah sisa FROM pembelian_baris pb JOIN batch bt ON bt.id = pb.batch_id WHERE pb.pembelian_id = ? ORDER BY pb.id').all(id)) {
        const bi = biayaItem.get(row.produk_id);
        const c = Math.round(bi.biaya / bi.jumlah), d = c - row.harga;
        if (!d) continue;
        const terjual = db.prepare(`SELECT COALESCE(SUM(x.jumlah), 0) n FROM penjualan_baris x JOIN penjualan p ON p.id = x.penjualan_id
          WHERE x.batch_id = ? AND p.batal = 0`).get(row.batch_id).n;
        persediaan += row.sisa * d;
        hpp += terjual * d;
        lain += (row.jumlah - row.sisa - terjual) * d; // opname, pemusnahan, atau selisih lain; bertanda agar jurnal seimbang
        db.prepare('UPDATE batch SET harga_beli = ? WHERE id = ?').run(c, row.batch_id);
        db.prepare('UPDATE pembelian_baris SET harga = ? WHERE id = ?').run(c, row.id);
        db.prepare('UPDATE penjualan_baris SET hpp_satuan = ? WHERE batch_id = ? AND penjualan_id IN (SELECT id FROM penjualan WHERE batal = 0)').run(c, row.batch_id);
        db.prepare('UPDATE produk SET harga_beli = ? WHERE id = ?').run(c, row.produk_id);
      }
      // Rincian alokasi pada baris utama tiap barang.
      for (const [pid, bi] of biayaItem) {
        const utama = db.prepare(`SELECT pb.id FROM pembelian_baris pb JOIN pembelian_baris_biaya bb ON bb.baris_id = pb.id
          WHERE pb.pembelian_id = ? AND pb.produk_id = ? ORDER BY pb.id LIMIT 1`).get(id, pid);
        if (utama) db.prepare('UPDATE pembelian_baris_biaya SET diskon = ?, ppn = ?, ongkir = ?, biaya = ? WHERE baris_id = ?').run(bi.diskon, bi.ppn, bi.ongkir, bi.biaya, utama.id);
      }
      db.prepare(`UPDATE penjualan SET hpp = (SELECT COALESCE(SUM(jumlah * hpp_satuan), 0) FROM penjualan_baris WHERE penjualan_id = penjualan.id)
        WHERE batal = 0 AND id IN (SELECT penjualan_id FROM penjualan_baris WHERE batch_id IN (SELECT batch_id FROM pembelian_baris WHERE pembelian_id = ?))`).run(id);
      db.prepare('UPDATE pembelian SET total = ?, terbayar = ? WHERE id = ?').run(total, b.cara_bayar === 'utang' ? b.terbayar : total, id);
      // Pembulatan harga pokok per satuan (selisih beberapa rupiah) masuk HPP agar jurnal tetap seimbang.
      const bulat = selisih - persediaan - hpp - lain;
      hpp += bulat;
      const sisi = (akun, n) => (n > 0 ? { akun, debit: n } : { akun, kredit: -n });
      const AKUN = { tunai: '1-101', transfer: '1-102', utang: '2-101' };
      const baris = [sisi('1-104', persediaan), sisi('5-101', hpp), sisi('5-206', lain), sisi(AKUN[b.cara_bayar], -selisih)].filter(x => x.debit || x.kredit);
      if (baris.length >= 2) catatJurnal({ tanggal: hariIni(), keterangan: `Koreksi harga pembelian ${b.pemasok} faktur ${b.no_faktur} · ${alasan}`, sumber: 'koreksi_harga_beli', oleh: sesi.pengguna.id, baris });
      log(sesi.pengguna.id, 'pembelian.edit', { id, alasan, sebelum: { total: b.total }, sesudah: { total }, koreksiHarga: true });
    });
    res.alih(`/admin/pembelian/${id}?pesan=${encodeURIComponent('Harga dikoreksi. Nilai stok, HPP, dan jurnal sudah disesuaikan.')}`);
  } catch (e) { formHarga(req, res, sesi, id, k, e.message); }
}

function riwayatPerubahan(data) {
  if (!data.length) return '';
  return `<section class="adm-panel"><h2 class="sub-judul">Riwayat Perubahan</h2><ul class="daftar-batch">${data.map(r =>
    `<li><span>${esc(tgl(r.waktu))} · ${esc(r.nama || 'Admin')}</span><span>${esc(r.rincian.alasan || '')}</span>${r.rincian.sebelum ? `<strong>${rupiah(r.rincian.sebelum.total)} menjadi ${rupiah(r.rincian.sesudah.total)}</strong>` : ''}</li>`).join('')}</ul></section>`;
}

module.exports = { daftar, formulir, simpan, rincian, bayar, saran, formulirEdit, simpanEdit, riwayatPerubahan, formHarga, simpanHarga };
