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
