'use strict';
// Aturan harga: harga pokok = harga beli PBF (+ PPN masukan bila harga faktur belum termasuk PPN),
// harga jual = harga pokok × (1 + margin), dibulatkan ke atas. Apotek non-PKP: PPN dari PBF menjadi bagian harga pokok.
const { pengaturan } = require('./db');

const marginDefault = () => Number(pengaturan('harga.margin', process.env.MARGIN_DEFAULT || '18')) || 0;
const tarifPpn = () => Number(pengaturan('harga.ppn', process.env.PPN_PEMBELIAN || '11')) || 0;
const pembulatan = () => Math.max(1, Number(pengaturan('harga.pembulatan', '100')) || 100);

const denganPpn = (harga) => Math.round(harga * (1 + tarifPpn() / 100));
function hargaJual(pokok, margin) {
  const m = margin == null || margin === '' ? marginDefault() : Number(margin);
  const b = pembulatan();
  return Math.ceil(Math.round(pokok * (1 + m / 100)) / b) * b;
}
const marginNyata = (pokok, jual) => (pokok > 0 ? Math.round(((jual - pokok) / pokok) * 1000) / 10 : 0);

module.exports = { marginDefault, tarifPpn, pembulatan, denganPpn, hargaJual, marginNyata };
