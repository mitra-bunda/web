/* Formulir jurnal: tambah/hapus baris dan ringkasan total debit/kredit.
   Hanya membantu tampilan; keseimbangan tetap diperiksa di server. */
(function () {
  'use strict';
  var wadah = document.querySelector('[data-jurnal-baris]');
  if (!wadah) return;
  var templat = document.getElementById('templat-baris-jurnal');
  var ringkas = document.querySelector('[data-jurnal-total]');
  var angka = function (v) { var t = String(v || '').replace(/\./g, '').trim(); return /^\d+$/.test(t) ? Number(t) : 0; };
  var rp = function (n) { return 'Rp' + n.toLocaleString('id-ID'); };

  function hitung() {
    var d = 0, k = 0;
    wadah.querySelectorAll('[name="debit[]"]').forEach(function (i) { d += angka(i.value); });
    wadah.querySelectorAll('[name="kredit[]"]').forEach(function (i) { k += angka(i.value); });
    if (!d && !k) { ringkas.textContent = ''; return; }
    var selisih = d - k;
    ringkas.dataset.status = selisih ? 'selisih' : 'seimbang';
    ringkas.textContent = 'Debit ' + rp(d) + ', kredit ' + rp(k) + (selisih ? '. Selisih ' + rp(Math.abs(selisih)) + '.' : '. Seimbang.');
  }
  function tambah() {
    var f = templat.content.firstElementChild.cloneNode(true);
    wadah.appendChild(f);
    var s = f.querySelector('select'); if (s) s.focus();
    hitung();
  }
  document.querySelector('[data-tambah-baris]').addEventListener('click', tambah);
  wadah.addEventListener('click', function (e) {
    var b = e.target.closest('.baris-jurnal__hapus');
    if (!b) return;
    if (wadah.querySelectorAll('.baris-jurnal').length <= 2) {
      b.closest('.baris-jurnal').querySelectorAll('input').forEach(function (i) { i.value = ''; });
    } else b.closest('.baris-jurnal').remove();
    hitung();
  });
  wadah.addEventListener('input', function (e) {
    // Satu baris hanya boleh debit atau kredit; isian lawannya dikosongkan.
    var n = e.target.name;
    if ((n === 'debit[]' || n === 'kredit[]') && angka(e.target.value)) {
      var lawan = e.target.closest('.baris-jurnal').querySelector(n === 'debit[]' ? '[name="kredit[]"]' : '[name="debit[]"]');
      if (lawan) lawan.value = '';
    }
    hitung();
  });
  hitung();
})();
