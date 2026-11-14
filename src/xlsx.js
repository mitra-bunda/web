'use strict';
// Penulis .xlsx minimal tanpa dependensi: satu sheet, ZIP metode "stored", CRC32 dari node:zlib.
// Angka (bilangan bulat/desimal tanpa nol di depan) ditulis sebagai angka; lainnya sebagai teks sebaris.
const zlib = require('node:zlib');

const xml = (s) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
const kolom = (i) => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
const angka = (v) => typeof v === 'number' || (typeof v === 'string' && /^-?(0|[1-9]\d{0,14})(\.\d+)?$/.test(v));

function sheet(baris) {
  const lebar = baris.reduce((m, r) => r.map((v, i) => Math.max(m[i] || 8, Math.min(60, String(v ?? '').length + 2))), []);
  const isi = baris.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => {
    const ref = kolom(ci) + (ri + 1); const gaya = ri === 0 ? ' s="1"' : '';
    if (v === null || v === undefined || v === '') return '';
    return angka(v) && ri > 0 ? `<c r="${ref}"${gaya}><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"${gaya}><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
  }).join('')}</row>`).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`
    + `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
    + `<cols>${lebar.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${isi}</sheetData></worksheet>`;
}

function zip(berkas) {
  const lokal = [], pusat = []; let ofs = 0;
  for (const [nama, teks] of berkas) {
    const n = Buffer.from(nama), d = Buffer.from(teks), crc = zlib.crc32(d);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt32LE(crc, 14); h.writeUInt32LE(d.length, 18); h.writeUInt32LE(d.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt32LE(crc, 16); c.writeUInt32LE(d.length, 20); c.writeUInt32LE(d.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(ofs, 42);
    lokal.push(h, n, d); pusat.push(c, n); ofs += 30 + n.length + d.length;
  }
  const p = Buffer.concat(pusat), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(berkas.length, 8); e.writeUInt16LE(berkas.length, 10); e.writeUInt32LE(p.length, 12); e.writeUInt32LE(ofs, 16);
  return Buffer.concat([...lokal, p, e]);
}

function buatXlsx(baris, namaSheet = 'Laporan') {
  const ns = 'http://schemas.openxmlformats.org/';
  return zip([
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="${ns}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${ns}package/2006/relationships"><Relationship Id="rId1" Type="${ns}officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="${ns}spreadsheetml/2006/main" xmlns:r="${ns}officeDocument/2006/relationships"><sheets><sheet name="${xml(namaSheet.slice(0, 31).replace(/[\\/?*[\]:]/g, ' '))}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${ns}package/2006/relationships"><Relationship Id="rId1" Type="${ns}officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${ns}officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="${ns}spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>`],
    ['xl/worksheets/sheet1.xml', sheet(baris)],
  ]);
}

// Urai CSV buatan aplikasi (pemisah ;, kutip ganda, BOM) menjadi larik baris.
function uraiCsv(teks) {
  teks = String(teks).replace(/^﻿/, '');
  const baris = []; let r = [], sel = '', kutip = false;
  for (let i = 0; i < teks.length; i++) {
    const c = teks[i];
    if (kutip) { if (c === '"') { if (teks[i + 1] === '"') { sel += '"'; i++; } else kutip = false; } else sel += c; }
    else if (c === '"') kutip = true;
    else if (c === ';') { r.push(sel); sel = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && teks[i + 1] === '\n') i++; r.push(sel); baris.push(r); r = []; sel = ''; }
    else sel += c;
  }
  if (sel !== '' || r.length) { r.push(sel); baris.push(r); }
  // Kembalikan pengaman formula CSV ('=...) menjadi teks apa adanya; xlsx menyimpannya sebagai teks, bukan rumus.
  return baris.map(x => x.map(v => (/^'[=+\-@]/.test(v) ? v.slice(1) : v)));
}

module.exports = { buatXlsx, uraiCsv };
