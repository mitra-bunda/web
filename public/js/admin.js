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
    var hemat=false;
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

  var dlg=document.getElementById('dialog-konfirmasi');
  /* Admin meninjau tindakan sebelum mengirim formulir perubahan. */
  var disetujui=null, menunggu=null;
  document.addEventListener('submit',function(e){
    var f=e.target;
    if(!(f instanceof HTMLFormElement)||f.method!=='post'||e.defaultPrevented)return;
    if(disetujui===f)return;
    var submitter=e.submitter;
    var aksi=submitter&&(submitter.getAttribute('aria-label')||submitter.textContent.trim())||'Simpan Perubahan';
    var keluar=f.dataset.konfirmasi==='keluar';
    var pesan=keluar?'Sesi di perangkat ini akan berakhir.':f.dataset.konfirmasi||'Periksa isian, lalu konfirmasi untuk menerapkan perubahan.';
    function kirim(){
      disetujui=f;
      try{f.requestSubmit(submitter||undefined);}finally{disetujui=null;}
    }
    if(!dlg||typeof dlg.showModal!=='function'){
      if(window.confirm(aksi+'? '+pesan))kirim();
      return;
    }
    if(menunggu)return;
    menunggu=f;
    document.getElementById('judul-konfirmasi').textContent=aksi+'?';
    document.getElementById('teks-konfirmasi').textContent=pesan;
    document.getElementById('ya-konfirmasi').textContent=keluar?'Logout':'Ya, Lanjutkan';
    dlg.returnValue='';
    dlg.showModal();
    dlg.addEventListener('close',function(){
      menunggu=null;
      if(dlg.returnValue==='ya')kirim();
    },{once:true});
  });

  /* Filter yang dapat dilipat tanpa mengubah parameter atau submit backend. */
  document.querySelectorAll('[data-filter-target]').forEach(function(tombol){
    var id=tombol.getAttribute('data-filter-target');
    var panel=id&&document.getElementById(id);
    if(!panel)return;
    tombol.setAttribute('aria-controls',id);
    tombol.setAttribute('aria-expanded',String(!panel.hidden));
    tombol.addEventListener('click',function(){
      panel.hidden=!panel.hidden;
      tombol.setAttribute('aria-expanded',String(!panel.hidden));
      if(!panel.hidden){var pertama=panel.querySelector('input,select,button');if(pertama)pertama.focus();}
    });
  });

  /* pratinjau foto produk */
  var mf=document.getElementById('masukan-foto'),pf=document.getElementById('pratinjau-foto');
  var urlFoto=null;
  if(mf&&pf)mf.addEventListener('change',function(){
    var b=mf.files&&mf.files[0];if(!b)return;
    if(b.size>5*1024*1024){mf.value='';kabar('Foto maksimal 5 MB.');return;}
    if(urlFoto)URL.revokeObjectURL(urlFoto);
    urlFoto=URL.createObjectURL(b);
    var img=document.createElement('img');img.alt='Pratinjau foto produk';img.src=urlFoto;pf.replaceChildren(img);
  });

  var toast=document.querySelector('.toast'),tm;
  function kabar(t){if(!toast)return;toast.textContent=t;toast.classList.add('tampil');clearTimeout(tm);tm=setTimeout(function(){toast.classList.remove('tampil');},2800);}
})();

