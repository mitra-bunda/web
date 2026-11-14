'use strict';
const { db, transaksi, log } = require('../db');
const { hariIni } = require('./produk');
const { halaman } = require('../views/tata-letak');
const { esc } = require('../views/util');

function catat(sumber, sumberId, baris, alasan, penggunaId) {
  if (!['penjualan', 'pesanan'].includes(sumber) || !Number.isSafeInteger(Number(sumberId))) throw new Error('Sumber retur tidak sah.');
  if (!String(alasan || '').trim()) throw new Error('Alasan retur wajib diisi.');
  const ins = db.prepare("INSERT INTO karantina_retur (sumber, sumber_id, batch_id, jumlah, alasan, dibuat_oleh) VALUES (?, ?, ?, ?, ?, ?)");
  const audit = db.prepare("INSERT INTO karantina_riwayat (karantina_id, aksi, dari_status, ke_status, pengguna_id, catatan) VALUES (?, 'terima', NULL, 'karantina', ?, ?)");
  for (const b of baris) {
    const n = Number(b.jumlah);
    if (!Number.isSafeInteger(n) || n < 1) throw new Error('Jumlah retur tidak sah.');
    const x = ins.run(sumber, Number(sumberId), b.batch_id, n, String(alasan).slice(0, 160), penggunaId);
    audit.run(x.lastInsertRowid, penggunaId, 'Barang retur tidak boleh dijual sebelum pemeriksaan.');
  }
}

function putus(id, aksi, catatan, pengguna) {
  if (!['layak', 'lepas', 'musnah'].includes(aksi)) throw new Error('Tindakan tidak sah.');
  if (!catatan || catatan.trim().length < 5) throw new Error('Catatan minimal lima karakter.');
  return transaksi(() => {
    const q = db.prepare('SELECT q.*, b.kedaluwarsa, b.produk_id FROM karantina_retur q JOIN batch b ON b.id = q.batch_id WHERE q.id = ?').get(id);
    if (!q) throw new Error('Retur tidak ditemukan.');
    const sebelumnya = q.status;
    const tujuan = aksi === 'lepas' ? 'dilepas' : aksi;
    if ((aksi === 'layak' && sebelumnya !== 'karantina') ||
        (aksi === 'lepas' && sebelumnya !== 'layak') ||
        (aksi === 'musnah' && !['karantina', 'layak'].includes(sebelumnya)))
      throw new Error('Status retur sudah diproses atau tindakan tidak sesuai.');
    if (aksi === 'layak' && q.kedaluwarsa && q.kedaluwarsa < hariIni())
      throw new Error('Batch kedaluwarsa tidak dapat dinyatakan layak.');
    if (aksi === 'lepas') {
      if (q.kedaluwarsa && q.kedaluwarsa < hariIni()) throw new Error('Batch kedaluwarsa tidak boleh dilepas.');
      // Stok hanya ditambah sekali setelah pemeriksaan dan persetujuan pemilik.
      db.prepare('UPDATE batch SET jumlah = jumlah + ? WHERE id = ?').run(q.jumlah, q.batch_id);
    }
    const changed = db.prepare(`UPDATE karantina_retur SET status = ?, catatan = ?,
      diperiksa_oleh = CASE WHEN ? = 'layak' THEN ? ELSE diperiksa_oleh END,
      diperiksa = CASE WHEN ? = 'layak' THEN datetime('now') ELSE diperiksa END,
      disetujui_oleh = CASE WHEN ? != 'layak' THEN ? ELSE disetujui_oleh END,
      diputus = CASE WHEN ? != 'layak' THEN datetime('now') ELSE diputus END
      WHERE id = ? AND status = ?`).run(tujuan, catatan.trim().slice(0, 300), aksi, pengguna.id, aksi, aksi, pengguna.id, aksi, id, sebelumnya);
    if (changed.changes !== 1) throw new Error('Status berubah bersamaan.');
    db.prepare('INSERT INTO karantina_riwayat (karantina_id, aksi, dari_status, ke_status, pengguna_id, catatan) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, aksi, sebelumnya, tujuan, pengguna.id, catatan.trim().slice(0, 300));
    log(pengguna.id, 'karantina.' + aksi, { id, dari: sebelumnya, ke: tujuan, jumlah: q.jumlah });
    return tujuan;
  });
}

function daftar(req, res, sesi) {
  const rows = db.prepare(`SELECT q.*, p.nama, b.no_batch, b.kedaluwarsa
    FROM karantina_retur q JOIN batch b ON b.id = q.batch_id JOIN produk p ON p.id = b.produk_id
    ORDER BY CASE q.status WHEN 'karantina' THEN 0 WHEN 'layak' THEN 1 ELSE 2 END, q.id DESC LIMIT 200`).all();
  const isi = `<div class="adm-judul"><h1>Karantina Barang Retur</h1></div>
    <p class="petunjuk">Barang retur tidak tersedia untuk kasir atau Customer sampai disetujui dan dilepas. Pemeriksaan dan pelepasan hanya oleh pemilik.</p>
    ${rows.map(q => `<section class="adm-panel"><h2>${esc(q.nama)} — ${q.jumlah} unit</h2>
      <p>Retur #${q.id} · Batch ${esc(q.no_batch || String(q.batch_id))} · ED ${esc(q.kedaluwarsa || '-')} · Status ${esc(q.status)}</p>
      <p>Alasan: ${esc(q.alasan)}</p>
      ${sesi.pengguna.peran === 'pemilik' && ['karantina','layak'].includes(q.status) ?
        `<form method="post" action="/admin/karantina/${q.id}" class="formulir" data-konfirmasi="Konfirmasi keputusan barang retur?">
        <input type="hidden" name="_csrf" value="${esc(sesi.csrf)}">
        <label class="medan"><span>Hasil Pemeriksaan / Berita Acara</span><textarea name="catatan" minlength="5" maxlength="300" required></textarea></label>
        ${q.status === 'karantina' ? '<button name="aksi" value="layak" class="tombol tombol--primer">Nyatakan Layak</button>' : '<button name="aksi" value="lepas" class="tombol tombol--primer">Setujui Pelepasan</button>'}
        <button name="aksi" value="musnah" class="tombol tombol--sekunder">Catat Pemusnahan</button></form>` : ''}
      </section>`).join('') || '<p>Belum ada retur dalam karantina.</p>'}`;
  res.html(halaman({ judul: 'Karantina Retur', kini: '/admin/karantina', sesi, isi }));
}
function tindakan(req, res, sesi, id) {
  if (sesi.pengguna.peran !== 'pemilik') return res.html('Hanya pemilik yang dapat memutuskan status karantina.', 403);
  try { putus(id, req.form.kolom.aksi, String(req.form.kolom.catatan || ''), sesi.pengguna); res.alih('/admin/karantina?pesan=Status%20diperbarui'); }
  catch (e) { res.alih('/admin/karantina?galat=' + encodeURIComponent(e.message)); }
}
module.exports = { catat, putus, daftar, tindakan };
