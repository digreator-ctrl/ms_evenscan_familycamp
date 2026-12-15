-- ============================================================
-- Migrasi: label asal data di detail peserta admin
-- (Tambahan via Link / Diubah via Link pada Daftar Anggota dan
-- Barang/Item Add-on — Paket yang Disewa)
-- Aman untuk D1 berisi data; ALTER hanya dijalankan sekali.
-- db-init juga menambah kolom + backfill ini otomatis saat
-- backend pertama menerima request setelah deploy, jadi file
-- ini untuk menjalankan migrasi manual bila diinginkan.
-- JANGAN jalankan ke produksi sebelum deploy disetujui user.
-- ============================================================

ALTER TABLE anggota ADD COLUMN sumber TEXT NOT NULL DEFAULT 'pendaftaran_awal';
ALTER TABLE anggota ADD COLUMN sumber_perubahan_id TEXT;
ALTER TABLE anggota ADD COLUMN sumber_at DATETIME;
ALTER TABLE anggota ADD COLUMN diubah_via_link_at DATETIME;
ALTER TABLE anggota ADD COLUMN diubah_perubahan_id TEXT;

ALTER TABLE pendaftaran_addons ADD COLUMN sumber TEXT NOT NULL DEFAULT 'pendaftaran_awal';
ALTER TABLE pendaftaran_addons ADD COLUMN perubahan_request_id TEXT;
ALTER TABLE pendaftaran_addons ADD COLUMN created_at DATETIME;

CREATE INDEX IF NOT EXISTS idx_pendaftaran_addons_perubahan ON pendaftaran_addons(perubahan_request_id);

-- Backfill anggota yang ditambahkan lewat link perubahan yang sudah disetujui
UPDATE anggota SET
  sumber = 'tambahan_link',
  sumber_perubahan_id = (SELECT pi.request_id FROM perubahan_items pi JOIN perubahan_requests r ON r.id = pi.request_id WHERE pi.anggota_id = anggota.id AND r.status = 'lunas' ORDER BY r.confirmed_at ASC LIMIT 1),
  sumber_at = (SELECT r.confirmed_at FROM perubahan_items pi JOIN perubahan_requests r ON r.id = pi.request_id WHERE pi.anggota_id = anggota.id AND r.status = 'lunas' ORDER BY r.confirmed_at ASC LIMIT 1)
WHERE id IN (SELECT pi.anggota_id FROM perubahan_items pi JOIN perubahan_requests r ON r.id = pi.request_id WHERE r.status = 'lunas' AND pi.anggota_id IS NOT NULL);

-- Backfill baris penyesuaian sewa hasil persetujuan perubahan
UPDATE pendaftaran_addons SET sumber = 'perubahan_link'
WHERE nama_item LIKE 'Penyesuaian perubahan:%';
