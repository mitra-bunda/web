'use strict';
// Pengganti DatabaseSync (node:sqlite) di atas SQL API Durable Object (ctx.storage.sql), sama-sama sinkron,
// sehingga seluruh kode bisnis tetap memakai db.prepare(...).get/all/run/iterate tanpa perubahan.

const PRAGMA_ABAI = /^\s*PRAGMA\s+(journal_mode|busy_timeout|foreign_keys|synchronous)\b[^;]*;?/gim;

function nilaiMasuk(v) {
  if (v === undefined) throw new TypeError('Parameter SQL tidak boleh undefined.');
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'bigint') return Number(v);
  if (v instanceof Uint8Array) return v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength);
  return v;
}
function barisKeluar(o) {
  const h = Object.create(null);
  for (const k in o) { const v = o[k]; h[k] = v instanceof ArrayBuffer ? Buffer.from(v) : v; }
  return h;
}

class PernyataanDO {
  constructor(db, teks) { this.db = db; this.teks = teks; }
  _jalan(p) { return this.db.sql.exec(this.teks, ...p.map(nilaiMasuk)); }
  get(...p) {
    const c = this._jalan(p);
    if (/^\s*(SELECT|WITH|PRAGMA)\b/i.test(this.teks)) { for (const r of c) return barisKeluar(r); return undefined; }
    const semua = c.toArray(); // pernyataan tulis (mis. RETURNING) dijalankan sampai selesai
    return semua.length ? barisKeluar(semua[0]) : undefined;
  }
  all(...p) { return this._jalan(p).toArray().map(barisKeluar); }
  *iterate(...p) { for (const r of this._jalan(p)) yield barisKeluar(r); }
  run(...p) {
    const c = this._jalan(p); for (const _ of c); // habiskan kursor (mis. RETURNING)
    const r = this.db.sql.exec('SELECT changes() c, last_insert_rowid() id').one();
    return { changes: r.c, lastInsertRowid: r.id };
  }
}

class DatabaseDO {
  constructor(storage) { this.gantiStorage(storage); }
  // Durable Object bisa dibuat ulang di isolate yang sama (mis. setelah tidak aktif); objek database ini
  // dipakai seluruh modul, jadi cukup storage-nya yang diganti ke milik instans terbaru.
  gantiStorage(storage) { this.storage = storage; this.sql = storage.sql; }
  exec(teks) {
    const bersih = String(teks).replace(PRAGMA_ABAI, '').trim();
    if (bersih) for (const _ of this.sql.exec(bersih));
  }
  prepare(teks) {
    if (/^\s*VACUUM\b/i.test(teks)) throw new Error('VACUUM tidak tersedia di server Cloudflare.');
    return new PernyataanDO(this, teks);
  }
  transaksi(fn) { return this.storage.transactionSync(fn); }
  close() {}
}

module.exports = { DatabaseDO };
