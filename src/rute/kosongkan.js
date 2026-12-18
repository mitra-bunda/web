'use strict';
// Kosongkan Transaksi: membuang semua transaksi uji sebelum apotek mulai beroperasi, atas permintaan pemilik
// (15 Nov 2026). Data induk tetap: produk, kategori, Supplier, Customer, Agent, layanan, pengguna, dan pengaturan.
// Batch stok awal dikembalikan ke jumlah awalnya beserta jurnal stok awalnya; batch dari pembelian dan titipan dibuang.
// Sebelum menghapus, salinan database disimpan di volume dan diunggah ke Google Drive bila kredensial tersedia.
const fs = require('node:fs');
const path = require('node:path');
const { db, transaksi, log } = require('../db');
const { halaman } = require('../views/tata-letak');
const { esc } = require('../views/util');
const { cocokSandi } = require('../auth');

// Urutan anak lebih dulu. Tabel yang belum ada (skema lama) dilewati.
const TABEL = [
  'karantina_riwayat', 'karantina_retur', 'etiket', 'resep', 'penjualan_jasa', 'penjualan_member', 'pengembalian_pesanan', 'pesanan_ambil',
  'penjualan_baris', 'penjualan', 'tutup_kasir',
  'retur_pemasok_baris', 'retur_pemasok', 'pembayaran_utang', 'pembelian_baris_biaya', 'pembelian_biaya', 'pembelian_baris', 'pembelian',
  'surat_pesanan_baris', 'surat_pesanan',
  'titipan_retur', 'titipan_setoran', 'titipan_terima_baris', 'titipan_terima',
  'invoice_manual_bayar', 'invoice_manual_baris', 'invoice_manual',
  'opname_baris', 'opname', 'kas_manual', 'koreksi_modal_awal', 'jurnal_revisi', 'jurnal_manual_kunci', 'periode_kunci',
];
const ada = (t) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t);
const KATA = 'KOSONGKAN';

function ringkasan() {
  const n = (sql) => db.prepare(sql).get().n;
  return [
    ['Penjualan', n('SELECT COUNT(*) n FROM penjualan')],
    ['Pembelian', n('SELECT COUNT(*) n FROM pembelian')],
    ['Pembayaran Utang', n('SELECT COUNT(*) n FROM pembayaran_utang')],
    ['Pesanan Customer', n('SELECT COUNT(*) n FROM pesanan_ambil')],
    ['Penerimaan Titipan', n('SELECT COUNT(*) n FROM titipan_terima')],
    ['Invoice Manual', n('SELECT COUNT(*) n FROM invoice_manual')],
    ['Stok Opname dan Pemusnahan', n('SELECT COUNT(*) n FROM opname')],
    ['Transaksi Kas', n('SELECT COUNT(*) n FROM kas_manual')],
    ['Jurnal (selain stok awal)', n("SELECT COUNT(*) n FROM jurnal WHERE sumber <> 'stok_awal'")],
  ];
}

function tampil(req, res, sesi, { galat = '', pesan = '', status = 200 } = {}) {
  const isi = `
    <div class="adm-judul"><h1>Kosongkan Transaksi</h1></div>
    ${pesan ? `<p class="pemberitahuan" role="status">${esc(pesan)}</p>` : ''}
    ${galat ? `<p class="pemberitahuan pemberitahuan--galat" role="alert">${esc(galat)}</p>` : ''}
    ${sesi.uji ? '<p class="pemberitahuan pemberitahuan--galat" role="alert">Selesaikan Mode Uji Coba lebih dulu. Fitur ini hanya bekerja pada data apotek yang sebenarnya.</p>' : `
    <section class="adm-panel">
      <h2>Transaksi yang Akan Dihapus</h2>
      <ul class="petunjuk">${ringkasan().map(([t, v]) => `<li>${t}: <b>${v}</b></li>`).join('')}</ul>
      <p class="petunjuk">Termasuk resep, etiket, retur, Surat Pesanan, setoran Agent, tutup kasir, dan karantina retur. Produk, kategori, Supplier, Customer, Agent, layanan, akun admin, dan pengaturan tetap tersimpan. Stok kembali ke stok awal saat produk dibuat; stok dari pembelian dan titipan ikut terhapus.</p>
      <p class="petunjuk">Sebelum menghapus, sistem menyimpan salinan database di server dan mengunggahnya ke Google Drive. Bila unggah ke Google Drive gagal, penghapusan dibatalkan.</p>
    </section>
    <form class="adm-panel formulir" method="post" action="/admin/kosongkan" data-konfirmasi="Hapus semua transaksi? Tindakan ini tidak dapat dibatalkan dari aplikasi. Data hanya dapat dikembalikan dari cadangan.">
      <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
      <label class="medan"><span>Ketik ${KATA} untuk Melanjutkan</span><input name="kata" autocomplete="off" required maxlength="20"></label>
      <label class="medan"><span>Kata Sandi Admin</span><input type="password" name="sandi" autocomplete="current-password" required></label>
      <button class="tombol tombol--primer" type="submit">Kosongkan Transaksi</button>
    </form>`}`;
  res.html(halaman({ judul: 'Kosongkan Transaksi', kini: '/admin/pengaturan', sesi, isi }), status);
}

// Jumlah awal batch stok awal = sisa sekarang + terjual - dilepas dari karantina - selisih opname.
function pulihkanStokAwal() {
  const jumlah = (sql, id) => (ada(sql.tabel) ? db.prepare(sql.q).get(id).n : 0);
  const batch = db.prepare("SELECT id, jumlah FROM batch WHERE sumber = 'awal'").all();
  const upd = db.prepare('UPDATE batch SET jumlah = ? WHERE id = ?');
  for (const b of batch) {
    const awal = b.jumlah
      + jumlah({ tabel: 'penjualan_baris', q: 'SELECT COALESCE(SUM(jumlah),0) n FROM penjualan_baris WHERE batch_id = ?' }, b.id)
      - jumlah({ tabel: 'karantina_retur', q: "SELECT COALESCE(SUM(jumlah),0) n FROM karantina_retur WHERE batch_id = ? AND status = 'dilepas'" }, b.id)
      - jumlah({ tabel: 'opname_baris', q: 'SELECT COALESCE(SUM(selisih),0) n FROM opname_baris WHERE batch_id = ?' }, b.id);
    if (awal !== b.jumlah) upd.run(Math.max(0, awal), b.id);
  }
}

function kosongkan(oleh) {
  return transaksi(() => {
    db.exec('PRAGMA defer_foreign_keys = ON');
    const sebelum = Object.fromEntries(ringkasan());
    pulihkanStokAwal();
    db.prepare("DELETE FROM jurnal_baris WHERE jurnal_id IN (SELECT id FROM jurnal WHERE sumber <> 'stok_awal')").run();
    for (const t of TABEL) if (ada(t)) db.prepare(`DELETE FROM ${t}`).run();
    db.prepare("DELETE FROM jurnal WHERE sumber <> 'stok_awal'").run();
    db.prepare("DELETE FROM batch WHERE sumber <> 'awal'").run();
    log(oleh, 'transaksi.kosongkan', sebelum);
    return sebelum;
  });
}

function salinanLokal() {
  // Cloudflare tidak punya disk; salinan sebelum penghapusan hanya disimpan di Google Drive (wajib berhasil).
  if (require('../platform').cloudflare) return null;
  const lokasi = process.env.DB_PATH || path.join(__dirname, '..', '..', 'data', 'mitra-bunda.db');
  const stempel = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
  const f = path.join(path.dirname(lokasi), `sebelum-kosongkan-${stempel}.db`);
  try { fs.unlinkSync(f); } catch {}
  db.prepare('VACUUM INTO ?').run(f);
  return path.basename(f);
}

async function kirim(req, res, sesi) {
  if (sesi.uji) return tampil(req, res, sesi, { status: 409 });
  const k = req.form.kolom;
  if (String(k.kata || '').trim() !== KATA) return tampil(req, res, sesi, { galat: `Ketik ${KATA} dengan huruf kapital untuk melanjutkan.`, status: 400 });
  const p = db.prepare('SELECT hash FROM pengguna WHERE id = ?').get(sesi.pengguna.id);
  if (!p || !cocokSandi(String(k.sandi || ''), p.hash)) return tampil(req, res, sesi, { galat: 'Kata sandi admin salah.', status: 403 });
  const cadangan = require('../cadangan');
  let lokal, drive = null;
  try {
    lokal = salinanLokal();
    if (cadangan.aktif()) drive = await cadangan.unggahDrive();
    if (!lokal && !drive) throw new Error('Google Drive belum diatur, sehingga salinan sebelum penghapusan tidak dapat dibuat.');
  } catch (e) {
    return tampil(req, res, sesi, { galat: `Cadangan gagal dibuat, transaksi tidak dihapus. ${e.message}`, status: 500 });
  }
  try { kosongkan(sesi.pengguna.id); } catch (e) {
    return tampil(req, res, sesi, { galat: `Transaksi gagal dihapus dan data tidak berubah. ${e.message}`, status: 500 });
  }
  res.alih('/admin/kosongkan?pesan=' + encodeURIComponent(`Semua transaksi sudah dihapus. Salinan sebelum penghapusan: ${[lokal && `${lokal} di server`, drive && `${drive.name} di Google Drive`].filter(Boolean).join(' dan ')}.`));
}

module.exports = { tampil: (req, res, sesi) => tampil(req, res, sesi, { pesan: String(req.query.get('pesan') || '').slice(0, 300) }), kirim, kosongkan };
