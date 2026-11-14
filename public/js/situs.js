'use strict';
// Animasi muncul saat digulir (selalu aktif sesuai keputusan pemilik).
if ('IntersectionObserver' in window) {
  const amati = new IntersectionObserver((entri) => {
    for (const item of entri) if (item.isIntersecting) { item.target.classList.add('terlihat'); amati.unobserve(item.target); }
  }, { threshold: 0.08 });
  document.querySelectorAll('.s-bagian h2, .s-lead, .s-layanan li, .s-produk__kartu, .s-cari, .s-kategori, [data-muncul], .s-lokasi > div, .s-foto-lokasi').forEach((el, i) => {
    el.classList.add('muncul'); el.style.transitionDelay = (i % 6) * 70 + 'ms'; amati.observe(el);
  });
}
