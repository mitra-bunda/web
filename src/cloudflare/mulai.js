'use strict';
// Menyiapkan platform Cloudflare lalu memuat aplikasi (server node:http + rute) sekali per Durable Object.
const { DatabaseDO } = require('./sqlite-do');

let app = null;
module.exports = function mulai(ctx, env) {
  if (app) {
    globalThis.__MB_CF__.db.gantiStorage(ctx.storage);
    globalThis.__MB_CF__.storage = ctx.storage;
    return app;
  }
  if (env.CF_VERSION_METADATA && env.CF_VERSION_METADATA.id) process.env.VERSI_ASET = env.CF_VERSION_METADATA.id.replace(/-/g, '');
  globalThis.__MB_CF__ = { db: new DatabaseDO(ctx.storage), storage: ctx.storage, port: 8080 };
  require('../server');
  app = { jadwal: () => require('../cadangan').cekJadwalSekali() };
  return app;
};
