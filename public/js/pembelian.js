(function(){
  var form=document.getElementById('form-beli');if(!form)return;
  var wadah=document.getElementById('daftar-baris'),templat=document.getElementById('templat-baris');
  var rupiah=function(n){return 'Rp'+Math.round(n).toLocaleString('id-ID');};
  var angka=function(v){return Number(String(v||'').replace(/[^\d]/g,''))||0;};

  function hitung(){
    var t=0;wadah.querySelectorAll('.baris-beli').forEach(function(b){t+=angka(b.querySelector('[name="jumlah[]"]').value)*angka(b.querySelector('[name="harga[]"]').value);});
    if(form.elements.mode_ppn){
      var barisPpn=Array.from(wadah.querySelectorAll('[name="ppn_baris[]"]'));
      var ppn=barisPpn.some(function(x){return x.value.trim()!=='';})
        ?barisPpn.reduce(function(n,x){return n+angka(x.value);},0):angka(form.elements.ppn.value);
      t+=angka(form.elements.ongkir.value)-angka(form.elements.diskon_faktur.value);
      if(form.elements.mode_ppn.value==='terpisah')t+=ppn;
    }
    document.getElementById('perkiraan-total').textContent=rupiah(t);
    var hapus=wadah.querySelectorAll('.baris-beli__hapus');hapus.forEach(function(h){h.disabled=hapus.length===1;});
  }
  function tambah(){var f=templat.content.firstElementChild.cloneNode(true);wadah.appendChild(f);f.querySelector('select').focus();hitung();return f;}
  document.getElementById('tambah-baris').addEventListener('click',tambah);
  form.addEventListener('input',hitung);
  wadah.addEventListener('change',function(e){
    if(e.target.matches('[name="produk_id[]"]')){var o=e.target.selectedOptions[0],h=e.target.closest('.baris-beli').querySelector('[name="harga[]"]');if(o&&o.dataset.harga&&!h.value&&!form.elements.mode_ppn)h.value=o.dataset.harga;hitung();}
  });
  wadah.addEventListener('click',function(e){var b=e.target.closest('.baris-beli__hapus');if(b&&!b.disabled){b.closest('.baris-beli').remove();hitung();}});

  /* pemasok baru hanya tampil bila tidak memilih pemasok; tempo mengikuti cara bayar */
  var sel=form.querySelector('[name=pemasok_id]'),mb=document.getElementById('medan-pemasok-baru');
  var cara=document.getElementById('cara-bayar'),mt=document.getElementById('medan-tempo');
  function atur(){mb.hidden=!!sel.value;mb.querySelector('input').required=!sel.value;mt.hidden=cara.value!=='utang';}
  sel.addEventListener('change',atur);cara.addEventListener('change',atur);atur();
  hitung();

  /* pindai barcode dengan kamera (BarcodeDetector; tombol disembunyikan bila peramban tidak mendukung) */
  var tPindai=document.getElementById('pindai-barcode'),dlg=document.getElementById('dialog-pindai'),video=document.getElementById('video-pindai'),st=document.getElementById('status-pindai');
  if(!('BarcodeDetector' in window)||!navigator.mediaDevices)return;
  tPindai.hidden=false;var aliran=null,jalan=false;
  function berhenti(){jalan=false;if(aliran){aliran.getTracks().forEach(function(t){t.stop();});aliran=null;}}
  dlg.addEventListener('close',berhenti);
  tPindai.addEventListener('click',function(){
    var det=new BarcodeDetector();dlg.showModal();st.textContent='Arahkan kamera ke barcode produk.';
    navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}}).then(function(s){aliran=s;video.srcObject=s;return video.play();}).then(function(){
      jalan=true;(function cek(){if(!jalan)return;det.detect(video).then(function(h){
        if(h.length){var kode=h[0].rawValue,opsi=templat.content.querySelector('option[data-kode="'+CSS.escape(kode)+'"]');
          if(!opsi){st.textContent='Kode '+kode+' belum terdaftar di produk.';setTimeout(cek,1200);return;}
          var kosong=[].find.call(wadah.querySelectorAll('[name="produk_id[]"]'),function(s){return !s.value;})||tambah().querySelector('select');
          kosong.value=opsi.value;kosong.dispatchEvent(new Event('change',{bubbles:true}));
          berhenti();dlg.close();kosong.closest('.baris-beli').querySelector('[name="jumlah[]"]').focus();return;}
        requestAnimationFrame(cek);}).catch(function(){requestAnimationFrame(cek);});})();
    }).catch(function(){st.textContent='Kamera tidak dapat dibuka. Periksa izin kamera di peramban.';});
  });
})();
