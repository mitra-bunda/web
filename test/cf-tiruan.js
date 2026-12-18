'use strict';
// Tiruan ctx.storage Durable Object di atas node:sqlite, untuk menjalankan seluruh uji dengan jalur kode
// Cloudflare (UJI_CF=1 npm test). Meniru aturan DO: BEGIN/SAVEPOINT ditolak, transaksi lewat transactionSync,
// BLOB keluar sebagai ArrayBuffer, kursor punya toArray()/one().
const { DatabaseSync } = require('node:sqlite');

function buatStorage(lokasi) {
  const d = new DatabaseSync(lokasi);
  d.exec('PRAGMA foreign_keys = ON;');
  const keluar = (r) => { for (const k in r) if (r[k] instanceof Uint8Array) r[k] = r[k].buffer.slice(r[k].byteOffset, r[k].byteOffset + r[k].byteLength); return r; };
  const masuk = (v) => (v instanceof ArrayBuffer ? new Uint8Array(v) : v);
  const sql = {
    exec(q, ...b) {
      if (/^\s*(BEGIN|COMMIT|ROLLBACK|SAVEPOINT|RELEASE)\b/i.test(q)) throw new Error('To execute a transaction, please use the state.storage.transactionSync() API.');
      if (/^\s*PRAGMA\s+(journal_mode|busy_timeout|foreign_keys)\b/im.test(q)) throw new Error('PRAGMA tidak diizinkan di Durable Object.');
      let baris;
      if (!b.length && /;\s*\S/.test(q.replace(/'[^']*'/g, ''))) { d.exec(q); baris = []; }
      else baris = d.prepare(q).all(...b.map(masuk)).map(keluar);
      return { toArray: () => baris, one: () => { if (baris.length !== 1) throw new Error('Expected exactly one result'); return baris[0]; }, [Symbol.iterator]: () => baris[Symbol.iterator](), rowsWritten: 0 };
    },
  };
  let dalam = 0;
  return {
    sql,
    transactionSync(fn) {
      if (dalam) return fn();
      d.exec('BEGIN'); dalam++;
      try { const h = fn(); d.exec('COMMIT'); return h; } catch (e) { d.exec('ROLLBACK'); throw e; } finally { dalam--; }
    },
  };
}
module.exports = { buatStorage };
