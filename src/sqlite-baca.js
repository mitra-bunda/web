'use strict';
// Pembaca berkas database SQLite (format 3) tanpa dependensi, hanya baca. Dipakai untuk memulihkan
// cadangan .db (dari Railway atau Google Drive) di server Cloudflare yang tidak punya node:sqlite.
// Mendukung tabel ber-rowid (b-tree tabel, halaman overflow). Tabel WITHOUT ROWID ditolak.

function bacaVarint(buf, i) {
  let n = 0n;
  for (let k = 0; k < 8; k++) {
    const b = buf[i + k];
    n = (n << 7n) | BigInt(b & 0x7f);
    if (!(b & 0x80)) return [n, i + k + 1];
  }
  n = (n << 8n) | BigInt(buf[i + 8]);
  return [n, i + 9];
}
const angka = (big) => {
  const n = BigInt.asIntN(64, big);
  if (n > BigInt(Number.MAX_SAFE_INTEGER) || n < BigInt(Number.MIN_SAFE_INTEGER)) throw new Error('Bilangan di luar jangkauan aman.');
  return Number(n);
};

function bukaSqlite(buf) {
  if (!Buffer.isBuffer(buf)) buf = Buffer.from(buf);
  if (buf.length < 512 || buf.subarray(0, 16).toString('latin1') !== 'SQLite format 3\u0000') throw new Error('Berkas bukan database SQLite.');
  let ukuran = buf.readUInt16BE(16); if (ukuran === 1) ukuran = 65536;
  const cadangan = buf[20];
  const U = ukuran - cadangan;
  if (buf.readUInt32BE(56) !== 1) throw new Error('Database harus berenkode UTF-8.');
  const hal = (n) => {
    const awal = (n - 1) * ukuran;
    if (n < 1 || awal + ukuran > buf.length) throw new Error(`Halaman ${n} di luar berkas.`);
    return buf.subarray(awal, awal + ukuran);
  };

  function payload(h, i, P) {
    const X = U - 35;
    if (P <= X) return h.subarray(i, i + P);
    const M = Math.floor(((U - 12) * 32) / 255) - 23;
    const K = M + ((P - M) % (U - 4));
    const lokal = K <= X ? K : M;
    const bagian = [h.subarray(i, i + lokal)];
    let sisa = P - lokal, berikut = h.readUInt32BE(i + lokal), jaga = 0;
    while (sisa > 0) {
      if (!berikut || ++jaga > 1e6) throw new Error('Rantai overflow rusak.');
      const o = hal(berikut);
      const ambil = Math.min(sisa, U - 4);
      bagian.push(o.subarray(4, 4 + ambil));
      sisa -= ambil; berikut = o.readUInt32BE(0);
    }
    return Buffer.concat(bagian);
  }

  function rekam(p) {
    let [hdr, i] = bacaVarint(p, 0); hdr = Number(hdr);
    const tipe = [];
    while (i < hdr) { const [t, j] = bacaVarint(p, i); tipe.push(Number(t)); i = j; }
    let o = hdr; const nilai = [];
    for (const t of tipe) {
      if (t === 0) nilai.push(null);
      else if (t >= 1 && t <= 6) {
        const n = [0, 1, 2, 3, 4, 6, 8][t];
        let v = 0n; for (let k = 0; k < n; k++) v = (v << 8n) | BigInt(p[o + k]);
        if (p[o] & 0x80) v -= 1n << BigInt(8 * n);
        nilai.push(angka(v)); o += n;
      } else if (t === 7) { nilai.push(p.readDoubleBE(o)); o += 8; }
      else if (t === 8) nilai.push(0);
      else if (t === 9) nilai.push(1);
      else if (t >= 12 && t % 2 === 0) { const n = (t - 12) / 2; nilai.push(Buffer.from(p.subarray(o, o + n))); o += n; }
      else if (t >= 13) { const n = (t - 13) / 2; nilai.push(p.subarray(o, o + n).toString('utf8')); o += n; }
      else throw new Error('Tipe kolom tidak dikenal.');
    }
    return nilai;
  }

  // Menelusuri b-tree tabel mulai halaman akar, menghasilkan [rowid, nilai[]] berurutan.
  function* telusur(akar) {
    const tumpuk = [akar]; let jaga = 0;
    while (tumpuk.length) {
      if (++jaga > 1e7) throw new Error('Struktur b-tree rusak.');
      const n = tumpuk.pop();
      const h = hal(n);
      const d = n === 1 ? 100 : 0;
      const jenis = h[d];
      const jumlah = h.readUInt16BE(d + 3);
      if (jenis === 0x05) {
        const anak = [];
        for (let c = 0; c < jumlah; c++) anak.push(h.readUInt32BE(h.readUInt16BE(d + 12 + c * 2)));
        anak.push(h.readUInt32BE(d + 8));
        for (let k = anak.length - 1; k >= 0; k--) tumpuk.push(anak[k]);
      } else if (jenis === 0x0d) {
        for (let c = 0; c < jumlah; c++) {
          let i = h.readUInt16BE(d + 8 + c * 2);
          let P, rowid; [P, i] = bacaVarint(h, i); [rowid, i] = bacaVarint(h, i);
          yield [angka(rowid), rekam(payload(h, i, Number(P)))];
        }
      } else throw new Error(`Jenis halaman ${jenis} tidak didukung di halaman ${n}.`);
    }
  }

  const skema = [...telusur(1)].map(([, v]) => ({ type: v[0], name: v[1], tbl_name: v[2], rootpage: v[3], sql: v[4] }));
  const tabel = skema.filter(s => s.type === 'table' && !/^sqlite_/i.test(s.name));
  for (const t of tabel) if (/\)\s*WITHOUT\s+ROWID\s*;?\s*$/i.test(t.sql || '')) throw new Error(`Tabel ${t.name} (WITHOUT ROWID) tidak didukung.`);

  return {
    tabel: tabel.map(t => ({ nama: t.name, sql: t.sql, ...kolomDari(t.sql) })),
    *baris(nama) {
      const t = tabel.find(x => x.name === nama); if (!t) throw new Error(`Tabel ${nama} tidak ada.`);
      const { ipk } = kolomDari(t.sql);
      for (const [rowid, v] of telusur(t.rootpage)) { if (ipk >= 0 && ipk < v.length && v[ipk] === null) v[ipk] = rowid; yield v; }
    },
  };
}

// Nama kolom dari CREATE TABLE dan indeks kolom INTEGER PRIMARY KEY (alias rowid).
function kolomDari(sql) {
  const a = sql.indexOf('('), b = sql.lastIndexOf(')');
  const isi = sql.slice(a + 1, b);
  const bagian = []; let dalam = 0, kutip = null, mulai = 0;
  for (let i = 0; i < isi.length; i++) {
    const c = isi[i];
    if (kutip) { if (c === kutip) kutip = null; continue; }
    if (c === "'" || c === '"' || c === '`') kutip = c;
    else if (c === '[') kutip = ']';
    else if (c === '(') dalam++;
    else if (c === ')') dalam--;
    else if (c === ',' && !dalam) { bagian.push(isi.slice(mulai, i)); mulai = i + 1; }
  }
  bagian.push(isi.slice(mulai));
  const kolom = []; let ipk = -1;
  for (let def of bagian) {
    def = def.replace(/--[^\n]*/g, '').trim(); if (!def) continue;
    if (/^(CONSTRAINT|PRIMARY\s+KEY|UNIQUE|CHECK|FOREIGN\s+KEY)\b/i.test(def)) continue;
    const m = /^(?:"((?:[^"]|"")+)"|`([^`]+)`|\[([^\]]+)\]|([^\s]+))\s*(.*)$/s.exec(def);
    const nama = (m[1] ? m[1].replace(/""/g, '"') : m[2] || m[3] || m[4]);
    if (/^INTEGER\s+PRIMARY\s+KEY\b(?!\s+DESC)/i.test(m[5])) ipk = kolom.length;
    kolom.push(nama);
  }
  return { kolom, ipk };
}

module.exports = { bukaSqlite, kolomDari };
