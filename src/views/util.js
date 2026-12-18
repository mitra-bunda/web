'use strict';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rupiah = (n) => 'Rp' + Math.round(Number(n) || 0).toLocaleString('id-ID');
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
// Tanggal tampil selalu WIB, tidak bergantung zona waktu server (Cloudflare berjalan dalam UTC).
const tgl = (s) => { if (!s) return '-'; const d = String(s).length <= 10 ? new Date(s + 'T00:00:00Z') : new Date(Date.parse(String(s).replace(' ', 'T') + 'Z') + 7 * 3600e3); return `${d.getUTCDate()} ${BULAN[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
module.exports = { esc, rupiah, tgl };
