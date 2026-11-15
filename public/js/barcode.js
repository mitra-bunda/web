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
  var PARITAS = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLG', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

  // Galat gabungan: jarak tepi-ke-tepi (lebar dua elemen berdampingan) kebal terhadap pelebaran tinta,
  // ditambah lebar tiap elemen untuk membedakan pasangan yang jarak tepinya sama (1/7 dan 2/8).
  function cocok(lebar, pola) {
    var total = lebar[0] + lebar[1] + lebar[2] + lebar[3], u = total / 7, galat = 0, i;
    for (i = 0; i < 3; i++) galat += Math.abs((lebar[i] + lebar[i + 1]) / u - (pola[i] + pola[i + 1]));
    var mentah = 0;
    for (i = 0; i < 4; i++) mentah += Math.abs(lebar[i] / u - pola[i]);
    return galat + 0.5 * mentah;
  }
  // Calon angka terurut dari galat terkecil; hanya calon yang hampir sama baiknya dengan yang terbaik.
  function calon(lebar, kiri) {
    var c = [];
    for (var d = 0; d < 10; d++) {
      c.push({ galat: cocok(lebar, L[d]), d: d, p: 'L' });
      if (kiri) c.push({ galat: cocok(lebar, G[d]), d: d, p: 'G' });
    }
    c.sort(function (x, y) { return x.galat - y.galat; });
    if (c[0].galat > 2.4) return null;
    return c.filter(function (x, i) { return i < 2 && x.galat <= c[0].galat + 0.7; });
  }
  // Semua kombinasi calon diperiksa; dipilih yang lolos paritas dan checksum dengan galat total terkecil.
  function gabung(daftar, periksa) {
    var terbaik = null, n = daftar.length;
    (function cari(k, pilih, galat) {
      if (terbaik && galat >= terbaik.galat) return;
      if (k === n) { var kode = periksa(pilih); if (kode) terbaik = { kode: kode, galat: galat }; return; }
      for (var j = 0; j < daftar[k].length; j++) cari(k + 1, pilih.concat([daftar[k][j]]), galat + daftar[k][j].galat);
    })(0, [], 0);
    return terbaik && terbaik.galat / n < 1.6 ? terbaik.kode : null;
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
    var daftar = [], a, c;
    for (a = 0; a < 6; a++) { c = calon(r.slice(i + 3 + a * 4, i + 7 + a * 4), true); if (!c) return null; daftar.push(c); }
    for (a = 0; a < 6; a++) { c = calon(r.slice(i + 32 + a * 4, i + 36 + a * 4), false); if (!c) return null; daftar.push(c); }
    return gabung(daftar, function (pilih) {
      var par = pilih.slice(0, 6).map(function (x) { return x.p; }).join(''), awal = PARITAS.indexOf(par);
      if (awal < 0) return null;
      var kode = awal + pilih.map(function (x) { return x.d; }).join('');
      return checksum(kode) ? kode : null;
    });
  }
  function ean8(r, i) {
    if (i + 43 > r.length) return null;
    var w = 0; for (var k = 0; k < 43; k++) w += r[i + k];
    var m = w / 67;
    if (!pelindung(r, i, 3, m) || !pelindung(r, i + 19, 5, m) || !pelindung(r, i + 40, 3, m)) return null;
    if (i > 0 && r[i - 1] < m * 3) return null;
    var daftar = [], a, c;
    for (a = 0; a < 4; a++) { c = calon(r.slice(i + 3 + a * 4, i + 7 + a * 4), false); if (!c) return null; daftar.push(c); }
    for (a = 0; a < 4; a++) { c = calon(r.slice(i + 24 + a * 4, i + 28 + a * 4), false); if (!c) return null; daftar.push(c); }
    return gabung(daftar, function (pilih) {
      var kode = pilih.map(function (x) { return x.d; }).join('');
      return checksum(kode) ? kode : null;
    });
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
  // Run dari tepi: puncak terang dan lembah gelap dicari dengan histeresis, lalu batas tiap garis ditaruh
  // di titik tengah kecerahan antara puncak dan lembah yang berdampingan (presisi subpiksel). Tahan terhadap
  // gambar buram, di mana garis tipis hanya tampil sebagai lembah dangkal.
  function runTepi(garis) {
    var n = garis.length, min = 255, max = 0, i;
    for (i = 0; i < n; i++) { if (garis[i] < min) min = garis[i]; if (garis[i] > max) max = garis[i]; }
    if (max - min < 30) return null;
    var d = Math.max(5, (max - min) * 0.07), e = [], arah = 0, ci = 0, cv = garis[0];
    for (i = 1; i < n; i++) {
      var v = garis[i];
      if (arah >= 0) {
        if (v > cv) { cv = v; ci = i; } else if (cv - v > d) { e.push(ci); arah = -1; cv = v; ci = i; }
      } else if (v < cv) { cv = v; ci = i; } else if (v - cv > d) { e.push(ci); arah = 1; cv = v; ci = i; }
    }
    e.push(ci);
    // e berselang-seling puncak dan lembah, dimulai dari puncak terang (zona tenang).
    if (e.length < 4) return null;
    var potong = [];
    for (i = 0; i + 1 < e.length; i++) {
      var a = e[i], b = e[i + 1], tengah = (garis[a] + garis[b]) / 2, x = null;
      for (var j = a; j < b; j++) {
        var p = garis[j] - tengah, q = garis[j + 1] - tengah;
        if (p === 0) { x = j; break; }
        if ((p > 0) !== (q > 0)) { x = j + p / (p - q); break; }
      }
      potong.push(x === null ? (a + b) / 2 : x);
    }
    var hasil = [];
    for (i = 0; i + 1 < potong.length; i++) hasil.push(potong[i + 1] - potong[i]);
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
    var cara = [0, Math.max(8, Math.round(garis.length / 40)), Math.max(12, Math.round(garis.length / 20)), 'tepi'];
    for (var c = 0; c < cara.length; c++) {
      var ambil = function (g) { return cara[c] === 'tepi' ? runTepi(g) : run(g, cara[c]); };
      var r = ambil(garis);
      var k = r && r.length >= 43 && bacaRun(r);
      if (k) return k;
      r = ambil(balik);
      k = r && r.length >= 43 && bacaRun(r);
      if (k) return k;
    }
    return null;
  }

  // Satu garis dari data RGBA; tebal > 1 merata-ratakan beberapa baris/kolom bertetangga untuk meredam derau.
  function ambilGaris(data, lebar, tinggi, posisi, tegak, tebal) {
    var n = tegak ? tinggi : lebar, garis = new Float64Array(n), t, k, i, x, y;
    for (k = 0; k < n; k++) {
      var jum = 0, c = 0;
      for (t = -tebal; t <= tebal; t++) {
        if (tegak) { x = posisi + t; y = k; if (x < 0 || x >= lebar) continue; } else { y = posisi + t; x = k; if (y < 0 || y >= tinggi) continue; }
        i = (y * lebar + x) * 4; jum += (data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000; c++;
      }
      garis[k] = jum / c;
    }
    return garis;
  }
  // Data gambar RGBA: garis mendatar dari tengah ke luar, lalu garis tegak bila barcode diputar.
  // padat: jumlah garis yang dicoba (foto memakai lebih banyak garis daripada bingkai video).
  function bacaGambar(data, lebar, tinggi, padat) {
    var jumlah = padat || 9, urutan = [0.5], k, suara = {}, perlu = padat && padat > 15 ? 2 : 1;
    for (k = 1; urutan.length < jumlah; k++) { var d = k * 0.4 / jumlah * 2; urutan.push(0.5 - d, 0.5 + d); }
    urutan = urutan.filter(function (f) { return f > 0.05 && f < 0.95; });
    // Kode dianggap sah bila terbaca sama pada beberapa garis (foto) atau satu garis (video, dikonfirmasi antarbingkai).
    function catat(kode) { if (!kode) return null; suara[kode] = (suara[kode] || 0) + 1; return suara[kode] >= perlu ? kode : null; }
    for (k = 0; k < urutan.length; k++) {
      var y = Math.floor(tinggi * urutan[k]);
      var hasil = catat(bacaGaris(ambilGaris(data, lebar, tinggi, y, false, 1))) || catat(bacaGaris(ambilGaris(data, lebar, tinggi, y, false, 0)));
      if (hasil) return hasil;
    }
    for (k = 0; k < Math.min(urutan.length, padat ? urutan.length : 5); k++) {
      var x = Math.floor(lebar * urutan[k]);
      hasil = catat(bacaGaris(ambilGaris(data, lebar, tinggi, x, true, 1)));
      if (hasil) return hasil;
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
          // Resolusi asli kamera (maks. 1920) agar garis tipis tidak hilang; hanya pita tengah yang dibaca.
          var skala = Math.min(1, 1920 / Math.max(vw, vh)), w = Math.round(vw * skala), h = Math.round(vh * skala);
          var pita = Math.round(h * 0.5);
          kanvas.width = w; kanvas.height = pita;
          ctx.drawImage(video, 0, (vh - vh * 0.5) / 2, vw, vh * 0.5, 0, 0, w, pita);
          var kode = bacaGambar(ctx.getImageData(0, 0, w, pita).data, w, pita, 11);
          var sah = kode && kode === akhir;
          akhir = kode;
          selesai(sah ? [{ rawValue: kode }] : []);
        });
      },
    };
  }

  // Foto dari kamera HP (resolusi tinggi dan fokus otomatis): cara paling andal di iPhone.
  function bacaBerkas(berkas) {
    function gambar() {
      if (akar.createImageBitmap) return akar.createImageBitmap(berkas).catch(function () { return muat(); });
      return muat();
    }
    function muat() {
      return new Promise(function (ok, gagal) {
        var url = URL.createObjectURL(berkas), img = new Image();
        img.onload = function () { ok(img); }; img.onerror = function () { URL.revokeObjectURL(url); gagal(new Error('Foto tidak dapat dibaca.')); };
        img.src = url;
      });
    }
    return gambar().then(function (img) {
      var w0 = img.width, h0 = img.height, hasil = null;
      [2400, 1600, 1000].some(function (maks) {
        var skala = Math.min(1, maks / Math.max(w0, h0)), w = Math.round(w0 * skala), h = Math.round(h0 * skala);
        var kanvas = document.createElement('canvas'); kanvas.width = w; kanvas.height = h;
        var ctx = kanvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, w, h);
        hasil = bacaGambar(ctx.getImageData(0, 0, w, h).data, w, h, 41);
        return !!hasil;
      });
      return hasil;
    });
  }

  // Dialog pindai bersama: kamera langsung, Ambil Foto Barcode, dan ketik angka di bawah barcode.
  // saatKode(kode) mengembalikan { pesan, tutup }.
  function el(tag, kelas, teks) { var e = document.createElement(tag); if (kelas) e.className = kelas; if (teks) e.textContent = teks; return e; }
  function pindai(saatKode) {
    var dlg = el('dialog', 'dialog dialog--pindai'), judul = el('h2', '', 'Pindai Barcode');
    judul.id = 'judul-pindai-' + Date.now(); dlg.setAttribute('aria-labelledby', judul.id);
    var layar = el('div', 'pindai-layar'), video = el('video'), garis = el('span', 'pindai-garis');
    video.setAttribute('playsinline', ''); video.muted = true; video.autoplay = true; garis.setAttribute('aria-hidden', 'true');
    layar.appendChild(video); layar.appendChild(garis);
    var st = el('p', 'petunjuk pindai-status', 'Dekatkan barcode hingga selebar garis pink, tahan sebentar sampai tajam.');
    st.setAttribute('role', 'status');
    var foto = el('label', 'tombol tombol--primer pindai-foto', 'Ambil Foto Barcode'), inFoto = el('input');
    inFoto.type = 'file'; inFoto.accept = 'image/*'; inFoto.setAttribute('capture', 'environment'); inFoto.className = 'sr'; foto.appendChild(inFoto);
    var form = el('form', 'pindai-ketik'), lab = el('label', 'medan'), span = el('span', '', 'Atau Ketik Angka di Bawah Barcode'), inKode = el('input'), cari = el('button', 'tombol tombol--sekunder', 'Cari');
    inKode.inputMode = 'numeric'; inKode.maxLength = 14; inKode.autocomplete = 'off'; inKode.placeholder = 'Contoh: 8997220249055';
    lab.appendChild(span); lab.appendChild(inKode); form.appendChild(lab); form.appendChild(cari); cari.type = 'submit';
    var aksi = el('div', 'dialog__aksi'), tutup = el('button', 'tombol tombol--sekunder', 'Tutup'); tutup.type = 'button'; aksi.appendChild(tutup);
    [judul, layar, st, foto, form, aksi].forEach(function (x) { dlg.appendChild(x); });
    document.body.appendChild(dlg);

    var aliran = null, jalan = false, akhir = '';
    function berhenti() { jalan = false; if (aliran) { aliran.getTracks().forEach(function (t) { t.stop(); }); aliran = null; } video.srcObject = null; }
    function proses(kode) {
      var h = saatKode(kode) || {};
      st.textContent = h.pesan || ''; if (h.berhasil !== false && navigator.vibrate) navigator.vibrate(60);
      if (h.tutup) dlg.close();
    }
    dlg.addEventListener('close', function () { berhenti(); dlg.remove(); });
    tutup.addEventListener('click', function () { dlg.close(); });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var kode = inKode.value.replace(/\D/g, '');
      if (kode.length < 8) { st.textContent = 'Ketik minimal 8 angka barcode.'; return; }
      inKode.value = ''; proses(kode);
    });
    inFoto.addEventListener('change', function () {
      var f = inFoto.files && inFoto.files[0]; inFoto.value = '';
      if (!f) return;
      st.textContent = 'Membaca foto...';
      bacaBerkas(f).then(function (kode) {
        if (kode) proses(kode);
        else st.textContent = 'Barcode belum terbaca. Foto lebih dekat dan tegak lurus, pastikan tidak buram dan tidak silau, atau ketik angkanya.';
      }).catch(function () { st.textContent = 'Foto tidak dapat dibaca. Coba lagi atau ketik angkanya.'; });
    });
    dlg.showModal();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { layar.hidden = true; st.textContent = 'Kamera langsung tidak tersedia. Gunakan Ambil Foto Barcode atau ketik angkanya.'; return; }
    var det = buatPembaca();
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
      .then(function (s) {
        aliran = s; video.srcObject = s;
        // Fokus otomatis terus-menerus bila perangkat mendukung.
        var trek = s.getVideoTracks()[0];
        try { var kap = trek.getCapabilities ? trek.getCapabilities() : {}; if (kap.focusMode && kap.focusMode.indexOf('continuous') >= 0) trek.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(function () {}); } catch (e) { /* abaikan */ }
        return video.play();
      })
      .then(function () {
        jalan = true;
        (function cek() {
          if (!jalan) return;
          det.detect(video).then(function (h) {
            if (h.length && h[0].rawValue !== akhir) { akhir = h[0].rawValue; proses(akhir); setTimeout(function () { akhir = ''; }, 1500); }
            if (jalan) setTimeout(cek, det.bawaan ? 60 : 90);
          }).catch(function () { if (jalan) setTimeout(cek, 200); });
        })();
      })
      .catch(function () { layar.hidden = true; st.textContent = 'Kamera tidak dapat dibuka. Izinkan akses kamera untuk situs ini, atau gunakan Ambil Foto Barcode dan ketik angkanya.'; });
  }

  // Kode produk boleh disimpan sebagai UPC-A 12 digit atau EAN-13 13 digit.
  function samaKode(simpan, terbaca) {
    simpan = String(simpan || '').trim();
    return !!simpan && (simpan === terbaca || '0' + simpan === terbaca || simpan === '0' + terbaca);
  }
  var api = { pindai: pindai, bacaBerkas: bacaBerkas, buatPembaca: buatPembaca, samaKode: samaKode, bacaGaris: bacaGaris, bacaGambar: bacaGambar, checksum: checksum };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else akar.PembacaBarcode = api;
})(typeof window !== 'undefined' ? window : globalThis);
