'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mb-jurnal-'));
process.env.DB_PATH = path.join(tmp, 'jurnal.db');
const { db, transaksi, catatJurnal } = require('../src/db');
const tanggal = '2026-11-14';
const baris = [{ akun: '1-101', debit: 1000 }, { akun: '3-101', kredit: 1000 }];
const buat = (id, b = baris) => catatJurnal({ tanggal, keterangan: 'Uji sumber', sumber: 'uji_idempotensi', sumberId: id, baris: b });

test('jurnal bersumber tidak boleh dicatat dua kali', () => {
  const pertama = transaksi(() => buat(1));
  assert.ok(pertama > 0);
  assert.throws(() => transaksi(() => buat(1)), /sudah tercatat/);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM jurnal WHERE sumber = 'uji_idempotensi' AND sumber_id = 1").get().n, 1);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM jurnal_baris WHERE jurnal_id = ?').get(pertama).n, 2);
});

test('jurnal gagal mengembalikan seluruh perubahan dalam transaksi', () => {
  const sebelum = db.prepare('SELECT COUNT(*) n FROM jurnal').get().n;
  assert.throws(() => transaksi(() => {
    buat(2);
    buat(2);
  }), /sudah tercatat/);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM jurnal').get().n, sebelum);
});

test('jurnal menolak angka tidak aman, negatif, pecahan, dan tidak seimbang', () => {
  for (const b of [
    [{ akun: '1-101', debit: 1000 }, { akun: '3-101', kredit: 999 }],
    [{ akun: '1-101', debit: -1 }, { akun: '3-101', kredit: -1 }],
    [{ akun: '1-101', debit: 1.5 }, { akun: '3-101', kredit: 1.5 }],
    [{ akun: '1-101', debit: Number.MAX_SAFE_INTEGER + 1 }, { akun: '3-101', kredit: Number.MAX_SAFE_INTEGER + 1 }],
    [{ akun: '1-101', debit: 1000, kredit: 1000 }],
  ]) assert.throws(() => transaksi(() => buat(3, b)), /tidak seimbang|tidak valid/);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM jurnal WHERE sumber = 'uji_idempotensi' AND sumber_id = 3").get().n, 0);
});

test('jurnal sumber berbeda tetap boleh dicatat dan total debit-kredit seimbang', () => {
  transaksi(() => buat(4));
  const r = db.prepare('SELECT COALESCE(SUM(debit),0) d, COALESCE(SUM(kredit),0) k FROM jurnal_baris').get();
  assert.equal(r.d, r.k);
});

process.on('exit', () => { db.close(); fs.rmSync(tmp, { recursive: true, force: true }); });
