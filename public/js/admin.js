(function(){
  var akar=document.documentElement;

  /* tema dengan transisi lingkaran dari tombol */
  var tTema=document.getElementById('sakelar-tema');
  function label(){tTema.setAttribute('aria-label',akar.dataset.tema==='gelap'?'Ganti ke tema terang':'Ganti ke tema gelap');}
  function ganti(){
    if(akar.dataset.tema==='gelap')akar.removeAttribute('data-tema');else akar.dataset.tema='gelap';
    try{localStorage.setItem('mb-tema',akar.dataset.tema||'terang');}catch(e){}
    label();
  }
  if(tTema){label();tTema.addEventListener('click',function(){
    var r=tTema.getBoundingClientRect();
    akar.style.setProperty('--ux',(r.left+r.width/2)+'px');
    akar.style.setProperty('--uy',(r.top+r.height/2)+'px');
    var hemat=matchMedia('(prefers-reduced-motion: reduce)').matches;
    if(document.startViewTransition&&!hemat)document.startViewTransition(ganti);else ganti();
  });}

  /* sorotan menu yang meluncur */
  function sorot(wadah,selS,sumbu){
    if(!wadah)return;var s=wadah.querySelector(selS),a=wadah.querySelector('a[aria-current="page"]');
    if(!s||!a)return;
    function atur(){
      if(sumbu==='y'){s.style.height=a.offsetHeight+'px';s.style.transform='translateY('+a.offsetTop+'px)';}
      else{s.style.width=a.offsetWidth+'px';s.style.transform='translateX('+a.offsetLeft+'px)';}
    }
    atur();addEventListener('resize',atur);
  }
  document.querySelectorAll('.adm-menu').forEach(function(m){sorot(m,'.adm-menu__sorot','y');});
  sorot(document.querySelector('.menu-bawah__isi'),'.menu-bawah__sorot','x');

  /* submenu pengaturan */
  document.querySelectorAll('.sakelar-sub').forEach(function(b){b.addEventListener('click',function(){
    var buka=b.getAttribute('aria-expanded')!=='true';b.setAttribute('aria-expanded',buka);
    document.getElementById(b.getAttribute('aria-controls')).hidden=!buka;
  });});

  /* laci menu HP */
  var laci=document.getElementById('laci'),bLaci=document.getElementById('buka-laci');
  function setLaci(b){laci.classList.toggle('buka',b);laci.setAttribute('aria-hidden',!b);bLaci.setAttribute('aria-expanded',b);
    if(b){var f=laci.querySelector('a');f&&f.focus();}else bLaci.focus();}
  if(bLaci){bLaci.addEventListener('click',function(){setLaci(true);});
    laci.querySelector('[data-tutup]').addEventListener('click',function(){setLaci(false);});
    document.addEventListener('keydown',function(e){if(e.key==='Escape'&&laci.classList.contains('buka'))setLaci(false);});}

  /* ringkas sidebar */
  var bR=document.getElementById('ciutkan'),adm=document.querySelector('.adm');
  if(bR)bR.addEventListener('click',function(){var r=adm.classList.toggle('ringkas');bR.setAttribute('aria-label',r?'Lebarkan menu':'Ringkas menu');});

  /* dialog konfirmasi untuk semua formulir bertanda data-konfirmasi */
  var dlg=document.getElementById('dialog-konfirmasi');
  document.querySelectorAll('form[data-konfirmasi]').forEach(function(f){f.addEventListener('submit',function(e){
    if(f.dataset.lolos==='1'||!dlg||!dlg.showModal)return;
    e.preventDefault();
    var submitter=e.submitter;
    var t=f.dataset.konfirmasi;
    document.getElementById('teks-konfirmasi').textContent=t==='keluar'?'Sesi Anda akan diakhiri di perangkat ini.':t;
    document.getElementById('judul-konfirmasi').textContent=t==='keluar'?'Logout dari Panel Admin?':'Konfirmasi';
    document.getElementById('ya-konfirmasi').textContent=t==='keluar'?'Logout':'Lanjutkan';
    dlg.returnValue='';dlg.showModal();
    dlg.addEventListener('close',function h(){dlg.removeEventListener('close',h);if(dlg.returnValue==='ya'){f.dataset.lolos='1';f.requestSubmit?f.requestSubmit(submitter || undefined):f.submit();}});
  });});

  /* pratinjau foto produk */
  var mf=document.getElementById('masukan-foto'),pf=document.getElementById('pratinjau-foto');
  if(mf&&pf)mf.addEventListener('change',function(){
    var b=mf.files&&mf.files[0];if(!b)return;
    if(b.size>5*1024*1024){mf.value='';kabar('Foto maksimal 5 MB.');return;}
    var img=document.createElement('img');img.alt='';img.src=URL.createObjectURL(b);pf.replaceChildren(img);
  });

  var toast=document.querySelector('.toast'),tm;
  function kabar(t){if(!toast)return;toast.textContent=t;toast.classList.add('tampil');clearTimeout(tm);tm=setTimeout(function(){toast.classList.remove('tampil');},2800);}
})();

