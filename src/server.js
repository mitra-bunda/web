'use strict';
const http = require('node:http');
const path = require('node:path');
const { bacaCookie, bacaBody, uraiMultipart, uraiForm, buatRouter, kirimStatis, bantu, samaAman } = require('./http');
const auth = require('./auth');
const { halamanPolos } = require('./views/tata-letak');
const { esc } = require('./views/util');
const produk = require('./rute/produk');
const { dasbor } = require('./rute/dasbor');
const pembelian = require('./rute/pembelian');
const penjualan = require('./rute/penjualan');
const invoice = require('./rute/invoice');
const opname = require('./rute/opname');
const dokJual = require('./rute/dokumen-jual');
const retur = require('./rute/retur');
const kepatuhan = require('./rute/kepatuhan');
const layanan = require('./rute/layanan');
const deadStock = require('./rute/dead-stock');
const { buatXlsx, uraiCsv } = require('./xlsx');
const cadanganRute = require('./rute/cadangan');
const uji = require('./rute/uji');
const { jalankanUji } = require('./db');
const pengaturan = require('./rute/pengaturan');
const konsinyasi = require('./rute/konsinyasi');
const kontak = require('./rute/kontak');
const situs = require('./rute/situs');
const member = require('./rute/member');
const pesanan = require('./rute/pesanan');
const sp = require('./rute/sp');
const karantina = require('./rute/karantina');
const { halaman } = require('./views/tata-letak');

const PRODUKSI = process.env.NODE_ENV === 'production';
const NAMA_KUKI = PRODUKSI ? '__Host-mb_sesi' : 'mb_sesi';
const kuki = (nilai, umur) => `${NAMA_KUKI}=${nilai}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${umur}${PRODUKSI ? '; Secure' : ''}`;
const AKAR_ASET = path.join(__dirname, '..', 'public');

const r = buatRouter();

function halamanMasuk(res, { galat = '', email = '' } = {}, status = 200) {
  res.html(halamanPolos({ judul: 'Masuk Admin', isi: `
<main class="masuk-admin" id="isi">
  <form class="adm-panel masuk-admin__kartu" method="post" action="/admin/masuk" novalidate>
    <img class="masuk-admin__logo" src="/aset/img/logo-512.png" alt="" width="88" height="88">
    <h1>Apotek Mitra Bunda</h1>
    <p class="petunjuk">Masukkan nama pengguna dan kata sandi untuk mengelola apotek.</p>
    ${galat ? `<p class="pemberitahuan pemberitahuan--galat" role="alert">${esc(galat)}</p>` : ''}
    <label class="medan"><span>Nama Pengguna</span><input name="email" autocomplete="username" autocapitalize="none" spellcheck="false" required value="${esc(email)}" autofocus></label>
    <label class="medan"><span>Kata Sandi</span><input type="password" name="sandi" autocomplete="current-password" required minlength="10"></label>
    <button class="tombol tombol--primer tombol--penuh" type="submit">Masuk</button>
    <a class="tombol tombol--sekunder tombol--penuh tombol--kembali" href="/">Kembali ke Beranda</a>
  </form>
</main>` }), status);
}

r.get('/', (req, res) => situs.beranda(req, res));
r.get('/produk', (req, res) => situs.halamanProduk(req, res));
r.get('/layanan', (req, res) => situs.halamanLayanan(req, res));
r.get('/lokasi', (req, res) => situs.halamanLokasi(req, res));
r.get('/tips', (req, res) => require('./rute/tips').daftar(req, res));
r.get('/tips/:slug', (req, res, sesi, p) => require('./rute/tips').detail(req, res, p.slug));
// Alamat lama, tetap dialihkan karena pernah tercetak di contoh QR Code.
r.get('/puas', (req, res) => res.alih('/feedback'));
r.get('/feedback', (req, res) => require('./rute/kepuasan').formulir(req, res));
r.post('/feedback', (req, res) => require('./rute/kepuasan').terima(req, res));
r.get('/panduan', (req, res) => require('./rute/panduan').publik(req, res));
r.get('/kebijakan-privasi', (req, res) => require('./rute/privasi').halaman(req, res));
r.get('/member/daftar', member.formDaftar);
r.post('/member/daftar', member.daftar);
r.get('/member/masuk', member.formMasuk);
// Masuk terpadu: nomor WhatsApp untuk Customer, nama pengguna (berisi huruf) untuk admin.
r.post('/member/masuk', (req, res) => {
  const id = String(req.form.kolom.whatsapp || '').trim();
  if (!id || /^[+\d][\d\s().-]*$/.test(id)) return member.masuk(req, res);
  if (!member.csrfSah(req)) return member.galatMasuk(req, res, 'Muat ulang formulir dan coba lagi.', 403, id);
  const h = auth.masuk(id.slice(0, 64), String(req.form.kolom.sandi || ''), req.ip);
  if (h.galat) return member.galatMasuk(req, res, /Terlalu banyak/.test(h.galat) ? h.galat : 'Nomor WhatsApp, nama pengguna, atau kata sandi salah.', /Terlalu banyak/.test(h.galat) ? 429 : 401, id);
  res.alih('/admin', kuki(h.sesiId, auth.UMUR_SESI / 1000));
});
r.get('/masuk', (req, res) => res.alih('/member/masuk' + (req.query.get('keluar') ? '?keluar=1' : '')));
r.get('/daftar', (req, res) => res.alih('/member/daftar'));
r.get('/member/akun', member.akun);
r.get('/member/pesanan', pesanan.customer);
r.post('/member/pesanan', pesanan.ajukan);
r.post('/member/pesanan/bukti', pesanan.unggah);
r.get('/admin/pesanan', pesanan.admin);
r.get('/admin/pesanan/bukti', pesanan.bukti);
r.post('/admin/pesanan', pesanan.proses);
r.get('/member/pesanan/pengembalian', (req, res) => pesanan.buktiPengembalian(req, res));
r.get('/admin/pesanan/pengembalian', (req, res) => pesanan.buktiPengembalian(req, res, true));
r.post('/admin/pesanan/pengembalian', pesanan.pengembalian);
r.get('/member/nota', member.nota);
r.post('/member/bukti', member.unggahBukti);
r.post('/member/keluar', member.keluar);
r.post('/member/profil', member.simpanProfil);
r.get('/member/kata-sandi', (req, res) => member.tampilGanti(req, res));
r.post('/member/kata-sandi', member.simpanSandi);
r.get('/admin/pengaturan/member', (req, res, sesi) => member.adminMember(req, res, sesi));
r.post('/admin/pengaturan/member/reset', member.resetAdmin);
r.get('/gambar/qris/:nama', (req, res, sesi, p) => require('./rute/pembayaran').gambarQris(req, res, p.nama));
r.get('/gambar/lokasi/:nama', (req, res, sesi, p) => situs.gambarLokasi(req, res, p.nama));
r.get('/gambar/produk/:id', (req, res, sesi, p) => situs.gambar(req, res, Number(p.id)));
r.get('/admin/masuk', (req, res, sesi) => res.alih(sesi ? '/admin' : '/masuk'));
r.post('/admin/masuk', (req, res) => {
  const { email, sandi } = req.form.kolom;
  const h = auth.masuk(email || '', sandi || '', req.ip);
  if (h.galat) return halamanMasuk(res, { galat: h.galat, email }, 401);
  res.alih('/admin', kuki(h.sesiId, auth.UMUR_SESI / 1000));
});
r.post('/admin/keluar', (req, res, sesi) => { auth.keluar(sesi.id); res.alih('/masuk?keluar=1', kuki('', 0)); });

r.get('/admin', (req, res, sesi) => dasbor(req, res, sesi));
r.get('/admin/produk', (req, res, sesi) => produk.daftar(req, res, sesi));
r.get('/admin/produk/dead-stock', (req, res, sesi) => deadStock.laporan(req, res, sesi));
r.get('/admin/produk/dead-stock.csv', (req, res) => deadStock.eksporCsv(req, res));
r.get('/admin/produk/ekspor.csv', (req, res) => produk.eksporCsv(req, res));
r.get('/admin/produk/baru', (req, res, sesi) => produk.formulir(res, sesi, {}));
r.post('/admin/produk/baru', (req, res, sesi) => produk.simpanBaru(req, res, sesi));
r.get('/admin/produk/:id', (req, res, sesi, p) => {
  const d = require('./db').db.prepare('SELECT * FROM produk WHERE id = ? AND aktif = 1').get(Number(p.id));
  return d ? produk.formulir(res, sesi, d) : res.alih('/admin/produk');
});
r.post('/admin/produk/tampil-massal', (req, res, sesi) => produk.tampilMassal(req, res, sesi));
r.post('/admin/produk/impor-katalog', (req, res, sesi) => produk.imporKatalog(req, res, sesi));
r.post('/admin/produk/:id', (req, res, sesi, p) => produk.ubah(req, res, sesi, Number(p.id)));
r.post('/admin/produk/:id/tampil', (req, res, sesi, p) => produk.tampil(req, res, sesi, Number(p.id)));
r.post('/admin/produk/:id/hapus', (req, res, sesi, p) => produk.hapus(req, res, sesi, Number(p.id)));
r.get('/foto/:nama', (req, res, sesi, p) => produk.kirimFoto(req, res, p.nama));

r.get('/admin/pembelian', (req, res, sesi) => pembelian.daftar(req, res, sesi));
r.get('/admin/pembelian/baru', (req, res, sesi) => pembelian.formulir(res, sesi));
r.post('/admin/pembelian/baru', (req, res, sesi) => pembelian.simpan(req, res, sesi));
r.get('/admin/pembelian/saran', (req, res, sesi) => pembelian.saran(req, res, sesi));
r.get('/admin/pembelian/sp', (req, res, sesi) => sp.daftar(req, res, sesi));
r.get('/admin/pembelian/sp/baru', (req, res, sesi) => sp.formulir(req, res, sesi));
r.post('/admin/pembelian/sp/baru', (req, res, sesi) => sp.simpan(req, res, sesi));
r.get('/admin/pembelian/sp/:id', (req, res, sesi, p) => sp.dokumen(req, res, sesi, Number(p.id)));
r.get('/admin/produk/:id/kartu-stok', (req, res, sesi, p) => sp.kartuStok(req, res, sesi, Number(p.id)));
r.get('/admin/pembelian/:id/retur', (req, res, sesi, p) => retur.form(req, res, sesi, Number(p.id)));
r.post('/admin/pembelian/:id/retur', (req, res, sesi, p) => retur.simpan(req, res, sesi, Number(p.id)));
r.get('/admin/retur/:id/cetak', (req, res, sesi, p) => retur.cetak(req, res, sesi, Number(p.id)));
r.get('/admin/pembelian/:id', (req, res, sesi, p) => pembelian.rincian(req, res, sesi, Number(p.id)));
r.get('/admin/pembelian/:id/edit', (req, res, sesi, p) => pembelian.formulirEdit(req, res, sesi, Number(p.id)));
r.post('/admin/pembelian/:id/edit', (req, res, sesi, p) => pembelian.simpanEdit(req, res, sesi, Number(p.id)));
r.get('/admin/pembelian/:id/koreksi-harga', (req, res, sesi, p) => pembelian.formHarga(req, res, sesi, Number(p.id)));
r.post('/admin/pembelian/:id/koreksi-harga', (req, res, sesi, p) => pembelian.simpanHarga(req, res, sesi, Number(p.id)));
r.post('/admin/pembelian/:id/bayar', (req, res, sesi, p) => pembelian.bayar(req, res, sesi, Number(p.id)));

r.get('/admin/karantina', karantina.daftar);
r.post('/admin/karantina/:id', (req, res, sesi, p) => karantina.tindakan(req, res, sesi, Number(p.id)));
r.get('/admin/layanan', (req, res, sesi) => layanan.daftar(req, res, sesi));
r.post('/admin/layanan', (req, res, sesi) => layanan.simpan(req, res, sesi));
r.post('/admin/layanan/baru', (req, res, sesi) => layanan.tambah(req, res, sesi));
r.get('/admin/kepuasan', (req, res, sesi) => require('./rute/kepuasan').daftar(req, res, sesi));
r.get('/admin/kepuasan/ekspor.csv', (req, res) => require('./rute/kepuasan').eksporCsv(req, res));
r.get('/admin/kepuasan/qr.png', (req, res) => require('./rute/kepuasan').qrPng(req, res));
r.get('/admin/kepuasan/laporan', (req, res, sesi) => require('./rute/kepuasan').laporan(req, res, sesi));
r.get('/admin/kepuasan/bingkai', (req, res) => require('./rute/kepuasan').bingkai(req, res));
r.get('/admin/kepuasan/bingkai/:berkas', (req, res, sesi, p) => require('./rute/kepuasan').bingkaiPdf(req, res, p.berkas));
r.post('/admin/kepuasan/:id/tampil', (req, res, sesi, p) => require('./rute/kepuasan').aturTampil(req, res, sesi, Number(p.id)));
r.post('/admin/kepuasan/:id/hapus', (req, res, sesi, p) => require('./rute/kepuasan').hapus(req, res, sesi, Number(p.id)));
r.get('/admin/opname', (req, res, sesi) => opname.daftar(req, res, sesi));
r.get('/admin/opname/baru', (req, res, sesi) => opname.formOpname(req, res, sesi));
r.post('/admin/opname', (req, res, sesi) => opname.simpanOpname(req, res, sesi));
r.get('/admin/opname/musnah', (req, res, sesi) => opname.formMusnah(req, res, sesi));
r.post('/admin/opname/musnah', (req, res, sesi) => opname.simpanMusnah(req, res, sesi));
r.get('/admin/opname/:id/batal', (req, res, sesi, p) => opname.formBatal(req, res, sesi, Number(p.id)));
r.post('/admin/opname/:id/batal', (req, res, sesi, p) => opname.simpanBatal(req, res, sesi, Number(p.id)));
r.get('/admin/opname/:id/cetak', (req, res, sesi, p) => opname.cetak(req, res, sesi, Number(p.id)));
r.get('/admin/invoice', (req, res, sesi) => invoice.daftar(req, res, sesi));
r.get('/admin/invoice/baru', (req, res, sesi) => invoice.formBaru(req, res, sesi));
r.post('/admin/invoice', (req, res, sesi) => invoice.simpan(req, res, sesi));
r.get('/admin/invoice/:id', (req, res, sesi, p) => invoice.rincian(req, res, sesi, Number(p.id)));
r.get('/admin/invoice/:id/kuitansi/:bid', (req, res, sesi, p) => invoice.kuitansi(req, res, sesi, Number(p.id), Number(p.bid)));
r.get('/admin/invoice/:id/cetak', (req, res, sesi, p) => invoice.cetak(req, res, sesi, Number(p.id)));
r.post('/admin/invoice/:id/bayar', (req, res, sesi, p) => invoice.bayar(req, res, sesi, Number(p.id)));
r.get('/admin/invoice/:id/edit', (req, res, sesi, p) => invoice.formEdit(req, res, sesi, Number(p.id)));
r.post('/admin/invoice/:id/edit', (req, res, sesi, p) => invoice.simpanEdit(req, res, sesi, Number(p.id)));
r.post('/admin/invoice/:id/bayar/:bid/batal', (req, res, sesi, p) => invoice.batalBayar(req, res, sesi, Number(p.id), Number(p.bid)));
r.post('/admin/invoice/:id/batal', (req, res, sesi, p) => invoice.batal(req, res, sesi, Number(p.id)));
r.get('/admin/penjualan', (req, res, sesi) => penjualan.kasir(req, res, sesi));
r.post('/admin/penjualan', (req, res, sesi) => penjualan.simpan(req, res, sesi));
r.get('/admin/penjualan/riwayat', (req, res, sesi) => penjualan.riwayat(req, res, sesi));
r.get('/admin/penjualan/kepatuhan', (req, res, sesi) => kepatuhan.laporan(req, res, sesi));
r.get('/admin/penjualan/kepatuhan.csv', (req, res) => kepatuhan.eksporCsv(req, res));
r.get('/admin/penjualan/resep', (req, res, sesi) => penjualan.bukuResep(req, res, sesi));
r.get('/admin/penjualan/resep.csv', (req, res) => penjualan.resepCsv(req, res));
r.get('/admin/penjualan/tutup', (req, res, sesi) => penjualan.tutup(req, res, sesi));
r.post('/admin/penjualan/tutup', (req, res, sesi) => penjualan.simpanTutup(req, res, sesi));
r.get('/admin/penjualan/tutup/:id/edit', (req, res, sesi, p) => require('./rute/penjualan-edit').formTutup(req, res, sesi, Number(p.id)));
r.post('/admin/penjualan/tutup/:id/edit', (req, res, sesi, p) => require('./rute/penjualan-edit').simpanTutup(req, res, sesi, Number(p.id)));
r.get('/admin/penjualan/:id/etiket', (req, res, sesi, p) => dokJual.formEtiket(req, res, sesi, Number(p.id)));
r.post('/admin/penjualan/:id/etiket', (req, res, sesi, p) => dokJual.simpanEtiket(req, res, sesi, Number(p.id)));
r.get('/admin/penjualan/:id/etiket/cetak', (req, res, sesi, p) => dokJual.cetakEtiket(req, res, sesi, Number(p.id)));
r.get('/admin/penjualan/:id/salinan-resep', (req, res, sesi, p) => dokJual.salinanResep(req, res, sesi, Number(p.id)));
r.get('/admin/penjualan/:id/surat-jalan', (req, res, sesi, p) => dokJual.suratJalan(req, res, sesi, Number(p.id)));
r.get('/admin/penjualan/:id', (req, res, sesi, p) => penjualan.rincian(req, res, sesi, Number(p.id)));
r.post('/admin/penjualan/:id/member', (req, res, sesi, p) => member.tautkanPenjualan(req, res, sesi, Number(p.id)));
r.get('/admin/penjualan/:id/bukti-transfer', (req, res, sesi, p) => member.lihatBukti(req, res, sesi, Number(p.id)));
r.post('/admin/penjualan/:id/bukti-transfer', (req, res, sesi, p) => member.tinjauBukti(req, res, sesi, Number(p.id)));
const penjualanEdit = require('./rute/penjualan-edit');
r.get('/admin/penjualan/:id/edit', (req, res, sesi, p) => penjualanEdit.formulir(req, res, sesi, Number(p.id)));
r.post('/admin/penjualan/:id/edit', (req, res, sesi, p) => penjualanEdit.simpan(req, res, sesi, Number(p.id)));
r.get('/admin/penjualan/:id/:jenis', (req, res, sesi, p) => (['nota', 'invoice', 'kuitansi'].includes(p.jenis) ? penjualan.dokumen(req, res, sesi, Number(p.id), p.jenis) : null));
r.post('/admin/penjualan/:id/batal', (req, res, sesi, p) => penjualan.batal(req, res, sesi, Number(p.id)));

r.get('/admin/konsinyasi', (req, res, sesi) => konsinyasi.daftar(req, res, sesi));
r.get('/admin/konsinyasi/terima', (req, res, sesi) => konsinyasi.formTerima(res, sesi));
r.post('/admin/konsinyasi/terima', (req, res, sesi) => konsinyasi.simpanTerima(req, res, sesi));
const konsEdit = require('./rute/konsinyasi-edit');
r.get('/admin/konsinyasi/terima/:id/edit', (req, res, sesi, p) => konsEdit.formTerima(req, res, sesi, Number(p.id)));
r.post('/admin/konsinyasi/terima/:id/edit', (req, res, sesi, p) => konsEdit.simpanTerima(req, res, sesi, Number(p.id)));
r.get('/admin/konsinyasi/setoran/:id/edit', (req, res, sesi, p) => konsEdit.formSetoran(req, res, sesi, Number(p.id)));
r.post('/admin/konsinyasi/setoran/:id/edit', (req, res, sesi, p) => konsEdit.simpanSetoran(req, res, sesi, Number(p.id)));
r.post('/admin/konsinyasi/setoran/:id/batal', (req, res, sesi, p) => konsEdit.batalSetoran(req, res, sesi, Number(p.id)));
r.get('/admin/konsinyasi/terima/:id/dokumen', (req, res, sesi, p) => konsinyasi.dokTerima(req, res, sesi, Number(p.id)));
r.get('/admin/konsinyasi/setoran/:id/dokumen', (req, res, sesi, p) => konsinyasi.dokSetoran(req, res, sesi, Number(p.id)));
r.get('/admin/konsinyasi/agen/:id', (req, res, sesi, p) => konsinyasi.agenRinci(req, res, sesi, Number(p.id)));
r.get('/admin/konsinyasi/agen/:id/laporan', (req, res, sesi, p) => konsinyasi.dokLaporan(req, res, sesi, Number(p.id)));
r.post('/admin/konsinyasi/agen/:id/setor', (req, res, sesi, p) => konsinyasi.setor(req, res, sesi, Number(p.id)));
r.post('/admin/konsinyasi/agen/:id/retur', (req, res, sesi, p) => konsinyasi.retur(req, res, sesi, Number(p.id)));
r.post('/admin/penjualan/:id/pihak', (req, res, sesi, p) => penjualan.simpanPihak(req, res, sesi, Number(p.id)));

r.get('/admin/kontak', (req, res, sesi) => kontak.halamanKontak(req, res, sesi));
r.post('/admin/kontak', (req, res, sesi) => kontak.simpanKontak(req, res, sesi));

const keuangan = require('./rute/keuangan');
const akuntansi = require('./rute/akuntansi');
r.get('/admin/keuangan', (req, res, sesi) => keuangan.daftar(req, res, sesi));
r.get('/admin/keuangan/ekspor.csv', (req, res, sesi) => keuangan.daftar(req, res, sesi, true));
r.get('/admin/keuangan/baru', (req, res, sesi) => keuangan.formulir(req, res, sesi, { jenis: req.query.get('jenis') }));
r.post('/admin/keuangan/baru', (req, res, sesi) => keuangan.simpan(req, res, sesi));
r.get('/admin/keuangan/bukti/:id', (req, res, sesi, p) => keuangan.bukti(req, res, sesi, Number(p.id)));
r.get('/admin/keuangan/:id/edit', (req, res, sesi, p) => keuangan.formulirEdit(req, res, sesi, Number(p.id)));
r.post('/admin/keuangan/:id/edit', (req, res, sesi, p) => keuangan.simpanEdit(req, res, sesi, Number(p.id)));
r.post('/admin/keuangan/:id/batal', (req, res, sesi, p) => keuangan.batal(req, res, sesi, Number(p.id)));
r.get('/admin/akuntansi', (req, res, sesi) => akuntansi.tampil(req, res, sesi));
const modalAwal = require('./rute/modal-awal');
const jurnal = require('./rute/jurnal');
r.get('/admin/akuntansi/jurnal/baru', (req, res, sesi) => jurnal.formulirBaru(req, res, sesi));
r.post('/admin/akuntansi/jurnal/baru', jurnal.simpanBaru);
r.get('/admin/akuntansi/jurnal/:id', (req, res, sesi, p) => jurnal.detail(req, res, sesi, p));
r.post('/admin/akuntansi/jurnal/:id', jurnal.simpanEdit);
r.post('/admin/akuntansi/jurnal/:id/batal', jurnal.batal);
r.get('/admin/akuntansi/saldo-awal', (req, res, sesi) => jurnal.formulirSaldo(req, res, sesi));
r.post('/admin/akuntansi/saldo-awal', jurnal.simpanSaldo);
r.get('/admin/akuntansi/tutup-bulan', (req, res, sesi) => jurnal.tutupBulan(req, res, sesi));
r.post('/admin/akuntansi/tutup-bulan', jurnal.simpanTutup);
r.get('/admin/akuntansi/modal-awal', modalAwal.formulir);
r.post('/admin/akuntansi/modal-awal', modalAwal.simpan);
r.get('/admin/akuntansi/:laporan', (req, res, sesi, p) => akuntansi.tampil(req, res, sesi, p.laporan));
r.get('/admin/akuntansi/:laporan/ekspor.csv', (req, res, sesi, p) => akuntansi.tampil(req, res, sesi, p.laporan, true));

// modul berikutnya: halaman sementara agar navigasi tidak buntu
r.get('/admin/panduan', (req, res, sesi) => require('./rute/panduan').admin(req, res, sesi));
r.get('/admin/pengaturan/pembayaran', (req, res, sesi) => require('./rute/pembayaran').tampil(req, res, sesi));
r.post('/admin/pengaturan/pembayaran', (req, res, sesi) => require('./rute/pembayaran').simpan(req, res, sesi));
r.post('/admin/pengaturan/pembayaran/qris', (req, res, sesi) => require('./rute/pembayaran').simpanQris(req, res, sesi));
r.post('/admin/pengaturan/pembayaran/qris-hapus', (req, res, sesi) => require('./rute/pembayaran').hapusQris(req, res, sesi));
r.get('/admin/customer', (req, res, sesi) => require('./rute/customer').daftar(req, res, sesi));
r.get('/admin/customer.csv', (req, res) => require('./rute/customer').eksporCsv(req, res));
r.get('/admin/kosongkan', (req, res, sesi) => require('./rute/kosongkan').tampil(req, res, sesi));
r.post('/admin/kosongkan', (req, res, sesi) => require('./rute/kosongkan').kirim(req, res, sesi));
r.get('/admin/uji', (req, res, sesi) => uji.halamanUji(req, res, sesi));
r.post('/admin/uji/mulai', (req, res, sesi) => uji.mulai(req, res, sesi));
r.post('/admin/uji/selesai', (req, res, sesi) => uji.selesai(req, res, sesi));
r.post('/admin/uji/atur-ulang', (req, res, sesi) => uji.aturUlang(req, res, sesi));
const SEGERA = {};
r.get('/admin/:modul', (req, res, sesi, p) => {
  if (!SEGERA[p.modul]) return null;
  res.html(halaman({ judul: SEGERA[p.modul], kini: '/admin/' + p.modul, sesi, isi: `
    <div class="adm-judul"><h1>${SEGERA[p.modul]}</h1></div>
    <section class="adm-panel"><div class="kosong"><img src="/aset/img/logo-96.png" alt=""><h3>Sedang Dibangun</h3><p>Modul ${SEGERA[p.modul].toLowerCase()} akan tersedia pada tahap berikutnya.</p><a class="tombol tombol--primer tombol--kembali" href="/admin">Kembali ke Dashboard</a></div></section>` }));
});
r.get('/admin/pengaturan', (req, res) => res.alih('/admin/pengaturan/apotek'));
r.get('/admin/pengaturan/apotek', (req, res, sesi) => pengaturan.halamanProfil(req, res, sesi));
r.post('/admin/pengaturan/apotek/foto-lokasi', pengaturan.simpanFotoLokasi);
r.post('/admin/pengaturan/apotek', (req, res, sesi) => pengaturan.simpanProfil(req, res, sesi));
r.post('/admin/pengaturan/harga', (req, res, sesi) => pengaturan.simpanHarga(req, res, sesi));
r.get('/admin/pengaturan/cadangan', (req, res, sesi) => cadanganRute.halamanCadangan(req, res, sesi));
r.get('/admin/pengaturan/cadangan/unduh', (req, res, sesi) => cadanganRute.unduh(req, res, sesi));
r.post('/admin/pengaturan/cadangan', (req, res, sesi) => cadanganRute.kirim(req, res, sesi));
r.get('/admin/pengaturan/akun', (req, res, sesi) => pengaturan.halamanAkun(req, res, sesi));
r.post('/admin/pengaturan/akun', (req, res, sesi) => pengaturan.gantiSandi(req, res, sesi));
r.get('/admin/pengaturan/kategori', (req, res, sesi) => pengaturan.halamanKategori(req, res, sesi));
r.post('/admin/pengaturan/kategori', (req, res) => pengaturan.tambahKategori(req, res));
r.get('/admin/pengaturan/:hal', (req, res) => res.alih('/admin/pengaturan/apotek'));

const TANPA_UJI = ['/admin/uji', '/admin/pengaturan/pembayaran', '/admin/keluar', '/admin/pengaturan/akun', '/admin/pengaturan/cadangan'];
const PUBLIK = new Set(['/admin/masuk', '/', '/kebijakan-privasi', '/masuk', '/daftar', '/produk', '/layanan', '/lokasi', '/panduan', '/tips']);
// /feedback memakai token formulir sendiri, sehingga sesi admin di peramban yang sama tidak ikut diperiksa.
const RUTE_MEMBER = new Set(['/puas', '/feedback', '/member/daftar', '/member/masuk', '/member/akun', '/member/pesanan', '/member/pesanan/bukti', '/member/pesanan/pengembalian', '/member/nota', '/member/bukti', '/member/profil', '/member/keluar', '/member/kata-sandi']);

const server = http.createServer(async (req, res) => {
  bantu(req, res);
  try {
    const url = new URL(req.url, 'http://lokal');
    req.query = url.searchParams;
    req.ip = (PRODUKSI && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress;

    if (url.pathname.startsWith('/aset/') && (req.method === 'GET' || req.method === 'HEAD')) {
      if (kirimStatis(res, AKAR_ASET, url.pathname.slice(6))) return;
    }
    if (url.pathname === '/sehat') return res.json({ ok: true });
    // Ekspor Excel: setiap laporan .csv di /admin juga tersedia sebagai .xlsx lewat konversi di server.
    if (req.method === 'GET' && url.pathname.startsWith('/admin/') && url.pathname.endsWith('.xlsx')) {
      url.pathname = url.pathname.slice(0, -5) + '.csv';
      const asli = res.unduh;
      res.unduh = (isi, nama, tipe) => (/^text\/csv/.test(tipe)
        ? asli(buatXlsx(uraiCsv(isi), nama.replace(/\.csv$/, '').slice(0, 31)), nama.replace(/\.csv$/, '.xlsx'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
        : asli(isi, nama, tipe));
    }

    const cocok = r.cari(req.method, url.pathname);
    if (!cocok) { res.html(halamanPolos({ judul: 'Tidak ditemukan', isi: '<main class="masuk-admin"><div class="adm-panel masuk-admin__kartu"><h1>Halaman Tidak Ditemukan</h1><a class="tombol tombol--primer tombol--kembali" href="/">Kembali ke Beranda</a></div></main>' }), 404); return; }

    const ruteMember = RUTE_MEMBER.has(url.pathname.replace(/\/$/, ''));
    const sesi = ruteMember ? null : auth.ambilSesi(bacaCookie(req)[NAMA_KUKI]);
    if (!ruteMember && !PUBLIK.has(url.pathname) && !url.pathname.startsWith('/gambar/produk/') && !url.pathname.startsWith('/gambar/lokasi/') && !url.pathname.startsWith('/gambar/qris/') && !url.pathname.startsWith('/tips/') && !sesi) return res.alih('/masuk');

    if (req.method === 'POST') {
      const tipe = String(req.headers['content-type'] || '');
      const buf = await bacaBody(req);
      req.form = tipe.startsWith('multipart/form-data') ? uraiMultipart(buf, tipe) : { kolom: uraiForm(buf.toString('utf8')), berkas: {} };
      // CSRF: formulir login dilindungi SameSite + pemeriksaan asal; lainnya wajib token sesi
      const asal = req.headers.origin;
      if (asal && new URL(asal).host !== req.headers.host) { res.writeHead(403); return res.end('Asal permintaan tidak sah.'); }
      if (sesi && url.pathname !== '/admin/masuk' && !samaAman(req.form.kolom._csrf, sesi.csrf)) { res.writeHead(403); return res.end('Sesi formulir kedaluwarsa. Muat ulang halaman.'); }
    }
    // Mode Uji Coba: halaman admin memakai salinan database uji, kecuali pengaturan mode itu sendiri,
    // Logout, Akun Saya, dan Cadangan Data yang selalu bekerja pada data asli.
    const pakaiUji = sesi && sesi.uji && url.pathname.startsWith('/admin') && !TANPA_UJI.some(a => url.pathname === a || url.pathname.startsWith(a + '/'));
    const hasil = pakaiUji ? await jalankanUji(() => cocok.h(req, res, sesi, cocok.param)) : await cocok.h(req, res, sesi, cocok.param);
    if (hasil === null && !res.headersSent) res.alih('/admin');
  } catch (e) {
    console.error(e);
    if (!res.headersSent) { res.writeHead(e.status || 500, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end(e.status ? e.message : 'Terjadi kesalahan pada server.'); }
  }
});

auth.siapkanPemilik();
pengaturan.siapkanTtd();
const PORT = Number(process.env.PORT || 3000);
server.listen(PORT, () => {
  console.log(`Mitra Bunda berjalan di port ${server.address().port}`);
  require('./cadangan').mulaiJadwal();
});
module.exports = server;

