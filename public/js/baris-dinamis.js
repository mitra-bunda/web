/* Baris formulir yang bisa ditambah dan dihapus.
   Wadah: [data-baris-wadah], templat: <template data-baris-templat>, tombol: [data-baris-tambah].
   Tombol hapus di dalam baris memakai kelas .baris-jurnal__hapus. Baris terakhir dikosongkan, tidak dihapus. */
(function () {
  'use strict';
  document.querySelectorAll('[data-baris-wadah]').forEach(function (wadah) {
    var form = wadah.closest('form');
    var templat = form.querySelector('template[data-baris-templat]');
    var tambah = form.querySelector('[data-baris-tambah]');
    if (!templat || !tambah) return;
    tambah.addEventListener('click', function () {
      var b = templat.content.firstElementChild.cloneNode(true);
      wadah.appendChild(b);
      var s = b.querySelector('select, input'); if (s) s.focus();
    });
    wadah.addEventListener('click', function (e) {
      var h = e.target.closest('.baris-jurnal__hapus');
      if (!h) return;
      var baris = h.closest('fieldset');
      if (wadah.children.length > 1) baris.remove();
      else baris.querySelectorAll('input, select').forEach(function (i) { i.value = ''; i.dispatchEvent(new Event('change', { bubbles: true })); });
    });
  });
})();
