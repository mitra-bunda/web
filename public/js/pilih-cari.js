/* Daftar pilihan yang bisa dicari. Setiap <select> dengan lebih dari BATAS opsi
   (atau ber-atribut data-cari) diberi kolom ketik dan daftar hasil. Nilai tetap
   tersimpan di <select> asli sehingga formulir, validasi, dan skrip lain tidak berubah.
   Tambahkan data-tanpa-cari pada <select> yang tidak perlu dicari. */
(function () {
  'use strict';
  var BATAS = 8;
  var urut = 0;

  function normal(t) {
    return (t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
  }

  function pasang(sel) {
    if (sel.dataset.cariAktif || sel.multiple || sel.hasAttribute('data-tanpa-cari')) return;
    if (!sel.hasAttribute('data-cari') && sel.options.length <= BATAS) return;
    sel.dataset.cariAktif = '1';
    var id = 'pc-' + (++urut);

    var wadah = document.createElement('div');
    wadah.className = 'pilih-cari';
    var masukan = document.createElement('input');
    masukan.type = 'text';
    masukan.className = 'pilih-cari__masukan';
    masukan.setAttribute('role', 'combobox');
    masukan.setAttribute('aria-autocomplete', 'list');
    masukan.setAttribute('aria-expanded', 'false');
    masukan.setAttribute('aria-controls', id + '-daftar');
    masukan.autocomplete = 'off';
    masukan.spellcheck = false;
    masukan.placeholder = sel.dataset.cariPlaceholder || 'Ketik untuk mencari';
    var label = sel.labels && sel.labels[0];
    if (sel.getAttribute('aria-label')) masukan.setAttribute('aria-label', sel.getAttribute('aria-label'));
    else if (label) {
      var judul = label.contains(sel) ? label.querySelector('span, b, strong') : label;
      masukan.setAttribute('aria-label', ((judul || label).textContent || '').trim());
    }
    var daftar = document.createElement('ul');
    daftar.className = 'pilih-cari__daftar';
    daftar.id = id + '-daftar';
    daftar.setAttribute('role', 'listbox');
    daftar.hidden = true;
    var info = document.createElement('p');
    info.className = 'pilih-cari__info';
    info.setAttribute('aria-live', 'polite');

    sel.parentNode.insertBefore(wadah, sel);
    wadah.appendChild(masukan);
    wadah.appendChild(daftar);
    wadah.appendChild(info);
    wadah.appendChild(sel);
    sel.classList.add('pilih-cari__asli');
    sel.tabIndex = -1;
    sel.setAttribute('aria-hidden', 'true');

    var aktif = -1;
    var hasil = [];

    function teksTerpilih() {
      var o = sel.selectedOptions[0];
      return o && o.value !== '' ? o.textContent.trim() : '';
    }
    function sinkron() {
      masukan.value = teksTerpilih();
      masukan.disabled = sel.disabled;
      masukan.required = false;
    }
    function tutup() {
      daftar.hidden = true;
      masukan.setAttribute('aria-expanded', 'false');
      masukan.removeAttribute('aria-activedescendant');
      aktif = -1;
    }
    function sorot(i) {
      var item = daftar.children;
      if (aktif >= 0 && item[aktif]) item[aktif].classList.remove('pilih-cari__item--aktif');
      aktif = i;
      if (i >= 0 && item[i]) {
        item[i].classList.add('pilih-cari__item--aktif');
        masukan.setAttribute('aria-activedescendant', item[i].id);
        item[i].scrollIntoView({ block: 'nearest' });
      }
    }
    function isi(kata) {
      var q = normal(kata).split(' ').filter(Boolean);
      daftar.textContent = '';
      hasil = [];
      var grupTerakhir = null;
      for (var i = 0; i < sel.options.length; i++) {
        var o = sel.options[i];
        if (o.disabled || o.hidden) continue;
        var teks = o.textContent.trim();
        var grup = o.parentNode.tagName === 'OPTGROUP' ? o.parentNode.label : '';
        var cocok = normal(teks + ' ' + grup + ' ' + (o.dataset.kata || ''));
        if (q.some(function (k) { return cocok.indexOf(k) < 0; })) continue;
        if (grup && grup !== grupTerakhir) {
          var g = document.createElement('li');
          g.className = 'pilih-cari__grup';
          g.setAttribute('role', 'presentation');
          g.textContent = grup;
          daftar.appendChild(g);
          grupTerakhir = grup;
        }
        var li = document.createElement('li');
        li.className = 'pilih-cari__item';
        li.id = id + '-o' + i;
        li.setAttribute('role', 'option');
        li.setAttribute('aria-selected', o.selected && o.value !== '' ? 'true' : 'false');
        li.dataset.indeks = i;
        li.textContent = teks || 'Kosong';
        daftar.appendChild(li);
        hasil.push(li);
      }
      info.textContent = hasil.length ? '' : 'Tidak ada yang cocok. Coba kata lain.';
      daftar.hidden = !hasil.length;
      masukan.setAttribute('aria-expanded', hasil.length ? 'true' : 'false');
      aktif = -1;
    }
    function pilih(li) {
      sel.selectedIndex = Number(li.dataset.indeks);
      sel.dispatchEvent(new Event('input', { bubbles: true }));
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      sinkron();
      tutup();
      info.textContent = '';
    }
    function indeksDaftar(li) { return Array.prototype.indexOf.call(daftar.children, li); }

    masukan.addEventListener('focus', function () { masukan.select(); isi(''); });
    masukan.addEventListener('input', function () { isi(masukan.value); });
    masukan.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (daftar.hidden) isi('');
        var pos = hasil.indexOf(daftar.children[aktif]);
        pos = e.key === 'ArrowDown' ? Math.min(pos + 1, hasil.length - 1) : Math.max(pos - 1, 0);
        if (hasil[pos]) sorot(indeksDaftar(hasil[pos]));
      } else if (e.key === 'Enter') {
        if (!daftar.hidden) {
          e.preventDefault();
          var li = daftar.children[aktif] && daftar.children[aktif].getAttribute('role') === 'option' ? daftar.children[aktif] : hasil.length === 1 ? hasil[0] : null;
          if (li) pilih(li);
        }
      } else if (e.key === 'Escape') {
        if (!daftar.hidden) { e.preventDefault(); tutup(); sinkron(); }
      } else if (e.key === 'Tab') { tutup(); sinkron(); }
    });
    daftar.addEventListener('pointerdown', function (e) { e.preventDefault(); });
    daftar.addEventListener('click', function (e) {
      var li = e.target.closest('[role="option"]');
      if (li) pilih(li);
    });
    masukan.addEventListener('blur', function () {
      setTimeout(function () {
        if (wadah.contains(document.activeElement)) return;
        // Ketikan yang persis sama dengan satu opsi langsung dipilih.
        if (masukan.value && masukan.value !== teksTerpilih() && hasil.length === 1) pilih(hasil[0]);
        tutup(); sinkron();
      }, 120);
    });
    sel.addEventListener('change', sinkron);
    sel.addEventListener('focus', function () { masukan.focus(); });
    sel.addEventListener('invalid', function () { masukan.setAttribute('aria-invalid', 'true'); masukan.focus(); });
    sel.addEventListener('change', function () { if (sel.value) masukan.removeAttribute('aria-invalid'); });
    // Skrip lain dapat mengubah opsi (mis. daftar diisi ulang); tampilan ikut diperbarui.
    new MutationObserver(sinkron).observe(sel, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });
    if (sel.form) sel.form.addEventListener('reset', function () { setTimeout(sinkron, 0); });
    sinkron();
  }

  function pindai(akar) {
    if (akar.tagName === 'SELECT') pasang(akar);
    if (akar.querySelectorAll) [].forEach.call(akar.querySelectorAll('select'), pasang);
  }

  function mulai() {
    pindai(document);
    new MutationObserver(function (m) {
      m.forEach(function (r) { [].forEach.call(r.addedNodes, function (n) { if (n.nodeType === 1) pindai(n); }); });
    }).observe(document.body, { childList: true, subtree: true });
  }
  window.PilihCari = { pasang: pasang };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mulai); else mulai();
})();
