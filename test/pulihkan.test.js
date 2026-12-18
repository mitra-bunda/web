'use strict';
// Pemulihan data (dipakai server Cloudflare): dari .db SQLite dan dari cadangan .json.gz, plus pembaca SQLite.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { siap, tutup, minta, masuk } = require('./bantu');

// Salinan .db: di Node lewat cadangan biasa; di mode UJI_CF dari berkas SQLite tiruan Durable Object.
function salinanDbBerkas() {
  if (!process.env.UJI_CF) return require('../src/cadangan').salinanDb().isi;
  const { DatabaseSync } = require('node:sqlite');
  const dir = path.dirname(process.env.DB_PATH);
  const f = path.join(dir, 'salinan-' + Date.now() + '.db');
  const d = new DatabaseSync(path.join(dir, 'do.sqlite')); d.prepare('VACUUM INTO ?').run(f); d.close();
  return fs.readFileSync(f);
}
before(siap); after(tutup);

function potret(db) {
  const o = {};
  for (const { name } of db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all()) {
    if (name === 'sesi' || name === 'sesi_member') continue;
    o[name] = JSON.stringify(db.prepare(`SELECT * FROM "${name}" ORDER BY rowid`).all().map(r => Object.values(r).map(v => (v instanceof Uint8Array ? Buffer.from(v).toString('hex') : v))));
  }
  return o;
}

test('pembaca SQLite membaca salinan .db sama persis dengan node:sqlite', async () => {
  await masuk();
  const { db } = require('../src/db');
  const { bukaSqlite } = require('../src/sqlite-baca');
  const r = bukaSqlite(salinanDbBerkas());
  const produk = r.tabel.find(t => t.nama === 'produk');
  assert.ok(produk && produk.kolom.includes('oot'));
  const n = [...r.baris('akun')].length;
  assert.strictEqual(n, db.prepare('SELECT COUNT(*) n FROM akun').get().n);
});

test('pulihkan dari .db dan .json.gz mengembalikan data persis, sesi dihapus, data rusak ditolak utuh', async () => {
  const { kuki } = await masuk();
  const { db } = require('../src/db');
  const cadangan = require('../src/cadangan');
  const P = require('../src/pulihkan');
  db.prepare("INSERT INTO kategori (nama) VALUES ('Kategori Sebelum Cadangan')").run();
  db.prepare("INSERT INTO pengaturan (kunci, nilai) VALUES ('uji.blob', ?) ON CONFLICT(kunci) DO UPDATE SET nilai = excluded.nilai").run('ä "kutip", koma');
  const awal = potret(db);
  const dbBerkas = salinanDbBerkas();
  const json = cadangan.salinanJson();

  for (const sumber of [dbBerkas, json]) {
    db.prepare("INSERT INTO kategori (nama) VALUES ('Sesudah Cadangan " + Math.random() + "')").run();
    db.prepare("DELETE FROM kategori WHERE nama = 'Kategori Sebelum Cadangan'").run();
    const h = P.pulihkanDariBuffer(sumber);
    assert.ok(h.baris > 0 && h.dilewati.length === 0);
    assert.deepStrictEqual(potret(db), awal);
    assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM sesi').get().n, 0);
  }
  // Sesi lama tidak berlaku lagi.
  assert.strictEqual((await minta('/admin', { headers: { cookie: kuki } })).status, 303);

  // Berkas rusak atau bukan cadangan ditolak tanpa mengubah data.
  assert.throws(() => P.pulihkanDariBuffer(Buffer.from('bukan cadangan')), /bukan cadangan/);
  const rusak = Buffer.from(dbBerkas); rusak.fill(0, 4096, 8192);
  assert.throws(() => P.pulihkanDariBuffer(rusak));
  assert.deepStrictEqual(potret(db), awal);
});

test('halaman Pulihkan Data hanya tampil di server Cloudflare', async () => {
  const { kuki } = await masuk();
  const h = await (await minta('/admin/pengaturan/cadangan', { headers: { cookie: kuki } })).text();
  if (process.env.UJI_CF) assert.match(h, /Pulihkan Data/); else assert.doesNotMatch(h, /Pulihkan Data/);
});

test('Cloudflare: unduh salinan berupa cadangan .json.gz yang bisa dipulihkan; foto tersimpan di database', { skip: !process.env.UJI_CF && 'hanya mode UJI_CF' }, async () => {
  const { kuki } = await masuk();
  const r = await minta('/admin/pengaturan/cadangan/unduh', { headers: { cookie: kuki } });
  assert.strictEqual(r.status, 200);
  assert.match(r.headers.get('content-disposition'), /\.json\.gz"/);
  const isi = Buffer.from(await r.arrayBuffer());
  const P = require('../src/pulihkan');
  assert.strictEqual(P.bacaSumber(isi).jenis, 'json');
  const berkas = require('../src/berkas');
  berkas.tulis('a'.repeat(24) + '.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]));
  assert.deepStrictEqual([...berkas.baca('a'.repeat(24) + '.png')], [0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
  assert.ok(berkas.daftar().includes('a'.repeat(24) + '.png'));
  P.pulihkanDariBuffer(isi); // foto tidak ikut terhapus saat pemulihan database
  assert.ok(berkas.ada('a'.repeat(24) + '.png'));
  berkas.hapus('a'.repeat(24) + '.png');
  assert.ok(!berkas.ada('a'.repeat(24) + '.png'));
});

test('Cloudflare: Kosongkan Transaksi ditolak tanpa Google Drive dan data tidak berubah', { skip: !process.env.UJI_CF && 'hanya mode UJI_CF' }, async () => {
  const { kuki, csrf } = await masuk();
  const { db } = require('../src/db');
  const sebelum = db.prepare('SELECT COUNT(*) n FROM jurnal').get().n;
  const r = await minta('/admin/kosongkan', { method: 'POST', headers: { cookie: kuki, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ _csrf: csrf, kata: 'KOSONGKAN', sandi: 'sandi-uji-panjang' }) });
  assert.strictEqual(r.status, 500);
  assert.match(await r.text(), /Google Drive belum diatur/);
  assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM jurnal').get().n, sebelum);
});

test('pulihkan dari Google Drive memakai cadangan terbaru, memeriksa checksum, lalu foto diunduh bertahap', async () => {
  await masuk();
  const crypto = require('node:crypto');
  const { db } = require('../src/db');
  const P = require('../src/pulihkan');
  const berkas = require('../src/berkas');
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 9, 9, 9]);
  const namaFoto = 'b'.repeat(24) + '.png';
  db.prepare('INSERT OR IGNORE INTO cadangan_foto (nama, drive_id, bytes, sha256) VALUES (?, ?, ?, ?)').run(namaFoto, 'foto-1', png.length, crypto.createHash('sha256').update(png).digest('hex'));
  const isi = salinanDbBerkas();
  berkas.hapus(namaFoto);
  const sha = crypto.createHash('sha256').update(isi).digest('hex');
  const asli = global.fetch; const url = [];
  Object.assign(process.env, { GDRIVE_CLIENT_ID: 'id', GDRIVE_CLIENT_SECRET: 'r', GDRIVE_REFRESH_TOKEN: 'rt' });
  let shaDrive = 'salah';
  global.fetch = async (u) => {
    url.push(String(u));
    if (String(u).includes('oauth2')) return new Response(JSON.stringify({ access_token: 't' }));
    if (String(u).includes('/files?')) return new Response(JSON.stringify({ files: [{ id: 'db-baru', name: 'mitra-bunda-20261218-0205.db', appProperties: { sha256: shaDrive } }, { id: 'x', name: 'lain.txt' }] }));
    if (String(u).includes('/files/db-baru?alt=media')) return new Response(isi);
    if (String(u).includes('/files/foto-1?alt=media')) return new Response(png);
    return new Response('', { status: 404 });
  };
  try {
    await assert.rejects(P.pulihkanDariDrive(), /Checksum/);
    shaDrive = sha;
    const h = await P.pulihkanDariDrive();
    assert.strictEqual(h.berkas, 'mitra-bunda-20261218-0205.db');
    assert.ok(h.baris > 0);
    assert.strictEqual(P.hitungFotoKurang(), 1);
    const f = await P.pulihkanFotoDrive();
    assert.deepStrictEqual({ baru: f.baru, sisa: f.sisa }, { baru: 1, sisa: 0 });
    assert.ok(berkas.baca(namaFoto).equals(png));
  } finally {
    global.fetch = asli;
    for (const k of ['GDRIVE_CLIENT_ID', 'GDRIVE_CLIENT_SECRET', 'GDRIVE_REFRESH_TOKEN']) delete process.env[k];
    berkas.hapus(namaFoto);
  }
});
