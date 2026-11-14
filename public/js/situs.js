(function(){
  var akar=document.documentElement,t=document.getElementById('sakelar-tema');
  function label(){t.setAttribute('aria-label',akar.dataset.tema==='gelap'?'Ganti ke tema terang':'Ganti ke tema gelap');}
  if(t){label();t.addEventListener('click',function(){
    var ganti=function(){if(akar.dataset.tema==='gelap')akar.removeAttribute('data-tema');else akar.dataset.tema='gelap';try{localStorage.setItem('mb-tema',akar.dataset.tema||'terang');}catch(e){}label();};
    if(document.startViewTransition&&!matchMedia('(prefers-reduced-motion: reduce)').matches)document.startViewTransition(ganti);else ganti();});}
  /* munculkan bagian saat digulir */
  if('IntersectionObserver' in window&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
    var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('terlihat');io.unobserve(e.target);}});},{rootMargin:'0px 0px -10% 0px'});
    document.querySelectorAll('.s-layanan li,.s-produk__kartu').forEach(function(el){el.classList.add('muncul');io.observe(el);});
  }
})();
