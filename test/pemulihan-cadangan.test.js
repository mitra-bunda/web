'use strict';
// Uji pemulihan ujung ke ujung: transaksi lewat aplikasi -> snapshot cadangan -> pulihkan ke path baru
// -> aplikasi kedua berjalan di atas database pulihan dengan data, stok, dan jurnal yang sama.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const { siap, tutup, minta, masuk } = require('./bantu');
const { periksa, pulihkan } = require('../scripts/pulihkan');

const kerja = fs.mkdtempSync(path.join(os.tmpdir(), 'mb-pulih-'));
before(siap);
after(() => { tutup(); fs.rmSync(kerja, { recursive: true, force: true }); });

function jalankanApp(dbPath) {
  return new Promise((resolve, reject) => {
    const anak = spawn(process.execPath, ['--no-warnings', path.join(__dirname, '..', 'src', 'server.js')], {
      env: { ...process.env, DB_PATH: dbPath, FOTO_DIR: path.join(kerja, 'foto2'), PORT: '0', NODE_ENV: 'test' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let log = '';
    const batas = setTimeout(() => { anak.kill(); reject(new Error('Aplikasi pulihan tidak berjalan: ' + log)); }, 15000);
    anak.stdout.on('data', d => { log += d; const m = /port (\d+)/.exec(log); if (m) { clearTimeout(batas); resolve({ anak, port: Number(m[1]) }); } });
    anak.stderr.on('data', d => { log += d; });
    anak.on('exit', k => { clearTimeout(batas); reject(new Error(`Aplikasi pulihan berhenti (${k}): ${log}`)); });
  });
}

test('cadangan dapat dipulihkan dan dijalankan ulang tanpa kehilangan transaksi', { skip: !!process.env.UJI_CF && 'tidak berlaku di Cloudflare: skrip pulihkan.js khusus berkas .db di Node' }, async () => {
  const { kuki, csrf } = await masuk();
  const { db } = require('../src/db');
  const pid = db.prepare("INSERT INTO produk (nama, harga_jual) VALUES ('Produk Pulih', 5000)").run().lastInsertRowid;
  const body = new URLSearchParams({ _csrf: csrf, pemasok_baru: 'PBF Pulih', no_faktur: 'PULIH-1', tanggal: '2026-11-01', cara_bayar: 'utang', jatuh_tempo: '2026-12-01' });
  body.append('produk_id[]', String(pid)); body.append('jumlah[]', '12'); body.append('harga[]', '3000'); body.append('kedaluwarsa[]', '2028-06-30');
  assert.strictEqual((await minta('/admin/pembelian/baru', { method: 'POST', body, headers: { cookie: kuki } })).status, 303);

  const ringkasAsli = {
    jurnal: db.prepare('SELECT COUNT(*) n FROM jurnal').get().n,
    debit: db.prepare('SELECT SUM(debit) n FROM jurnal_baris').get().n,
    stok: db.prepare('SELECT SUM(jumlah) n FROM batch WHERE produk_id = ?').get(pid).n,
  };

  const { buatSalinan } = require('../src/cadangan');
  const snapshot = buatSalinan();
  try {
    const cek = periksa(snapshot);
    assert.ok(cek.ok, cek.temuan.join(' '));
    const tujuan = path.join(kerja, 'pulihan', 'mitra-bunda.db');
    const hasil = pulihkan(snapshot, tujuan, { sha256: cek.checksum });
    assert.ok(hasil.dipulihkan);
    assert.strictEqual(hasil.ringkas.total_debit, ringkasAsli.debit);

    // tujuan yang sudah ada tidak pernah ditimpa
    assert.throws(() => pulihkan(snapshot, tujuan), /tidak akan ditimpa/);

    const { anak, port } = await jalankanApp(tujuan);
    try {
      const dasar = `http://127.0.0.1:${port}`;
      const r = await fetch(dasar + '/admin/masuk', { method: 'POST', redirect: 'manual', body: new URLSearchParams({ email: 'pemilik@uji.id', sandi: 'sandi-uji-panjang' }) });
      assert.strictEqual(r.status, 303, 'login pada database pulihan');
      const k2 = r.headers.get('set-cookie').split(';')[0];
      const h = await (await fetch(dasar + '/admin/pembelian', { headers: { cookie: k2 } })).text();
      assert.match(h, /PBF Pulih/);
    } finally { anak.kill(); }

    const pulihan = new DatabaseSync(tujuan, { readOnly: true });
    try {
      assert.strictEqual(pulihan.prepare('SELECT COUNT(*) n FROM jurnal').get().n, ringkasAsli.jurnal);
      assert.strictEqual(pulihan.prepare('SELECT SUM(jumlah) n FROM batch WHERE produk_id = ?').get(pid).n, ringkasAsli.stok);
    } finally { pulihan.close(); }
  } finally { fs.rmSync(snapshot, { force: true }); }
});

test('pemeriksa menolak berkas rusak, checksum salah, dan jurnal tidak seimbang', { skip: !!process.env.UJI_CF && 'tidak berlaku di Cloudflare: skrip pulihkan.js khusus berkas .db di Node' }, () => {
  const rusak = path.join(kerja, 'rusak.db');
  fs.writeFileSync(rusak, 'bukan sqlite');
  assert.strictEqual(periksa(rusak).ok, false);

  const { buatSalinan } = require('../src/cadangan');
  const snapshot = buatSalinan();
  try {
    assert.match(periksa(snapshot, { sha256: '0'.repeat(64) }).temuan.join(' '), /SHA-256 tidak cocok/);
    const ubah = new DatabaseSync(snapshot);
    const jid = ubah.prepare("INSERT INTO jurnal (tanggal, keterangan, sumber) VALUES ('2026-11-01', 'Rusak', 'uji')").run().lastInsertRowid;
    ubah.prepare("INSERT INTO jurnal_baris (jurnal_id, akun_kode, debit, kredit) VALUES (?, '1-101', 100, 0)").run(jid);
    ubah.close();
    const hasil = periksa(snapshot);
    assert.strictEqual(hasil.ok, false);
    assert.match(hasil.temuan.join(' '), /tidak seimbang/);
    assert.strictEqual(pulihkan(snapshot, path.join(kerja, 'tidak-boleh.db')).dipulihkan, false);
    assert.ok(!fs.existsSync(path.join(kerja, 'tidak-boleh.db')));
  } finally { fs.rmSync(snapshot, { force: true }); }
});
