'use strict';
// Lapisan data. Seluruh akses database lewat modul ini agar mudah dipindah ke PostgreSQL bila diperlukan.
process.removeAllListeners('warning');
const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const fs = require('node:fs');

const { AsyncLocalStorage } = require('node:async_hooks');

const lokasi = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'mitra-bunda.db');
fs.mkdirSync(path.dirname(lokasi), { recursive: true });
const dbAsli = new DatabaseSync(lokasi);
dbAsli.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

// Mode Uji Coba: permintaan admin yang sedang uji coba dijalankan di dalam konteks yang mengarahkan
// semua akses `db` ke salinan database terpisah (DB_UJI_PATH). Di luar konteks itu (startup, migrasi,
// jadwal cadangan, Customer) `db` selalu database asli, sehingga data uji tidak pernah masuk ke sistem.
const konteksUji = new AsyncLocalStorage();
const db = new Proxy(dbAsli, {
  get(_, kunci) {
    const aktif = konteksUji.getStore()?.db || dbAsli;
    const nilai = aktif[kunci];
    return typeof nilai === 'function' ? nilai.bind(aktif) : nilai;
  },
});

db.exec(`
CREATE TABLE IF NOT EXISTS pengguna (
  id INTEGER PRIMARY KEY,
  nama TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  hash TEXT NOT NULL,
  peran TEXT NOT NULL DEFAULT 'admin' CHECK (peran IN ('pemilik','admin','kasir')),
  aktif INTEGER NOT NULL DEFAULT 1,
  dibuat TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sesi (
  id TEXT PRIMARY KEY,
  pengguna_id INTEGER NOT NULL REFERENCES pengguna(id) ON DELETE CASCADE,
  csrf TEXT NOT NULL,
  kedaluwarsa INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS percobaan_masuk (
  kunci TEXT PRIMARY KEY,
  jumlah INTEGER NOT NULL,
  mulai INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS kategori (
  id INTEGER PRIMARY KEY,
  nama TEXT NOT NULL UNIQUE COLLATE NOCASE
);
CREATE TABLE IF NOT EXISTS produk (
  id INTEGER PRIMARY KEY,
  kode TEXT UNIQUE,
  nama TEXT NOT NULL,
  kategori_id INTEGER REFERENCES kategori(id) ON DELETE SET NULL,
  satuan TEXT NOT NULL DEFAULT 'pcs',
  harga_beli INTEGER NOT NULL DEFAULT 0 CHECK (harga_beli >= 0),
  harga_jual INTEGER NOT NULL DEFAULT 0 CHECK (harga_jual >= 0),
  stok_minimum INTEGER NOT NULL DEFAULT 0,
  foto TEXT,
  konsinyasi INTEGER NOT NULL DEFAULT 0,
  aktif INTEGER NOT NULL DEFAULT 1,
  dibuat TEXT NOT NULL DEFAULT (datetime('now'))
);
-- stok disimpan per batch agar FEFO dan tanggal kedaluwarsa bisa dilacak
CREATE TABLE IF NOT EXISTS batch (
  id INTEGER PRIMARY KEY,
  produk_id INTEGER NOT NULL REFERENCES produk(id) ON DELETE CASCADE,
  no_batch TEXT,
  kedaluwarsa TEXT,
  jumlah INTEGER NOT NULL CHECK (jumlah >= 0),
  harga_beli INTEGER NOT NULL DEFAULT 0,
  sumber TEXT NOT NULL DEFAULT 'awal',
  dibuat TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_batch_produk ON batch(produk_id, kedaluwarsa);

-- akuntansi sederhana (SAK EMKM)
CREATE TABLE IF NOT EXISTS akun (
  kode TEXT PRIMARY KEY,
  nama TEXT NOT NULL,
  jenis TEXT NOT NULL CHECK (jenis IN ('aset','liabilitas','ekuitas','pendapatan','beban')),
  saldo_normal TEXT NOT NULL CHECK (saldo_normal IN ('debit','kredit'))
);
CREATE TABLE IF NOT EXISTS jurnal (
  id INTEGER PRIMARY KEY,
  tanggal TEXT NOT NULL,
  keterangan TEXT NOT NULL,
  sumber TEXT NOT NULL,
  sumber_id INTEGER,
  dibuat_oleh INTEGER REFERENCES pengguna(id),
  dibuat TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS jurnal_baris (
  id INTEGER PRIMARY KEY,
  jurnal_id INTEGER NOT NULL REFERENCES jurnal(id) ON DELETE CASCADE,
  akun_kode TEXT NOT NULL REFERENCES akun(kode),
  debit INTEGER NOT NULL DEFAULT 0 CHECK (debit >= 0),
  kredit INTEGER NOT NULL DEFAULT 0 CHECK (kredit >= 0)
);
CREATE INDEX IF NOT EXISTS idx_jb_akun ON jurnal_baris(akun_kode);
CREATE TABLE IF NOT EXISTS pemasok (
  id INTEGER PRIMARY KEY,
  nama TEXT NOT NULL UNIQUE COLLATE NOCASE,
  telepon TEXT,
  alamat TEXT,
  tempo_hari INTEGER NOT NULL DEFAULT 30,
  aktif INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS pembelian (
  id INTEGER PRIMARY KEY,
  pemasok_id INTEGER NOT NULL REFERENCES pemasok(id),
  no_faktur TEXT NOT NULL,
  tanggal TEXT NOT NULL,
  total INTEGER NOT NULL CHECK (total >= 0),
  cara_bayar TEXT NOT NULL CHECK (cara_bayar IN ('tunai','transfer','utang')),
  jatuh_tempo TEXT,
  terbayar INTEGER NOT NULL DEFAULT 0,
  catatan TEXT,
  dibuat_oleh INTEGER REFERENCES pengguna(id),
  dibuat TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (pemasok_id, no_faktur)
);
CREATE TABLE IF NOT EXISTS pembelian_baris (
  id INTEGER PRIMARY KEY,
  pembelian_id INTEGER NOT NULL REFERENCES pembelian(id) ON DELETE CASCADE,
  produk_id INTEGER NOT NULL REFERENCES produk(id),
  batch_id INTEGER REFERENCES batch(id),
  jumlah INTEGER NOT NULL CHECK (jumlah > 0),
  harga INTEGER NOT NULL CHECK (harga >= 0),
  no_batch TEXT,
  kedaluwarsa TEXT
);
CREATE TABLE IF NOT EXISTS pembayaran_utang (
  id INTEGER PRIMARY KEY,
  pembelian_id INTEGER NOT NULL REFERENCES pembelian(id),
  tanggal TEXT NOT NULL,
  jumlah INTEGER NOT NULL CHECK (jumlah > 0),
  cara TEXT NOT NULL CHECK (cara IN ('tunai','transfer')),
  dibuat_oleh INTEGER REFERENCES pengguna(id),
  dibuat TEXT NOT NULL DEFAULT (datetime('now'))
);
-- surat pesanan ke PBF (Claude)
CREATE TABLE IF NOT EXISTS surat_pesanan (
  id INTEGER PRIMARY KEY,
  nomor TEXT NOT NULL UNIQUE,
  tanggal TEXT NOT NULL,
  pemasok_id INTEGER NOT NULL REFERENCES pemasok(id),
  jenis TEXT NOT NULL CHECK (jenis IN ('reguler','prekursor','oot')),
  catatan TEXT,
  dibuat_oleh INTEGER REFERENCES pengguna(id)
);
CREATE TABLE IF NOT EXISTS surat_pesanan_baris (
  id INTEGER PRIMARY KEY,
  sp_id INTEGER NOT NULL REFERENCES surat_pesanan(id) ON DELETE CASCADE,
  produk_id INTEGER NOT NULL REFERENCES produk(id),
  jumlah INTEGER NOT NULL CHECK (jumlah > 0),
  keterangan TEXT
);
-- pengaturan umum (profil apotek, dsb.)
CREATE TABLE IF NOT EXISTS pengaturan (
  kunci TEXT PRIMARY KEY,
  nilai TEXT
);
-- pelanggan tetap / perusahaan (Claude)
CREATE TABLE IF NOT EXISTS pelanggan (
  id INTEGER PRIMARY KEY,
  nama TEXT NOT NULL UNIQUE COLLATE NOCASE,
  jenis TEXT NOT NULL DEFAULT 'perorangan' CHECK (jenis IN ('perorangan','perusahaan')),
  alamat TEXT,
  telepon TEXT,
  catatan TEXT,
  aktif INTEGER NOT NULL DEFAULT 1
);
-- modul konsinyasi (Claude)
CREATE TABLE IF NOT EXISTS agen (
  id INTEGER PRIMARY KEY,
  nama TEXT NOT NULL UNIQUE COLLATE NOCASE,
  telepon TEXT,
  jadwal_setor_hari INTEGER NOT NULL DEFAULT 30,
  aktif INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS titipan_terima (
  id INTEGER PRIMARY KEY,
  agen_id INTEGER NOT NULL REFERENCES agen(id),
  nomor TEXT NOT NULL UNIQUE,
  tanggal TEXT NOT NULL,
  catatan TEXT,
  dibuat_oleh INTEGER REFERENCES pengguna(id)
);
CREATE TABLE IF NOT EXISTS titipan_terima_baris (
  id INTEGER PRIMARY KEY,
  terima_id INTEGER NOT NULL REFERENCES titipan_terima(id) ON DELETE CASCADE,
  produk_id INTEGER NOT NULL REFERENCES produk(id),
  batch_id INTEGER NOT NULL REFERENCES batch(id),
  jumlah INTEGER NOT NULL CHECK (jumlah > 0),
  harga_agen INTEGER NOT NULL CHECK (harga_agen >= 0)
);
CREATE TABLE IF NOT EXISTS titipan_setoran (
  id INTEGER PRIMARY KEY,
  agen_id INTEGER NOT NULL REFERENCES agen(id),
  nomor TEXT NOT NULL UNIQUE,
  tanggal TEXT NOT NULL,
  jumlah INTEGER NOT NULL CHECK (jumlah > 0),
  cara TEXT NOT NULL CHECK (cara IN ('tunai','transfer')),
  dibuat_oleh INTEGER REFERENCES pengguna(id)
);
CREATE TABLE IF NOT EXISTS titipan_retur (
  id INTEGER PRIMARY KEY,
  agen_id INTEGER NOT NULL REFERENCES agen(id),
  nomor TEXT NOT NULL,
  tanggal TEXT NOT NULL,
  produk_id INTEGER NOT NULL REFERENCES produk(id),
  batch_id INTEGER NOT NULL REFERENCES batch(id),
  jumlah INTEGER NOT NULL CHECK (jumlah > 0),
  alasan TEXT,
  dibuat_oleh INTEGER REFERENCES pengguna(id)
);
-- modul penjualan (Claude)
CREATE TABLE IF NOT EXISTS penjualan (
  id INTEGER PRIMARY KEY,
  nomor TEXT NOT NULL UNIQUE,
  tanggal TEXT NOT NULL,
  waktu TEXT NOT NULL,
  subtotal INTEGER NOT NULL,
  diskon INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL,
  hpp INTEGER NOT NULL DEFAULT 0,
  cara TEXT NOT NULL CHECK (cara IN ('tunai','transfer','qris')),
  dibayar INTEGER NOT NULL,
  pelanggan TEXT,
  batal INTEGER NOT NULL DEFAULT 0,
  alasan_batal TEXT,
  jurnal_id INTEGER,
  dibuat_oleh INTEGER REFERENCES pengguna(id)
);
CREATE INDEX IF NOT EXISTS idx_penjualan_tgl ON penjualan(tanggal);
CREATE TABLE IF NOT EXISTS penjualan_baris (
  id INTEGER PRIMARY KEY,
  penjualan_id INTEGER NOT NULL REFERENCES penjualan(id) ON DELETE CASCADE,
  produk_id INTEGER NOT NULL REFERENCES produk(id),
  batch_id INTEGER NOT NULL REFERENCES batch(id),
  jumlah INTEGER NOT NULL CHECK (jumlah > 0),
  harga INTEGER NOT NULL,
  hpp_satuan INTEGER NOT NULL,
  konsinyasi INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS resep (
  id INTEGER PRIMARY KEY,
  penjualan_id INTEGER NOT NULL UNIQUE REFERENCES penjualan(id) ON DELETE CASCADE,
  dokter TEXT NOT NULL,
  pasien TEXT NOT NULL,
  tanggal_resep TEXT,
  foto TEXT
);
CREATE TABLE IF NOT EXISTS tutup_kasir (
  id INTEGER PRIMARY KEY,
  tanggal TEXT NOT NULL UNIQUE,
  modal_awal INTEGER NOT NULL,
  tunai_sistem INTEGER NOT NULL,
  kas_fisik INTEGER NOT NULL,
  selisih INTEGER NOT NULL,
  catatan TEXT,
  dibuat_oleh INTEGER REFERENCES pengguna(id),
  dibuat TEXT NOT NULL DEFAULT (datetime('now'))
);
-- keuangan: transaksi kas dan bank yang dicatat secara manual
CREATE TABLE IF NOT EXISTS kas_manual (
  id INTEGER PRIMARY KEY,
  tanggal TEXT NOT NULL,
  jenis TEXT NOT NULL CHECK (jenis IN ('biaya', 'modal', 'prive', 'mutasi')),
  akun_debit TEXT NOT NULL REFERENCES akun(kode),
  akun_kredit TEXT NOT NULL REFERENCES akun(kode),
  jumlah INTEGER NOT NULL CHECK (jumlah > 0),
  catatan TEXT NOT NULL,
  kunci TEXT NOT NULL UNIQUE,
  dibuat_oleh INTEGER NOT NULL REFERENCES pengguna(id),
  dibuat TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (akun_debit <> akun_kredit)
);
CREATE INDEX IF NOT EXISTS idx_kas_manual_tanggal ON kas_manual(tanggal);
-- Rincian faktur dan biaya persediaan pembelian.
CREATE TABLE IF NOT EXISTS pembelian_biaya (
  pembelian_id INTEGER PRIMARY KEY REFERENCES pembelian(id) ON DELETE CASCADE,
  mode_ppn TEXT NOT NULL,
  target_margin INTEGER,
  ppn INTEGER NOT NULL,
  diskon INTEGER NOT NULL,
  ongkir INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS pembelian_baris_biaya (
  baris_id INTEGER PRIMARY KEY REFERENCES pembelian_baris(id) ON DELETE CASCADE,
  diskon INTEGER NOT NULL,
  ppn INTEGER NOT NULL,
  ongkir INTEGER NOT NULL,
  biaya INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS koreksi_modal_awal (
  id INTEGER PRIMARY KEY,
  kunci TEXT NOT NULL UNIQUE,
  tanggal TEXT NOT NULL,
  saldo_sebelum INTEGER NOT NULL,
  saldo_target INTEGER NOT NULL,
  akun_lawan TEXT NOT NULL REFERENCES akun(kode),
  alasan TEXT NOT NULL,
  dibuat_oleh INTEGER NOT NULL REFERENCES pengguna(id)
);
-- Akun situs publik dan sesi Customer terpisah dari panel admin.
CREATE TABLE IF NOT EXISTS member (
  id INTEGER PRIMARY KEY,
  whatsapp TEXT NOT NULL UNIQUE,
  jenis_kelamin TEXT NOT NULL CHECK (jenis_kelamin IN ('laki-laki', 'perempuan')),
  hash TEXT NOT NULL,
  terdaftar INTEGER NOT NULL,
  reset_sampai INTEGER
);
CREATE TABLE IF NOT EXISTS sesi_member (
  id TEXT PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES member(id),
  csrf TEXT NOT NULL,
  kedaluwarsa INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS batas_member (
  kunci TEXT PRIMARY KEY,
  jumlah INTEGER NOT NULL,
  sampai INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS penjualan_member (
  penjualan_id INTEGER PRIMARY KEY REFERENCES penjualan(id),
  member_id INTEGER NOT NULL REFERENCES member(id),
  bukti TEXT,
  status TEXT CHECK (status IN ('ditinjau', 'diterima', 'ditolak'))
);
CREATE INDEX IF NOT EXISTS idx_penjualan_member ON penjualan_member(member_id, penjualan_id);

CREATE TABLE IF NOT EXISTS pesanan_ambil (
  id INTEGER PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,
  member_id INTEGER NOT NULL REFERENCES member(id),
  produk_id INTEGER NOT NULL REFERENCES produk(id),
  jumlah INTEGER NOT NULL CHECK (jumlah BETWEEN 1 AND 99),
  dibuat INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'baru' CHECK (status IN ('baru','bayar','periksa','siap','selesai','batal')),
  harga INTEGER,
  instruksi TEXT,
  bukti TEXT,
  alasan TEXT,
  penjualan_id INTEGER UNIQUE REFERENCES penjualan(id)
);
CREATE INDEX IF NOT EXISTS idx_pesanan_member ON pesanan_ambil(member_id, id);
CREATE INDEX IF NOT EXISTS idx_pesanan_status ON pesanan_ambil(status, id);

CREATE TABLE IF NOT EXISTS pengembalian_pesanan (
  pesanan_id INTEGER PRIMARY KEY REFERENCES pesanan_ambil(id),
  nominal INTEGER NOT NULL CHECK (nominal > 0),
  alasan TEXT NOT NULL,
  referensi TEXT NOT NULL COLLATE NOCASE UNIQUE,
  bukti TEXT NOT NULL,
  tanggal TEXT NOT NULL
);

-- Invoice manual (jasa/biaya non-stok)
CREATE TABLE IF NOT EXISTS invoice_manual (
  id INTEGER PRIMARY KEY,
  nomor TEXT NOT NULL UNIQUE,
  tanggal TEXT NOT NULL,
  jatuh_tempo TEXT,
  pihak TEXT NOT NULL,
  alamat TEXT,
  total INTEGER NOT NULL CHECK (total > 0),
  terbayar INTEGER NOT NULL DEFAULT 0,
  catatan TEXT,
  batal INTEGER NOT NULL DEFAULT 0,
  alasan_batal TEXT,
  jurnal_id INTEGER,
  dibuat_oleh INTEGER,
  dibuat TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS invoice_manual_baris (
  id INTEGER PRIMARY KEY,
  invoice_id INTEGER NOT NULL REFERENCES invoice_manual(id),
  keterangan TEXT NOT NULL,
  jumlah INTEGER NOT NULL CHECK (jumlah > 0),
  harga INTEGER NOT NULL CHECK (harga > 0)
);
CREATE TABLE IF NOT EXISTS invoice_manual_bayar (
  id INTEGER PRIMARY KEY,
  invoice_id INTEGER NOT NULL REFERENCES invoice_manual(id),
  tanggal TEXT NOT NULL,
  jumlah INTEGER NOT NULL CHECK (jumlah > 0),
  cara TEXT NOT NULL CHECK (cara IN ('tunai','transfer','qris'))
);

-- Stok opname dan pemusnahan (Claude)
CREATE TABLE IF NOT EXISTS opname (
  id INTEGER PRIMARY KEY,
  nomor TEXT NOT NULL UNIQUE,
  jenis TEXT NOT NULL CHECK (jenis IN ('opname','musnah')),
  tanggal TEXT NOT NULL,
  lokasi TEXT,
  saksi TEXT,
  cara TEXT,
  catatan TEXT,
  nilai INTEGER NOT NULL DEFAULT 0,
  jurnal_id INTEGER,
  dibuat_oleh INTEGER,
  dibuat TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS opname_baris (
  id INTEGER PRIMARY KEY,
  opname_id INTEGER NOT NULL REFERENCES opname(id),
  produk_id INTEGER NOT NULL REFERENCES produk(id),
  batch_id INTEGER NOT NULL REFERENCES batch(id),
  sistem INTEGER NOT NULL,
  fisik INTEGER NOT NULL,
  selisih INTEGER NOT NULL,
  harga_beli INTEGER NOT NULL
);

-- Etiket obat dan surat jalan (Claude)
CREATE TABLE IF NOT EXISTS etiket (
  id INTEGER PRIMARY KEY,
  penjualan_id INTEGER NOT NULL REFERENCES penjualan(id),
  produk_id INTEGER NOT NULL REFERENCES produk(id),
  jenis TEXT NOT NULL CHECK (jenis IN ('dalam','luar')),
  aturan TEXT NOT NULL,
  keterangan TEXT,
  UNIQUE (penjualan_id, produk_id)
);

-- Retur ke Supplier (Claude)
CREATE TABLE IF NOT EXISTS retur_pemasok (
  id INTEGER PRIMARY KEY,
  nomor TEXT NOT NULL UNIQUE,
  tanggal TEXT NOT NULL,
  pembelian_id INTEGER NOT NULL REFERENCES pembelian(id),
  penyelesaian TEXT NOT NULL CHECK (penyelesaian IN ('potong_utang','tunai','transfer')),
  alasan TEXT NOT NULL,
  total INTEGER NOT NULL,
  jurnal_id INTEGER,
  dibuat_oleh INTEGER,
  dibuat TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS retur_pemasok_baris (
  id INTEGER PRIMARY KEY,
  retur_id INTEGER NOT NULL REFERENCES retur_pemasok(id),
  produk_id INTEGER NOT NULL REFERENCES produk(id),
  batch_id INTEGER NOT NULL REFERENCES batch(id),
  jumlah INTEGER NOT NULL CHECK (jumlah > 0),
  harga INTEGER NOT NULL
);

-- Layanan dan harga jasa (Claude)
CREATE TABLE IF NOT EXISTS layanan (
  id INTEGER PRIMARY KEY,
  nama TEXT NOT NULL UNIQUE COLLATE NOCASE,
  deskripsi TEXT NOT NULL DEFAULT '',
  harga INTEGER CHECK (harga IS NULL OR harga >= 0),
  ikon TEXT NOT NULL DEFAULT 'konsultasi',
  tampil INTEGER NOT NULL DEFAULT 1,
  urutan INTEGER NOT NULL DEFAULT 0
);

-- Jasa layanan yang dijual lewat Kasir (Claude)
CREATE TABLE IF NOT EXISTS penjualan_jasa (
  id INTEGER PRIMARY KEY,
  penjualan_id INTEGER NOT NULL REFERENCES penjualan(id),
  layanan_id INTEGER REFERENCES layanan(id),
  nama TEXT NOT NULL,
  jumlah INTEGER NOT NULL CHECK (jumlah > 0),
  harga INTEGER NOT NULL CHECK (harga >= 0)
);

-- Cadangan: foto yang sudah diunggah ke Google Drive (unggah bertahap, nama berkas foto tidak pernah berubah)
CREATE TABLE IF NOT EXISTS cadangan_foto (
  nama TEXT PRIMARY KEY,
  drive_id TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  waktu TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Akuntansi: koreksi jurnal dan penutupan bulan
CREATE TABLE IF NOT EXISTS jurnal_revisi (
  id INTEGER PRIMARY KEY,
  jurnal_lama INTEGER NOT NULL UNIQUE REFERENCES jurnal(id),
  jurnal_pembalik INTEGER NOT NULL REFERENCES jurnal(id),
  jurnal_baru INTEGER REFERENCES jurnal(id),
  alasan TEXT NOT NULL,
  oleh INTEGER REFERENCES pengguna(id),
  waktu TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS jurnal_manual_kunci (
  kunci TEXT PRIMARY KEY,
  jurnal_id INTEGER NOT NULL REFERENCES jurnal(id)
);
CREATE TABLE IF NOT EXISTS periode_kunci (
  bulan TEXT PRIMARY KEY CHECK (bulan GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]'),
  dikunci_oleh INTEGER REFERENCES pengguna(id),
  dikunci TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Kepuasan Customer: a1 sampai a8 mengikuti urutan ASPEK di src/rute/kepuasan.js
CREATE TABLE IF NOT EXISTS kepuasan (
  id INTEGER PRIMARY KEY,
  kunci TEXT NOT NULL UNIQUE,
  nama TEXT NOT NULL,
  whatsapp TEXT NOT NULL,
  a1 INTEGER NOT NULL CHECK (a1 BETWEEN 1 AND 3),
  a2 INTEGER NOT NULL CHECK (a2 BETWEEN 1 AND 3),
  a3 INTEGER NOT NULL CHECK (a3 BETWEEN 1 AND 3),
  a4 INTEGER NOT NULL CHECK (a4 BETWEEN 1 AND 3),
  a5 INTEGER NOT NULL CHECK (a5 BETWEEN 1 AND 3),
  a6 INTEGER NOT NULL CHECK (a6 BETWEEN 1 AND 3),
  a7 INTEGER NOT NULL CHECK (a7 BETWEEN 1 AND 3),
  a8 INTEGER NOT NULL CHECK (a8 BETWEEN 1 AND 3),
  total INTEGER NOT NULL CHECK (total BETWEEN 8 AND 24),
  saran TEXT NOT NULL DEFAULT '',
  izin INTEGER NOT NULL DEFAULT 0,
  tampil INTEGER NOT NULL DEFAULT 0,
  waktu TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_kepuasan_nomor ON kepuasan(whatsapp, waktu);
CREATE TABLE IF NOT EXISTS log_aktivitas (
  id INTEGER PRIMARY KEY,
  pengguna_id INTEGER,
  aksi TEXT NOT NULL,
  rincian TEXT,
  waktu TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

// kolom tambahan untuk basis data lama
const kolomAda = (t, k) => db.prepare(`PRAGMA table_info(${t})`).all().some(c => c.name === k);
const DURASI_BAYAR_PESANAN = 24 * 60 * 60 * 1000;
if (!kolomAda('pesanan_ambil', 'batas_bayar')) {
  transaksi(() => {
    db.exec('ALTER TABLE pesanan_ambil ADD COLUMN batas_bayar INTEGER');
    db.prepare("UPDATE pesanan_ambil SET batas_bayar = ? WHERE status = 'bayar'")
      .run(Date.now() + DURASI_BAYAR_PESANAN);
  });
}

if (!kolomAda('retur_pemasok', 'kunci_permintaan')) db.exec('ALTER TABLE retur_pemasok ADD COLUMN kunci_permintaan TEXT');
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_retur_pemasok_permintaan ON retur_pemasok(pembelian_id, kunci_permintaan)');

if (!kolomAda('penjualan_member', 'alasan_tolak')) db.exec('ALTER TABLE penjualan_member ADD COLUMN alasan_tolak TEXT');
if (!kolomAda('opname', 'batal_oleh')) db.exec('ALTER TABLE opname ADD COLUMN batal_oleh INTEGER REFERENCES opname(id)');
if (!kolomAda('opname', 'membatalkan')) db.exec('ALTER TABLE opname ADD COLUMN membatalkan INTEGER REFERENCES opname(id)');
if (!kolomAda('invoice_manual_bayar', 'batal')) db.exec('ALTER TABLE invoice_manual_bayar ADD COLUMN batal INTEGER NOT NULL DEFAULT 0');
if (!kolomAda('titipan_setoran', 'batal')) db.exec('ALTER TABLE titipan_setoran ADD COLUMN batal INTEGER NOT NULL DEFAULT 0');
if (!kolomAda('kas_manual', 'batal')) db.exec('ALTER TABLE kas_manual ADD COLUMN batal INTEGER NOT NULL DEFAULT 0');
if (!kolomAda('produk', 'agen_id')) db.exec('ALTER TABLE produk ADD COLUMN agen_id INTEGER REFERENCES agen(id)');
if (!kolomAda('penjualan', 'pelanggan_alamat')) db.exec('ALTER TABLE penjualan ADD COLUMN pelanggan_alamat TEXT');
if (!kolomAda('sesi', 'uji')) db.exec('ALTER TABLE sesi ADD COLUMN uji INTEGER NOT NULL DEFAULT 0');
if (!kolomAda('produk', 'margin')) db.exec('ALTER TABLE produk ADD COLUMN margin REAL');
if (!kolomAda('produk', 'harga_otomatis')) db.exec('ALTER TABLE produk ADD COLUMN harga_otomatis INTEGER NOT NULL DEFAULT 0');
if (!kolomAda('produk', 'tampil')) db.exec('ALTER TABLE produk ADD COLUMN tampil INTEGER NOT NULL DEFAULT 1');
if (!kolomAda('produk', 'bentuk')) db.exec("ALTER TABLE produk ADD COLUMN bentuk TEXT NOT NULL DEFAULT 'tablet'");
if (!kolomAda('produk', 'golongan')) db.exec("ALTER TABLE produk ADD COLUMN golongan TEXT NOT NULL DEFAULT 'bebas'");

const AKUN_AWAL = [
  ['1-101', 'Kas', 'aset', 'debit'],
  ['1-102', 'Bank', 'aset', 'debit'],
  ['1-103', 'Piutang usaha', 'aset', 'debit'],
  ['1-104', 'Persediaan obat dan barang', 'aset', 'debit'],
  ['1-201', 'Peralatan', 'aset', 'debit'],
  ['2-101', 'Utang usaha (pemasok)', 'liabilitas', 'kredit'],
  ['2-102', 'Utang konsinyasi (agen)', 'liabilitas', 'kredit'],
  ['2-104', 'Dana Customer yang harus dikembalikan', 'liabilitas', 'kredit'],
  ['2-103', 'Utang pajak', 'liabilitas', 'kredit'],
  ['3-101', 'Modal pemilik', 'ekuitas', 'kredit'],
  ['3-102', 'Prive', 'ekuitas', 'debit'],
  ['4-101', 'Penjualan', 'pendapatan', 'kredit'],
  ['4-102', 'Pendapatan komisi konsinyasi', 'pendapatan', 'kredit'],
  ['4-103', 'Diskon penjualan', 'pendapatan', 'debit'],
  ['4-109', 'Pendapatan lain-lain', 'pendapatan', 'kredit'],
  ['5-101', 'Harga pokok penjualan', 'beban', 'debit'],
  ['5-201', 'Beban gaji', 'beban', 'debit'],
  ['5-202', 'Beban sewa', 'beban', 'debit'],
  ['5-203', 'Beban listrik dan air', 'beban', 'debit'],
  ['5-204', 'Beban kedaluwarsa dan rusak', 'beban', 'debit'],
  ['5-205', 'Beban pajak (PPh final)', 'beban', 'debit'],
  ['5-299', 'Beban lain-lain', 'beban', 'debit'],
  ['5-206', 'Selisih stok opname', 'beban', 'debit'],
  ['4-104', 'Pendapatan jasa layanan', 'pendapatan', 'kredit'],
];
const tambahAkun = db.prepare('INSERT OR IGNORE INTO akun (kode, nama, jenis, saldo_normal) VALUES (?, ?, ?, ?)');
for (const a of AKUN_AWAL) tambahAkun.run(...a);

for (const k of ['Obat bebas', 'Obat bebas terbatas', 'Obat keras', 'Vitamin dan suplemen', 'Alat kesehatan', 'Perawatan ibu dan bayi', 'Herbal']) {
  db.prepare('INSERT OR IGNORE INTO kategori (nama) VALUES (?)').run(k);
}

// Migrasi aditif: barang retur dikarantina di luar stok batch yang dapat dijual.
db.exec(`CREATE TABLE IF NOT EXISTS karantina_retur (
  id INTEGER PRIMARY KEY,
  sumber TEXT NOT NULL CHECK (sumber IN ('penjualan','pesanan')),
  sumber_id INTEGER NOT NULL,
  batch_id INTEGER NOT NULL REFERENCES batch(id),
  jumlah INTEGER NOT NULL CHECK (jumlah > 0),
  status TEXT NOT NULL DEFAULT 'karantina' CHECK (status IN ('karantina','layak','dilepas','musnah')),
  alasan TEXT NOT NULL,
  dibuat_oleh INTEGER REFERENCES pengguna(id),
  diperiksa_oleh INTEGER REFERENCES pengguna(id),
  disetujui_oleh INTEGER REFERENCES pengguna(id),
  catatan TEXT,
  dibuat TEXT NOT NULL DEFAULT (datetime('now')),
  diperiksa TEXT,
  diputus TEXT,
  UNIQUE(sumber, sumber_id, batch_id)
);
CREATE TABLE IF NOT EXISTS karantina_riwayat (
  id INTEGER PRIMARY KEY,
  karantina_id INTEGER NOT NULL REFERENCES karantina_retur(id),
  aksi TEXT NOT NULL,
  dari_status TEXT,
  ke_status TEXT NOT NULL,
  pengguna_id INTEGER REFERENCES pengguna(id),
  catatan TEXT,
  dibuat TEXT NOT NULL DEFAULT (datetime('now'))
);`);

function transaksi(fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const h = fn(); db.exec('COMMIT'); return h; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
}

// Jurnal wajib seimbang. Dipanggil di dalam transaksi oleh modul penjualan, pembelian, konsinyasi, dsb.
function catatJurnal({ tanggal, keterangan, sumber, sumberId = null, oleh = null, baris }) {
  if (!Array.isArray(baris) || !baris.length) throw new Error('Baris jurnal harus berupa array tidak kosong.');
  const d = baris.reduce((s, b) => s + (b.debit || 0), 0);
  const k = baris.reduce((s, b) => s + (b.kredit || 0), 0);
  if (!Array.isArray(baris) || !baris.length || baris.some(b =>
    !Number.isSafeInteger(b.debit || 0) || !Number.isSafeInteger(b.kredit || 0) ||
    (b.debit || 0) < 0 || (b.kredit || 0) < 0 ||
    ((b.debit || 0) > 0 && (b.kredit || 0) > 0)) ||
    !Number.isSafeInteger(d) || !Number.isSafeInteger(k) || d !== k || d === 0) {
    throw new Error(`Jurnal tidak seimbang atau nominal tidak valid (debit ${d}, kredit ${k}).`);
  }
  if (typeof tanggal !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(tanggal)) throw new Error('Tanggal jurnal tidak valid.');
  if (bulanTerkunci(tanggal)) {
    throw new Error(`Bulan ${tanggal.slice(0, 7)} sudah ditutup. Buka kembali bulan tersebut di Akuntansi > Tutup Bulan sebelum mencatat atau mengubah transaksi.`);
  }
  // Kunci sumber yang sama tidak boleh menghasilkan dua jurnal.
  // Pemeriksaan ini harus berlangsung di dalam transaksi BEGIN IMMEDIATE milik pemanggil.
  if (sumberId !== null) {
    if (!Number.isSafeInteger(sumberId) || sumberId <= 0) throw new Error('ID sumber jurnal tidak valid.');
    // Jurnal yang sudah dikoreksi (dibalik) tidak menghalangi jurnal pengganti untuk sumber yang sama.
    if (db.prepare(`SELECT 1 FROM jurnal j WHERE sumber = ? AND sumber_id = ?
      AND NOT EXISTS (SELECT 1 FROM jurnal_revisi r WHERE r.jurnal_lama = j.id) LIMIT 1`).get(sumber, sumberId)) {
      throw new Error('Jurnal untuk sumber transaksi ini sudah tercatat.');
    }
  }
  const j = db.prepare('INSERT INTO jurnal (tanggal, keterangan, sumber, sumber_id, dibuat_oleh) VALUES (?, ?, ?, ?, ?)')
    .run(tanggal, keterangan, sumber, sumberId, oleh);
  const ins = db.prepare('INSERT INTO jurnal_baris (jurnal_id, akun_kode, debit, kredit) VALUES (?, ?, ?, ?)');
  for (const b of baris) ins.run(j.lastInsertRowid, b.akun, b.debit || 0, b.kredit || 0);
  return Number(j.lastInsertRowid);
}

// Bulan yang sudah ditutup tidak menerima jurnal baru, termasuk koreksi.
function bulanTerkunci(tanggal) {
  return !!db.prepare('SELECT 1 FROM periode_kunci WHERE bulan = ?').get(String(tanggal).slice(0, 7));
}

function log(penggunaId, aksi, rincian) {
  db.prepare('INSERT INTO log_aktivitas (pengguna_id, aksi, rincian) VALUES (?, ?, ?)').run(penggunaId, aksi, rincian ? JSON.stringify(rincian) : null);
}

function pengaturan(kunci, bawaan = '') {
  const r = db.prepare('SELECT nilai FROM pengaturan WHERE kunci = ?').get(kunci);
  return r && r.nilai != null ? r.nilai : bawaan;
}
function setelPengaturan(kunci, nilai) {
  db.prepare('INSERT INTO pengaturan (kunci, nilai) VALUES (?, ?) ON CONFLICT(kunci) DO UPDATE SET nilai = excluded.nilai').run(kunci, nilai);
}

function kedaluwarsakanPesanan() {
  db.prepare(`UPDATE pesanan_ambil SET status = 'batal',
    alasan = 'Batas unggah bukti transfer telah lewat. Jika sudah transfer, hubungi apotek dengan nomor pesanan.'
    WHERE status = 'bayar' AND batas_bayar <= ?`).run(Date.now());
}

function jumlahTindakanPesanan(memberId) {
  kedaluwarsakanPesanan();
  if (memberId === undefined) {
    return db.prepare("SELECT COUNT(*) n FROM pesanan_ambil WHERE status IN ('baru', 'periksa')").get().n;
  }
  return db.prepare("SELECT COUNT(*) n FROM pesanan_ambil WHERE member_id = ? AND status IN ('bayar', 'siap')").get(memberId).n;
}

// ---------- Mode Uji Coba ----------
const lokasiUji = process.env.DB_UJI_PATH || path.join(path.dirname(lokasi), 'mitra-bunda-uji.db');
let dbUji = null;
function hapusBerkasUji() {
  if (dbUji) { try { dbUji.close(); } catch {} dbUji = null; }
  for (const f of [lokasiUji, lokasiUji + '-wal', lokasiUji + '-shm']) fs.rmSync(f, { force: true });
}
// Salinan baru dari data asli (produk, stok, kontak), tanpa sesi login. Selalu dibuat ulang saat
// aplikasi dinyalakan agar skemanya sama dengan versi terbaru.
function buatDataUji() {
  hapusBerkasUji();
  if (path.resolve(lokasiUji) === path.resolve(lokasi)) throw new Error('DB_UJI_PATH tidak boleh sama dengan DB_PATH.');
  dbAsli.prepare('VACUUM INTO ?').run(lokasiUji);
  dbUji = new DatabaseSync(lokasiUji);
  dbUji.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; DELETE FROM sesi; DELETE FROM sesi_member;');
  return dbUji;
}
function databaseUji() { return dbUji || buatDataUji(); }
const sedangUji = () => !!konteksUji.getStore();
// Nomor dokumen di Mode Uji Coba diberi awalan UJI- agar tidak tertukar dengan dokumen asli.
const awalanUji = (n) => (sedangUji() ? 'UJI-' + n : n);
function jalankanUji(fn) { return konteksUji.run({ db: databaseUji() }, fn); }
// Data uji lama dibuang setiap aplikasi dinyalakan; semua sesi kembali ke mode biasa.
hapusBerkasUji();
dbAsli.exec('UPDATE sesi SET uji = 0 WHERE uji = 1');

module.exports = { awalanUji, sedangUji, jalankanUji, buatDataUji, DURASI_BAYAR_PESANAN, kedaluwarsakanPesanan, jumlahTindakanPesanan, db, transaksi, catatJurnal, bulanTerkunci, log, pengaturan, setelPengaturan };



// member_nama_kolom: profil Customer (aditif)
if (!db.prepare("SELECT 1 FROM pragma_table_info('member') WHERE name = 'nama'").get()) db.exec('ALTER TABLE member ADD COLUMN nama TEXT');
if (!db.prepare("SELECT 1 FROM pragma_table_info('penjualan') WHERE name = 'member_id'").get()) db.exec('ALTER TABLE penjualan ADD COLUMN member_id INTEGER REFERENCES member(id)');

// Layanan bawaan (harga kosong = belum diatur, 0 = gratis); hanya diisi bila tabel masih kosong.
if (!db.prepare('SELECT 1 FROM layanan LIMIT 1').get()) {
  const ins = db.prepare('INSERT INTO layanan (nama, deskripsi, harga, ikon, urutan) VALUES (?, ?, ?, ?, ?)');
  [['Cek Kolesterol Total', 'Pemeriksaan kadar kolesterol total dengan alat tes cepat, hasil dalam beberapa menit.', null, 'kolesterol'],
   ['Cek Gula Darah', 'Pemantauan gula darah sewaktu atau puasa untuk membantu mengontrol diabetes.', null, 'glukosa'],
   ['Cek Asam Urat', 'Pemeriksaan kadar asam urat bagi yang sering nyeri sendi atau ingin memantau.', null, 'urat'],
   ['Cek Tekanan Darah', 'Pengukuran tensi dengan tensimeter digital, kapan saja selama apotek buka.', null, 'tensi'],
   ['Konsultasi Obat', 'Tanya apoteker soal pilihan obat, cara pakai, dan swamedikasi untuk keluhan ringan.', 0, 'konsultasi'],
   ['Tebus Resep Dokter', 'Resep disiapkan dan diperiksa langsung oleh apoteker penanggung jawab.', null, 'resep'],
  ].forEach((x, i) => ins.run(...x, i + 1));
}
if (!db.prepare("SELECT 1 FROM pragma_table_info('produk') WHERE name = 'oot'").get()) db.exec('ALTER TABLE produk ADD COLUMN oot INTEGER NOT NULL DEFAULT 0');
