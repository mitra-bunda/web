'use strict';
// Animasi hero selalu aktif (keputusan pemilik: animasi berkelanjutan, tanpa jeda).
for (const hero of document.querySelectorAll('[data-hero-gerak]')) hero.classList.add('gerak-aktif');
