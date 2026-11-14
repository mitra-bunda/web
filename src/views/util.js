'use strict';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rupiah = (n) => 'Rp' + Math.round(Number(n) || 0).toLocaleString('id-ID');
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const tgl = (s) => { if (!s) return '-'; const d = new Date(String(s).length <= 10 ? s + 'T00:00:00' : s.replace(' ', 'T') + 'Z'); return `${d.getDate()} ${BULAN[d.getMonth()]} ${d.getFullYear()}`; };
module.exports = { esc, rupiah, tgl };
