-- ============================================================
-- MS EvenScan Family Camp — Schema Lengkap
-- ============================================================

-- Tabel pendaftar (LEGACY — backward compatibility)
CREATE TABLE IF NOT EXISTS pendaftar (
    id TEXT PRIMARY KEY,
    nama TEXT NOT NULL,
    email TEXT,
    no_whatsapp TEXT NOT NULL,
    instansi TEXT,
    jenis_kelamin TEXT,
    nip TEXT,
    domisili TEXT,
    alasan TEXT,
    screenshot_url TEXT,
    qr_code_url TEXT,
    qr_token TEXT UNIQUE,
    status TEXT DEFAULT 'menunggu' CHECK(status IN ('menunggu', 'dikonfirmasi', 'ditolak', 'hadir')),
    alasan_tolak TEXT,
    wa_terkirim INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    confirmed_at DATETIME,
    attended_at DATETIME,
    confirmed_by TEXT,
    wa_sent_by TEXT
);

-- Tabel admin users
CREATE TABLE IF NOT EXISTS admin_users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    nama TEXT NOT NULL,
    role TEXT DEFAULT 'panitia',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Tabel konfigurasi aplikasi & sistem
CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================
-- TABEL BARU: Family Camp
-- ============================================================

-- 1. Pendaftaran Grup (Transaksi utama per keluarga/kelompok)
CREATE TABLE IF NOT EXISTS pendaftaran_grup (
    id TEXT PRIMARY KEY,
    tipe TEXT NOT NULL CHECK(tipe IN ('keluarga', 'non_keluarga')),
    pic_nama TEXT NOT NULL,
    pic_whatsapp TEXT NOT NULL,
    pic_email TEXT,
    provinsi TEXT,
    kota TEXT,
    jumlah_anggota INTEGER NOT NULL DEFAULT 1,
    biaya_wajib INTEGER NOT NULL DEFAULT 0,
    biaya_addon INTEGER NOT NULL DEFAULT 0,
    kode_unik INTEGER NOT NULL DEFAULT 0,
    grand_total INTEGER NOT NULL DEFAULT 0,
    bukti_url TEXT,
    payment_token TEXT UNIQUE,
    status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'menunggu_pembayaran', 'menunggu_verifikasi', 'lunas', 'ditolak')),
    alasan_tolak TEXT,
    nomor_grup TEXT,
    nominal_dibayar INTEGER,
    selisih_bayar INTEGER NOT NULL DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    paid_at DATETIME,
    confirmed_at DATETIME,
    confirmed_by TEXT
);

-- 2. Anggota (Data individu setiap peserta dalam grup)
CREATE TABLE IF NOT EXISTS anggota (
    id TEXT PRIMARY KEY,
    grup_id TEXT NOT NULL,
    nomor_peserta TEXT,
    nama TEXT NOT NULL,
    jenis_kelamin TEXT NOT NULL CHECK(jenis_kelamin IN ('Ikhwan', 'Akhwat')),
    peran TEXT NOT NULL DEFAULT 'Peserta' CHECK(peran IN ('Ayah', 'Ibu', 'Suami', 'Istri', 'Anak', 'Kakek', 'Nenek', 'Paman', 'Bibi', 'Saudara Kandung', 'Sepupu', 'Peserta', 'Ketua Rombongan')),
    usia INTEGER,
    ukuran_kaos TEXT,
    catatan_medis TEXT,
    provinsi TEXT,
    kota TEXT,
    is_gratis INTEGER NOT NULL DEFAULT 0,
    makan_dicover INTEGER NOT NULL DEFAULT 0,
    qr_token TEXT UNIQUE,
    qr_code_url TEXT,
    status_hadir TEXT NOT NULL DEFAULT 'belum' CHECK(status_hadir IN ('belum', 'hadir')),
    attended_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    sumber TEXT NOT NULL DEFAULT 'pendaftaran_awal' CHECK(sumber IN ('pendaftaran_awal', 'tambahan_link')),
    sumber_perubahan_id TEXT,
    sumber_at DATETIME,
    diubah_via_link_at DATETIME,
    diubah_perubahan_id TEXT,
    FOREIGN KEY (grup_id) REFERENCES pendaftaran_grup(id) ON DELETE CASCADE
);

-- 3. Add-on Items (Katalog barang/jasa tambahan, dikelola Admin)
CREATE TABLE IF NOT EXISTS addon_items (
    id TEXT PRIMARY KEY,
    nama TEXT NOT NULL,
    deskripsi TEXT,
    harga INTEGER NOT NULL DEFAULT 0,
    stok INTEGER NOT NULL DEFAULT -1,
    aktif INTEGER NOT NULL DEFAULT 1,
    urutan INTEGER NOT NULL DEFAULT 0,
    kategori TEXT NOT NULL DEFAULT 'satuan',
    fasilitas TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 4. Pendaftaran Add-ons (Item yang dipilih per grup)
CREATE TABLE IF NOT EXISTS pendaftaran_addons (
    id TEXT PRIMARY KEY,
    grup_id TEXT NOT NULL,
    addon_id TEXT NOT NULL,
    nama_item TEXT NOT NULL,
    qty INTEGER NOT NULL DEFAULT 1,
    harga_satuan INTEGER NOT NULL DEFAULT 0,
    subtotal INTEGER NOT NULL DEFAULT 0,
    sumber TEXT NOT NULL DEFAULT 'pendaftaran_awal' CHECK(sumber IN ('pendaftaran_awal', 'perubahan_link')),
    perubahan_request_id TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (grup_id) REFERENCES pendaftaran_grup(id) ON DELETE CASCADE,
    FOREIGN KEY (addon_id) REFERENCES addon_items(id)
);

-- ============================================================
-- TABEL TAMBAHAN: Kas, Scan Log, Template WA, Counter Peserta
-- ============================================================

CREATE TABLE IF NOT EXISTS peserta_counter (
    prefix TEXT PRIMARY KEY,
    urut_terakhir INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS dompet (
    id TEXT PRIMARY KEY,
    nama TEXT NOT NULL,
    jenis TEXT NOT NULL DEFAULT 'rekening' CHECK(jenis IN ('tunai', 'rekening')),
    nomor_rekening TEXT,
    atas_nama TEXT,
    aktif INTEGER NOT NULL DEFAULT 1,
    urutan INTEGER NOT NULL DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS kas_pos (
    id TEXT PRIMARY KEY,
    nama TEXT NOT NULL,
    tipe TEXT NOT NULL CHECK(tipe IN ('pemasukan', 'pengeluaran')),
    deskripsi TEXT,
    aktif INTEGER NOT NULL DEFAULT 1,
    urutan INTEGER NOT NULL DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS kas_transaksi (
    id TEXT PRIMARY KEY,
    tipe TEXT NOT NULL CHECK(tipe IN ('pemasukan', 'pengeluaran')),
    pos_id TEXT NOT NULL,
    dompet_id TEXT NOT NULL,
    nominal INTEGER NOT NULL,
    keterangan TEXT,
    grup_id TEXT,
    addon_order_id TEXT,
    perubahan_request_id TEXT,
    nota_url TEXT,
    reversal_of TEXT,
    dibatalkan INTEGER NOT NULL DEFAULT 0,
    tanggal TEXT NOT NULL,
    created_by TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS scan_log (
    id TEXT PRIMARY KEY,
    anggota_id TEXT NOT NULL,
    grup_id TEXT NOT NULL,
    sesi TEXT NOT NULL,
    scanned_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    scanned_by TEXT,
    metode TEXT NOT NULL DEFAULT 'qr',
    catatan TEXT,
    UNIQUE(anggota_id, sesi)
);

CREATE TABLE IF NOT EXISTS wa_templates (
    id TEXT PRIMARY KEY,
    nama TEXT NOT NULL,
    body TEXT NOT NULL,
    aktif INTEGER NOT NULL DEFAULT 1,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 12. Order Tambahan Sewa / Add-on Susulan (Admin-initiated untuk grup yang sudah terdaftar/lunas)
CREATE TABLE IF NOT EXISTS addon_orders (
    id TEXT PRIMARY KEY,
    grup_id TEXT NOT NULL,
    order_token TEXT NOT NULL UNIQUE,
    total INTEGER NOT NULL DEFAULT 0,
    bukti_url TEXT,
    status TEXT NOT NULL DEFAULT 'menunggu_pembayaran' CHECK(status IN ('menunggu_pembayaran', 'menunggu_verifikasi', 'lunas', 'ditolak')),
    nominal_dibayar INTEGER,
    selisih_bayar INTEGER NOT NULL DEFAULT 0,
    alasan_tolak TEXT,
    catatan TEXT,
    created_by TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    paid_at DATETIME,
    confirmed_at DATETIME,
    confirmed_by TEXT,
    FOREIGN KEY (grup_id) REFERENCES pendaftaran_grup(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS addon_order_items (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL,
    addon_id TEXT NOT NULL,
    nama_item TEXT NOT NULL,
    qty INTEGER NOT NULL DEFAULT 1,
    harga_satuan INTEGER NOT NULL DEFAULT 0,
    subtotal INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (order_id) REFERENCES addon_orders(id) ON DELETE CASCADE,
    FOREIGN KEY (addon_id) REFERENCES addon_items(id)
);

-- 13. Permintaan Perubahan Pendaftaran (tambah peserta / ubah sewa / edit peserta-paket) (link admin, kedaluwarsa 12 jam)
CREATE TABLE IF NOT EXISTS perubahan_requests (
    id TEXT PRIMARY KEY,
    grup_id TEXT NOT NULL,
    request_token TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'menunggu_pengisian' CHECK(status IN ('menunggu_pengisian', 'menunggu_verifikasi', 'lunas', 'ditolak', 'kedaluwarsa', 'dibatalkan')),
    jenis TEXT NOT NULL DEFAULT 'tambah_peserta' CHECK(jenis IN ('tambah_peserta', 'ubah_sewa', 'edit_peserta_paket')),
    snapshot_before TEXT,
    snapshot_after TEXT,
    delta_total INTEGER NOT NULL DEFAULT 0,
    refund_status TEXT NOT NULL DEFAULT 'tidak_ada' CHECK(refund_status IN ('tidak_ada', 'menunggu_keputusan_admin', 'selesai', 'saldo_kredit')),
    refund_nominal INTEGER NOT NULL DEFAULT 0,
    refund_metode TEXT,
    refund_catatan TEXT,
    refund_bukti_url TEXT,
    refund_processed_at DATETIME,
    refund_processed_by TEXT,
    submitted_by TEXT,
    total INTEGER NOT NULL DEFAULT 0,
    bukti_url TEXT,
    nominal_dibayar INTEGER,
    selisih_bayar INTEGER NOT NULL DEFAULT 0,
    alasan_tolak TEXT,
    catatan TEXT,
    created_by TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    expires_at DATETIME NOT NULL,
    submitted_at DATETIME,
    paid_at DATETIME,
    confirmed_at DATETIME,
    confirmed_by TEXT,
    FOREIGN KEY (grup_id) REFERENCES pendaftaran_grup(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS perubahan_items (
    id TEXT PRIMARY KEY,
    request_id TEXT NOT NULL,
    anggota_id TEXT UNIQUE,
    nama TEXT NOT NULL,
    jenis_kelamin TEXT NOT NULL CHECK(jenis_kelamin IN ('Ikhwan', 'Akhwat')),
    peran TEXT NOT NULL DEFAULT 'Peserta',
    usia INTEGER NOT NULL,
    ukuran_kaos TEXT,
    catatan_medis TEXT,
    provinsi TEXT,
    kota TEXT,
    is_gratis INTEGER NOT NULL DEFAULT 0,
    makan_dicover INTEGER NOT NULL DEFAULT 0,
    biaya INTEGER NOT NULL DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (request_id) REFERENCES perubahan_requests(id) ON DELETE CASCADE
);

-- ============================================================
-- INDEKS
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_pendaftar_status ON pendaftar(status);
CREATE INDEX IF NOT EXISTS idx_pendaftar_wa ON pendaftar(no_whatsapp);
CREATE INDEX IF NOT EXISTS idx_pendaftar_qr_token ON pendaftar(qr_token);
CREATE INDEX IF NOT EXISTS idx_grup_status ON pendaftaran_grup(status);
CREATE INDEX IF NOT EXISTS idx_grup_pic_wa ON pendaftaran_grup(pic_whatsapp);
CREATE INDEX IF NOT EXISTS idx_grup_payment_token ON pendaftaran_grup(payment_token);
CREATE INDEX IF NOT EXISTS idx_anggota_grup_id ON anggota(grup_id);
CREATE INDEX IF NOT EXISTS idx_anggota_qr_token ON anggota(qr_token);
CREATE INDEX IF NOT EXISTS idx_addon_items_aktif ON addon_items(aktif);
CREATE INDEX IF NOT EXISTS idx_pendaftaran_addons_grup ON pendaftaran_addons(grup_id);
CREATE INDEX IF NOT EXISTS idx_pendaftaran_addons_perubahan ON pendaftaran_addons(perubahan_request_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_anggota_nomor_peserta ON anggota(nomor_peserta);
CREATE INDEX IF NOT EXISTS idx_kas_transaksi_dompet ON kas_transaksi(dompet_id);
CREATE INDEX IF NOT EXISTS idx_kas_transaksi_pos ON kas_transaksi(pos_id);
CREATE INDEX IF NOT EXISTS idx_kas_transaksi_grup ON kas_transaksi(grup_id);
CREATE INDEX IF NOT EXISTS idx_scan_log_anggota ON scan_log(anggota_id);
CREATE INDEX IF NOT EXISTS idx_scan_log_grup ON scan_log(grup_id);
CREATE INDEX IF NOT EXISTS idx_kas_transaksi_addon_order ON kas_transaksi(addon_order_id);
CREATE INDEX IF NOT EXISTS idx_addon_orders_grup ON addon_orders(grup_id);
CREATE INDEX IF NOT EXISTS idx_addon_orders_token ON addon_orders(order_token);
CREATE INDEX IF NOT EXISTS idx_addon_orders_status ON addon_orders(status);
CREATE INDEX IF NOT EXISTS idx_addon_order_items_order ON addon_order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_kas_transaksi_perubahan ON kas_transaksi(perubahan_request_id);
CREATE INDEX IF NOT EXISTS idx_perubahan_requests_grup ON perubahan_requests(grup_id);
CREATE INDEX IF NOT EXISTS idx_perubahan_requests_token ON perubahan_requests(request_token);
CREATE INDEX IF NOT EXISTS idx_perubahan_requests_status ON perubahan_requests(status);
CREATE INDEX IF NOT EXISTS idx_perubahan_requests_expires ON perubahan_requests(expires_at);
CREATE INDEX IF NOT EXISTS idx_perubahan_items_request ON perubahan_items(request_id);
