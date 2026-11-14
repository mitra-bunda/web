'use strict';

const pilihanGerak = window.matchMedia('(prefers-reduced-motion: no-preference)');
if ('IntersectionObserver' in window && pilihanGerak.matches) {
  const amati = new IntersectionObserver((entri) => {
    for (const item of entri) {
      if (!item.isIntersecting) continue;
      item.target.classList.add('terlihat');
      amati.unobserve(item.target);
    }
  }, { threshold: 0.05 });
  for (const elemen of document.querySelectorAll('.s-bagian h2, .s-lead, .s-layanan li, .s-produk__kartu, .s-cari, .s-kategori, [data-muncul], .s-lokasi > div, .s-foto-lokasi, .s-kaki')) {
    amati.observe(elemen);
  }
}
