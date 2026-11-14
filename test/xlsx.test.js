'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const zlib = require('node:zlib');
const { siap, tutup, minta, masuk } = require('./bantu');
before(siap); after(tutup);
const { uraiCsv, buatXlsx } = require('../src/xlsx');

function isiZip(buf) { // baca berkas "stored" dari ZIP
  const o = {}; let i = 0;
  while (buf.readUInt32LE(i) === 0x04034b50) {
    const crc = buf.readUInt32LE(i + 14), uk = buf.readUInt32LE(i + 18), n = buf.readUInt16LE(i + 26), x = buf.readUInt16LE(i + 28);
    const nama = buf.subarray(i + 30, i + 30 + n).toString(); const d = buf.subarray(i + 30 + n + x, i + 30 + n + x + uk);
    assert.strictEqual(zlib.crc32(d), crc, nama); o[nama] = d.toString(); i += 30 + n + x + uk;
  }
  return o;
}

test('uraiCsv menangani BOM, kutip, pemisah, dan pengaman formula', () => {
  assert.deepStrictEqual(uraiCsv('﻿a;"b;c"\r\n"x""y";\'=1+1'), [['a', 'b;c'], ['x"y', '=1+1']]);
});

test('xlsx valid: angka sebagai angka, teks dan rumus sebagai teks', () => {
  const f = isiZip(buatXlsx([['Nama', 'Nilai'], ['A & B <c>', '1500'], ['=SUM(A1)', '007']]));
  const s = f['xl/worksheets/sheet1.xml'];
  assert.match(s, /<c r="B2"><v>1500<\/v><\/c>/);
  assert.match(s, /A &amp; B &lt;c&gt;/);
  assert.match(s, /t="inlineStr"><is><t xml:space="preserve">=SUM\(A1\)/);
  assert.match(s, /<t xml:space="preserve">007</);
  assert.ok(f['[Content_Types].xml'] && f['xl/workbook.xml'] && f['xl/styles.xml']);
});

test('setiap ekspor .csv admin tersedia sebagai .xlsx dan tetap wajib login', async () => {
  const { kuki } = await masuk();
  const r = await minta('/admin/produk/ekspor.xlsx', { headers: { cookie: kuki } });
  assert.strictEqual(r.status, 200);
  assert.match(r.headers.get('content-type'), /spreadsheetml/);
  assert.match(r.headers.get('content-disposition'), /\.xlsx"/);
  assert.ok(isiZip(Buffer.from(await r.arrayBuffer()))['xl/worksheets/sheet1.xml']);
  assert.strictEqual((await minta('/admin/produk/ekspor.xlsx')).status, 303);
  const k = await minta('/admin/keuangan/ekspor.xlsx', { headers: { cookie: kuki } });
  assert.strictEqual(k.status, 200);
});
