'use strict';
// Setiap tautan ekspor .csv di panel admin juga mendapat versi Excel (.xlsx) yang dibuat di server.
document.querySelectorAll('a[href*=".csv"]').forEach((a) => {
  const url = new URL(a.getAttribute('href'), location.href);
  if (!url.pathname.endsWith('.csv')) return;
  const xlsx = new URL(url); xlsx.pathname = url.pathname.replace(/\.csv$/, '.xlsx');
  if (/excel/i.test(a.textContent)) { a.href = xlsx.pathname + xlsx.search; a.textContent = a.textContent.trim() + ' (.xlsx)'; return; }
  const b = document.createElement('a');
  b.className = a.className || 'tombol tombol--sekunder';
  b.href = xlsx.pathname + xlsx.search;
  b.textContent = a.textContent.replace(/CSV/i, 'Excel').trim() === a.textContent.trim() ? 'Unduh Excel' : a.textContent.replace(/CSV/i, 'Excel').trim();
  a.after(b);
});
