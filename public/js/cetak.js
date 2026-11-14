'use strict';
for (const tombol of document.querySelectorAll('[data-cetak]')) {
  tombol.hidden = false;
  tombol.addEventListener('click', () => window.print());
}
