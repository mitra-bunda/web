'use strict';
// Koreksi transaksi lintas fitur (keputusan pemilik 20 Nov 2026).
// Edit dokumen = jurnal aktif dokumen itu dibalik pada tanggal aslinya, dokumen dan stok diperbarui,
// lalu jurnal pengganti dicatat. Semua dipanggil di dalam transaksi() milik pemanggil.
const { db, catatJurnal, log } = require('./db');

// Jurnal aktif = belum pernah dikoreksi dan bukan jurnal pembalik.
function jurnalAktif(sumber, sumberId) {
  const daftar = [].concat(sumber);
  return db.prepare(`SELECT id, substr(tanggal, 1, 10) tanggal, keterangan, sumber FROM jurnal j
    WHERE sumber IN (${daftar.map(() => '?').join(',')}) AND sumber_id = ?
    AND NOT EXISTS (SELECT 1 FROM jurnal_revisi r WHERE r.jurnal_lama = j.id) ORDER BY id`).all(...daftar, sumberId);
}

// Membalik semua jurnal aktif dokumen. Mengembalikan id jurnal lama agar bisa ditautkan ke penggantinya.
function balikSumber({ sumber, sumberId, oleh, alasan }) {
  const lama = jurnalAktif(sumber, sumberId);
  const ins = db.prepare('INSERT INTO jurnal_revisi (jurnal_lama, jurnal_pembalik, jurnal_baru, alasan, oleh) VALUES (?, ?, NULL, ?, ?)');
  for (const j of lama) {
    const baris = db.prepare('SELECT akun_kode akun, debit, kredit FROM jurnal_baris WHERE jurnal_id = ? ORDER BY id').all(j.id);
    const pembalik = catatJurnal({ tanggal: j.tanggal, sumber: 'pembalik', sumberId: j.id, oleh,
      keterangan: `Pembalik jurnal #${j.id} · ${alasan}`, baris: baris.map(b => ({ akun: b.akun, debit: b.kredit, kredit: b.debit })) });
    ins.run(j.id, pembalik, alasan, oleh);
  }
  return lama.map(j => j.id);
}

function tautkanPengganti(lamaIds, baruId) {
  if (!lamaIds.length || !baruId) return;
  const upd = db.prepare('UPDATE jurnal_revisi SET jurnal_baru = ? WHERE jurnal_lama = ?');
  for (const id of lamaIds) upd.run(baruId, id);
}

function bacaAlasan(k) {
  const a = String(k.alasan || '').trim();
  if (!a || a.length > 200) throw new Error('Isi alasan perubahan maksimal 200 karakter.');
  return a;
}

// Riwayat perubahan dokumen dari log_aktivitas (aksi *.edit / *.batal yang menyebut id dokumen).
function riwayat(aksi, id) {
  return db.prepare(`SELECT l.waktu, l.rincian, p.nama FROM log_aktivitas l LEFT JOIN pengguna p ON p.id = l.pengguna_id
    WHERE l.aksi IN (${[].concat(aksi).map(() => '?').join(',')}) AND json_extract(l.rincian, '$.id') = ? ORDER BY l.id DESC`)
    .all(...[].concat(aksi), id).map(r => ({ ...r, rincian: JSON.parse(r.rincian || '{}') }));
}

module.exports = { jurnalAktif, balikSumber, tautkanPengganti, bacaAlasan, riwayat, log };
