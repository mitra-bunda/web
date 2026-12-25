'use strict';
// Salin tautan formulir penilaian ke papan klip.
document.querySelectorAll('[data-salin]').forEach(function (tombol) {
  var asli = tombol.textContent;
  tombol.addEventListener('click', function () {
    var kabar = function (teks) { tombol.textContent = teks; setTimeout(function () { tombol.textContent = asli; }, 2000); };
    if (!navigator.clipboard) return kabar('Salin Manual dari Tautan');
    navigator.clipboard.writeText(tombol.dataset.salin).then(function () { kabar('Tautan Disalin'); }, function () { kabar('Salin Manual dari Tautan'); });
  });
});
