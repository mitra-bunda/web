(function(){
  var akar=document.documentElement;

  /* Kompatibilitas tema lama; antarmuka baru hanya menggunakan tema terang. */
  akar.removeAttribute('data-tema');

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
  function setLaci(b){if(!laci||!bLaci)return;laci.classList.toggle('buka',b);laci.setAttribute('aria-hidden',String(!b));bLaci.setAttribute('aria-expanded',String(b));
    if(b){var f=laci.querySelector('a');f&&f.focus();}else bLaci.focus();}
  if(bLaci){bLaci.addEventListener('click',function(){setLaci(true);});
    laci.querySelector('[data-tutup]').addEventListener('click',function(){setLaci(false);});
    document.addEventListener('keydown',function(e){if(!laci.classList.contains('buka'))return;
      if(e.key==='Escape'){e.preventDefault();setLaci(false);return;}
      if(e.key!=='Tab')return;
      var fokus=Array.from(laci.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled])')).filter(function(el){return el.getClientRects().length>0;});
      if(!fokus.length)return;
      if(e.shiftKey&&document.activeElement===fokus[0]){e.preventDefault();fokus[fokus.length-1].focus();}
      else if(!e.shiftKey&&document.activeElement===fokus[fokus.length-1]){e.preventDefault();fokus[0].focus();}
    });}

  /* ringkas sidebar */
  var bR=document.getElementById('ciutkan'),adm=document.querySelector('.adm');
  if(bR&&adm)bR.addEventListener('click',function(){var r=adm.classList.toggle('ringkas');bR.setAttribute('aria-label',r?'Lebarkan menu':'Ringkas menu');bR.setAttribute('aria-expanded',String(!r));});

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
    dlg.addEventListener('close',function h(){dlg.removeEventListener('close',h);if(dlg.returnValue==='ya'){f.dataset.lolos='1';if(f.requestSubmit)f.requestSubmit(submitter || undefined);else f.submit();}}, {once:true});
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

