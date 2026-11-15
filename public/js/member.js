'use strict';

const tombolSandi = document.querySelector('.m-tampil-sandi');
if (tombolSandi) {
  const medan = tombolSandi.form.querySelectorAll('input[type="password"]');
  tombolSandi.hidden = false;
  tombolSandi.addEventListener('click', () => {
    const tampil = tombolSandi.getAttribute('aria-pressed') === 'false';
    tombolSandi.setAttribute('aria-pressed', String(tampil));
    for (const input of medan) input.type = tampil ? 'text' : 'password';
  });
}

// Dashboard Customer: laci menu di HP, sembunyikan menu di desktop.
(function () {
  const sisi = document.getElementById('md-sisi');
  if (!sisi) return;
  document.documentElement.classList.add('md-js');
  const buka = document.querySelector('.md-buka-menu');
  const tirai = document.querySelector('.md-tirai');
  const ciut = document.querySelector('.md-ciutkan');
  const tata = document.querySelector('.md-tata');
  const hp = window.matchMedia('(max-width: 899px)');
  buka.hidden = false; ciut.hidden = false;
  function setLaci(b) {
    sisi.classList.toggle('buka', b);
    tirai.hidden = !b;
    buka.setAttribute('aria-expanded', String(b));
    buka.setAttribute('aria-label', b ? 'Tutup menu' : 'Buka menu');
    if (b) { const f = sisi.querySelector('a, summary'); if (f) f.focus(); } else buka.focus();
  }
  function setCiut(c, simpan) {
    tata.classList.toggle('ciut', c);
    document.body.classList.toggle('md-ciut', c);
    ciut.setAttribute('aria-expanded', String(!c));
    buka.setAttribute('aria-expanded', String(!c));
    if (simpan) { try { localStorage.setItem('md-ciut', c ? '1' : '0'); } catch (e) {} (c ? buka : ciut).focus(); }
  }
  let awal = false; try { awal = localStorage.getItem('md-ciut') === '1'; } catch (e) {}
  if (awal) setCiut(true, false);
  buka.addEventListener('click', () => { if (hp.matches) setLaci(!sisi.classList.contains('buka')); else setCiut(false, true); });
  ciut.addEventListener('click', () => setCiut(true, true));
  tirai.addEventListener('click', () => setLaci(false));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && sisi.classList.contains('buka')) setLaci(false); });
  sisi.addEventListener('click', (e) => { if (hp.matches && e.target.closest('a[href^="/"], a[href^="#"]')) { sisi.classList.remove('buka'); tirai.hidden = true; buka.setAttribute('aria-expanded', 'false'); } });
})();

// Syarat kata sandi: tandai yang sudah terpenuhi saat pengguna mengetik.
(function () {
  var uji = {
    panjang: function (s) { return s.length >= 8; },
    huruf: function (s) { return /[A-Za-z]/.test(s); },
    angka: function (s) { return /\d/.test(s); },
    spesial: function (s) { return /[!@#$%^&*_-]/.test(s); },
  };
  document.querySelectorAll('[data-syarat-untuk]').forEach(function (daftar) {
    var input = document.getElementById(daftar.getAttribute('data-syarat-untuk'));
    if (!input) return;
    var butir = daftar.querySelectorAll('[data-aturan]');
    function segarkan() {
      butir.forEach(function (li) {
        var ok = uji[li.getAttribute('data-aturan')](input.value);
        li.classList.toggle('ok', ok);
        li.setAttribute('aria-label', li.textContent + (ok ? ', terpenuhi' : ', belum terpenuhi'));
      });
    }
    input.addEventListener('input', segarkan);
    segarkan();
  });
})();

// Salin nomor rekening pada informasi pembayaran.
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-salin]');
  if (!t) return;
  const teks = t.getAttribute('data-salin');
  const selesai = () => { const asli = t.textContent; t.textContent = 'Tersalin'; t.setAttribute('data-tersalin', ''); setTimeout(() => { t.textContent = asli; t.removeAttribute('data-tersalin'); }, 2000); };
  if (navigator.clipboard) navigator.clipboard.writeText(teks).then(selesai, () => {});
});
