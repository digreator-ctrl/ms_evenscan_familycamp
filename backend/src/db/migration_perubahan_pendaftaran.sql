-- ============================================================
-- Migrasi: Satu link perubahan pendaftaran via admin (12 jam, tiga pilihan)
-- Aman dijalankan pada D1 yang sudah berisi data. Perintah ALTER
-- di bawah hanya perlu dijalankan sekali; db-init juga membuat
-- tabel/kolom ini otomatis saat backend pertama menerima request.
-- ============================================================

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

ALTER TABLE kas_transaksi ADD COLUMN perubahan_request_id TEXT;

CREATE INDEX IF NOT EXISTS idx_kas_transaksi_perubahan ON kas_transaksi(perubahan_request_id);
CREATE INDEX IF NOT EXISTS idx_perubahan_requests_grup ON perubahan_requests(grup_id);
CREATE INDEX IF NOT EXISTS idx_perubahan_requests_token ON perubahan_requests(request_token);
CREATE INDEX IF NOT EXISTS idx_perubahan_requests_status ON perubahan_requests(status);
CREATE INDEX IF NOT EXISTS idx_perubahan_requests_expires ON perubahan_requests(expires_at);
CREATE INDEX IF NOT EXISTS idx_perubahan_items_request ON perubahan_items(request_id);
