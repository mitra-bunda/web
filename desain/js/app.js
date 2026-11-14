(function(){
  var root=document.documentElement;
  var btn=document.getElementById('sakelar-tema');
  function label(){btn.setAttribute('aria-label',root.dataset.tema==='gelap'?'Ganti ke tema terang':'Ganti ke tema gelap');}
  if(btn){label();btn.addEventListener('click',function(){
    if(root.dataset.tema==='gelap')root.removeAttribute('data-tema');else root.dataset.tema='gelap';
    try{localStorage.setItem('mb-tema',root.dataset.tema||'terang');}catch(e){}
    label();});}

  function sorot(wadah,sel){
    if(!wadah)return;var s=wadah.querySelector(sel),a=wadah.querySelector('a[aria-current="page"]');
    if(!s||!a)return;
    function atur(){s.style.width=a.offsetWidth+'px';s.style.transform='translateX('+a.offsetLeft+'px)';}
    atur();addEventListener('resize',atur);
  }
  sorot(document.querySelector('.nav-atas'),'.nav-atas__sorot');
  sorot(document.querySelector('.menu-bawah__isi'),'.menu-bawah__sorot');

  var toast=document.querySelector('.toast'),tm;
  function kabar(t){toast.textContent=t;toast.classList.add('tampil');clearTimeout(tm);tm=setTimeout(function(){toast.classList.remove('tampil');},2600);}
  document.querySelectorAll('.cek').forEach(function(c){c.addEventListener('click',function(){
    var on=c.getAttribute('aria-pressed')!=='true';c.setAttribute('aria-pressed',on);
    kabar(on?'Ditandai sudah diminum':'Tanda dibatalkan');});});
})();
