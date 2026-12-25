// Pesan validasi formulir dalam bahasa Indonesia, menggantikan pesan bawaan peramban.
(function () {
  function pesan(el) {
    var v = el.validity;
    var nama = '';
    var label = el.labels && el.labels[0];
    if (label) nama = (label.childNodes[0] && label.childNodes[0].nodeType === 3 ? label.childNodes[0].textContent : label.textContent).trim();
    if (v.valueMissing) {
      if (el.type === 'checkbox') return 'Centang kotak ini untuk melanjutkan.';
      if (el.type === 'radio') return 'Pilih salah satu jawaban.';
      if (el.tagName === 'SELECT') return 'Pilih salah satu ' + (nama ? nama.toLowerCase() : 'opsi') + '.';
      if (el.type === 'file') return 'Pilih berkas terlebih dahulu.';
      return (nama ? nama : 'Kolom ini') + ' wajib diisi.';
    }
    if (v.tooShort) return 'Minimal ' + el.minLength + ' karakter (sekarang ' + el.value.length + ').';
    if (v.tooLong) return 'Maksimal ' + el.maxLength + ' karakter.';
    if (v.typeMismatch) return el.type === 'email' ? 'Masukkan alamat email yang valid.' : el.type === 'url' ? 'Masukkan alamat situs yang valid.' : 'Format isian tidak sesuai.';
    if (v.patternMismatch) return el.title || 'Format isian tidak sesuai.';
    if (v.rangeUnderflow) return 'Nilai minimal ' + el.min + '.';
    if (v.rangeOverflow) return 'Nilai maksimal ' + el.max + '.';
    if (v.stepMismatch) return 'Masukkan bilangan bulat.';
    if (v.badInput) return 'Masukkan angka yang valid.';
    return '';
  }
  document.addEventListener('invalid', function (e) {
    var el = e.target;
    if (!el || !el.setCustomValidity) return;
    el.setCustomValidity('');
    if (!el.validity.valid) el.setCustomValidity(pesan(el));
  }, true);
  function bersihkan(e) { var el = e.target; if (el && el.setCustomValidity) el.setCustomValidity(''); }
  document.addEventListener('input', bersihkan, true);
  document.addEventListener('change', bersihkan, true);
})();
