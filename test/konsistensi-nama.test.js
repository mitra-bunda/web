'use strict';
// Nama menu samping, menu bawah, dan submenu Pengaturan harus sama dengan judul halaman tujuannya.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { siap, tutup, minta, masuk } = require('./bantu');
before(siap); after(tutup);

const teks = (s) => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

test('label menu admin sama dengan judul halaman dan <title>', async () => {
  const { kuki } = await masuk();
  const h = await (await minta('/admin', { headers: { cookie: kuki } })).text();
  const sidebar = h.slice(h.indexOf('<nav class="adm-menu"'), h.indexOf('</nav>', h.indexOf('<nav class="adm-menu"')));
  const bawah = h.slice(h.indexOf('class="menu-bawah'), h.indexOf('</nav>', h.indexOf('class="menu-bawah')));
  const tautan = (blok) => [...blok.matchAll(/<a href="(\/admin[^"#]*)"[^>]*>([\s\S]*?)<\/a>/g)].map(m => [m[1], teks(m[2])]);
  const menu = tautan(sidebar), menuBawah = tautan(bawah);
  assert.ok(menu.length >= 12 && menuBawah.length === 5);
  const namaMenu = new Map(menu);
  for (const [href, nama] of menuBawah) assert.strictEqual(nama, namaMenu.get(href), `menu bawah ${href}: "${nama}" berbeda dari menu samping "${namaMenu.get(href)}"`);
  for (const [href, nama] of menu) {
    if (href === '/admin') continue; // Dashboard memakai sapaan sebagai judul
    const hal = await (await minta(href, { headers: { cookie: kuki } })).text();
    const judul = /<title>([^|<]+)/.exec(hal)[1].trim();
    const h1 = teks((/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(hal) || ['', ''])[1]).replace(/\s\d+$/, '');
    if (href === '/admin/akuntansi') continue; // Akuntansi membuka laporan pertama (Jurnal Umum) dengan tab laporan
    assert.strictEqual(h1, nama, `${href}: judul halaman "${h1}" berbeda dari menu "${nama}"`);
    assert.strictEqual(judul, nama, `${href}: <title> "${judul}" berbeda dari menu "${nama}"`);
  }
  assert.doesNotMatch(h, />\s*Titipan\s*</, 'menu memakai Konsinyasi, bukan Titipan');
  assert.doesNotMatch(h, /Logout|Login/, 'akun memakai Masuk/Keluar');
});
