'use strict';

function bilangan(nilai, label) {
  const teks = String(nilai ?? '').trim();
  const n = Number(teks.replace(/\./g, ''));
  if (!/^(?:\d*|\d{1,3}(?:\.\d{3})+)$/.test(teks) || !Number.isSafeInteger(n)) throw new Error(label + ' harus berupa rupiah bulat.');
  return n;
}

// Alokasi proporsional dengan sisa terbesar. Total rupiah tetap sama dengan faktur.
function alokasi(total, bobot) {
  if (!Number.isSafeInteger(total) || total < 0 || !Array.isArray(bobot) || !bobot.length ||
      bobot.some(n => !Number.isSafeInteger(n) || n < 0)) {
    throw new Error('Alokasi biaya membutuhkan nilai rupiah dan bobot bulat nonnegatif.');
  }
  const jumlah = bobot.reduce((a, b) => a + BigInt(b), 0n);
  if (!total) return bobot.map(() => 0);
  if (!jumlah) throw new Error('Biaya faktur membutuhkan barang dengan nilai pembelian positif.');
  const bagian = bobot.map((n, i) => {
    const nilai = BigInt(n) * BigInt(total);
    return { i, rupiah: Number(nilai / jumlah), sisa: nilai % jumlah };
  });
  const kurang = total - bagian.reduce((a, b) => a + b.rupiah, 0);
  for (const b of [...bagian].sort((a, b) => a.sisa === b.sisa ? a.i - b.i : a.sisa > b.sisa ? -1 : 1).slice(0, kurang)) b.rupiah++;
  return bagian.map(b => b.rupiah);
}

module.exports = { bilangan, alokasi };
