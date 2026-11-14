/* tombol ke atas: muncul setelah halaman digulir, langsung kembali ke atas dari posisi mana pun */
(function(){
  var b=document.createElement('button');
  b.type='button';b.className='ke-atas';b.setAttribute('aria-label','Kembali ke Atas');b.title='Kembali ke Atas';
  b.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
  document.body.appendChild(b);
  function cek(){b.classList.toggle('tampil',window.scrollY>320);}
  window.addEventListener('scroll',cek,{passive:true});cek();
  b.addEventListener('click',function(){window.scrollTo({top:0,behavior:'smooth'});var f=document.querySelector('h1');if(f){f.setAttribute('tabindex','-1');setTimeout(function(){f.focus({preventScroll:true});},500);}});
})();
