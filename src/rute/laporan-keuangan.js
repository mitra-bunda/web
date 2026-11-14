'use strict';
const { esc, rupiah, tgl } = require('../views/util');
const { hariIni } = require('./produk');

const GERAK = '<link rel="stylesheet" href="/aset/css/gerak-keuangan.css">';
const KEPALA = GERAK + '<link rel="stylesheet" href="/aset/css/cetak.css"><script src="/aset/js/cetak-laporan.js" defer></script>';

function tanggalSah(nilai) {
  if (!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(nilai || '')) return false;
  const tanggal = new Date(nilai + 'T00:00:00Z');
  return Number.isFinite(+tanggal) && tanggal.toISOString().slice(0, 10) === nilai;
}

function periode(query) {
  const hari = hariIni();
  const awal = query.get('awal') ?? hari.slice(0, 8) + '01';
  const akhir = query.get('akhir') ?? hari;
  if (!tanggalSah(awal) || !tanggalSah(akhir) || awal > akhir) return null;
  return { awal, akhir };
}

function medanTanggal(nama, label, nilai) {
  return `<label class="medan"><span>${label}</span><input type="date" name="${nama}" value="${esc(nilai)}" required></label>`;
}

function saring(aksi, medan) {
  return `<form class="adm-panel formulir tanpa-cetak" method="get" action="${aksi}">
    <div class="formulir__grid">${medan}</div>
    <div class="formulir__aksi"><button class="tombol tombol--sekunder">Tampilkan</button></div>
  </form>`;
}

function judulLaporan(judul, cakupan, csv, aksi = '') {
  return `<div class="adm-judul laporan-judul">
    <div><div class="kop-cetak"><img src="/aset/img/logo-96.png" alt="" width="48" height="48">Apotek Mitra Bunda</div>
      <h1>${esc(judul)}</h1><p>${esc(cakupan)}</p></div>
    <div class="baris-aksi tanpa-cetak">${aksi}
      ${csv ? `<a class="tombol tombol--sekunder" href="${esc(csv)}">Unduh CSV</a>` : ''}
      <button class="tombol tombol--sekunder" type="button" data-cetak hidden>Cetak</button>
    </div></div>`;
}

function tabel(judul, kolom, baris, total, sumber) {
  const format = ([, tipe], nilai) => tipe === 'bukti' && /^KM-\d+$/.test(nilai) ?
    `<a href="/admin/keuangan/bukti/${nilai.slice(3)}">${esc(nilai)}</a>` :
    tipe === 'rp' ? (nilai === null ? '-' : rupiah(nilai)) : tipe === 'tgl' && tanggalSah(nilai) ? esc(tgl(nilai)) : esc(nilai);
  const sel = (r) => kolom.map((k, i) => `<td${k[1] === 'rp' ? ' class="laporan-angka"' : ''}>${i === 1 && sumber?.get(r[1]) ? `<a href="${esc(sumber.get(r[1]))}" aria-label="Buka transaksi asal jurnal ${esc(r[1])}">${esc(r[1])}</a>` : format(k, r[i])}</td>`).join('');
  return `<section class="adm-panel laporan-panel"><h2 class="sub-judul">${esc(judul)}</h2>
    ${!baris.length ? '<div class="kosong"><img src="/aset/img/logo-96.png" alt=""><h3>Belum Ada Catatan</h3><p>Belum ada transaksi pada periode ini. Coba pilih periode lain.</p></div>' : ''}
    ${baris.length ? `<div class="laporan-gulir" role="region" tabindex="0" aria-label="${esc(judul)}">
      <table class="laporan-tabel"><thead><tr>${kolom.map(([nama]) => `<th scope="col">${esc(nama)}</th>`).join('')}</tr></thead>
      <tbody>${baris.map(r => `<tr>${sel(r)}</tr>`).join('')}</tbody>
      ${total ? `<tfoot><tr>${sel(total)}</tr></tfoot>` : ''}</table></div>` : ''}
    </section>`;
}

function csv(res, nama, kolom, baris, total) {
  const sel = (v) => {
    let nilai = String(v ?? '');
    if (typeof v === 'string' && /^(?:\s*[=+\-@]|[\t\r\n])/.test(nilai)) nilai = "'" + nilai;
    return /[;"\r\n]/.test(nilai) ? '"' + nilai.replace(/"/g, '""') + '"' : nilai;
  };
  const data = [kolom.map(([label]) => label), ...baris];
  if (total) data.push(total);
  res.unduh('\uFEFF' + data.map(r => r.map(sel).join(';')).join('\r\n'), nama + '.csv', 'text/csv; charset=utf-8');
}

module.exports = { GERAK, KEPALA, tanggalSah, periode, medanTanggal, saring, judulLaporan, tabel, csv };
