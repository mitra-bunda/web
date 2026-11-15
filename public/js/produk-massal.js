// Pilih banyak produk lalu Tampilkan/Sembunyikan sekaligus.
(function () {
  var semua = document.getElementById('pilih-semua');
  var form = document.getElementById('form-massal');
  if (!semua || !form) return;
  var kotak = Array.prototype.slice.call(document.querySelectorAll('.pilih-produk'));
  var label = document.getElementById('jumlah-dipilih');
  var tombol = form.querySelectorAll('button[name="aksi"]');
  function segarkan() {
    var n = kotak.filter(function (k) { return k.checked; }).length;
    semua.checked = n > 0 && n === kotak.length;
    semua.indeterminate = n > 0 && n < kotak.length;
    label.textContent = n + ' dipilih';
    for (var i = 0; i < tombol.length; i++) tombol[i].disabled = n === 0;
    form.dataset.konfirmasi = 'Ubah status tampil di situs untuk ' + n + ' produk yang dicentang? Produk wajib resep tetap tidak tampil.';
  }
  semua.addEventListener('change', function () {
    kotak.forEach(function (k) { k.checked = semua.checked; });
    segarkan();
  });
  kotak.forEach(function (k) { k.addEventListener('change', segarkan); });
  segarkan();
})();
