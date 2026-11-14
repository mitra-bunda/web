'use strict';

for (const hero of document.querySelectorAll('[data-hero-gerak]')) {
  const tombol = hero.querySelector('[data-jeda-gerak]');
  const preferensi = window.matchMedia('(prefers-reduced-motion: reduce)');
  let jeda = false;

  function perbarui() {
    hero.classList.toggle('gerak-aktif', !preferensi.matches);
    hero.classList.toggle('gerak-jeda', jeda);
    tombol.hidden = preferensi.matches;
    tombol.textContent = jeda ? 'Lanjutkan Animasi' : 'Jeda Animasi';
  }

  tombol.addEventListener('click', () => {
    jeda = !jeda;
    perbarui();
  });
  preferensi.addEventListener('change', perbarui);
  perbarui();
}
