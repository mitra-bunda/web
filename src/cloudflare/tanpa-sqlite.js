'use strict';
// Pengganti node:sqlite saat dibundel untuk Cloudflare (lihat "alias" di wrangler.jsonc). Tidak pernah dipanggil:
// di Cloudflare database memakai src/cloudflare/sqlite-do.js.
class DatabaseSync { constructor() { throw new Error('node:sqlite tidak tersedia di Cloudflare.'); } }
module.exports = { DatabaseSync };
