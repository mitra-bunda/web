(function(){
  var f=document.getElementById('harga-otomatis');if(!f)return;
  var beli=document.getElementById('h-beli'),ppn=document.getElementById('h-ppn'),margin=document.getElementById('h-margin'),oto=document.getElementById('h-otomatis'),jual=document.getElementById('h-jual'),rinci=document.getElementById('h-rincian');
  var tarif=Number(f.dataset.ppn)||0,bulat=Number(f.dataset.bulat)||100;
  var rp=function(n){return 'Rp'+Math.round(n).toLocaleString('id-ID');};
  var angka=function(v){return Number(String(v||'').replace(/[^\d]/g,''))||0;};
  function hitung(){
    var pokok=angka(beli.value);if(ppn.checked)pokok=Math.round(pokok*(1+tarif/100));
    var m=Number(String(margin.value).replace(',','.'));if(isNaN(m))m=Number(f.dataset.marginDefault)||0;
    jual.readOnly=oto.checked;
    if(oto.checked)jual.value=Math.ceil(Math.round(pokok*(1+m/100))/bulat)*bulat||'';
    var j=angka(jual.value),nyata=pokok?((j-pokok)/pokok*100):0;
    rinci.textContent=pokok?('Harga pokok '+rp(pokok)+(ppn.checked?' (termasuk PPN '+tarif+'%)':'')+' · laba per satuan '+rp(j-pokok)+' · margin '+nyata.toFixed(1).replace('.',',')+'%'):'';
  }
  [beli,ppn,margin,oto,jual].forEach(function(el){el.addEventListener('input',hitung);el.addEventListener('change',hitung);});
  hitung();
})();
