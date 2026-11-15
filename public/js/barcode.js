/* Pembaca barcode tanpa dependensi untuk Kasir, Pembelian, Konsinyasi, dan Surat Pesanan.
   Memakai BarcodeDetector bawaan peramban bila tersedia (Chrome Android). Bila tidak tersedia
   (Safari dan Chrome di iPhone/iPad), gambar kamera dibaca sendiri: EAN-13, UPC-A, dan EAN-8,
   jenis barcode yang tercetak di kemasan obat dan produk ritel. Hasil dianggap sah setelah
   checksum cocok dan kode yang sama terbaca pada dua bingkai berturut-turut. */
(function (akar) {
  'use strict';
  // Lebar garis (spasi, batang, spasi, batang) kode L untuk angka 0-9. Kode G = urutan terbalik, kode R = sama dengan L.
  var L = ['3211', '2221', '2122', '1411', '1132', '1231', '1114', '1312', '1213', '3112'].map(function (s) { return s.split('').map(Number); });
  var G = L.map(function (p) { return p.slice().reverse(); });
  var PARITAS = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLG', 'LGGGGL', 'LGLGLG', 'LGLGGL'];

  function cocok(lebar, pola) {
    var total = lebar[0] + lebar[1] + lebar[2] + lebar[3], u = total / 7, galat = 0;
    for (var i = 0; i < 4; i++) galat += Math.abs(lebar[i] / u - pola[i]);
    return galat;
  }
  function angka(lebar, kiri) {
    var terbaik = { galat: 9 }, kedua = 9;
    for (var d = 0; d < 10; d++) {
      var e = cocok(lebar, L[d]);
      if (e < terbaik.galat) { kedua = terbaik.galat; terbaik = { galat: e, d: d, p: 'L' }; } else if (e < kedua) kedua = e;
      if (kiri) {
        e = cocok(lebar, G[d]);
        if (e < terbaik.galat) { kedua = terbaik.galat; terbaik = { galat: e, d: d, p: 'G' }; } else if (e < kedua) kedua = e;
      }
    }
    return terbaik.galat < 1.6 && kedua - terbaik.galat > 0.25 ? terbaik : null;
  }
  function checksum(kode) {
    var n = kode.length, s = 0;
    for (var i = 0; i < n - 1; i++) s += Number(kode[i]) * ((n - 1 - i) % 2 ? 3 : 1);
    return (10 - (s % 10)) % 10 === Number(kode[n - 1]);
  }
  function pelindung(r, i, n, modul) {
    for (var k = 0; k < n; k++) if (Math.abs(r[i + k] / modul - 1) > 0.7) return false;
    return true;
  }
  // r: panjang run berselang-seling; i: indeks batang pertama pelindung kiri.
  function ean13(r, i) {
    if (i + 59 > r.length) return null;
    var w = 0; for (var k = 0; k < 59; k++) w += r[i + k];
    var m = w / 95;
    if (!pelindung(r, i, 3, m) || !pelindung(r, i + 27, 5, m) || !pelindung(r, i + 56, 3, m)) return null;
    if (i > 0 && r[i - 1] < m * 3) return null; // zona tenang di kiri
    var kode = '', par = '';
    for (var a = 0; a < 6; a++) { var x = angka(r.slice(i + 3 + a * 4, i + 7 + a * 4), true); if (!x) return null; kode += x.d; par += x.p; }
    for (a = 0; a < 6; a++) { var y = angka(r.slice(i + 32 + a * 4, i + 36 + a * 4), false); if (!y) return null; kode += y.d; }
    var awal = PARITAS.indexOf(par);
    if (awal < 0) return null;
    kode = awal + kode;
    return checksum(kode) ? kode : null;
  }
  function ean8(r, i) {
    if (i + 43 > r.length) return null;
    var w = 0; for (var k = 0; k < 43; k++) w += r[i + k];
    var m = w / 67;
    if (!pelindung(r, i, 3, m) || !pelindung(r, i + 19, 5, m) || !pelindung(r, i + 40, 3, m)) return null;
    if (i > 0 && r[i - 1] < m * 3) return null;
    var kode = '';
    for (var a = 0; a < 4; a++) { var x = angka(r.slice(i + 3 + a * 4, i + 7 + a * 4), false); if (!x) return null; kode += x.d; }
    for (a = 0; a < 4; a++) { var y = angka(r.slice(i + 24 + a * 4, i + 28 + a * 4), false); if (!y) return null; kode += y.d; }
    return checksum(kode) ? kode : null;
  }
  // Satu garis kecerahan (0-255) menjadi daftar run; run pertama selalu batang gelap.
  // jendela > 0: ambang lokal (rata-rata sekitar piksel) untuk pencahayaan yang tidak merata.
  function run(garis, jendela) {
    var n = garis.length, min = 255, max = 0, i;
    for (i = 0; i < n; i++) { if (garis[i] < min) min = garis[i]; if (garis[i] > max) max = garis[i]; }
    if (max - min < 40) return null;
    var tengah = (min + max) / 2, batas = null;
    if (jendela) {
      // Ambang = tengah min dan maks di sekitar piksel; daerah tanpa kontras dianggap terang.
      batas = new Float64Array(n);
      for (i = 0; i < n; i++) {
        var lo = 255, hi = 0, a = Math.max(0, i - jendela), b = Math.min(n, i + jendela + 1);
        for (var j = a; j < b; j++) { if (garis[j] < lo) lo = garis[j]; if (garis[j] > hi) hi = garis[j]; }
        batas[i] = hi - lo < 30 ? -1 : (lo + hi) / 2;
      }
    }
    var hasil = [], gelap = false, p = 0, mulai = -1;
    for (i = 0; i < n; i++) {
      var g = garis[i] < (batas ? batas[i] : tengah);
      if (mulai < 0) { if (g) { mulai = i; gelap = true; p = 1; } continue; }
      if (g === gelap) p++; else { hasil.push(p); p = 1; gelap = g; }
    }
    if (p) hasil.push(p);
    return hasil;
  }
  // Batang selalu pada indeks genap karena run pertama gelap. Run terakhir terang bila jumlahnya genap.
  function bacaRun(r) {
    for (var i = 0; i < r.length; i += 2) {
      var k = ean13(r, i) || ean8(r, i);
      if (k) return k;
    }
    return null;
  }
  function bacaGaris(garis) {
    var balik = Array.prototype.slice.call(garis).reverse();
    var cara = [0, Math.max(8, Math.round(garis.length / 40)), Math.max(12, Math.round(garis.length / 20))];
    for (var c = 0; c < cara.length; c++) {
      var r = run(garis, cara[c]);
      var k = r && r.length >= 43 && bacaRun(r);
      if (k) return k;
      r = run(balik, cara[c]);
      k = r && r.length >= 43 && bacaRun(r);
      if (k) return k;
    }
    return null;
  }
  // Data gambar RGBA: beberapa garis mendatar di tengah, lalu garis tegak bila barcode diputar.
  function bacaGambar(data, lebar, tinggi) {
    var y, x, i, garis;
    var baris = [0.5, 0.45, 0.55, 0.4, 0.6, 0.35, 0.65, 0.3, 0.7];
    for (var b = 0; b < baris.length; b++) {
      y = Math.floor(tinggi * baris[b]); garis = new Uint8ClampedArray(lebar);
      for (x = 0; x < lebar; x++) { i = (y * lebar + x) * 4; garis[x] = (data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000; }
      var k = bacaGaris(garis);
      if (k) return k;
    }
    for (b = 0; b < 5; b++) {
      x = Math.floor(lebar * baris[b]); garis = new Uint8ClampedArray(tinggi);
      for (y = 0; y < tinggi; y++) { i = (y * lebar + x) * 4; garis[y] = (data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000; }
      k = bacaGaris(garis);
      if (k) return k;
    }
    return null;
  }

  // Pembaca untuk elemen <video>: detect() mengembalikan Promise berisi [{ rawValue }] seperti BarcodeDetector.
  function buatPembaca() {
    if ('BarcodeDetector' in akar) {
      try { var bawaan = new akar.BarcodeDetector(); return { bawaan: true, detect: function (v) { return bawaan.detect(v); } }; } catch (e) { /* lanjut ke pembaca sendiri */ }
    }
    var kanvas = document.createElement('canvas'), ctx = kanvas.getContext('2d', { willReadFrequently: true }), akhir = null;
    return {
      bawaan: false,
      detect: function (video) {
        return new Promise(function (selesai) {
          var vw = video.videoWidth, vh = video.videoHeight;
          if (!vw || !vh) return selesai([]);
          var skala = Math.min(1, 960 / Math.max(vw, vh));
          kanvas.width = Math.round(vw * skala); kanvas.height = Math.round(vh * skala);
          ctx.drawImage(video, 0, 0, kanvas.width, kanvas.height);
          var kode = bacaGambar(ctx.getImageData(0, 0, kanvas.width, kanvas.height).data, kanvas.width, kanvas.height);
          var sah = kode && kode === akhir;
          akhir = kode;
          selesai(sah ? [{ rawValue: kode }] : []);
        });
      },
    };
  }
  // Kode produk boleh disimpan sebagai UPC-A 12 digit atau EAN-13 13 digit.
  function samaKode(simpan, terbaca) {
    simpan = String(simpan || '').trim();
    return !!simpan && (simpan === terbaca || '0' + simpan === terbaca || simpan === '0' + terbaca);
  }
  var api = { buatPembaca: buatPembaca, samaKode: samaKode, bacaGaris: bacaGaris, bacaGambar: bacaGambar, checksum: checksum };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else akar.PembacaBarcode = api;
})(typeof window !== 'undefined' ? window : globalThis);
