'use strict';

const { randomBytes } = require('node:crypto');
const { db, transaksi, log, catatJurnal, DURASI_BAYAR_PESANAN, kedaluwarsakanPesanan, jumlahTindakanPesanan } = require('../db');
const { kerangka } = require('../views/dasbor-member');
const { samaAman } = require('../http');
const { halaman } = require('../views/tata-letak');
const { esc, rupiah } = require('../views/util');
const { hariIni, simpanFoto, hapusFoto, kirimFoto } = require('./produk');
const member = require('./member');
const { profil } = require('./pengaturan');

const label = {
  baru: 'Menunggu Konfirmasi Apotek', bayar: 'Menunggu Pembayaran', periksa: 'Menunggu Verifikasi',
  siap: 'Siap Diambil', selesai: 'Sudah Diambil', batal: 'Dibatalkan',
};

const bolehPesan = p => p.aktif && p.tampil && p.harga_jual > 0 && p.golongan === 'non_obat';
const produk = id => db.prepare('SELECT * FROM produk WHERE id = ?').get(id);
const stok = id => db.prepare(`SELECT COALESCE(SUM(jumlah),0) n FROM batch
  WHERE produk_id = ? AND jumlah > 0 AND (kedaluwarsa IS NULL OR kedaluwarsa >= ?)`).get(id, hariIni()).n;
function dipesan(id, kecuali = 0) {
  return db.prepare(`SELECT COALESCE(SUM(jumlah), 0) n FROM pesanan_ambil
    WHERE produk_id = ? AND id != ? AND (status = 'periksa' OR (status = 'bayar' AND batas_bayar > ?))`).get(id, kecuali, Date.now()).n;
}

const arah = (res, jalur, pesan) => res.alih(jalur + (pesan ? '?pesan=' + encodeURIComponent(pesan) : ''));

function tautanWhatsApp(nomor, pesan, teks, kelas) {
  const tujuan = String(nomor || '').replace(/[\s()+-]/g, '').replace(/^0/, '62');
  if (!/^628[0-9]{8,11}$/.test(tujuan)) return '';
  return `<a class="${kelas}" href="https://wa.me/${tujuan}?text=${encodeURIComponent(pesan)}" target="_blank" rel="noopener noreferrer">${teks}</a>`;
}

const formatBatas = new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta',
});
const batasWib = batas => formatBatas.format(batas) + ' WIB';

function drafAdmin(o, apotek) {
  const acuan = `pesanan AMB-${o.id}`;
  let isi;
  if (o.dana_kembali) {
    isi = `Dana untuk ${acuan} sebesar ${rupiah(o.dana_kembali)} sudah dikembalikan. Bukti tersedia di menu Pesanan dan Pembayaran.`;
  } else if (o.status === 'bayar' && o.alasan) {
    isi = `Bukti transfer untuk ${acuan} belum dapat kami terima. Alasan: ${o.alasan} Silakan periksa kembali dan unggah bukti pengganti dari menu Pesanan dan Pembayaran sebelum ${batasWib(o.batas_bayar)}.`;
  } else if (o.status === 'bayar') {
    isi = `Stok untuk ${acuan} sudah dikonfirmasi. Total yang perlu dibayar adalah ${rupiah(o.harga * o.jumlah)}. Silakan buka menu Pesanan dan Pembayaran untuk melihat instruksi transfer dan mengunggah bukti sebelum ${batasWib(o.batas_bayar)}.`;
  } else if (o.status === 'siap') {
    isi = `Pembayaran untuk ${acuan} sudah diverifikasi. Pesanan Anda siap diambil di apotek. Mohon tunjukkan nomor AMB-${o.id} saat pengambilan.`;
  } else if (o.status === 'batal') {
    isi = `${acuan.charAt(0).toUpperCase() + acuan.slice(1)} telah dibatalkan. Silakan buka menu Pesanan dan Pembayaran untuk melihat keterangannya.`;
  } else return '';
  return tautanWhatsApp(o.whatsapp, `Halo, Bapak/Ibu. ${isi} Terima kasih.\n\nTim ${apotek}`, 'Buka Draf WhatsApp', 'tombol tombol--sekunder');
}

function akses(req, res, post = false) {
  const s = member.sesi(req);
  if (!s) res.alih('/member/masuk');
  else if (s.reset_sampai !== null) res.alih('/member/kata-sandi');
  else if (post && !samaAman(s.csrf, req.form.kolom._csrf)) res.html('Muat ulang formulir dan coba lagi.', 403);
  else return s;
  return null;
}

const daftarSql = `SELECT o.*, p.nama, p.harga_jual, m.whatsapp, r.nominal AS dana_kembali, r.tanggal AS tanggal_kembali FROM pesanan_ambil o
  JOIN produk p ON p.id = o.produk_id JOIN member m ON m.id = o.member_id LEFT JOIN pengembalian_pesanan r ON r.pesanan_id = o.id`;

function daftar(id) {
  return db.prepare(daftarSql + ' WHERE o.member_id = ? ORDER BY o.id DESC').all(id);
}

function antrean(query) {
  const status = query.get('status');
  const filter = status === 'semua' || Object.hasOwn(label, status) ? status : 'tindakan';
  const cari = (query.get('cari') || '').trim().slice(0, 80);
  const kondisi = [];
  const nilai = [];
  if (filter === 'tindakan') kondisi.push("o.status IN ('baru','periksa')");
  else if (filter !== 'semua') {
    kondisi.push('o.status = ?');
    nilai.push(filter);
  }
  if (cari) {
    const nomor = cari.replace(/[\s()+-]/g, '').replace(/^0/, '62');
    kondisi.push("(instr('AMB-' || o.id, upper(?)) > 0 OR instr(lower(p.nama), lower(?)) > 0 OR (? != '' AND instr(m.whatsapp, ?) > 0))");
    nilai.push(cari, cari, nomor, nomor);
  }
  const dari = daftarSql.slice(daftarSql.indexOf(' FROM pesanan_ambil'));
  const where = kondisi.length ? ' WHERE ' + kondisi.join(' AND ') : '';
  const total = db.prepare('SELECT COUNT(*) n' + dari + where).get(...nilai).n;
  const batas = 20;
  const akhir = Math.max(1, Math.ceil(total / batas));
  const diminta = Number(query.get('halaman'));
  const halaman = Number.isSafeInteger(diminta) ? Math.max(1, Math.min(akhir, diminta)) : 1;
  const data = db.prepare(daftarSql + where +
    " ORDER BY CASE WHEN o.status IN ('baru','periksa') THEN 0 WHEN o.status IN ('bayar','siap') THEN 1 ELSE 2 END, o.id DESC LIMIT ? OFFSET ?")
    .all(...nilai, batas, (halaman - 1) * batas);
  const tautan = n => '/admin/pesanan?' + new URLSearchParams({ status: filter, cari, halaman: n });
  return { data, total, filter, cari, halaman, akhir, tautan };
}

function kartu(o, isi) {
  return `<article class="m-transaksi adm-panel"><div>
<h3>AMB-${o.id} · ${esc(o.nama)}</h3><p>Jumlah ${o.jumlah} · ${o.dana_kembali ? 'Dana Dikembalikan' : label[o.status]}</p>
${o.dana_kembali ? `<p>Dana kembali <strong>${rupiah(o.dana_kembali)}</strong> · ${esc(o.tanggal_kembali)}</p>` : ''}
${o.harga ? `<p><strong>${rupiah(o.harga * o.jumlah)}</strong></p>` : ''}
${o.status === 'bayar' ? `<p>Batas unggah bukti transfer <strong>${batasWib(o.batas_bayar)}</strong></p>` : ''}
${o.alasan ? `<p>${esc(o.alasan)}</p>` : ''}</div>${isi}</article>`;
}

function customer(req, res) {
  const s = akses(req, res);
  if (!s) return;
  const pesan = req.query.get('pesan');
  const katalog = db.prepare(`SELECT p.* FROM produk p WHERE p.aktif = 1 AND p.tampil = 1
    AND p.golongan = 'non_obat' AND p.harga_jual > 0 AND EXISTS (
      SELECT 1 FROM batch b WHERE b.produk_id = p.id AND b.jumlah > 0
      AND (b.kedaluwarsa IS NULL OR b.kedaluwarsa >= ?)) ORDER BY nama`).all(hariIni());
  kedaluwarsakanPesanan();
  const apotek = profil();
  const dipilih = Number(req.query.get('produk'));
  const csrf = `<input type="hidden" name="_csrf" value="${s.csrf}">`;
  const isi = `<section class="md-kartu md-halaman"><h1>Pesanan dan Pembayaran</h1>
${pesan ? `<p class="m-pembuka" role="status">${esc(pesan)}</p>` : ''}
<section aria-labelledby="panduan-pesanan"><h2 id="panduan-pesanan">Panduan Pesanan</h2>
<ol><li>Ajukan pesanan dan tunggu konfirmasi stok serta total.</li>
<li>Transfer sesuai instruksi di pesanan dan unggah buktinya. Jika ditolak, baca alasannya dan unggah bukti pengganti.</li>
<li>Datang ke apotek setelah pesanan siap. Tunjukkan nomor pesanan saat pengambilan.</li></ol>
${tautanWhatsApp(apotek.whatsapp, 'Halo, saya membutuhkan bantuan untuk memesan produk melalui situs apotek.', 'Hubungi Apotek', 's-tombol s-tombol--sekunder')}</section>
<section id="ajukan"><h2>Ajukan Pesanan untuk Diambil</h2><p>Apotek akan mengonfirmasi stok, total, dan instruksi transfer. Ambil pesanan setelah statusnya siap.</p>
${katalog.length ? `<form class="m-form" method="post" action="/member/pesanan">${csrf}
<input type="hidden" name="token" value="${randomBytes(24).toString('hex')}">
<label>Produk<select name="produk" required><option value="">Pilih Produk</option>${katalog.map(p => `<option value="${p.id}"${p.id === dipilih ? ' selected' : ''}>${esc(p.nama)} · ${rupiah(p.harga_jual)}</option>`).join('')}</select></label>
<label>Jumlah<input type="number" name="jumlah" min="1" max="99" value="1" required></label>
<button class="s-tombol s-tombol--primer">Ajukan Pesanan</button></form>` : '<p>Produk untuk pengambilan belum tersedia.</p>'}</section>
<section><h2>Pesanan Saya</h2>${daftar(s.member_id).map(o => kartu(o,
  (o.status === 'bayar' ? `<form class="m-form" method="post" action="/member/pesanan/bukti" enctype="multipart/form-data">${csrf}
<input type="hidden" name="id" value="${o.id}"><p>${esc(o.instruksi)}</p>${require('./pembayaran').infoBayar({ total: o.harga * o.jumlah, nomor: `AMB-${o.id}` })}
<label>Bukti Transfer<input type="file" name="bukti" accept="image/jpeg,image/png,image/webp" required></label>
<button class="s-tombol s-tombol--primer">Unggah Bukti</button></form>` :
  o.penjualan_id && o.status !== 'batal' ? `<a class="s-tombol s-tombol--sekunder" href="/member/nota?id=${o.penjualan_id}">Lihat dan Simpan Nota</a>` : '') +
  (o.dana_kembali ? `<a class="s-tombol s-tombol--sekunder" href="/member/pesanan/pengembalian?id=${o.id}">Lihat Bukti Pengembalian</a>` : '') +
  tautanWhatsApp(apotek.whatsapp, `Halo, saya membutuhkan bantuan terkait pesanan AMB-${o.id}. Mohon bantuannya. Terima kasih.`, 'Tanya Pesanan via WhatsApp', 's-tombol s-tombol--sekunder')
)).join('') || '<p>Belum ada pesanan.</p>'}</section></section>`;
  const nama = (db.prepare('SELECT nama FROM member WHERE id = ?').get(s.member_id) || {}).nama || '';
  res.html(kerangka({ judul: 'Pesanan dan Pembayaran', kini: '/member/pesanan', isi, data: s, nama, apotek, tindakan: jumlahTindakanPesanan(s.member_id) }));
}

function ajukan(req, res) {
  const s = akses(req, res, true);
  if (!s) return;
  const k = req.form.kolom;
  const jid = Number(k.jumlah);
  if (!/^[a-f0-9]{48}$/.test(k.token || '') || !Number.isInteger(jid) || jid < 1 || jid > 99) {
    return arah(res, '/member/pesanan', 'Pilih produk dan isi jumlah antara 1 dan 99.');
  }
  const pesan = transaksi(() => {
    if (db.prepare('SELECT 1 FROM pesanan_ambil WHERE token = ?').get(k.token)) return 'Pesanan sudah diajukan.';
    const p = produk(Number(k.produk));
    if (!p || !bolehPesan(p) || stok(p.id) - dipesan(p.id) < jid) return 'Produk atau jumlah yang diminta sedang tidak tersedia.';
    db.prepare('INSERT INTO pesanan_ambil (token, member_id, produk_id, jumlah, dibuat) VALUES (?, ?, ?, ?, ?)')
      .run(k.token, s.member_id, p.id, jid, Date.now());
    return 'Pesanan diajukan. Tunggu konfirmasi apotek sebelum transfer.';
  });
  arah(res, '/member/pesanan', pesan);
}

function unggah(req, res) {
  const s = akses(req, res, true);
  if (!s) return;
  kedaluwarsakanPesanan();
  const id = Number(req.form.kolom.id);
  const o = db.prepare("SELECT bukti FROM pesanan_ambil WHERE id = ? AND member_id = ? AND status = 'bayar'").get(id, s.member_id);
  if (!o) return arah(res, '/member/pesanan', 'Pesanan tidak dapat menerima bukti transfer. Periksa status pesanan.');
  let foto;
  try {
    foto = simpanFoto(req.form.berkas.bukti);
    if (!foto) throw new Error('Pilih gambar bukti transfer.');
    const hasil = db.prepare("UPDATE pesanan_ambil SET bukti = ?, status = 'periksa', alasan = NULL WHERE id = ? AND member_id = ? AND status = 'bayar' AND batas_bayar > ?").run(foto, id, s.member_id, Date.now());
    if (!hasil.changes) throw new Error('Status pesanan berubah. Muat ulang halaman.');
  } catch (e) {
    hapusFoto(foto);
    return arah(res, '/member/pesanan', e.message);
  }
  try { hapusFoto(o.bukti); } catch { console.warn('Bukti pesanan lama tidak dapat dibersihkan.'); }
  arah(res, '/member/pesanan', 'Bukti dikirim untuk diperiksa.');
}

function formPengembalian(o, sesi) {
  if (o.dana_kembali) return `<a class="tombol tombol--sekunder" href="/admin/pesanan/pengembalian?id=${o.id}">Lihat Bukti Pengembalian</a>`;
  if (!o.harga || !['bayar', 'periksa', 'siap', 'batal'].includes(o.status)) return '';
  return `<details><summary>Catat Pengembalian Dana</summary>
<form class="formulir" method="post" action="/admin/pesanan/pengembalian" enctype="multipart/form-data"
data-konfirmasi="Catat pengembalian dana yang sudah ditransfer dan batalkan pesanan ini?">
<input type="hidden" name="_csrf" value="${esc(sesi.csrf)}"><input type="hidden" name="id" value="${o.id}">
<p>Pastikan dana masuk dan pengembalian sejumlah ${rupiah(o.harga * o.jumlah)} sudah cocok dengan mutasi bank. Bukti akan terlihat oleh Customer.</p>
${!o.penjualan_id ? '<label class="medan">Tanggal Dana Masuk<input type="date" name="tanggal_masuk" required></label>' : ''}
<label class="medan">Alasan Pengembalian<textarea name="alasan" maxlength="160" required></textarea></label>
<label class="medan">Referensi Mutasi Pengembalian<input name="referensi" maxlength="80" required></label>
<label class="medan">Bukti Pengembalian<input type="file" name="bukti" accept="image/jpeg,image/png,image/webp" required></label>
<label><input type="checkbox" name="cocok" value="1" required> Mutasi penerimaan dan pengembalian sudah diperiksa.</label>
<button class="tombol tombol--primer">Catat Pengembalian Dana</button></form></details>`;
}

function admin(req, res, sesi) {
  kedaluwarsakanPesanan();
  const apotek = profil();
  const pesan = req.query.get('pesan');
  const hasil = antrean(req.query);
  const opsi = { tindakan: 'Perlu Tindakan', semua: 'Semua Pesanan', ...label };
  const isi = `<div class="adm-judul"><h1>Pesanan Customer</h1></div>
${pesan ? `<p class="pemberitahuan" role="status">${esc(pesan)}</p>` : ''}
<form class="adm-panel formulir" method="get" action="/admin/pesanan">
<label class="medan"><span>Cari Pesanan</span><input name="cari" type="search" maxlength="80" value="${esc(hasil.cari)}" placeholder="Nomor pesanan, produk, atau WhatsApp"></label>
<label class="medan"><span>Status</span><select name="status">${Object.entries(opsi).map(([k, nama]) => `<option value="${k}"${hasil.filter === k ? ' selected' : ''}>${esc(nama)}</option>`).join('')}</select></label>
<button class="tombol tombol--primer">Tampilkan Pesanan</button></form>
<p>${hasil.total} pesanan</p>
${hasil.data.map(o => kartu(o, `<div><p>WhatsApp ${esc(o.whatsapp)}</p>
${drafAdmin(o, apotek.nama)}
${formPengembalian(o, sesi)}
${o.bukti ? `<a class="tombol tombol--sekunder" href="/admin/pesanan/bukti?id=${o.id}">Lihat Bukti Transfer</a>` : ''}
${['baru','bayar','periksa','siap'].includes(o.status) ? `<form class="formulir" method="post" action="/admin/pesanan" data-konfirmasi="Simpan tindakan untuk pesanan ini?">
<input type="hidden" name="_csrf" value="${esc(sesi.csrf)}"><input type="hidden" name="id" value="${o.id}">
${o.status === 'baru' ? `<p>Harga saat ini ${rupiah(o.harga_jual)} per unit.</p>
<label class="medan">Instruksi Transfer (Opsional)<textarea name="instruksi" maxlength="300" placeholder="Kosongkan untuk memakai instruksi bawaan."></textarea></label>
${require('./pembayaran').adaMetode() ? '<p class="petunjuk">Rekening dan QRIS dari Metode Pembayaran ditampilkan otomatis kepada Customer.</p>' : '<p class="pemberitahuan pemberitahuan--galat">Rekening dan QRIS belum diisi. Lengkapi di <a href="/admin/pengaturan/pembayaran">Metode Pembayaran</a> atau tulis instruksi transfer di atas.</p>'}
<label class="medan">Alasan Pembatalan<textarea name="alasan" maxlength="160"></textarea></label>
<button name="aksi" value="konfirmasi" class="tombol tombol--primer">Konfirmasi Stok dan Harga</button>
<button name="aksi" value="batal" class="tombol tombol--sekunder">Batalkan Pesanan</button>` :
o.status === 'bayar' ? `<label class="medan">Alasan Pembatalan<textarea name="alasan" maxlength="160" required></textarea></label>
<button name="aksi" value="batal" class="tombol tombol--sekunder">Batalkan Pesanan</button>` :
o.status === 'periksa' ? `<p>Cocokkan nominal dan pengirim dengan mutasi bank.</p>
<label class="medan">Alasan Penolakan<textarea name="alasan" maxlength="160"></textarea></label>
<button name="aksi" value="terima" class="tombol tombol--primer">Verifikasi dan Catat Penjualan</button>
<button name="aksi" value="tolak" class="tombol tombol--sekunder">Tolak Bukti</button>` :
'<button name="aksi" value="selesai" class="tombol tombol--primer">Tandai Sudah Diambil</button>'}
</form>` : ''}</div>`)).join('') || '<p>Tidak ada pesanan yang cocok.</p>'}
${hasil.akhir > 1 ? `<nav class="baris-aksi" aria-label="Halaman pesanan">
${hasil.halaman > 1 ? `<a class="tombol tombol--sekunder" href="${esc(hasil.tautan(hasil.halaman - 1))}">Sebelumnya</a>` : ''}
<span>Halaman ${hasil.halaman} dari ${hasil.akhir}</span>
${hasil.halaman < hasil.akhir ? `<a class="tombol tombol--sekunder" href="${esc(hasil.tautan(hasil.halaman + 1))}">Berikutnya</a>` : ''}
</nav>` : ''}`;
  res.html(halaman({ judul: 'Pesanan Customer', kini: '/admin/pesanan', sesi, isi }));
}

function bukti(req, res) {
  const o = db.prepare('SELECT bukti FROM pesanan_ambil WHERE id = ?').get(Number(req.query.get('id')));
  if (!o?.bukti) return res.html('Bukti transfer tidak ditemukan.', 404);
  kirimFoto(req, res, o.bukti);
}

function proses(req, res, sesi) {
  const k = req.form.kolom;
  kedaluwarsakanPesanan();
  try {
    transaksi(() => {
      const o = db.prepare('SELECT * FROM pesanan_ambil WHERE id = ?').get(Number(k.id));
      if (!o) throw new Error('Pesanan tidak ditemukan.');
      const alasan = String(k.alasan || '').trim();
      if (o.status === 'baru' && k.aksi === 'konfirmasi') {
        const p = produk(o.produk_id);
        const tulis = String(k.instruksi || '').trim();
        if (tulis.length > 300) throw new Error('Instruksi transfer maksimal 300 karakter.');
        if (!tulis && !require('./pembayaran').adaMetode()) throw new Error('Isi instruksi transfer atau lengkapi rekening dan QRIS di Metode Pembayaran.');
        const instruksi = tulis || `Transfer ${rupiah(p.harga_jual * o.jumlah)} ke salah satu rekening atau QRIS di bawah, lalu unggah bukti transfer.`;
        if (!p || !bolehPesan(p) || stok(p.id) - dipesan(p.id) < o.jumlah) throw new Error('Produk atau stok tidak tersedia.');
        db.prepare("UPDATE pesanan_ambil SET status = 'bayar', harga = ?, instruksi = ?, batas_bayar = ? WHERE id = ?").run(p.harga_jual, instruksi, Date.now() + DURASI_BAYAR_PESANAN, o.id);
      } else if ((['baru', 'bayar'].includes(o.status) && k.aksi === 'batal') || (o.status === 'periksa' && k.aksi === 'tolak')) {
        if (!alasan || alasan.length > 160) throw new Error('Isi alasan hingga 160 karakter.');
        db.prepare('UPDATE pesanan_ambil SET status = ?, alasan = ?, batas_bayar = ? WHERE id = ?')
          .run(k.aksi === 'batal' ? 'batal' : 'bayar', alasan, k.aksi === 'tolak' ? Date.now() + DURASI_BAYAR_PESANAN : o.batas_bayar, o.id);
      } else if (o.status === 'periksa' && k.aksi === 'terima') {
        const nota = require('./penjualan').catatPenjualan({
          minta: new Map([[o.produk_id, o.jumlah]]), cara: 'transfer', tanggal: hariIni(), k: {}, sesi, pesanan: o,
        });
        db.prepare("INSERT INTO penjualan_member (penjualan_id, member_id, status) VALUES (?, ?, 'diterima')").run(nota, o.member_id);
        db.prepare("UPDATE pesanan_ambil SET status = 'siap', penjualan_id = ? WHERE id = ?").run(nota, o.id);
      } else if (o.status === 'siap' && k.aksi === 'selesai') {
        db.prepare("UPDATE pesanan_ambil SET status = 'selesai' WHERE id = ?").run(o.id);
      } else {
        throw new Error('Tindakan tidak sesuai dengan status pesanan.');
      }
      log(sesi.pengguna.id, 'pesanan.' + k.aksi, { id: o.id });
    });
  } catch (e) {
    return res.alih('/admin/pesanan?status=semua&cari=AMB-' + Number(k.id) + '&pesan=' + encodeURIComponent(e.message));
  }
  res.alih('/admin/pesanan?status=semua&cari=AMB-' + Number(k.id) + '&pesan=' + encodeURIComponent('Pesanan diperbarui.'));
}

function pengembalian(req, res, sesi) {
  const { kolom: k, berkas } = req.form;
  const id = Number(k.id);
  const kembali = '/admin/pesanan?status=semua&cari=AMB-' + id + '&pesan=';
  const alasan = String(k.alasan || '').trim();
  const referensi = String(k.referensi || '').trim();
  let foto;
  try {
    transaksi(() => {
      const o = db.prepare('SELECT * FROM pesanan_ambil WHERE id = ?').get(id);
      if (!o?.harga || !['bayar', 'periksa', 'siap', 'batal'].includes(o.status)) throw new Error('Pesanan tidak dapat dikembalikan.');
      if (db.prepare('SELECT 1 FROM pengembalian_pesanan WHERE pesanan_id = ? OR referensi = ?').get(id, referensi)) {
        throw new Error('Pengembalian atau referensi ini sudah tercatat.');
      }
      if (k.cocok !== '1' || !alasan || alasan.length > 160 || !referensi || referensi.length > 80) {
        throw new Error('Periksa mutasi dan lengkapi alasan serta referensi pengembalian.');
      }
      const tanggal = hariIni();
      const nominal = o.harga * o.jumlah;
      const jurnal = (sumber, keterangan, baris, sumberId = id, tanggalJurnal = tanggal) => catatJurnal({ tanggal: tanggalJurnal, sumber, keterangan: keterangan + ' AMB-' + id, sumberId, oleh: sesi.pengguna.id, baris });
      foto = simpanFoto(berkas.bukti);
      if (!foto) throw new Error('Unggah bukti pengembalian.');
      if (o.penjualan_id) {
        const p = db.prepare('SELECT id, total, jurnal_id, batal FROM penjualan WHERE id = ?').get(o.penjualan_id);
        if (!p || p.batal || p.total !== nominal || !p.jurnal_id || o.status !== 'siap') {
          throw new Error('Penjualan perlu direkonsiliasi sebelum pengembalian dapat dicatat.');
        }
        require('./karantina').catat('pesanan', id,
          db.prepare('SELECT batch_id, jumlah FROM penjualan_baris WHERE penjualan_id = ?').all(p.id),
          alasan, sesi.pengguna.id);
        const asal = db.prepare('SELECT akun_kode, debit, kredit FROM jurnal_baris WHERE jurnal_id = ?').all(p.jurnal_id);
        jurnal('batal_penjualan', 'Pembatalan penjualan pesanan', asal.map(b => ({
          akun: b.akun_kode === '1-102' ? '2-104' : b.akun_kode, debit: b.kredit, kredit: b.debit,
        })), p.id);
        db.prepare('UPDATE penjualan SET batal = 1, alasan_batal = ? WHERE id = ?').run(alasan, p.id);
      } else {
        const masuk = String(k.tanggal_masuk || '');
        const waktu = new Date(masuk + 'T00:00:00Z');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(masuk) || !Number.isFinite(waktu.getTime()) ||
            waktu.toISOString().slice(0, 10) !== masuk || masuk > tanggal) {
          throw new Error('Isi tanggal dana masuk sesuai mutasi bank.');
        }
        jurnal('penerimaan_pesanan', 'Penerimaan transfer pesanan', [{ akun: '1-102', debit: nominal }, { akun: '2-104', kredit: nominal }], id, masuk);
      }
      jurnal('pengembalian_pesanan', 'Pengembalian dana pesanan', [{ akun: '2-104', debit: nominal }, { akun: '1-102', kredit: nominal }]);
      db.prepare('INSERT INTO pengembalian_pesanan VALUES (?, ?, ?, ?, ?, ?)').run(id, nominal, alasan, referensi, foto, tanggal);
      db.prepare("UPDATE pesanan_ambil SET status = 'batal', alasan = ? WHERE id = ?").run(alasan, id);
      log(sesi.pengguna.id, 'pesanan.pengembalian', { id, nominal });
    });
  } catch (e) {
    hapusFoto(foto);
    return res.alih(kembali + encodeURIComponent(e.message));
  }
  res.alih(kembali + encodeURIComponent('Pengembalian dana tercatat.'));
}

function buktiPengembalian(req, res, admin = false) {
  const s = admin ? null : akses(req, res);
  if (!admin && !s) return;
  const sql = `SELECT r.bukti FROM pengembalian_pesanan r JOIN pesanan_ambil o ON o.id = r.pesanan_id
    WHERE o.id = ?`;
  const id = Number(req.query.get('id'));
  const data = admin ? db.prepare(sql).get(id) : db.prepare(sql + ' AND o.member_id = ?').get(id, s.member_id);
  if (!data) return res.html('Bukti pengembalian tidak ditemukan.', 404);
  kirimFoto(req, res, data.bukti, 'no-store');
}

module.exports = { pengembalian, buktiPengembalian, dipesan, bolehPesan, customer, ajukan, unggah, admin, bukti, proses };
