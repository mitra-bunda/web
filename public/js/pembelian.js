(function(){
  var form=document.getElementById('form-beli');if(!form)return;
  var wadah=document.getElementById('daftar-baris'),templat=document.getElementById('templat-baris');
  var rupiah=function(n){return 'Rp'+Math.round(n).toLocaleString('id-ID');};
  var angka=function(v){return Number(String(v||'').replace(/[^\d]/g,''))||0;};

  function hitung(){
    var t=0,nilai=function(b,n){var x=b.querySelector('[name="'+n+'"]');return x?angka(x.value):0;};wadah.querySelectorAll('.baris-beli').forEach(function(b){t+=nilai(b,'jumlah[]')*nilai(b,'harga[]');});
    if(form.elements.mode_ppn){
      var barisPpn=Array.from(wadah.querySelectorAll('[name="ppn_baris[]"]'));
      var ppn=barisPpn.some(function(x){return x.value.trim()!=='';})
        ?barisPpn.reduce(function(n,x){return n+angka(x.value);},0):angka(form.elements.ppn.value);
      t+=angka(form.elements.ongkir.value)-angka(form.elements.diskon_faktur.value);
      if(form.elements.mode_ppn.value==='terpisah')t+=ppn;
    }
    var tot=document.getElementById('perkiraan-total');if(tot)tot.textContent=rupiah(t);
    var hapus=wadah.querySelectorAll('.baris-beli__hapus');hapus.forEach(function(h){h.disabled=hapus.length===1;});
  }
  function tambah(){var f=templat.content.firstElementChild.cloneNode(true);wadah.appendChild(f);f.querySelector('select').focus();hitung();return f;}
  document.getElementById('tambah-baris').addEventListener('click',tambah);
  form.addEventListener('input',hitung);
  wadah.addEventListener('change',function(e){
    if(e.target.matches('[name="produk_id[]"]')){var o=e.target.selectedOptions[0],h=e.target.closest('.baris-beli').querySelector('[name="harga[]"]');if(h&&o&&o.dataset.harga&&!h.value&&!form.elements.mode_ppn)h.value=o.dataset.harga;hitung();}
  });
  wadah.addEventListener('click',function(e){var b=e.target.closest('.baris-beli__hapus');if(b&&!b.disabled){b.closest('.baris-beli').remove();hitung();}});

  /* pemasok baru hanya tampil bila tidak memilih pemasok; tempo mengikuti cara bayar */
  var sel=form.querySelector('[name=pemasok_id]'),mb=document.getElementById('medan-pemasok-baru');
  var cara=document.getElementById('cara-bayar'),mt=document.getElementById('medan-tempo');
  function atur(){if(sel&&mb){mb.hidden=!!sel.value;mb.querySelector('input').required=!sel.value;}if(cara&&mt)mt.hidden=cara.value!=='utang';}
  if(sel)sel.addEventListener('change',atur);if(cara)cara.addEventListener('change',atur);atur();
  hitung();

  /* pindai barcode: kamera, foto, atau ketik angka (public/js/barcode.js) */
  var tPindai=document.getElementById('pindai-barcode');
  if(!tPindai||!window.PembacaBarcode)return;
  tPindai.hidden=false;
  tPindai.addEventListener('click',function(){
    PembacaBarcode.pindai(function(kode){
      var opsi=[].find.call(templat.content.querySelectorAll('option[data-kode]'),function(o){return PembacaBarcode.samaKode(o.dataset.kode,kode);});
      if(!opsi)return {berhasil:false,pesan:'Kode '+kode+' belum terdaftar. Isi kode ini di Kode atau Barcode pada data produk.'};
      var kosong=[].find.call(wadah.querySelectorAll('[name="produk_id[]"]'),function(s){return !s.value;})||tambah().querySelector('select');
      kosong.value=opsi.value;kosong.dispatchEvent(new Event('change',{bubbles:true}));
      var jml=kosong.closest('.baris-beli').querySelector('[name="jumlah[]"]');setTimeout(function(){if(jml)jml.focus();},50);
      return {tutup:true,pesan:''};
    });
  });
})();
