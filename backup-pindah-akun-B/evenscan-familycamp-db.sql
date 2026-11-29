PRAGMA defer_foreign_keys=TRUE;
CREATE TABLE pendaftar (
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
CREATE TABLE admin_users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    nama TEXT NOT NULL,
    role TEXT DEFAULT 'panitia',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "admin_users" ("id","username","password_hash","nama","role","created_at") VALUES('admin_master','admin','25d43cfed763219ab13ea0884e05f6389845ffd3aa6b48d777343d8ca83e148c','Superadmin Family Camp','superadmin','2026-11-25 02:14:00');
INSERT INTO "admin_users" ("id","username","password_hash","nama","role","created_at") VALUES('usr_awltCIVg_z','fauzi','00c378fd72a37248bf839ac106e6d0df1d75d444c27701535cceea02707b5c4f','Fauzi','admin_ms','2026-11-26 11:03:06');
INSERT INTO "admin_users" ("id","username","password_hash","nama","role","created_at") VALUES('usr_O--VNWCCaM','fadhil','8b8ae9fdb97a554d65bb7d18474e8c5b5e236b6583e6e928d9b1dbc52f205723','Fadhil','admin___bendahara','2026-11-26 11:04:59');
CREATE TABLE app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "app_settings" ("key","value","updated_at") VALUES('rekening_bank','BCA Syariah','2026-11-25 02:13:10');
INSERT INTO "app_settings" ("key","value","updated_at") VALUES('rekening_nomor','0680909090','2026-11-25 02:13:10');
INSERT INTO "app_settings" ("key","value","updated_at") VALUES('rekening_atas_nama','Yayasan Muslim Scene Official','2026-11-25 02:13:10');
INSERT INTO "app_settings" ("key","value","updated_at") VALUES('kontak_panitia_wa','081234567890','2026-11-25 02:13:10');
INSERT INTO "app_settings" ("key","value","updated_at") VALUES('harga_per_orang','200000','2026-11-25 02:13:10');
INSERT INTO "app_settings" ("key","value","updated_at") VALUES('nama_acara','Family Camp','2026-11-25 02:13:10');
CREATE TABLE pendaftaran_grup (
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
INSERT INTO "pendaftaran_grup" ("id","tipe","pic_nama","pic_whatsapp","pic_email","provinsi","kota","jumlah_anggota","biaya_wajib","biaya_addon","kode_unik","grand_total","bukti_url","payment_token","status","alasan_tolak","nomor_grup","nominal_dibayar","selisih_bayar","created_at","paid_at","confirmed_at","confirmed_by") VALUES('grp_lXu9gRlkVs','keluarga','Fauziah Novita','088226251461','','Jawa Timur','Kab. Sidoarjo',3,400000,110000,0,510000,NULL,'fauziah1461','menunggu_pembayaran',NULL,'K-013',NULL,0,'2026-11-26 10:04:56',NULL,NULL,NULL);
INSERT INTO "pendaftaran_grup" ("id","tipe","pic_nama","pic_whatsapp","pic_email","provinsi","kota","jumlah_anggota","biaya_wajib","biaya_addon","kode_unik","grand_total","bukti_url","payment_token","status","alasan_tolak","nomor_grup","nominal_dibayar","selisih_bayar","created_at","paid_at","confirmed_at","confirmed_by") VALUES('grp_xu-2rE4P_L','keluarga','Ahmad Nasihudin','082260625635','ahmadnash22@gmail.com','Jawa Timur','Kab. Tulungagung',4,600000,0,0,600000,'/api/peserta/screenshot/bukti-grup%2Fgrp_xu-2rE4P_L.jpg','ahmad5635','lunas',NULL,'K-015',600000,0,'2026-11-26 11:20:44','2026-11-27 11:54:56','2026-11-28 00:52:11','Fauzi');
INSERT INTO "pendaftaran_grup" ("id","tipe","pic_nama","pic_whatsapp","pic_email","provinsi","kota","jumlah_anggota","biaya_wajib","biaya_addon","kode_unik","grand_total","bukti_url","payment_token","status","alasan_tolak","nomor_grup","nominal_dibayar","selisih_bayar","created_at","paid_at","confirmed_at","confirmed_by") VALUES('grp_SPiLyyGrxq','keluarga','Yoz Danraj Ega Madra','081332002589','','Jawa Timur','Kab. Tulungagung',4,500000,0,0,500000,'/api/peserta/screenshot/bukti-grup%2Fgrp_SPiLyyGrxq.jpg','yoz2589','lunas',NULL,'K-016',500000,0,'2026-11-26 12:40:36','2026-11-27 02:22:31','2026-11-27 02:40:01','Fauzi');
INSERT INTO "pendaftaran_grup" ("id","tipe","pic_nama","pic_whatsapp","pic_email","provinsi","kota","jumlah_anggota","biaya_wajib","biaya_addon","kode_unik","grand_total","bukti_url","payment_token","status","alasan_tolak","nomor_grup","nominal_dibayar","selisih_bayar","created_at","paid_at","confirmed_at","confirmed_by") VALUES('grp_2eXl-yycWB','keluarga','wahyu witjahyo (Abu Resa)','089696541084','w.witjahyo@gmail.com','Jatim','Surabaya',2,400000,110000,0,510000,'/api/peserta/screenshot/bukti-grup%2Fgrp_2eXl-yycWB.jpg','wahyu1084','lunas',NULL,'K-017',510000,0,'2026-11-26 13:34:36','2026-11-27 02:53:52','2026-11-27 05:59:12','Fauzi');
INSERT INTO "pendaftaran_grup" ("id","tipe","pic_nama","pic_whatsapp","pic_email","provinsi","kota","jumlah_anggota","biaya_wajib","biaya_addon","kode_unik","grand_total","bukti_url","payment_token","status","alasan_tolak","nomor_grup","nominal_dibayar","selisih_bayar","created_at","paid_at","confirmed_at","confirmed_by") VALUES('grp_BYiT_beBIu','keluarga','Misdiantoro','085791133394','','Jawa Timur','Kab. Tulungagung',4,500000,0,0,500000,'/api/peserta/screenshot/bukti-grup%2Fgrp_BYiT_beBIu.jpg','misdiantoro3394','lunas',NULL,'K-019',500000,0,'2026-11-27 07:47:26','2026-11-27 12:04:42','2026-11-28 00:50:42','Fauzi');
CREATE TABLE addon_items (
    id TEXT PRIMARY KEY,
    nama TEXT NOT NULL,
    deskripsi TEXT,
    harga INTEGER NOT NULL DEFAULT 0,
    stok INTEGER NOT NULL DEFAULT -1,
    aktif INTEGER NOT NULL DEFAULT 1,
    urutan INTEGER NOT NULL DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
, kategori TEXT NOT NULL DEFAULT 'satuan', fasilitas TEXT);
INSERT INTO "addon_items" ("id","nama","deskripsi","harga","stok","aktif","urutan","created_at","kategori","fasilitas") VALUES('addon_paket_a','Paket A','1 Tenda + 4 Matras + 4 Sleeping Bag + 1 Lampu Tenda',120000,50,1,1,'2026-11-25 02:13:10','paket','1 Tenda Dome|4 Matras Spon|4 Sleeping Bag Hangat|1 Lampu Tenda LED');
INSERT INTO "addon_items" ("id","nama","deskripsi","harga","stok","aktif","urutan","created_at","kategori","fasilitas") VALUES('addon_paket_b','Paket B','1 Tenda + 3 Matras + 3 Sleeping Bag + 1 Lampu Tenda',110000,50,1,2,'2026-11-25 02:13:10','paket','1 Tenda Dome|3 Matras Spon|3 Sleeping Bag Hangat|1 Lampu Tenda LED');
INSERT INTO "addon_items" ("id","nama","deskripsi","harga","stok","aktif","urutan","created_at","kategori","fasilitas") VALUES('addon_paket_c','Paket C','1 Tenda + 2 Matras + 2 Sleeping Bag + 1 Lampu Tenda',100000,50,1,3,'2026-11-25 02:13:10','paket','1 Tenda Dome|2 Matras Spon|2 Sleeping Bag Hangat|1 Lampu Tenda LED');
INSERT INTO "addon_items" ("id","nama","deskripsi","harga","stok","aktif","urutan","created_at","kategori","fasilitas") VALUES('addon_satuan_tenda','Tenda','Sewa tenda dome kapasitas 4 orang',70000,50,1,4,'2026-11-25 02:13:10','satuan','');
INSERT INTO "addon_items" ("id","nama","deskripsi","harga","stok","aktif","urutan","created_at","kategori","fasilitas") VALUES('addon_satuan_matras','Matras','Sewa matras spon camping tebal',5000,100,1,5,'2026-11-25 02:13:10','satuan','');
INSERT INTO "addon_items" ("id","nama","deskripsi","harga","stok","aktif","urutan","created_at","kategori","fasilitas") VALUES('addon_satuan_sleeping_bag','Sleeping Bag','Sewa kantong tidur / sleeping bag hangat',10000,100,1,6,'2026-11-25 02:13:10','satuan','');
INSERT INTO "addon_items" ("id","nama","deskripsi","harga","stok","aktif","urutan","created_at","kategori","fasilitas") VALUES('addon_satuan_lampu_tenda','Lampu Tenda','Sewa lampu tenda LED gantung',7000,50,1,7,'2026-11-25 02:13:10','satuan','');
CREATE TABLE pendaftaran_addons (
    id TEXT PRIMARY KEY,
    grup_id TEXT NOT NULL,
    addon_id TEXT NOT NULL,
    nama_item TEXT NOT NULL,
    qty INTEGER NOT NULL DEFAULT 1,
    harga_satuan INTEGER NOT NULL DEFAULT 0,
    subtotal INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (grup_id) REFERENCES pendaftaran_grup(id) ON DELETE CASCADE,
    FOREIGN KEY (addon_id) REFERENCES addon_items(id)
);
INSERT INTO "pendaftaran_addons" ("id","grup_id","addon_id","nama_item","qty","harga_satuan","subtotal") VALUES('paddon_PceCU1MaQl','grp_lXu9gRlkVs','addon_paket_b','Paket B',1,110000,110000);
INSERT INTO "pendaftaran_addons" ("id","grup_id","addon_id","nama_item","qty","harga_satuan","subtotal") VALUES('paddon_IE7EGWi-ie','grp_2eXl-yycWB','addon_paket_b','Paket B',1,110000,110000);
CREATE TABLE peserta_counter (
    prefix TEXT PRIMARY KEY,
    urut_terakhir INTEGER NOT NULL DEFAULT 0
);
INSERT INTO "peserta_counter" ("prefix","urut_terakhir") VALUES('K',19);
INSERT INTO "peserta_counter" ("prefix","urut_terakhir") VALUES('N',2);
CREATE TABLE dompet (
    id TEXT PRIMARY KEY,
    nama TEXT NOT NULL,
    jenis TEXT NOT NULL DEFAULT 'rekening' CHECK(jenis IN ('tunai', 'rekening')),
    nomor_rekening TEXT,
    atas_nama TEXT,
    aktif INTEGER NOT NULL DEFAULT 1,
    urutan INTEGER NOT NULL DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "dompet" ("id","nama","jenis","nomor_rekening","atas_nama","aktif","urutan","created_at") VALUES('dmp_tunai','Kas Tunai','tunai',NULL,NULL,1,1,'2026-11-25 02:13:10');
INSERT INTO "dompet" ("id","nama","jenis","nomor_rekening","atas_nama","aktif","urutan","created_at") VALUES('dmp_bca_syariah','BCA Syariah','rekening','0680909090','Yayasan Muslim Scene Official',1,2,'2026-11-25 02:13:10');
CREATE TABLE kas_pos (
    id TEXT PRIMARY KEY,
    nama TEXT NOT NULL,
    tipe TEXT NOT NULL CHECK(tipe IN ('pemasukan', 'pengeluaran')),
    deskripsi TEXT,
    aktif INTEGER NOT NULL DEFAULT 1,
    urutan INTEGER NOT NULL DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "kas_pos" ("id","nama","tipe","deskripsi","aktif","urutan","created_at") VALUES('pos_pendaftaran','Pendaftaran','pemasukan','Pemasukan dari verifikasi pembayaran peserta',1,1,'2026-11-25 02:13:10');
INSERT INTO "kas_pos" ("id","nama","tipe","deskripsi","aktif","urutan","created_at") VALUES('pos_sponsori','Sponsori','pemasukan','Pemasukan dari sponsor kegiatan',1,2,'2026-11-25 02:13:10');
INSERT INTO "kas_pos" ("id","nama","tipe","deskripsi","aktif","urutan","created_at") VALUES('pos_donasi','Donasi','pemasukan','Pemasukan dari donatur',1,3,'2026-11-25 02:13:10');
INSERT INTO "kas_pos" ("id","nama","tipe","deskripsi","aktif","urutan","created_at") VALUES('pos_kelebihan_bayar','Kelebihan Bayar','pemasukan','Selisih lebih transfer peserta (titipan, bukan pendapatan)',1,4,'2026-11-25 02:13:10');
INSERT INTO "kas_pos" ("id","nama","tipe","deskripsi","aktif","urutan","created_at") VALUES('pos_konsumsi','Konsumsi','pengeluaran','Belanja bahan makanan, snack, dan minuman',1,1,'2026-11-25 02:13:10');
INSERT INTO "kas_pos" ("id","nama","tipe","deskripsi","aktif","urutan","created_at") VALUES('pos_perlengkapan','Perlengkapan','pengeluaran','Sewa tenda, alat camping, dan perlengkapan acara',1,2,'2026-11-25 02:13:10');
INSERT INTO "kas_pos" ("id","nama","tipe","deskripsi","aktif","urutan","created_at") VALUES('pos_operasional','Operasional','pengeluaran','Transportasi, komunikasi, dan biaya operasional lain',1,3,'2026-11-25 02:13:10');
INSERT INTO "kas_pos" ("id","nama","tipe","deskripsi","aktif","urutan","created_at") VALUES('pos_lain_lain','Lain-lain','pengeluaran','Pengeluaran lain yang belum berkategori',1,4,'2026-11-25 02:13:10');
CREATE TABLE kas_transaksi (
    id TEXT PRIMARY KEY,
    tipe TEXT NOT NULL CHECK(tipe IN ('pemasukan', 'pengeluaran')),
    pos_id TEXT NOT NULL,
    dompet_id TEXT NOT NULL,
    nominal INTEGER NOT NULL,
    keterangan TEXT,
    grup_id TEXT,
    nota_url TEXT,
    reversal_of TEXT,
    dibatalkan INTEGER NOT NULL DEFAULT 0,
    tanggal TEXT NOT NULL,
    created_by TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "kas_transaksi" ("id","tipe","pos_id","dompet_id","nominal","keterangan","grup_id","nota_url","reversal_of","dibatalkan","tanggal","created_by","created_at") VALUES('kas_aujdvYuPC1','pemasukan','pos_pendaftaran','dmp_bca_syariah',520000,'Pendaftaran K-001 - Fadhil Rusdi','grp_ggc5Q9yUyk',NULL,NULL,0,'2026-11-25','Fadhil','2026-11-25 05:26:28');
INSERT INTO "kas_transaksi" ("id","tipe","pos_id","dompet_id","nominal","keterangan","grup_id","nota_url","reversal_of","dibatalkan","tanggal","created_by","created_at") VALUES('kas_Dbpwp2V2Py','pemasukan','pos_pendaftaran','dmp_bca_syariah',520000,'Pendaftaran K-003 - Birda','grp_hzgW3bzGSq',NULL,NULL,0,'2026-11-25','Fadhil','2026-11-25 05:56:16');
INSERT INTO "kas_transaksi" ("id","tipe","pos_id","dompet_id","nominal","keterangan","grup_id","nota_url","reversal_of","dibatalkan","tanggal","created_by","created_at") VALUES('kas_h0RcnVenUN','pemasukan','pos_pendaftaran','dmp_bca_syariah',720000,'Pendaftaran K-005 - Agus wereng','grp_LSz3F7NJlx',NULL,NULL,0,'2026-11-25','Fadhil','2026-11-25 06:02:13');
INSERT INTO "kas_transaksi" ("id","tipe","pos_id","dompet_id","nominal","keterangan","grup_id","nota_url","reversal_of","dibatalkan","tanggal","created_by","created_at") VALUES('kas_9-c56PjbcJ','pemasukan','pos_pendaftaran','dmp_bca_syariah',520000,'Pendaftaran K-006 - Rangga waskita','grp_0gJdrp4NQf',NULL,NULL,0,'2026-11-25','Fadhil','2026-11-25 13:42:10');
INSERT INTO "kas_transaksi" ("id","tipe","pos_id","dompet_id","nominal","keterangan","grup_id","nota_url","reversal_of","dibatalkan","tanggal","created_by","created_at") VALUES('kas_RYGHJypa63','pemasukan','pos_pendaftaran','dmp_bca_syariah',520000,'Pendaftaran K-007 - sintya','grp_PPmJJznn2T',NULL,NULL,0,'2026-11-25','Fadhil','2026-11-25 13:45:58');
INSERT INTO "kas_transaksi" ("id","tipe","pos_id","dompet_id","nominal","keterangan","grup_id","nota_url","reversal_of","dibatalkan","tanggal","created_by","created_at") VALUES('kas_xz6vCqRu0i','pemasukan','pos_pendaftaran','dmp_bca_syariah',600000,'Pendaftaran K-008 - Adit ms','grp_MjjRpixKc3',NULL,NULL,0,'2026-11-25','Fadhil','2026-11-25 13:53:18');
INSERT INTO "kas_transaksi" ("id","tipe","pos_id","dompet_id","nominal","keterangan","grup_id","nota_url","reversal_of","dibatalkan","tanggal","created_by","created_at") VALUES('kas_YiihXiFoSB','pemasukan','pos_pendaftaran','dmp_bca_syariah',420000,'Pendaftaran K-012 - Fadhil Rusdi','grp_Vbn-9Q9s8M',NULL,NULL,0,'2026-11-26','Fadhil','2026-11-26 01:48:32');
INSERT INTO "kas_transaksi" ("id","tipe","pos_id","dompet_id","nominal","keterangan","grup_id","nota_url","reversal_of","dibatalkan","tanggal","created_by","created_at") VALUES('kas_4nsHJfFXdh','pemasukan','pos_pendaftaran','dmp_bca_syariah',620000,'Pendaftaran K-018 - Fadhil','grp_iwNXkBu5xZ',NULL,NULL,0,'2026-11-27','Fauzi','2026-11-27 01:07:52');
INSERT INTO "kas_transaksi" ("id","tipe","pos_id","dompet_id","nominal","keterangan","grup_id","nota_url","reversal_of","dibatalkan","tanggal","created_by","created_at") VALUES('kas_W8x4d9Zn8s','pemasukan','pos_pendaftaran','dmp_bca_syariah',500000,'Pendaftaran K-016 - Yoz Danraj Ega Madra','grp_SPiLyyGrxq',NULL,NULL,0,'2026-11-27','Fauzi','2026-11-27 02:40:01');
INSERT INTO "kas_transaksi" ("id","tipe","pos_id","dompet_id","nominal","keterangan","grup_id","nota_url","reversal_of","dibatalkan","tanggal","created_by","created_at") VALUES('kas_2Cnq-rVU0p','pemasukan','pos_pendaftaran','dmp_bca_syariah',510000,'Pendaftaran K-017 - wahyu witjahyo (Abu Resa)','grp_2eXl-yycWB',NULL,NULL,0,'2026-11-27','Fauzi','2026-11-27 05:59:12');
INSERT INTO "kas_transaksi" ("id","tipe","pos_id","dompet_id","nominal","keterangan","grup_id","nota_url","reversal_of","dibatalkan","tanggal","created_by","created_at") VALUES('kas_szEAdDYqwO','pemasukan','pos_pendaftaran','dmp_bca_syariah',500000,'Pendaftaran K-019 - Misdiantoro','grp_BYiT_beBIu',NULL,NULL,0,'2026-11-28','Fauzi','2026-11-28 00:50:42');
INSERT INTO "kas_transaksi" ("id","tipe","pos_id","dompet_id","nominal","keterangan","grup_id","nota_url","reversal_of","dibatalkan","tanggal","created_by","created_at") VALUES('kas_BE1FDYxAhW','pemasukan','pos_pendaftaran','dmp_bca_syariah',600000,'Pendaftaran K-015 - Ahmad Nasihudin','grp_xu-2rE4P_L',NULL,NULL,0,'2026-11-28','Fauzi','2026-11-28 00:52:11');
CREATE TABLE scan_log (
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
INSERT INTO "scan_log" ("id","anggota_id","grup_id","sesi","scanned_at","scanned_by","metode","catatan") VALUES('scan_0bac815f-f7d','mbr_-PEH-O2hFm','grp_0gJdrp4NQf','checkin','2026-11-25 13:44:28','Fadhil','qr',NULL);
INSERT INTO "scan_log" ("id","anggota_id","grup_id","sesi","scanned_at","scanned_by","metode","catatan") VALUES('scan_51f2606f-514','mbr_zXk24V-GLR','grp_PPmJJznn2T','checkin','2026-11-25 13:47:03','Fadhil','qr',NULL);
INSERT INTO "scan_log" ("id","anggota_id","grup_id","sesi","scanned_at","scanned_by","metode","catatan") VALUES('scan_1bb40848-380','mbr_q_lUX0vAdy','grp_PPmJJznn2T','checkin','2026-11-25 13:47:10','Fadhil','qr',NULL);
INSERT INTO "scan_log" ("id","anggota_id","grup_id","sesi","scanned_at","scanned_by","metode","catatan") VALUES('scan_ea276ddb-c09','mbr_3--eqI85pC','grp_MjjRpixKc3','checkin','2026-11-25 13:54:41','Fadhil','qr',NULL);
CREATE TABLE wa_templates (
    id TEXT PRIMARY KEY,
    nama TEXT NOT NULL,
    body TEXT NOT NULL,
    aktif INTEGER NOT NULL DEFAULT 1,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "wa_templates" ("id","nama","body","aktif","updated_at") VALUES('wa_undangan_bayar','Undangan / Simpan Link Pembayaran',replace('بسم الله\nالسلام عليكم ورحمة الله وبركاته\nHalo *{nama_pic}*,\n\nTerima kasih telah mendaftar *{nama_acara}*.\n\nTotal tagihan kelompok Anda: *{total}* untuk {jumlah_anggota} peserta.\n\nSilakan lanjutkan pembayaran & simpan tautan berikut agar tidak hilang:\n🔗 {link_pembayaran}\n\nSetelah transfer, unggah bukti pembayaran pada tautan di atas.\n\nSimpan pula *Kode Akses* Anda untuk mengecek status pendaftaran kapan saja:\n🔎 {link_status}\n*Kode Akses:* {kode_akses}\n\nجزاكم الله خيرا\n_Panitia {nama_acara}_','\n',char(10)),1,'2026-11-25 02:13:10');
INSERT INTO "wa_templates" ("id","nama","body","aktif","updated_at") VALUES('wa_pengingat_bayar','Pengingat Tagihan',replace('بسم الله\nالسلام عليكم ورحمة الله وبركاته\nHalo *{nama_pic}*,\n\nKami mengingatkan tagihan pendaftaran *{nama_acara}* sebesar *{total}* belum kami terima.\n\nSilakan lakukan pembayaran melalui tautan berikut:\n🔗 {link_pembayaran}\n\nJika sudah transfer, mohon unggah bukti pembayaran pada tautan tersebut.\n\nSimpan pula *Kode Akses* Anda untuk mengecek status pendaftaran kapan saja:\n🔎 {link_status}\n*Kode Akses:* {kode_akses}\n\nجزاكم الله خيرا\n_Panitia {nama_acara}_','\n',char(10)),1,'2026-11-25 02:13:10');
INSERT INTO "wa_templates" ("id","nama","body","aktif","updated_at") VALUES('wa_lunas','Konfirmasi Lunas & Link Cek Status',replace('بسم الله\nالسلام عليكم ورحمة الله وبركاته\nHalo *{nama_pic}*,\n\nAlhamdulillah, pembayaran *{nama_acara}* Anda telah kami verifikasi *LUNAS* ✅\n\nTotal Peserta: {jumlah_anggota} orang\nTotal Pembayaran: {total}\n\nSilakan cek status pendaftaran dan unduh *ID/QR kehadiran* seluruh anggota melalui tautan berikut:\n🔗 {link_status}\n\n*Kode Akses Tiket:* {kode_akses}\n\nMohon tunjukkan QR Code masing-masing anggota kepada panitia saat registrasi di lokasi acara.\n\nجزاكم الله خيرا\n_Panitia {nama_acara}_','\n',char(10)),1,'2026-11-25 02:13:10');
CREATE TABLE IF NOT EXISTS "anggota" (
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
              FOREIGN KEY (grup_id) REFERENCES pendaftaran_grup(id) ON DELETE CASCADE
            );
INSERT INTO "anggota" ("id","grup_id","nomor_peserta","nama","jenis_kelamin","peran","usia","ukuran_kaos","catatan_medis","provinsi","kota","is_gratis","makan_dicover","qr_token","qr_code_url","status_hadir","attended_at","created_at") VALUES('mbr_-DokmZ0U4O','grp_lXu9gRlkVs','K-013-01','Fauziah Novita','Akhwat','Ibu',27,'-',NULL,'Jawa Timur','Kab. Sidoarjo',0,0,NULL,NULL,'belum',NULL,'2026-11-26 10:04:56');
INSERT INTO "anggota" ("id","grup_id","nomor_peserta","nama","jenis_kelamin","peran","usia","ukuran_kaos","catatan_medis","provinsi","kota","is_gratis","makan_dicover","qr_token","qr_code_url","status_hadir","attended_at","created_at") VALUES('mbr_CdhSP65_P_','grp_lXu9gRlkVs','K-013-02','Dani Antoro','Ikhwan','Ayah',26,'-',NULL,'Jawa Timur','Kab. Sidoarjo',0,0,NULL,NULL,'belum',NULL,'2026-11-26 10:04:56');
INSERT INTO "anggota" ("id","grup_id","nomor_peserta","nama","jenis_kelamin","peran","usia","ukuran_kaos","catatan_medis","provinsi","kota","is_gratis","makan_dicover","qr_token","qr_code_url","status_hadir","attended_at","created_at") VALUES('mbr_0UuMV20QV2','grp_lXu9gRlkVs','K-013-03','Hamzah Shidqi A','Ikhwan','Anak',1,'-',NULL,'Jawa Timur','Kab. Sidoarjo',1,0,NULL,NULL,'belum',NULL,'2026-11-26 10:04:56');
INSERT INTO "anggota" ("id","grup_id","nomor_peserta","nama","jenis_kelamin","peran","usia","ukuran_kaos","catatan_medis","provinsi","kota","is_gratis","makan_dicover","qr_token","qr_code_url","status_hadir","attended_at","created_at") VALUES('mbr_kaiGAouFBO','grp_xu-2rE4P_L','K-015-01','Ahmad Nasihudin','Ikhwan','Ayah',35,'-',NULL,'Jawa Timur','Kab. Tulungagung',0,0,'qr_VP0fsjjrFqLH','/api/peserta/qr/qr_VP0fsjjrFqLH','belum',NULL,'2026-11-26 11:20:44');
INSERT INTO "anggota" ("id","grup_id","nomor_peserta","nama","jenis_kelamin","peran","usia","ukuran_kaos","catatan_medis","provinsi","kota","is_gratis","makan_dicover","qr_token","qr_code_url","status_hadir","attended_at","created_at") VALUES('mbr_x1er89IpE1','grp_xu-2rE4P_L','K-015-02','Dwita Nurul Chasanah','Akhwat','Istri',34,'-',NULL,'Jawa Timur','Kab. Tulungagung',0,0,'qr_4JF0yDNmruqk','/api/peserta/qr/qr_4JF0yDNmruqk','belum',NULL,'2026-11-26 11:20:44');
INSERT INTO "anggota" ("id","grup_id","nomor_peserta","nama","jenis_kelamin","peran","usia","ukuran_kaos","catatan_medis","provinsi","kota","is_gratis","makan_dicover","qr_token","qr_code_url","status_hadir","attended_at","created_at") VALUES('mbr_VDLEW28239','grp_xu-2rE4P_L','K-015-03','Aisyah Sholehah Humairah','Akhwat','Anak',10,'-',NULL,'Jawa Timur','Kab. Tulungagung',0,0,'qr_6OYm7wQSwKV2','/api/peserta/qr/qr_6OYm7wQSwKV2','belum',NULL,'2026-11-26 11:20:44');
INSERT INTO "anggota" ("id","grup_id","nomor_peserta","nama","jenis_kelamin","peran","usia","ukuran_kaos","catatan_medis","provinsi","kota","is_gratis","makan_dicover","qr_token","qr_code_url","status_hadir","attended_at","created_at") VALUES('mbr_RGEdKUWLQg','grp_xu-2rE4P_L','K-015-04','Muhammad Hanif Muzakki','Ikhwan','Anak',7,'-',NULL,'Jawa Timur','Kab. Tulungagung',0,0,'qr_2FJzLkOoHGec','/api/peserta/qr/qr_2FJzLkOoHGec','belum',NULL,'2026-11-26 11:20:44');
INSERT INTO "anggota" ("id","grup_id","nomor_peserta","nama","jenis_kelamin","peran","usia","ukuran_kaos","catatan_medis","provinsi","kota","is_gratis","makan_dicover","qr_token","qr_code_url","status_hadir","attended_at","created_at") VALUES('mbr_3niflaebu4','grp_SPiLyyGrxq','K-016-01','Yoz Danraj Ega Madra','Ikhwan','Suami',33,'-',NULL,'Jawa Timur','Kab. Tulungagung',0,0,'qr_fXaz_eZWb3hG','/api/peserta/qr/qr_fXaz_eZWb3hG','belum',NULL,'2026-11-26 12:40:36');
INSERT INTO "anggota" ("id","grup_id","nomor_peserta","nama","jenis_kelamin","peran","usia","ukuran_kaos","catatan_medis","provinsi","kota","is_gratis","makan_dicover","qr_token","qr_code_url","status_hadir","attended_at","created_at") VALUES('mbr_TtwNyAHXJP','grp_SPiLyyGrxq','K-016-02','Indah Antar Sari','Akhwat','Istri',32,'-','Asma dingin(bawa inhaler salbutamol)','Jawa Timur','Kab. Tulungagung',0,0,'qr_Zmga7ptpVB8P','/api/peserta/qr/qr_Zmga7ptpVB8P','belum',NULL,'2026-11-26 12:40:36');
INSERT INTO "anggota" ("id","grup_id","nomor_peserta","nama","jenis_kelamin","peran","usia","ukuran_kaos","catatan_medis","provinsi","kota","is_gratis","makan_dicover","qr_token","qr_code_url","status_hadir","attended_at","created_at") VALUES('mbr_Q_CYlmCdGH','grp_SPiLyyGrxq','K-016-03','Bima Wira Satya','Ikhwan','Anak',8,'-',NULL,'Jawa Timur','Kab. Tulungagung',0,0,'qr_fTDhIYQ5--3y','/api/peserta/qr/qr_fTDhIYQ5--3y','belum',NULL,'2026-11-26 12:40:36');
INSERT INTO "anggota" ("id","grup_id","nomor_peserta","nama","jenis_kelamin","peran","usia","ukuran_kaos","catatan_medis","provinsi","kota","is_gratis","makan_dicover","qr_token","qr_code_url","status_hadir","attended_at","created_at") VALUES('mbr_WYEAaXA_ZR','grp_SPiLyyGrxq','K-016-04','Bisma Wira Satya','Ikhwan','Anak',4,'-',NULL,'Jawa Timur','Kab. Tulungagung',1,0,'qr_epWCl1GFYAg6','/api/peserta/qr/qr_epWCl1GFYAg6','belum',NULL,'2026-11-26 12:40:36');
INSERT INTO "anggota" ("id","grup_id","nomor_peserta","nama","jenis_kelamin","peran","usia","ukuran_kaos","catatan_medis","provinsi","kota","is_gratis","makan_dicover","qr_token","qr_code_url","status_hadir","attended_at","created_at") VALUES('mbr_uVH0-ZHRiG','grp_2eXl-yycWB','K-017-01','wahyu witjahyo (Abu Resa)','Ikhwan','Suami',66,'-','Tidak ada','Jatim','Surabaya',0,0,'qr_90k4d3_dBpoa','/api/peserta/qr/qr_90k4d3_dBpoa','belum',NULL,'2026-11-26 13:34:36');
INSERT INTO "anggota" ("id","grup_id","nomor_peserta","nama","jenis_kelamin","peran","usia","ukuran_kaos","catatan_medis","provinsi","kota","is_gratis","makan_dicover","qr_token","qr_code_url","status_hadir","attended_at","created_at") VALUES('mbr_srCFvPACId','grp_2eXl-yycWB','K-017-02','Ummu Resa','Akhwat','Istri',61,'-','Tidak ada','Jatim','Surabaya',0,0,'qr_CU_7zLctWxHJ','/api/peserta/qr/qr_CU_7zLctWxHJ','belum',NULL,'2026-11-26 13:34:36');
INSERT INTO "anggota" ("id","grup_id","nomor_peserta","nama","jenis_kelamin","peran","usia","ukuran_kaos","catatan_medis","provinsi","kota","is_gratis","makan_dicover","qr_token","qr_code_url","status_hadir","attended_at","created_at") VALUES('mbr_xr6eWwodd7','grp_BYiT_beBIu','K-019-01','Misdiantoro','Ikhwan','Suami',33,'-',NULL,'Jawa Timur','Kab. Tulungagung',0,0,'qr_9Hna3rLF9nIT','/api/peserta/qr/qr_9Hna3rLF9nIT','belum',NULL,'2026-11-27 07:47:26');
INSERT INTO "anggota" ("id","grup_id","nomor_peserta","nama","jenis_kelamin","peran","usia","ukuran_kaos","catatan_medis","provinsi","kota","is_gratis","makan_dicover","qr_token","qr_code_url","status_hadir","attended_at","created_at") VALUES('mbr_ByXXJwpOh7','grp_BYiT_beBIu','K-019-02','Risky Fajariyanti','Akhwat','Istri',32,'-',NULL,'Jawa Timur','Kab. Tulungagung',0,0,'qr_QY3JaIuCn10-','/api/peserta/qr/qr_QY3JaIuCn10-','belum',NULL,'2026-11-27 07:47:26');
INSERT INTO "anggota" ("id","grup_id","nomor_peserta","nama","jenis_kelamin","peran","usia","ukuran_kaos","catatan_medis","provinsi","kota","is_gratis","makan_dicover","qr_token","qr_code_url","status_hadir","attended_at","created_at") VALUES('mbr_SJ-29mwP-P','grp_BYiT_beBIu','K-019-03','Khadijah Rizqiana Abdillah','Akhwat','Anak',7,'-',NULL,'Jawa Timur','Kab. Tulungagung',0,0,'qr_LQqFXh172g_X','/api/peserta/qr/qr_LQqFXh172g_X','belum',NULL,'2026-11-27 07:47:26');
INSERT INTO "anggota" ("id","grup_id","nomor_peserta","nama","jenis_kelamin","peran","usia","ukuran_kaos","catatan_medis","provinsi","kota","is_gratis","makan_dicover","qr_token","qr_code_url","status_hadir","attended_at","created_at") VALUES('mbr_dUG_khSjDy','grp_BYiT_beBIu','K-019-04','Maryam Faiza amatullah','Akhwat','Anak',4,'-',NULL,'Jawa Timur','Kab. Tulungagung',1,0,'qr_S8XDW17-xmqG','/api/peserta/qr/qr_S8XDW17-xmqG','belum',NULL,'2026-11-27 07:47:26');
CREATE INDEX idx_pendaftar_status ON pendaftar(status);
CREATE INDEX idx_pendaftar_wa ON pendaftar(no_whatsapp);
CREATE INDEX idx_pendaftar_qr_token ON pendaftar(qr_token);
CREATE INDEX idx_grup_status ON pendaftaran_grup(status);
CREATE INDEX idx_grup_pic_wa ON pendaftaran_grup(pic_whatsapp);
CREATE INDEX idx_grup_payment_token ON pendaftaran_grup(payment_token);
CREATE INDEX idx_addon_items_aktif ON addon_items(aktif);
CREATE INDEX idx_pendaftaran_addons_grup ON pendaftaran_addons(grup_id);
CREATE INDEX idx_kas_transaksi_dompet ON kas_transaksi(dompet_id);
CREATE INDEX idx_kas_transaksi_pos ON kas_transaksi(pos_id);
CREATE INDEX idx_kas_transaksi_grup ON kas_transaksi(grup_id);
CREATE INDEX idx_scan_log_anggota ON scan_log(anggota_id);
CREATE INDEX idx_scan_log_grup ON scan_log(grup_id);
CREATE INDEX idx_anggota_grup_id ON anggota(grup_id);
CREATE INDEX idx_anggota_qr_token ON anggota(qr_token);
CREATE UNIQUE INDEX idx_anggota_nomor_peserta ON anggota(nomor_peserta);
