// Titik masuk Cloudflare Workers. Seluruh aplikasi berjalan di satu Durable Object ("utama") yang memiliki
// database SQLite sendiri, sehingga kode sinkron node:sqlite tetap bisa dipakai lewat src/cloudflare/sqlite-do.js.
import { DurableObject } from 'cloudflare:workers';
import { handleAsNodeRequest } from 'cloudflare:node';
import mulai from './mulai.js';

export class Apotek extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => { this.app = mulai(ctx, env); });
  }
  fetch(request) { return handleAsNodeRequest(8080, request); }
  async jadwal() { return this.app.jadwal(); }
}

// Lokasi pertama kali objek dibuat menentukan servernya; apac = Asia Pasifik (dekat Indonesia).
const objek = (env) => env.APOTEK.get(env.APOTEK.idFromName('utama'), { locationHint: 'apac' });

export default {
  fetch(request, env) { return objek(env).fetch(request); },
  scheduled(event, env, ctx) { ctx.waitUntil(objek(env).jadwal()); },
};
