/* Formulir Produk: isi Kode atau Barcode dengan memindai kemasan (kamera, foto, atau ketik). */
(function(){
  var t=document.getElementById('pindai-kode'),isian=document.getElementById('kode-produk');
  if(!t||!isian||!window.PembacaBarcode)return;
  t.hidden=false;
  t.addEventListener('click',function(){
    PembacaBarcode.pindai(function(kode){isian.value=kode;isian.dispatchEvent(new Event('input',{bubbles:true}));return {tutup:true,pesan:''};});
  });
})();
