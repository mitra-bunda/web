(function(){
  var form=document.getElementById('form-kasir');if(!form)return;
  var daftar=document.getElementById('daftar-produk'),keranjang=document.getElementById('keranjang'),templat=document.getElementById('templat-keranjang');
  var cari=document.getElementById('cari-produk'),diskon=document.getElementById('diskon'),cara=document.getElementById('cara'),dibayar=document.getElementById('dibayar');
  var rupiah=function(n){return (n<0?'−':'')+'Rp'+Math.abs(Math.round(n)).toLocaleString('id-ID');};
  var angka=function(v){return Number(String(v||'').replace(/[^\d]/g,''))||0;};
  var data={};daftar.querySelectorAll('.kasir__item').forEach(function(b){data[b.dataset.id]=b.dataset;});

  function hitung(){
    var sub=0,n=0,resep=false;
    keranjang.querySelectorAll('.keranjang__baris').forEach(function(li){
      var d=data[li.dataset.id],j=angka(li.querySelector('[name="jumlah[]"]').value);
      if(j>Number(d.stok)){j=Number(d.stok);li.querySelector('[name="jumlah[]"]').value=j;}
      sub+=j*Number(d.harga);n+=j;if(d.resep==='1')resep=true;
      li.querySelector('.keranjang__sub').textContent=rupiah(j*Number(d.harga));
    });
    form.querySelectorAll('[data-harga-jasa]').forEach(function(i){var j=angka(i.value);sub+=j*Number(i.dataset.hargaJasa);n+=j;});
    var total=Math.max(0,sub-angka(diskon.value));
    document.getElementById('total').textContent=rupiah(total);
    var tunai=cara.value==='tunai';document.getElementById('medan-dibayar').hidden=!tunai;
    var selisih=tunai?angka(dibayar.value)-total:0,kurang=tunai&&n>0&&selisih<0;
    document.getElementById('label-kembali').textContent=kurang?'Kurang':'Kembalian';
    var kb=document.getElementById('kembali');kb.textContent=rupiah(Math.abs(selisih));kb.classList.toggle('kurang',kurang);
    document.getElementById('jumlah-item').textContent=n+' item';
    document.getElementById('keranjang-kosong').hidden=n>0;
    var r=document.getElementById('isian-resep');r.hidden=!resep;
    r.querySelectorAll('[name=dokter],[name=pasien]').forEach(function(i){i.required=resep;});
    document.getElementById('tombol-bayar').disabled=n===0||(tunai&&angka(dibayar.value)<total);
    document.getElementById('tombol-bayar').textContent=n?'Bayar '+rupiah(total):'Bayar';
    var kk=document.getElementById('ke-keranjang');kk.hidden=n===0;
    document.getElementById('ke-keranjang-teks').textContent=n+' item · Lihat Keranjang';document.getElementById('ke-keranjang-total').textContent=rupiah(total);
    form.dataset.konfirmasi='Simpan penjualan '+n+' item dengan total '+rupiah(total)+(tunai?', uang diterima '+rupiah(angka(dibayar.value)):'')+'? Stok dan jurnal akan diperbarui.';
    var bb=document.getElementById('bilah-bayar');bb.disabled=document.getElementById('tombol-bayar').disabled;bb.textContent=kurang?'Uang Kurang':'Bayar';
  }
  function tambah(id){
    var li=keranjang.querySelector('[data-id="'+id+'"]'),d=data[id];
    if(li){var i=li.querySelector('[name="jumlah[]"]');i.value=Math.min(Number(d.stok),angka(i.value)+1);}
    else{li=templat.content.firstElementChild.cloneNode(true);li.dataset.id=id;
      li.querySelector('[name="produk_id[]"]').value=id;li.querySelector('[name="jumlah[]"]').value=1;
      li.querySelector('b').textContent=d.nama;li.querySelector('small').textContent=rupiah(Number(d.harga))+' / '+d.satuan+(d.resep==='1'?' · wajib resep':'');
      keranjang.appendChild(li);}
    li.classList.remove('baru');void li.offsetWidth;li.classList.add('baru');
    hitung();
  }
  daftar.addEventListener('click',function(e){var b=e.target.closest('.kasir__item');if(b&&!b.disabled)tambah(b.dataset.id);});
  keranjang.addEventListener('click',function(e){var b=e.target.closest('[data-ubah]');if(!b)return;var li=b.closest('li'),i=li.querySelector('[name="jumlah[]"]');
    var v=angka(i.value)+Number(b.dataset.ubah);if(v<=0)li.remove();else i.value=v;hitung();});
  keranjang.addEventListener('input',hitung);form.querySelectorAll('[data-harga-jasa]').forEach(function(i){i.addEventListener('input',hitung);});[diskon,cara,dibayar].forEach(function(el){el.addEventListener('input',hitung);el.addEventListener('change',hitung);});
  cari.addEventListener('input',function(){var q=cari.value.trim().toLowerCase();
    daftar.querySelectorAll('li').forEach(function(li){var d=li.firstElementChild.dataset;li.hidden=q&&d.nama.toLowerCase().indexOf(q)<0&&d.kode.toLowerCase()!==q;});});
  cari.addEventListener('keydown',function(e){if(e.key!=='Enter')return;e.preventDefault();
    var q=cari.value.trim();var b=[].find.call(daftar.querySelectorAll('.kasir__item'),function(x){return x.dataset.kode&&x.dataset.kode===q;})||daftar.querySelector('li:not([hidden]) .kasir__item:not([disabled])');
    if(b){tambah(b.dataset.id);cari.value='';cari.dispatchEvent(new Event('input'));}});
  hitung();

  var tPindai=document.getElementById('pindai-barcode'),dlg=document.getElementById('dialog-pindai'),video=document.getElementById('video-pindai'),st=document.getElementById('status-pindai');
  if(!window.PembacaBarcode||!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia)return;
  tPindai.hidden=false;var aliran=null,jalan=false;
  function berhenti(){jalan=false;if(aliran){aliran.getTracks().forEach(function(t){t.stop();});aliran=null;}video.srcObject=null;}
  dlg.addEventListener('close',berhenti);
  tPindai.addEventListener('click',function(){
    var det=PembacaBarcode.buatPembaca();dlg.showModal();st.textContent='Arahkan garis merah ke barcode produk.';
    navigator.mediaDevices.getUserMedia({video:{facingMode:'environment',width:{ideal:1280},height:{ideal:720}},audio:false}).then(function(s){aliran=s;video.srcObject=s;return video.play();}).then(function(){
      jalan=true;var akhir='';(function cek(){if(!jalan)return;det.detect(video).then(function(h){
        if(h.length&&h[0].rawValue!==akhir){akhir=h[0].rawValue;var b=[].find.call(daftar.querySelectorAll('.kasir__item'),function(x){return PembacaBarcode.samaKode(x.dataset.kode,akhir);});
          if(b&&!b.disabled){tambah(b.dataset.id);st.textContent=b.dataset.nama+' ditambahkan. Pindai produk berikutnya.';if(navigator.vibrate)navigator.vibrate(60);}
          else st.textContent='Kode '+akhir+(b?' stok habis.':' belum terdaftar di produk.');
          setTimeout(function(){akhir='';},1500);}
        setTimeout(cek,det.bawaan?60:120);}).catch(function(){setTimeout(cek,200);});})();
    }).catch(function(){st.textContent='Kamera tidak dapat dibuka. Izinkan akses kamera untuk situs ini di pengaturan peramban.';});
  });
})();
