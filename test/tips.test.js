'use strict';
// Tips Kesehatan Keluarga: halaman daftar dengan filter, detail, Beranda, dan menu.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { siap, tutup, minta } = require('./bantu');
const { TIPS, KATEGORI, PILIHAN_BERANDA } = require('../src/data/tips');
before(siap); after(tutup);

test('data tips lengkap, slug unik, gambar tersedia, tanpa em dash', () => {
  assert.strictEqual(TIPS.length, 16);
  assert.strictEqual(new Set(TIPS.map(t => t.slug)).size, 16);
  for (const t of TIPS) {
    assert.ok(KATEGORI.some(k => k.slug === t.kategori), t.slug);
    assert.strictEqual(t.poin.length, 3, t.slug);
    assert.ok(!/—/.test(JSON.stringify(t)), t.slug);
    if (t.gambar) for (const f of ['600.webp', '600.jpg', '1024.webp', '1024.jpg']) {
      const p = path.join(__dirname, '..', 'public/img/tips', `${t.gambar}-${f}`);
      assert.ok(fs.existsSync(p), p);
      assert.ok(fs.statSync(p).size <= 150 * 1024, p);
    }
  }
});

test('halaman /tips publik dengan filter kategori', async () => {
  let h = await (await minta('/tips')).text();
  assert.match(h, /<h1>Tips Kesehatan Keluarga<\/h1>/);
  assert.strictEqual((h.match(/class="tp-kartu"/g) || []).length, 16);
  assert.match(h, /href="\/tips" aria-current="page">Semua/);
  h = await (await minta('/tips?kategori=obat')).text();
  assert.strictEqual((h.match(/class="tp-kartu"/g) || []).length, 2);
  assert.match(h, /aria-current="page">Obat</);
  h = await (await minta('/tips?kategori=tidak-ada')).text();
  assert.strictEqual((h.match(/class="tp-kartu"/g) || []).length, 16, 'kategori tidak dikenal menampilkan semua');
});

test('halaman detail: isi, catatan, Chat Apoteker, tips terkait, meta OG, dan microdata Article', async () => {
  const r = await minta('/tips/waspada-demam-pada-anak');
  assert.strictEqual(r.status, 200);
  const h = await r.text();
  assert.match(h, /<h1 itemprop="headline">Waspada Demam pada Anak<\/h1>/);
  assert.match(h, /Segera ke dokter jika demam lebih dari 3 hari/);
  assert.match(h, /Ragu\? Tanyakan apoteker kami, gratis\./);
  assert.match(h, /Informasi ini bersifat umum dan tidak menggantikan saran dokter\./);
  assert.match(h, /<title>Waspada Demam pada Anak \|/);
  assert.match(h, /<meta name="description" content="Kenali kapan demam/);
  assert.match(h, /property="og:image" content="[^"]*waspada-demam-pada-anak-1024\.jpg"/);
  assert.match(h, /itemtype="https:\/\/schema.org\/Article"/);
  assert.match(h, /fetchpriority="high"/);
  const terkait = h.split('id="judul-terkait"')[1];
  assert.strictEqual((terkait.match(/class="tp-kartu"/g) || []).length, 3);
  assert.doesNotMatch(terkait, /href="\/tips\/waspada-demam-pada-anak"/, 'tips yang sedang dibuka tidak muncul di terkait');
  assert.strictEqual((await minta('/tips/tidak-ada')).status, 404);
});

test('Beranda menampilkan tiga tips pilihan dan menu Tips setelah Layanan', async () => {
  const h = await (await minta('/')).text();
  const bagian = h.split('id="judul-tips"')[1].split('</section>')[0];
  for (const n of PILIHAN_BERANDA) assert.match(bagian, new RegExp(`href="/tips/${TIPS.find(t => t.no === n).slug}"`));
  assert.match(bagian, /href="\/tips">Lihat Semua Tips/);
  assert.match(h, /href="\/layanan"[^>]*>Layanan<\/a><a href="\/tips"[^>]*>Tips<\/a>/);
});
