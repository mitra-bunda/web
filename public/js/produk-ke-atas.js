'use strict';

const tombolKeAtas = document.querySelector('.produk-ke-atas');
const judulProduk = document.getElementById('awal-produk');

if (tombolKeAtas && judulProduk) {
  const perbaruiTombol = () => {
    if (document.activeElement !== tombolKeAtas) {
      tombolKeAtas.hidden = window.scrollY < 480;
    }
  };

  window.addEventListener('scroll', perbaruiTombol, { passive: true });
  window.addEventListener('pageshow', perbaruiTombol);
  tombolKeAtas.addEventListener('blur', perbaruiTombol);

  tombolKeAtas.addEventListener('click', () => {
    judulProduk.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
    perbaruiTombol();
  });

  perbaruiTombol();
}
