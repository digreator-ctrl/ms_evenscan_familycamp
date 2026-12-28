import { Hono } from 'hono';
import { nanoid } from 'nanoid';
import { validatePendaftaran } from '../middlewares/validator';
import { StorageService } from '../services/storage';
import { QRGeneratorService } from '../services/qr-generator';
import { getPhoneVariants } from '../services/wa-link';
import {
  BIAYA_PER_ORANG_DEFAULT,
  BIAYA_ANAK_DEFAULT,
  BIAYA_BALITA_DEFAULT,
  formatNomorPeserta,
  ambilNomorUrutGrup,
  hitungBiayaWajib,
  isBerbayar,
  getKategoriUsia,
  getKategoriUsiaLabel,
} from '../services/peserta-rules';
import {
  LABEL_JENIS_PERUBAHAN,
  getKatalogSewa,
  getSewaLunasGrup,
  hitungDeltaSewa,
  isPaketSewa,
  kapasitasPaket,
  parseJsonSafe,
  snapshotGrup,
  validasiStokSewa,
  type JenisPerubahan,
} from '../services/perubahan';

type Bindings = {
  DB: D1Database;
  STORAGE: R2Bucket;
};

export const pesertaRoutes = new Hono<{ Bindings: Bindings }>();

async function getTarifSettings(db: D1Database) {
  const res = await db
    .prepare(`SELECT key, value FROM app_settings WHERE key IN ('harga_balita', 'harga_anak', 'harga_per_orang')`)
    .all<{ key: string; value: string }>();
  const map = new Map((res.results || []).map((r) => [r.key, r.value]));

  const parseHarga = (raw: string | undefined, fallback: number, allowZero: boolean) => {
    const n = parseInt(raw || '', 10);
    if (isNaN(n)) return fallback;
    if (allowZero ? n >= 0 : n > 0) return n;
    return fallback;
  };

  return {
    harga_balita: parseHarga(map.get('harga_balita'), BIAYA_BALITA_DEFAULT, true),
    harga_anak: parseHarga(map.get('harga_anak'), BIAYA_ANAK_DEFAULT, true),
    harga_per_orang: parseHarga(map.get('harga_per_orang'), BIAYA_PER_ORANG_DEFAULT, false),
  };
}

async function getActiveBankInfo(db: D1Database, settingsMap?: Map<string, string>) {
  try {
    const activeRek = await db
      .prepare(`SELECT bank, nomor_rekening, atas_nama FROM rekening_tujuan WHERE aktif = 1 LIMIT 1`)
      .first<{ bank: string; nomor_rekening: string; atas_nama: string }>();
    if (activeRek) {
      return {
        bank: activeRek.bank,
        nomor_rekening: activeRek.nomor_rekening,
        atas_nama: activeRek.atas_nama,
      };
    }

    // Jika tabel rekening_tujuan sudah ada isinya tapi semua dinonaktifkan, kembalikan null
    const countRow = await db.prepare(`SELECT COUNT(*) as total FROM rekening_tujuan`).first<{ total: number }>();
    if ((countRow?.total || 0) > 0) {
      return null;
    }
  } catch {
    /* fallback ke app_settings bila tabel rekening_tujuan belum ada */
  }

  let map = settingsMap;
  if (!map) {
    const res = await db
      .prepare(`SELECT key, value FROM app_settings WHERE key IN ('rekening_bank', 'rekening_nomor', 'rekening_atas_nama')`)
      .all<{ key: string; value: string }>();
    map = new Map((res.results || []).map((s) => [s.key, s.value]));
  }
  return {
    bank: map.get('rekening_bank') || 'BCA Syariah',
    nomor_rekening: map.get('rekening_nomor') || '0680909090',
    atas_nama: map.get('rekening_atas_nama') || 'Yayasan Muslim Scene Official',
  };
}

/**
 * Membuat kode akses sederhana & mudah diingat:
 * nama depan PIC + 4 digit terakhir nomor HP, mis. "ahmad1234".
 * Dibuat unik terhadap payment_token yang sudah ada.
 */
async function generateKodeAkses(db: D1Database, picNama: string, picWhatsapp: string): Promise<string> {
  const namaDepan =
    (picNama || '')
      .toLowerCase()
      .trim()
      .split(/[^a-z0-9]+/)
      .filter(Boolean)[0] || 'peserta';
  const slug = namaDepan.slice(0, 15);
  const digits = (picWhatsapp || '').replace(/\D/g, '');
  const last4 = digits.slice(-4).padStart(4, '0');
  const base = `${slug}${last4}`;

  for (let i = 1; i <= 50; i++) {
    const candidate = i === 1 ? base : `${base}${i}`;
    const existing = await db
      .prepare(`SELECT id FROM pendaftaran_grup WHERE payment_token = ?`)
      .bind(candidate)
      .first();
    if (!existing) return candidate;
  }
  return `${base}${nanoid(4)}`;
}

/**
 * GET /api/peserta/config
 * Mengembalikan konfigurasi status kuota & pendaftaran publik
 */
pesertaRoutes.get('/config', async (c) => {
  const db = c.env.DB;
  const defaultConfig = {
    pendaftaran_buka: true,
    kuota_status: 'Terbuka',
    nama_acara: 'Family Camp',
    kontak_panitia_wa: '081234567890',
    tarif: {
      harga_balita: BIAYA_BALITA_DEFAULT,
      harga_anak: BIAYA_ANAK_DEFAULT,
      harga_per_orang: BIAYA_PER_ORANG_DEFAULT,
    },
    bank_info: {
      bank: 'BCA Syariah',
      nomor_rekening: '0680909090',
      atas_nama: 'Yayasan Muslim Scene Official',
    },
  };
  if (!db) {
    return c.json(defaultConfig);
  }

  try {
    const settingsRes = await db
      .prepare(`SELECT key, value FROM app_settings`)
      .all<{ key: string; value: string }>();
    const map = new Map((settingsRes.results || []).map((r) => [r.key, r.value]));

    const openRaw = map.get('pendaftaran_buka');
    const pendaftaran_buka = openRaw !== undefined ? openRaw === 'true' || openRaw === '1' : true;
    const [tarif, activeBank] = await Promise.all([getTarifSettings(db), getActiveBankInfo(db, map)]);

    return c.json({
      pendaftaran_buka,
      kuota_status: pendaftaran_buka ? 'Terbuka' : 'Ditutup',
      nama_acara: map.get('nama_acara') || 'Family Camp',
      kontak_panitia_wa: map.get('kontak_panitia_wa') || '081234567890',
      tarif,
      bank_info: activeBank,
    });
  } catch (err) {
    return c.json(defaultConfig);
  }
});

/**
 * GET /api/peserta/cek-wa?wa=08xxxxxxxxxx
 * Mengecek apakah nomor WhatsApp PIC sudah pernah terdaftar (dipakai pada grup aktif).
 * Dipakai oleh form pendaftaran untuk validasi dini di langkah Tipe & PIC.
 */
pesertaRoutes.get('/cek-wa', async (c) => {
  const db = c.env.DB;
  if (!db) {
    return c.json({ terdaftar: false });
  }

  const wa = c.req.query('wa')?.trim();
  if (!wa) {
    return c.json({ error: 'Nomor WhatsApp wajib dikirim.' }, 400);
  }

  try {
    const [phone62, phone08] = getPhoneVariants(wa);
    const existing = await db
      .prepare(
        `SELECT id FROM pendaftaran_grup
         WHERE (
           replace(replace(replace(pic_whatsapp, ' ', ''), '-', ''), '+', '') IN (?, ?)
           OR pic_whatsapp IN (?, ?)
         )
         AND status != 'ditolak'
         LIMIT 1`
      )
      .bind(phone62, phone08, phone62, phone08)
      .first();

    return c.json({ terdaftar: Boolean(existing) });
  } catch (err) {
    console.warn('Pengecekan nomor WhatsApp dilewati:', err);
    return c.json({ terdaftar: false });
  }
});

/**
 * POST /api/peserta/daftar
 * Menerima formulir pendaftaran + file screenshot bukti
 */
pesertaRoutes.post('/daftar', validatePendaftaran, async (c) => {
  const db = c.env.DB;
  if (!db) {
    return c.json({ error: 'Database D1 tidak terhubung' }, 500);
  }

  // Validasi apakah pendaftaran dibuka oleh admin superadmin
  try {
    const configRow = await db
      .prepare(`SELECT value FROM app_settings WHERE key = 'pendaftaran_buka'`)
      .first<{ value: string }>();
    if (configRow && (configRow.value === 'false' || configRow.value === '0')) {
      return c.json(
        {
          error: 'Pendaftaran saat ini telah ditutup karena kuota acara telah terpenuhi.',
          code: 'REGISTRATION_CLOSED',
        },
        403
      );
    }
  } catch (err) {
    // Abaikan jika tabel belum ada atau terjadi kendala query
  }

  const storage = new StorageService(c.env.STORAGE);
  const body = await c.req.parseBody();

  const nama = (body['nama'] as string).trim();
  const email = ((body['email'] as string) || '').trim();
  const no_whatsapp = (body['no_whatsapp'] as string).trim();
  const jenis_kelamin = ((body['jenis_kelamin'] as string) || '').trim();
  const nip = ((body['nip'] as string) || '').trim();
  const domisili = ((body['domisili'] as string) || '').trim();
  const alasan = ((body['alasan'] as string) || '').trim();
  const instansi = ((body['instansi'] as string) || (nip ? `${jenis_kelamin ? jenis_kelamin + ' | ' : ''}NIP: ${nip}${domisili ? ' | ' + domisili : ''}` : '')).trim();
  const screenshot = body['screenshot'] as File;

  // Cek duplikasi pendaftaran aktif (status 'menunggu', 'dikonfirmasi', atau 'hadir')
  const [phone62, phone08] = getPhoneVariants(no_whatsapp);
  try {
    const existing = await db
      .prepare(
        `SELECT id, nama, status FROM pendaftar 
         WHERE (no_whatsapp = ? OR no_whatsapp = ?) 
           AND status != 'ditolak'
         LIMIT 1`
      )
      .bind(phone62, phone08)
      .first<{ id: string; nama: string; status: string }>();

    if (existing) {
      if (existing.status === 'menunggu') {
        return c.json(
          {
            success: true,
            id: existing.id,
            nama: existing.nama,
            message: 'Pendaftaran Anda sudah kami terima sebelumnya dan sedang dalam antrean verifikasi panitia.',
          },
          200
        );
      }
      if (existing.status === 'dikonfirmasi' || existing.status === 'hadir') {
        return c.json(
          {
            error: 'Nomor WhatsApp ini sudah terdaftar dan statusnya telah dikonfirmasi. Silakan buka menu Cek Tiket untuk melihat QR Code Anda.',
          },
          409
        );
      }
    }
  } catch (checkErr) {
    console.warn('Pengecekan duplikasi pendaftar dilewati:', checkErr);
  }

  const id = 'reg_' + nanoid(10);

  // Ambil ekstensi file
  const mime = screenshot.type;
  let ext = 'jpg';
  if (mime === 'image/png') ext = 'png';
  else if (mime === 'image/webp') ext = 'webp';

  const storageKey = `screenshots/${id}.${ext}`;

  try {
    // 1. Upload screenshot ke R2
    const fileBuffer = await screenshot.arrayBuffer();
    await storage.upload(storageKey, fileBuffer, mime);

    // URL screenshot (relatif ke API agar bisa diakses lewat /api/peserta/screenshot/:key)
    const screenshotUrl = `/api/peserta/screenshot/${encodeURIComponent(storageKey)}`;

    // 2. Simpan record ke Cloudflare D1
    try {
      await db
        .prepare(
          `INSERT INTO pendaftar (id, nama, email, no_whatsapp, instansi, jenis_kelamin, nip, domisili, alasan, screenshot_url, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'menunggu')`
        )
        .bind(id, nama, email, no_whatsapp, instansi, jenis_kelamin, nip, domisili, alasan, screenshotUrl)
        .run();
    } catch {
      // Fallback jika skema database lokal belum menambahkan kolom baru
      await db
        .prepare(
          `INSERT INTO pendaftar (id, nama, email, no_whatsapp, instansi, screenshot_url, status)
           VALUES (?, ?, ?, ?, ?, ?, 'menunggu')`
        )
        .bind(id, nama, email, no_whatsapp, instansi, screenshotUrl)
        .run();
    }

    return c.json(
      {
        success: true,
        id,
        nama,
        message: 'Pendaftaran Anda berhasil dikirim dan sedang menunggu verifikasi panitia.',
      },
      201
    );
  } catch (err: any) {
    console.error('Error saat pendaftaran:', err);
    return c.json({ error: 'Gagal memproses pendaftaran: ' + err.message }, 500);
  }
});

/**
 * GET /api/peserta/status?nip=...&wa4=...
 * Atau fallback: ?wa=08xxxxxxxx
 * Cek status pendaftaran dan akses QR Code mandiri
 */
pesertaRoutes.get('/status', async (c) => {
  const db = c.env.DB;
  if (!db) {
    return c.json({ error: 'Database D1 tidak terhubung' }, 500);
  }

  const kode = c.req.query('kode')?.trim();
  let nip = c.req.query('nip')?.trim();
  let wa4 = c.req.query('wa4')?.trim();
  const wa = c.req.query('wa')?.trim();

  // Jika parameter 'kode' diberikan (gabungan NIP + 4 digit terakhir nomor WA)
  if (kode) {
    const cleanKode = kode.replace(/[()]/g, '').trim();
    if (cleanKode.length >= 5) {
      wa4 = cleanKode.slice(-4);
      nip = cleanKode.slice(0, -4).trim();
    }
  }

  if (!nip && !wa4 && !wa) {
    return c.json({ error: 'Parameter kode akses tiket (?kode=...) atau NIP & 4 digit WhatsApp diperlukan' }, 400);
  }

  try {
    let record: {
      id: string;
      nama: string;
      email: string;
      no_whatsapp: string;
      instansi: string;
      nip?: string;
      status: string;
      qr_token: string | null;
      alasan_tolak: string | null;
      created_at: string;
      confirmed_at: string | null;
      attended_at: string | null;
    } | null = null;

    if (nip && wa4) {
      const nipParam = nip.toUpperCase();
      const wa4Digits = wa4.replace(/\D/g, '');

      if (wa4Digits.length !== 4) {
        return c.json({ error: '4 digit nomor WhatsApp harus berupa 4 angka' }, 400);
      }

      // Pencocokan ketat: nomor WA harus utuh (setelah dinormalisasi), bukan hanya 4 digit terakhir.
      record = await db
        .prepare(
          `SELECT id, nama, email, no_whatsapp, instansi, nip, status, qr_token, alasan_tolak, created_at, confirmed_at, attended_at
           FROM pendaftar
           WHERE (
             UPPER(COALESCE(nip, '')) = ?
             OR UPPER(instansi) LIKE ?
           )
           AND (
             replace(replace(replace(no_whatsapp, ' ', ''), '-', ''), '+', '') IN (?, ?)
             OR no_whatsapp IN (?, ?)
           )
           ORDER BY created_at DESC
           LIMIT 1`
        )
        .bind(
          nipParam,
          `%NIP: ${nipParam}%`,
          ...[0, 1, 2, 3].map(() => wa4Digits)
        )
        .first();
    } else if (wa) {
      // Fallback kompatibilitas dengan nomor WA utuh
      const [var1, var2] = getPhoneVariants(wa);
      record = await db
        .prepare(
          `SELECT id, nama, email, no_whatsapp, instansi, nip, status, qr_token, alasan_tolak, created_at, confirmed_at, attended_at
           FROM pendaftar
           WHERE no_whatsapp = ? OR no_whatsapp = ?
           ORDER BY created_at DESC
           LIMIT 1`
        )
        .bind(var1, var2)
        .first();
    } else if (nip && !wa4) {
      return c.json({ error: 'Harap masukkan juga 4 digit terakhir nomor WhatsApp terdaftar' }, 400);
    } else if (!nip && wa4) {
      return c.json({ error: 'Harap masukkan NIP terdaftar Anda' }, 400);
    }

    if (!record) {
      return c.json({ error: 'Data pendaftar dengan NIP dan 4 digit terakhir nomor WhatsApp tersebut tidak ditemukan' }, 404);
    }

    return c.json({
      id: record.id,
      nama: record.nama,
      email: record.email,
      no_whatsapp: record.no_whatsapp,
      instansi: record.instansi,
      nip: record.nip,
      status: record.status,
      qr_token: record.qr_token,
      alasan_tolak: record.alasan_tolak,
      created_at: record.created_at,
      confirmed_at: record.confirmed_at,
      attended_at: record.attended_at,
    });
  } catch (err: any) {
    console.error('Error cek status:', err);
    return c.json({ error: 'Gagal mengambil status: ' + err.message }, 500);
  }
});

/**
 * GET /api/peserta/qr/:token
 * Menghasilkan & mengirimkan file gambar QR code kehadiran peserta (PNG / SVG murni)
 */
pesertaRoutes.get('/qr/:token', async (c) => {
  const db = c.env.DB;
  if (!db) {
    return c.json({ error: 'Database D1 tidak terhubung' }, 500);
  }

  const token = c.req.param('token');
  if (!token) {
    return c.json({ error: 'Token tidak valid' }, 400);
  }

  try {
    let record = await db
      .prepare(`SELECT a.id, a.nama, g.status as grup_status, a.qr_token 
                FROM anggota a 
                JOIN pendaftaran_grup g ON a.grup_id = g.id 
                WHERE a.qr_token = ?`)
      .bind(token)
      .first<{ id: string; nama: string; grup_status: string; qr_token: string }>();

    if (record) {
      if (record.grup_status !== 'lunas') {
        return c.json({ error: 'Status pembayaran grup belum lunas' }, 403);
      }
    } else {
      const legacyRecord = await db
        .prepare(`SELECT id, nama, status, qr_token FROM pendaftar WHERE qr_token = ?`)
        .bind(token)
        .first<{ id: string; nama: string; status: string; qr_token: string }>();

      if (!legacyRecord || (legacyRecord.status !== 'dikonfirmasi' && legacyRecord.status !== 'hadir')) {
        return c.json({ error: 'QR Code tidak ditemukan atau belum disetujui panitia' }, 404);
      }
    }

    const format = c.req.query('format') || 'png';

    if (format === 'svg') {
      const svgString = await QRGeneratorService.generateSVG(token);
      return new Response(svgString, {
        status: 200,
        headers: {
          'Content-Type': 'image/svg+xml; charset=utf-8',
          'Cache-Control': 'public, max-age=86400',
          'Content-Disposition': `inline; filename="qr-${token}.svg"`,
          'Access-Control-Allow-Origin': '*',
        },
      });
    }

    // Generate gambar PNG murni (pure JS, tanpa canvas)
    const pngBytes = await QRGeneratorService.generatePNG(token);

    return new Response(pngBytes, {
      status: 200,
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': 'public, max-age=86400',
        'Content-Disposition': `inline; filename="qr-${token}.png"`,
        'Access-Control-Allow-Origin': '*',
      },
    });
  } catch (err: any) {
    console.error('Error generate QR:', err);
    // Fallback otomatis ke SVG jika terjadi kendala
    try {
      const svgFallback = await QRGeneratorService.generateSVG(token);
      return new Response(svgFallback, {
        status: 200,
        headers: {
          'Content-Type': 'image/svg+xml; charset=utf-8',
          'Cache-Control': 'public, max-age=86400',
          'Content-Disposition': `inline; filename="qr-${token}.svg"`,
          'Access-Control-Allow-Origin': '*',
        },
      });
    } catch {
      return c.json({ error: 'Gagal memproses QR code: ' + err.message }, 500);
    }
  }
});

/**
 * GET /api/peserta/screenshot/:key
 * Mengambil file gambar bukti screenshot yang tersimpan di Cloudflare R2
 */
pesertaRoutes.get('/screenshot/:key{.+}', async (c) => {
  const storage = new StorageService(c.env.STORAGE);
  const key = c.req.param('key');

  try {
    const file = await storage.get(key);
    if (!file) {
      return c.json({ error: 'File screenshot tidak ditemukan di storage' }, 404);
    }

    const contentType = file.httpMetadata?.contentType || 'image/jpeg';

    return new Response(file.body, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=86400',
      },
    });
  } catch (err: any) {
    console.error('Error mengambil file R2:', err);
    return c.json({ error: 'Gagal memuat gambar: ' + err.message }, 500);
  }
});

// =========================================================================
// ENDPOINT FAMILY CAMP: Pendaftaran Grup, Add-on, Pembayaran & Tiket
// =========================================================================

/**
 * GET /api/peserta/addon-items
 * Mengambil daftar item add-on/sewa untuk ditampilkan di formulir pendaftaran.
 * Paket nonaktif (aktif = 0) tetap dikembalikan agar dapat ditampilkan sebagai
 * SOLD OUT dan tidak dapat dipilih; item aktif diurutkan lebih dulu.
 */
pesertaRoutes.get('/addon-items', async (c) => {
  const db = c.env.DB;
  if (!db) {
    return c.json({ data: [] });
  }

  try {
    const result = await db
      .prepare(`SELECT id, nama, deskripsi, harga, stok, aktif, urutan, kategori, fasilitas FROM addon_items ORDER BY aktif DESC, urutan ASC, created_at ASC`)
      .all<any>();
    const data = (result.results || []).map((item: any) => ({
      ...item,
      kategori: item.kategori === 'paket' ? 'paket' : 'satuan',
      fasilitas: item.fasilitas
        ? String(item.fasilitas)
            .split('|')
            .map((f: string) => f.trim())
            .filter(Boolean)
        : [],
    }));
    return c.json({ data });
  } catch (err: any) {
    console.error('Error get addon items:', err);
    return c.json({ error: 'Gagal mengambil data add-on: ' + err.message }, 500);
  }
});

/**
 * POST /api/peserta/daftar-grup
 * Menerima pendaftaran grup (keluarga/non-keluarga), menghitung biaya paket wajib + add-on,
 * dan menghasilkan token pembayaran unik.
 */
pesertaRoutes.post('/daftar-grup', async (c) => {
  const db = c.env.DB;
  if (!db) {
    return c.json({ error: 'Database D1 tidak terhubung' }, 500);
  }

  // Cek kuota pendaftaran dibuka
  try {
    const configRow = await db
      .prepare(`SELECT value FROM app_settings WHERE key = 'pendaftaran_buka'`)
      .first<{ value: string }>();
    if (configRow && (configRow.value === 'false' || configRow.value === '0')) {
      return c.json(
        {
          error: 'Pendaftaran saat ini telah ditutup karena kuota acara telah terpenuhi.',
          code: 'REGISTRATION_CLOSED',
        },
        403
      );
    }
  } catch (err) { }

  const body = await c.req.json().catch(() => ({}));
  const tipe = body.tipe === 'keluarga' ? 'keluarga' : 'non_keluarga';
  const pic_nama = (body.pic_nama as string)?.trim();
  const pic_whatsapp = (body.pic_whatsapp as string)?.trim();
  const pic_email = ((body.pic_email as string) || '').trim();
  const pic_provinsi = ((body.pic_provinsi || body.provinsi || '') as string).trim();
  const pic_kota = ((body.pic_kota || body.kota || '') as string).trim();
  const anggotaList = Array.isArray(body.anggota) ? body.anggota : [];
  const addonsSelected = Array.isArray(body.addons) ? body.addons : [];

  if (!pic_nama || pic_nama.length < 2) {
    return c.json({ error: 'Nama penanggung jawab (PIC) wajib diisi minimal 2 karakter.' }, 400);
  }

  if (!pic_whatsapp || pic_whatsapp.length < 9) {
    return c.json({ error: 'Nomor WhatsApp PIC wajib diisi (minimal 9 digit).' }, 400);
  }

  if (anggotaList.length === 0) {
    return c.json({ error: 'Minimal 1 anggota wajib didaftarkan.' }, 400);
  }

  if (tipe === 'keluarga' && anggotaList.length < 2) {
    return c.json({ error: 'Pendaftaran kategori Keluarga minimal terdiri dari 2 peserta.' }, 400);
  }

  // Validasi setiap anggota
  for (let i = 0; i < anggotaList.length; i++) {
    const m = anggotaList[i];
    if (!m.nama || m.nama.trim().length < 2) {
      return c.json({ error: `Nama anggota ke-${i + 1} wajib diisi minimal 2 karakter.` }, 400);
    }
    if (!m.jenis_kelamin || !['Ikhwan', 'Akhwat'].includes(m.jenis_kelamin)) {
      return c.json({ error: `Jenis kelamin anggota ke-${i + 1} (${m.nama}) wajib dipilih (Ikhwan/Akhwat).` }, 400);
    }
  }

  // Cek duplikasi nomor WhatsApp PIC (satu nomor hanya untuk satu pendaftaran aktif)
  try {
    const [phone62, phone08] = getPhoneVariants(pic_whatsapp);
    const existing = await db
      .prepare(
        `SELECT id, pic_nama, status FROM pendaftaran_grup
         WHERE (
           replace(replace(replace(pic_whatsapp, ' ', ''), '-', ''), '+', '') IN (?, ?)
           OR pic_whatsapp IN (?, ?)
         )
         AND status != 'ditolak'
         LIMIT 1`
      )
      .bind(phone62, phone08, phone62, phone08)
      .first<{ id: string; pic_nama: string; status: string }>();

    if (existing) {
      return c.json(
        {
          error: 'Nomor WhatsApp sudah pernah digunakan mendaftar. Silakan gunakan nomor WhatsApp lain yang belum terdaftar.',
          code: 'DUPLICATE_WHATSAPP',
        },
        409
      );
    }
  } catch (err) {
    console.warn('Pengecekan duplikasi nomor WhatsApp dilewati:', err);
  }

  // Tarif biaya per kategori usia (dapat diatur admin di menu Pengaturan > Pembayaran & Rekening)
  const tarif = await getTarifSettings(db);
  const hargaPerOrang = tarif.harga_per_orang;
  const hargaAnak = tarif.harga_anak;
  const hargaBalita = tarif.harga_balita;

  const DAFTAR_PERAN_VALID = ['Ayah', 'Ibu', 'Suami', 'Istri', 'Anak', 'Kakek', 'Nenek', 'Paman', 'Bibi', 'Saudara Kandung', 'Sepupu', 'Peserta', 'Ketua Rombongan'];

  // Nomor urut grup (K/N) untuk nomor peserta
  let urutGrup = 1;
  try {
    urutGrup = await ambilNomorUrutGrup(db, tipe);
  } catch (counterErr) {
    console.warn('Gagal mengambil nomor urut grup:', counterErr);
  }
  const nomorGrup = `${tipe === 'keluarga' ? 'K' : 'N'}-${String(urutGrup).padStart(3, '0')}`;

  const sanitizedAnggota: {
    id: string;
    nomor_peserta: string;
    nama: string;
    jenis_kelamin: string;
    peran: string;
    usia: number | null;
    catatan_medis: string | null;
    is_gratis: number;
    makan_dicover: number;
    provinsi: string | null;
    kota: string | null;
  }[] = anggotaList.map((m: any, idx: number) => {
    const parsedUsia = typeof m.usia === 'number' ? m.usia : parseInt(m.usia, 10);
    const usiaNum = isNaN(parsedUsia) ? null : parsedUsia;
    // Opsi cover panitia hanya berlaku untuk usia 0-5 tahun bila tarif balita = 0
    const makanDicover = usiaNum !== null && usiaNum <= 5 && hargaBalita === 0 && Boolean(m.makan_dicover);
    let berbayar: boolean;
    if (usiaNum !== null && usiaNum <= 5) {
      berbayar = hargaBalita > 0 || makanDicover;
    } else if (usiaNum !== null && usiaNum >= 6 && usiaNum <= 10) {
      berbayar = hargaAnak > 0;
    } else {
      berbayar = hargaPerOrang > 0;
    }

    let defaultPeran = 'Peserta';
    if (tipe === 'keluarga') {
      defaultPeran = m.peran && DAFTAR_PERAN_VALID.includes(m.peran) ? m.peran : (idx === 0 ? 'Ayah' : 'Anak');
    } else {
      defaultPeran = m.peran && DAFTAR_PERAN_VALID.includes(m.peran) ? m.peran : (idx === 0 && anggotaList.length > 1 ? 'Ketua Rombongan' : 'Peserta');
    }

    const provAnggota = (m.provinsi || '').trim() || pic_provinsi || null;
    const kotaAnggota = (m.kota || '').trim() || pic_kota || null;

    return {
      id: 'mbr_' + nanoid(10),
      nomor_peserta: formatNomorPeserta(tipe, urutGrup, idx + 1),
      nama: m.nama.trim(),
      jenis_kelamin: m.jenis_kelamin,
      peran: defaultPeran,
      usia: usiaNum,
      catatan_medis: (m.catatan_medis || '').trim() || null,
      is_gratis: berbayar ? 0 : 1,
      makan_dicover: hargaBalita > 0 && usiaNum !== null && usiaNum <= 5 ? 1 : makanDicover ? 1 : 0,
      provinsi: provAnggota,
      kota: kotaAnggota,
    };
  });

  const ringkasanBiaya = hitungBiayaWajib(
    sanitizedAnggota.map((a) => ({ usia: a.usia, makan_dicover: a.makan_dicover })),
    hargaPerOrang,
    hargaAnak,
    hargaBalita
  );
  const jumlahAnggotaBerbayar = ringkasanBiaya.jumlah_berbayar;
  const jumlahBalitaGratis = ringkasanBiaya.jumlah_gratis;
  const jumlahMakanDicover = ringkasanBiaya.jumlah_makan_dicover;
  const biaya_wajib = ringkasanBiaya.biaya_wajib;

  // Hitung biaya add-on dari database
  let biaya_addon = 0;
  const processedAddons: { addon_id: string; nama_item: string; qty: number; harga_satuan: number; subtotal: number }[] = [];

  if (addonsSelected.length > 0) {
    try {
      const allAddonsRes = await db.prepare(`SELECT id, nama, harga FROM addon_items WHERE aktif = 1`).all<{ id: string; nama: string; harga: number }>();
      const addonMap = new Map((allAddonsRes.results || []).map((item) => [item.id, item]));

      for (const sel of addonsSelected) {
        const item = addonMap.get(sel.addon_id);
        const qty = parseInt(sel.qty, 10);
        if (item && qty > 0) {
          const subtotal = item.harga * qty;
          biaya_addon += subtotal;
          processedAddons.push({
            addon_id: item.id,
            nama_item: item.nama,
            qty,
            harga_satuan: item.harga,
            subtotal,
          });
        }
      }
    } catch (err: any) {
      console.warn('Gagal memproses add-on items:', err);
    }
  }

  // Tidak menggunakan kode unik transfer (nominal bersih)
  const kode_unik = 0;
  const grand_total = biaya_wajib + biaya_addon;

  const grupId = 'grp_' + nanoid(10);
  const paymentToken = await generateKodeAkses(db, pic_nama, pic_whatsapp);

  try {
    // 1. Simpan Pendaftaran Grup
    await db
      .prepare(
        `INSERT INTO pendaftaran_grup (
          id, tipe, pic_nama, pic_whatsapp, pic_email, provinsi, kota,
          jumlah_anggota, biaya_wajib, biaya_addon, kode_unik, grand_total,
          payment_token, status, nomor_grup
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'menunggu_pembayaran', ?)`
      )
      .bind(
        grupId,
        tipe,
        pic_nama,
        pic_whatsapp,
        pic_email,
        pic_provinsi || null,
        pic_kota || null,
        sanitizedAnggota.length,
        biaya_wajib,
        biaya_addon,
        kode_unik,
        grand_total,
        paymentToken,
        nomorGrup
      )
      .run();

    // 2. Simpan Anggota
    for (const ang of sanitizedAnggota) {
      await db
        .prepare(
          `INSERT INTO anggota (
            id, grup_id, nomor_peserta, nama, jenis_kelamin, peran, usia, catatan_medis, is_gratis, makan_dicover, provinsi, kota
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          ang.id,
          grupId,
          ang.nomor_peserta,
          ang.nama,
          ang.jenis_kelamin,
          ang.peran,
          ang.usia,
          ang.catatan_medis,
          ang.is_gratis,
          ang.makan_dicover,
          ang.provinsi,
          ang.kota
        )
        .run();
    }

    // 3. Simpan Add-ons
    for (const add of processedAddons) {
      await db
        .prepare(
          `INSERT INTO pendaftaran_addons (
            id, grup_id, addon_id, nama_item, qty, harga_satuan, subtotal
          ) VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          'paddon_' + nanoid(10),
          grupId,
          add.addon_id,
          add.nama_item,
          add.qty,
          add.harga_satuan,
          add.subtotal
        )
        .run();
    }

    return c.json(
      {
        success: true,
        grup_id: grupId,
        nomor_grup: nomorGrup,
        payment_token: paymentToken,
        payment_url: `/pembayaran?token=${paymentToken}`,
        rincian: {
          tipe,
          pic_nama,
          pic_whatsapp,
          jumlah_anggota: sanitizedAnggota.length,
          jumlah_anggota_berbayar: jumlahAnggotaBerbayar,
          jumlah_balita_gratis: jumlahBalitaGratis,
          jumlah_makan_dicover: jumlahMakanDicover,
          harga_per_orang: hargaPerOrang,
          nomor_peserta: sanitizedAnggota.map((a) => ({ nomor: a.nomor_peserta, nama: a.nama })),
          biaya_wajib,
          biaya_addon,
          kode_unik,
          grand_total,
        },
        message: 'Data pendaftaran berhasil disimpan. Silakan lanjutkan ke pembayaran.',
      },
      201
    );
  } catch (err: any) {
    console.error('Error simpan pendaftaran grup:', err);
    return c.json({ error: 'Gagal memproses pendaftaran: ' + err.message }, 500);
  }
});

/**
 * GET /api/peserta/pembayaran/:token
 * Mengambil detail invoice lengkap untuk halaman konfirmasi pembayaran
 */
pesertaRoutes.get('/pembayaran/:token', async (c) => {
  const db = c.env.DB;
  if (!db) {
    return c.json({ error: 'Database D1 tidak terhubung' }, 500);
  }

  const token = c.req.param('token');
  if (!token) {
    return c.json({ error: 'Token pembayaran tidak valid' }, 400);
  }

  try {
    const grup = await db
      .prepare(`SELECT * FROM pendaftaran_grup WHERE payment_token = ?`)
      .bind(token)
      .first<any>();

    if (!grup) {
      return c.json({ error: 'Data pembayaran tidak ditemukan atau link sudah tidak berlaku' }, 404);
    }

    // Ambil data anggota
    const anggotaRes = await db
      .prepare(`SELECT id, nama, jenis_kelamin, peran, usia, catatan_medis, is_gratis, qr_token, status_hadir, provinsi, kota FROM anggota WHERE grup_id = ? ORDER BY created_at ASC`)
      .bind(grup.id)
      .all();

    // Ambil data addons
    const addonsRes = await db
      .prepare(`SELECT id, nama_item, qty, harga_satuan, subtotal FROM pendaftaran_addons WHERE grup_id = ?`)
      .bind(grup.id)
      .all();

    // Ambil rekening bank aktif, tarif, & kontak panitia
    const settingsRes = await db.prepare(`SELECT key, value FROM app_settings`).all<{ key: string; value: string }>();
    const settingsMap = new Map((settingsRes.results || []).map((s) => [s.key, s.value]));

    const [activeBank, tarifInfo] = await Promise.all([
      getActiveBankInfo(db, settingsMap),
      getTarifSettings(db),
    ]);

    const bank_info = {
      bank: activeBank?.bank || settingsMap.get('rekening_bank') || 'BCA Syariah',
      nomor_rekening: activeBank?.nomor_rekening || settingsMap.get('rekening_nomor') || '0680909090',
      atas_nama: activeBank?.atas_nama || settingsMap.get('rekening_atas_nama') || 'Yayasan Muslim Scene Official',
      kontak_panitia_wa: settingsMap.get('kontak_panitia_wa') || '081234567890',
      rekening_aktif: Boolean(activeBank),
    };

    const namaAcara = settingsMap.get('nama_acara') || 'Family Camp';
    const tplUndangan = await db
      .prepare(`SELECT body, aktif FROM wa_templates WHERE id = 'wa_undangan_bayar'`)
      .first<{ body: string; aktif: number }>();

    const fallbackUndangan = `بسم الله
السلام عليكم ورحمة الله وبركاته
Halo *{nama_pic}*,

Terima kasih telah mendaftar *{nama_acara}*.

Total tagihan kelompok Anda: *{total}* untuk {jumlah_anggota} peserta.

Silakan lanjutkan pembayaran & simpan tautan berikut agar tidak hilang:
🔗 {link_pembayaran}

Setelah transfer, unggah bukti pembayaran pada tautan di atas.

جزاكم الله خيرا
_Panitia {nama_acara}_`;

    return c.json({
      success: true,
      data: {
        grup,
        anggota: anggotaRes.results || [],
        addons: addonsRes.results || [],
        bank_info,
        tarif_info: tarifInfo,
        nama_acara: namaAcara,
        wa_undangan_body: tplUndangan?.aktif ? tplUndangan.body : fallbackUndangan,
      },
    });
  } catch (err: any) {
    console.error('Error get pembayaran:', err);
    return c.json({ error: 'Gagal mengambil data pembayaran: ' + err.message }, 500);
  }
});

/**
 * POST /api/peserta/pembayaran/:token/upload
 * Menerima unggahan file screenshot bukti transfer untuk pembayaran grup
 */
pesertaRoutes.post('/pembayaran/:token/upload', async (c) => {
  const db = c.env.DB;
  if (!db) {
    return c.json({ error: 'Database D1 tidak terhubung' }, 500);
  }

  const token = c.req.param('token');
  if (!token) {
    return c.json({ error: 'Token pembayaran tidak valid' }, 400);
  }

  const grup = await db
    .prepare(`SELECT id, status FROM pendaftaran_grup WHERE payment_token = ?`)
    .bind(token)
    .first<{ id: string; status: string }>();

  if (!grup) {
    return c.json({ error: 'Data pendaftaran tidak ditemukan' }, 404);
  }

  const storage = new StorageService(c.env.STORAGE);
  const body = await c.req.parseBody();
  const bukti = body['bukti'] as File;

  if (!bukti || typeof bukti === 'string') {
    return c.json({ error: 'File bukti transfer wajib diunggah.' }, 400);
  }

  const allowedTypes = ['image/jpeg', 'image/png', 'image/jpg', 'image/webp'];
  if (!allowedTypes.includes(bukti.type)) {
    return c.json({ error: 'Format bukti transfer harus JPG, PNG, atau WEBP.' }, 400);
  }

  if (bukti.size > 5 * 1024 * 1024) {
    return c.json({ error: 'Ukuran file bukti maksimal 5MB.' }, 400);
  }

  let ext = 'jpg';
  if (bukti.type === 'image/png') ext = 'png';
  else if (bukti.type === 'image/webp') ext = 'webp';

  const storageKey = `bukti-grup/${grup.id}.${ext}`;

  try {
    const fileBuffer = await bukti.arrayBuffer();
    await storage.upload(storageKey, fileBuffer, bukti.type);

    const buktiUrl = `/api/peserta/screenshot/${encodeURIComponent(storageKey)}`;

    await db
      .prepare(
        `UPDATE pendaftaran_grup
         SET bukti_url = ?,
             status = 'menunggu_verifikasi',
             paid_at = CURRENT_TIMESTAMP
         WHERE id = ?`
      )
      .bind(buktiUrl, grup.id)
      .run();

    return c.json({
      success: true,
      message: 'Bukti transfer berhasil diunggah. Panitia akan segera memverifikasi pembayaran Anda.',
      bukti_url: buktiUrl,
      status: 'menunggu_verifikasi',
    });
  } catch (err: any) {
    console.error('Error upload bukti pembayaran:', err);
    return c.json({ error: 'Gagal mengunggah bukti: ' + err.message }, 500);
  }
});

/**
 * GET /api/peserta/pembayaran-addon/:orderToken
 * Mengambil detail invoice tagihan tambahan sewa (add-on order)
 */
pesertaRoutes.get('/pembayaran-addon/:orderToken', async (c) => {
  const db = c.env.DB;
  if (!db) {
    return c.json({ error: 'Database D1 tidak terhubung' }, 500);
  }

  const orderToken = c.req.param('orderToken');
  if (!orderToken) {
    return c.json({ error: 'Token tagihan tambahan tidak valid' }, 400);
  }

  try {
    const order = await db
      .prepare(`SELECT * FROM addon_orders WHERE order_token = ?`)
      .bind(orderToken)
      .first<any>();

    if (!order) {
      return c.json({ error: 'Tagihan tambahan tidak ditemukan atau link sudah tidak berlaku' }, 404);
    }

    const grup = await db
      .prepare(`SELECT id, tipe, pic_nama, pic_whatsapp, nomor_grup, payment_token, status FROM pendaftaran_grup WHERE id = ?`)
      .bind(order.grup_id)
      .first<any>();

    const itemsRes = await db
      .prepare(`SELECT id, addon_id, nama_item, qty, harga_satuan, subtotal FROM addon_order_items WHERE order_id = ?`)
      .bind(order.id)
      .all();

    const settingsRes = await db.prepare(`SELECT key, value FROM app_settings`).all<{ key: string; value: string }>();
    const settingsMap = new Map((settingsRes.results || []).map((s) => [s.key, s.value]));
    const activeBank = await getActiveBankInfo(db, settingsMap);

    const bank_info = {
      bank: activeBank?.bank || settingsMap.get('rekening_bank') || 'BCA Syariah',
      nomor_rekening: activeBank?.nomor_rekening || settingsMap.get('rekening_nomor') || '0680909090',
      atas_nama: activeBank?.atas_nama || settingsMap.get('rekening_atas_nama') || 'Yayasan Muslim Scene Official',
      kontak_panitia_wa: settingsMap.get('kontak_panitia_wa') || '081234567890',
      rekening_aktif: Boolean(activeBank),
    };

    const namaAcara = settingsMap.get('nama_acara') || 'Family Camp';

    return c.json({
      success: true,
      data: {
        order,
        grup,
        items: itemsRes.results || [],
        bank_info,
        nama_acara: namaAcara,
      },
    });
  } catch (err: any) {
    console.error('Error get pembayaran-addon:', err);
    return c.json({ error: 'Gagal mengambil data tagihan tambahan: ' + err.message }, 500);
  }
});

/**
 * POST /api/peserta/pembayaran-addon/:orderToken/upload
 * Menerima unggahan bukti transfer untuk order tambahan sewa
 */
pesertaRoutes.post('/pembayaran-addon/:orderToken/upload', async (c) => {
  const db = c.env.DB;
  if (!db) {
    return c.json({ error: 'Database D1 tidak terhubung' }, 500);
  }

  const orderToken = c.req.param('orderToken');
  if (!orderToken) {
    return c.json({ error: 'Token tagihan tambahan tidak valid' }, 400);
  }

  const order = await db
    .prepare(`SELECT id, status FROM addon_orders WHERE order_token = ?`)
    .bind(orderToken)
    .first<{ id: string; status: string }>();

  if (!order) {
    return c.json({ error: 'Tagihan tambahan tidak ditemukan' }, 404);
  }

  if (order.status === 'lunas') {
    return c.json({ error: 'Tagihan tambahan ini sudah dikonfirmasi lunas.' }, 400);
  }

  const storage = new StorageService(c.env.STORAGE);
  const body = await c.req.parseBody();
  const bukti = body['bukti'] as File;

  if (!bukti || typeof bukti === 'string') {
    return c.json({ error: 'File bukti transfer wajib diunggah.' }, 400);
  }

  const allowedTypes = ['image/jpeg', 'image/png', 'image/jpg', 'image/webp'];
  if (!allowedTypes.includes(bukti.type)) {
    return c.json({ error: 'Format bukti transfer harus JPG, PNG, atau WEBP.' }, 400);
  }

  if (bukti.size > 5 * 1024 * 1024) {
    return c.json({ error: 'Ukuran file bukti maksimal 5MB.' }, 400);
  }

  let ext = 'jpg';
  if (bukti.type === 'image/png') ext = 'png';
  else if (bukti.type === 'image/webp') ext = 'webp';

  const storageKey = `bukti-addon/${order.id}.${ext}`;

  try {
    const fileBuffer = await bukti.arrayBuffer();
    await storage.upload(storageKey, fileBuffer, bukti.type);

    const buktiUrl = `/api/peserta/screenshot/${encodeURIComponent(storageKey)}`;

    await db
      .prepare(
        `UPDATE addon_orders
         SET bukti_url = ?,
             status = 'menunggu_verifikasi',
             alasan_tolak = NULL,
             paid_at = CURRENT_TIMESTAMP
         WHERE id = ?`
      )
      .bind(buktiUrl, order.id)
      .run();

    return c.json({
      success: true,
      message: 'Bukti transfer tambahan sewa berhasil diunggah. Panitia akan segera memverifikasi.',
      bukti_url: buktiUrl,
      status: 'menunggu_verifikasi',
    });
  } catch (err: any) {
    console.error('Error upload bukti addon:', err);
    return c.json({ error: 'Gagal mengunggah bukti: ' + err.message }, 500);
  }
});

/**
 * Tambah Peserta Susulan via link khusus dari admin.
 * Link hanya berlaku 12 jam sejak dibuat. Setelah peserta mengirim data +
 * bukti, status menjadi menunggu_verifikasi dan anggota baru BELUM masuk
 * tabel anggota sampai admin mengonfirmasi.
 */

const PERUBAHAN_MAX_ANGGOTA = 20;
const PERAN_TAMBAH_KELUARGA = [
  'Ayah',
  'Ibu',
  'Suami',
  'Istri',
  'Anak',
  'Kakek',
  'Nenek',
  'Paman',
  'Bibi',
  'Saudara Kandung',
  'Sepupu',
  'Peserta',
];

function isPerubahanExpired(reqRow: any): boolean {
  const expires = Date.parse(reqRow?.expires_at || '');
  return Number.isFinite(expires) && expires <= Date.now();
}

async function getPerubahanRequest(db: D1Database, token: string) {
  const reqRow = await db
    .prepare(`SELECT * FROM perubahan_requests WHERE request_token = ?`)
    .bind(token)
    .first<any>();
  if (!reqRow) return null;

  if (reqRow.status === 'menunggu_pengisian' && isPerubahanExpired(reqRow)) {
    await db
      .prepare(
        `UPDATE perubahan_requests
         SET status = 'kedaluwarsa'
         WHERE id = ? AND status = 'menunggu_pengisian'`
      )
      .bind(reqRow.id)
      .run();
    reqRow.status = 'kedaluwarsa';
  }
  return reqRow;
}

async function validateBuktiTransferFile(bukti: unknown): Promise<{ file: File; ext: string } | { error: string }> {
  if (!bukti || typeof bukti === 'string') {
    return { error: 'File bukti transfer wajib diunggah.' };
  }
  const file = bukti as File;
  const allowedTypes = ['image/jpeg', 'image/png', 'image/jpg', 'image/webp'];
  if (!allowedTypes.includes(file.type)) {
    return { error: 'Format bukti transfer harus JPG, PNG, atau WEBP.' };
  }
  if (file.size > 5 * 1024 * 1024) {
    return { error: 'Ukuran file bukti maksimal 5MB.' };
  }
  let ext = 'jpg';
  if (file.type === 'image/png') ext = 'png';
  else if (file.type === 'image/webp') ext = 'webp';
  return { file, ext };
}

/**
 * GET /api/peserta/perubahan/:token
 * Satu link perubahan berisi dua pilihan: tambah/edit peserta dan
 * tambah/edit paket sewa (hanya Paket A/B/C).
 */
pesertaRoutes.get('/perubahan/:token', async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'Database D1 tidak terhubung' }, 500);

  const token = c.req.param('token');
  if (!token) return c.json({ error: 'Link perubahan tidak valid', code: 'LINK_INVALID' }, 400);

  try {
    const reqRow = await getPerubahanRequest(db, token);
    if (!reqRow) {
      return c.json(
        {
          error: 'Link perubahan tidak ditemukan atau sudah tidak berlaku. Silakan meminta link baru dari admin.',
          code: 'LINK_INVALID',
        },
        404
      );
    }

    const grup = await db
      .prepare(
        `SELECT id, tipe, pic_nama, pic_whatsapp, provinsi, kota, jumlah_anggota, nomor_grup, status,
                biaya_wajib, biaya_addon, grand_total, nominal_dibayar
         FROM pendaftaran_grup WHERE id = ?`
      )
      .bind(reqRow.grup_id)
      .first<any>();
    if (!grup) return c.json({ error: 'Data pendaftaran tidak ditemukan', code: 'GROUP_NOT_FOUND' }, 404);

    const [anggotaRes, itemsRes, settingsRes, tarif, activeBank, katalog, sewaSaatIni] = await Promise.all([
      db
        .prepare(`SELECT id, nomor_peserta, nama, peran, jenis_kelamin, usia, is_gratis, makan_dicover FROM anggota WHERE grup_id = ? ORDER BY created_at ASC`)
        .bind(grup.id)
        .all(),
      db.prepare(`SELECT * FROM perubahan_items WHERE request_id = ? ORDER BY created_at ASC`).bind(reqRow.id).all(),
      db.prepare(`SELECT key, value FROM app_settings`).all<{ key: string; value: string }>(),
      getTarifSettings(db),
      getActiveBankInfo(db),
      getKatalogSewa(db),
      getSewaLunasGrup(db, grup.id),
    ]);
    const settingsMap = new Map((settingsRes.results || []).map((s) => [s.key, s.value]));
    const katalogMap = new Map(katalog.map((item: any) => [item.id, item]));
    const expired = isPerubahanExpired(reqRow);
    const canSubmit = reqRow.status === 'menunggu_pengisian' && !expired;
    const canUploadBukti = reqRow.status === 'ditolak' && !expired && Number(reqRow.total || 0) > 0;

    return c.json({
      success: true,
      data: {
        request: {
          id: reqRow.id,
          jenis: reqRow.jenis || 'tambah_peserta',
          jenis_label: LABEL_JENIS_PERUBAHAN[(reqRow.jenis || 'tambah_peserta') as JenisPerubahan],
          status: expired && reqRow.status === 'menunggu_pengisian' ? 'kedaluwarsa' : reqRow.status,
          total: reqRow.total,
          delta_total: reqRow.delta_total || 0,
          refund_status: reqRow.refund_status || 'tidak_ada',
          refund_nominal: reqRow.refund_nominal || 0,
          snapshot_before: parseJsonSafe(reqRow.snapshot_before, null),
          snapshot_after: parseJsonSafe(reqRow.snapshot_after, null),
          bukti_url: reqRow.bukti_url,
          alasan_tolak: reqRow.alasan_tolak,
          catatan: reqRow.catatan,
          created_at: reqRow.created_at,
          created_by: reqRow.created_by,
          expires_at: reqRow.expires_at,
          submitted_at: reqRow.submitted_at,
          submitted_by: reqRow.submitted_by,
          paid_at: reqRow.paid_at,
          confirmed_at: reqRow.confirmed_at,
          confirmed_by: reqRow.confirmed_by,
          expired,
          can_submit: canSubmit,
          can_upload_bukti: canUploadBukti,
        },
        grup,
        anggota: anggotaRes.results || [],
        items: itemsRes.results || [],
        // Hanya Paket A/B/C yang dapat dipilih/diubah lewat link ini.
        katalog_sewa: katalog.filter(isPaketSewa),
        sewa_saat_ini: sewaSaatIni.map((item: any) => ({
          ...item,
          kategori: katalogMap.get(item.addon_id)?.kategori || null,
          fasilitas: katalogMap.get(item.addon_id)?.fasilitas || null,
          kapasitas: katalogMap.get(item.addon_id)?.kapasitas ?? null,
        })),
        tarif_info: tarif,
        bank_info: {
          bank: activeBank?.bank || settingsMap.get('rekening_bank') || 'BCA Syariah',
          nomor_rekening: activeBank?.nomor_rekening || settingsMap.get('rekening_nomor') || '0680909090',
          atas_nama: activeBank?.atas_nama || settingsMap.get('rekening_atas_nama') || 'Yayasan Muslim Scene Official',
          kontak_panitia_wa: settingsMap.get('kontak_panitia_wa') || '081234567890',
          rekening_aktif: Boolean(activeBank),
        },
        nama_acara: settingsMap.get('nama_acara') || 'Family Camp',
      },
    });
  } catch (err: any) {
    console.error('Error get perubahan:', err);
    return c.json({ error: 'Gagal mengambil data perubahan: ' + err.message }, 500);
  }
});

/**
 * POST /api/peserta/perubahan/:token/submit
 * Multipart: jenis + payload (JSON string) + bukti (wajib bila selisih > 0).
 * Pengajuan hanya menyimpan snapshot; data utama berubah setelah admin ACC.
 */
pesertaRoutes.post('/perubahan/:token/submit', async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'Database D1 tidak terhubung' }, 500);

  const token = c.req.param('token');
  const reqRow = await getPerubahanRequest(db, token);
  if (!reqRow) {
    return c.json(
      { error: 'Link perubahan tidak ditemukan. Silakan meminta link baru dari admin.', code: 'LINK_INVALID' },
      404
    );
  }
  if (reqRow.status === 'kedaluwarsa' || isPerubahanExpired(reqRow)) {
    return c.json(
      {
        error: 'Link perubahan sudah kedaluwarsa (berlaku 12 jam). Silakan meminta link baru dari admin.',
        code: 'LINK_EXPIRED',
      },
      410
    );
  }
  if (reqRow.status !== 'menunggu_pengisian') {
    return c.json(
      { error: 'Pengajuan perubahan ini sudah dikirim dan tidak dapat dikirim ulang.', code: 'ALREADY_SUBMITTED' },
      409
    );
  }

  const grup = await db.prepare(`SELECT * FROM pendaftaran_grup WHERE id = ?`).bind(reqRow.grup_id).first<any>();
  if (!grup) return c.json({ error: 'Data pendaftaran tidak ditemukan' }, 404);
  if (grup.status !== 'lunas') {
    return c.json({ error: 'Pendaftaran utama belum lunas. Silakan hubungi admin.' }, 409);
  }

  const body = await c.req.parseBody().catch(() => ({} as Record<string, unknown>));
  const jenisInput = String(body['jenis'] || 'tambah_peserta');
  if (!['tambah_peserta', 'ubah_sewa', 'edit_peserta_paket', 'tambah_edit_peserta'].includes(jenisInput)) {
    return c.json({ error: 'Jenis perubahan tidak valid.' }, 400);
  }
  // Layar tunggal tambah/edit peserta disimpan sebagai edit_peserta_paket agar
  // kompatibel dengan CHECK constraint dan pengajuan lama; labelnya
  // "Tambah atau Edit Peserta" dan snapshot dapat berisi campuran
  // tambah + edit + kurangi dalam satu pengajuan.
  const jenis = (jenisInput === 'tambah_edit_peserta' ? 'edit_peserta_paket' : jenisInput) as JenisPerubahan;
  const isUnifiedPeserta = jenisInput === 'tambah_edit_peserta';

  let payload: any = {};
  try {
    const rawPayload = typeof body['payload'] === 'string' ? body['payload'] : '{}';
    payload = JSON.parse(rawPayload || '{}');
  } catch {
    return c.json({ error: 'Data pengajuan perubahan tidak valid.' }, 400);
  }
  // Kompatibilitas payload lama kasus 1.
  if (jenis === 'tambah_peserta' && !Array.isArray(payload.anggota) && typeof body['anggota'] === 'string') {
    try {
      payload.anggota = JSON.parse(body['anggota']);
    } catch {
      return c.json({ error: 'Data peserta tambahan tidak valid.' }, 400);
    }
  }

  const tarif = await getTarifSettings(db);
  const snapshotBefore = await snapshotGrup(db, grup);
  let snapshotAfter: any = null;
  let deltaTotal = 0;
  let sanitizedTambah: any[] = [];

  if (jenis === 'tambah_peserta') {
    const anggotaList = Array.isArray(payload.anggota) ? payload.anggota : [];
    if (anggotaList.length === 0) return c.json({ error: 'Minimal 1 peserta tambahan wajib diisi.' }, 400);
    if (anggotaList.length > PERUBAHAN_MAX_ANGGOTA) {
      return c.json({ error: `Maksimal ${PERUBAHAN_MAX_ANGGOTA} peserta tambahan dalam satu link.` }, 400);
    }

    for (let i = 0; i < anggotaList.length; i++) {
      const m = anggotaList[i] || {};
      const nama = typeof m.nama === 'string' ? m.nama.trim() : '';
      const usia = typeof m.usia === 'number' ? m.usia : parseInt(m.usia, 10);
      const jenisKelamin = m.jenis_kelamin;
      let peran = typeof m.peran === 'string' ? m.peran.trim() : '';

      if (nama.length < 2) return c.json({ error: `Nama peserta tambahan ke-${i + 1} wajib diisi minimal 2 karakter.` }, 400);
      if (!Number.isInteger(usia) || usia < 0 || usia > 120) {
        return c.json({ error: `Usia peserta tambahan ke-${i + 1} (${nama}) wajib diisi 0-120 tahun.` }, 400);
      }
      if (!['Ikhwan', 'Akhwat'].includes(jenisKelamin)) {
        return c.json({ error: `Jenis kelamin peserta tambahan ke-${i + 1} (${nama}) wajib dipilih.` }, 400);
      }
      if (grup.tipe === 'keluarga') {
        if (!PERAN_TAMBAH_KELUARGA.includes(peran)) {
          return c.json({ error: `Peran peserta tambahan ke-${i + 1} (${nama}) wajib dipilih.` }, 400);
        }
      } else {
        peran = 'Peserta';
      }
      if (['Ayah', 'Suami', 'Kakek', 'Paman'].includes(peran) && jenisKelamin !== 'Ikhwan') {
        return c.json({ error: `Peran ${peran} untuk ${nama} harus berjenis kelamin Ikhwan.` }, 400);
      }
      if (['Ibu', 'Istri', 'Nenek', 'Bibi'].includes(peran) && jenisKelamin !== 'Akhwat') {
        return c.json({ error: `Peran ${peran} untuk ${nama} harus berjenis kelamin Akhwat.` }, 400);
      }

      const makanDicover = usia <= 5 && tarif.harga_balita === 0 && Boolean(m.makan_dicover);
      const biaya = hitungBiayaWajib(
        [{ usia, makan_dicover: makanDicover }],
        tarif.harga_per_orang,
        tarif.harga_anak,
        tarif.harga_balita
      ).biaya_wajib;

      sanitizedTambah.push({
        id: 'tpi_' + nanoid(12),
        nama,
        jenis_kelamin: jenisKelamin,
        peran,
        usia,
        catatan_medis: typeof m.catatan_medis === 'string' && m.catatan_medis.trim() ? m.catatan_medis.trim() : null,
        provinsi: typeof m.provinsi === 'string' && m.provinsi.trim() ? m.provinsi.trim() : grup.provinsi || null,
        kota: typeof m.kota === 'string' && m.kota.trim() ? m.kota.trim() : grup.kota || null,
        is_gratis: biaya > 0 ? 0 : 1,
        makan_dicover: tarif.harga_balita > 0 && usia <= 5 ? 1 : makanDicover ? 1 : 0,
        biaya,
      });
    }

    deltaTotal = sanitizedTambah.reduce((sum, item) => sum + item.biaya, 0);
    snapshotAfter = {
      ...snapshotBefore,
      anggota: [...snapshotBefore.anggota, ...sanitizedTambah],
      peserta_tambahan: sanitizedTambah,
      ringkasan: sanitizedTambah.map((item) => `Tambah ${item.nama} (${item.peran}, ${item.usia} th)`),
      delta_total: deltaTotal,
    };
  } else if (jenis === 'ubah_sewa') {
    const pendingOrder = await db
      .prepare(
        `SELECT id, status FROM addon_orders
         WHERE grup_id = ? AND status IN ('menunggu_pembayaran', 'menunggu_verifikasi', 'ditolak')
         ORDER BY created_at DESC LIMIT 1`
      )
      .bind(grup.id)
      .first<any>();
    if (pendingOrder) {
      return c.json(
        { error: 'Masih ada tagihan tambah sewa yang belum selesai. Selesaikan atau minta admin membatalkannya sebelum mengubah paket sewa.' },
        409
      );
    }

    const katalog = await getKatalogSewa(db);
    const katalogMap = new Map(katalog.map((item: any) => [item.id, item]));
    const current = await getSewaLunasGrup(db, grup.id);
    const desired = new Map<string, number>(current.map((item: any) => [item.addon_id, Number(item.qty || 0)]));
    const submittedItems = Array.isArray(payload.items) ? payload.items : [];
    if (submittedItems.length === 0) return c.json({ error: 'Pilih jumlah akhir paket sewa terlebih dahulu.' }, 400);

    for (const raw of submittedItems) {
      const addonId = String(raw?.addon_id || '');
      const qty = typeof raw?.qty === 'number' ? raw.qty : parseInt(raw?.qty, 10);
      if (!katalogMap.has(addonId)) return c.json({ error: 'Ada paket sewa yang tidak ditemukan atau sudah nonaktif.' }, 400);
      if (!isPaketSewa(katalogMap.get(addonId))) {
        return c.json({ error: 'Link perubahan hanya dapat mengubah Paket A, Paket B, atau Paket C. Untuk item satuan, silakan hubungi admin.' }, 400);
      }
      if (!Number.isInteger(qty) || qty < 0 || qty > 20) {
        return c.json({ error: `Jumlah ${katalogMap.get(addonId).nama} harus 0-20.` }, 400);
      }
      desired.set(addonId, qty);
    }

    const hasil = hitungDeltaSewa(current, desired, katalog);
    if (hasil.adjustments.length === 0) return c.json({ error: 'Belum ada perubahan paket sewa dari kondisi saat ini.' }, 400);
    const stokError = await validasiStokSewa(db, grup.id, hasil.finalItems, katalog);
    if (stokError) return c.json({ error: stokError }, 409);

    deltaTotal = hasil.delta;
    snapshotAfter = {
      ...snapshotBefore,
      sewa: hasil.finalItems,
      penyesuaian_sewa: hasil.adjustments,
      ringkasan: hasil.ringkasan,
      delta_total: deltaTotal,
    };
  } else if (isUnifiedPeserta) {
    const anggotaRes = await db
      .prepare(`SELECT * FROM anggota WHERE grup_id = ? ORDER BY created_at ASC`)
      .bind(grup.id)
      .all<any>();
    const anggota = anggotaRes.results || [];
    const anggotaMap = new Map(anggota.map((a: any) => [a.id, a]));
    const hapusIds = Array.isArray(payload.hapus_anggota_ids)
      ? [...new Set(payload.hapus_anggota_ids.map((id: any) => String(id)))]
      : [];
    const editRaw = Array.isArray(payload.perubahan_anggota) ? payload.perubahan_anggota : [];
    const tambahRaw = Array.isArray(payload.anggota_baru) ? payload.anggota_baru : [];

    for (const id of hapusIds) {
      if (!anggotaMap.has(id)) return c.json({ error: 'Ada peserta yang akan dikurangi tidak ditemukan dalam grup ini.' }, 400);
    }
    if (tambahRaw.length > PERUBAHAN_MAX_ANGGOTA) {
      return c.json({ error: `Maksimal ${PERUBAHAN_MAX_ANGGOTA} peserta tambahan dalam satu link.` }, 400);
    }
    const sisaExisting = anggota.filter((a: any) => !hapusIds.includes(a.id));
    const minimalAnggota = grup.tipe === 'keluarga' ? 2 : 1;
    if (sisaExisting.length + tambahRaw.length < minimalAnggota) {
      return c.json(
        {
          error:
            grup.tipe === 'keluarga'
              ? 'Pendaftaran keluarga harus menyisakan minimal 2 peserta. Kurangi pilihan pengurangan atau hubungi admin.'
              : 'Minimal 1 peserta harus tersisa dalam pendaftaran.',
        },
        400
      );
    }

    const biayaOf = (usia: number, makanDicover: boolean) =>
      hitungBiayaWajib(
        [{ usia, makan_dicover: makanDicover }],
        tarif.harga_per_orang,
        tarif.harga_anak,
        tarif.harga_balita
      ).biaya_wajib;
    const validasiOrang = (m: any, label: string) => {
      const nama = typeof m?.nama === 'string' ? m.nama.trim().replace(/\s+/g, ' ') : '';
      const usia = typeof m?.usia === 'number' ? m.usia : parseInt(m?.usia, 10);
      const jenisKelamin = m?.jenis_kelamin;
      let peran = typeof m?.peran === 'string' ? m.peran.trim() : '';
      if (nama.length < 3) return { error: `Nama ${label} wajib diisi minimal 3 karakter.` };
      if (!Number.isInteger(usia) || usia < 0 || usia > 120) {
        return { error: `Usia ${label} (${nama}) wajib diisi 0-120 tahun.` };
      }
      if (!['Ikhwan', 'Akhwat'].includes(jenisKelamin)) {
        return { error: `Jenis kelamin ${label} (${nama}) wajib dipilih.` };
      }
      if (grup.tipe === 'keluarga') {
        if (!PERAN_TAMBAH_KELUARGA.includes(peran)) {
          return { error: `Peran ${label} (${nama}) wajib dipilih.` };
        }
      } else {
        peran = 'Peserta';
      }
      if (['Ayah', 'Suami', 'Kakek', 'Paman'].includes(peran) && jenisKelamin !== 'Ikhwan') {
        return { error: `Peran ${peran} untuk ${nama} harus berjenis kelamin Ikhwan.` };
      }
      if (['Ibu', 'Istri', 'Nenek', 'Bibi'].includes(peran) && jenisKelamin !== 'Akhwat') {
        return { error: `Peran ${peran} untuk ${nama} harus berjenis kelamin Akhwat.` };
      }
      const makanDicover = usia <= 5 && tarif.harga_balita === 0 && Boolean(m?.makan_dicover);
      return { nama, usia, jenis_kelamin: jenisKelamin, peran, makan_dicover: makanDicover, biaya: biayaOf(usia, makanDicover) };
    };

    // Edit peserta terdaftar (hanya yang benar-benar berubah yang dicatat).
    const perubahanAnggota: any[] = [];
    const editMap = new Map<string, any>();
    for (const raw of editRaw) {
      const anggotaId = String(raw?.anggota_id || '');
      const lama = anggotaMap.get(anggotaId);
      if (!lama || hapusIds.includes(anggotaId)) {
        return c.json({ error: 'Ada data edit peserta yang tidak ditemukan dalam grup ini.' }, 400);
      }
      if (editMap.has(anggotaId)) return c.json({ error: `Data edit untuk ${lama.nama} terkirim lebih dari sekali.` }, 400);
      const v: any = validasiOrang(raw, `peserta terdaftar ${lama.nama}`);
      if (v.error) return c.json({ error: v.error }, 400);
      const sebelum = {
        nama: lama.nama,
        peran: lama.peran,
        jenis_kelamin: lama.jenis_kelamin,
        usia: Number(lama.usia || 0),
        makan_dicover: Boolean(lama.makan_dicover),
      };
      const sesudah = {
        nama: v.nama,
        peran: v.peran,
        jenis_kelamin: v.jenis_kelamin,
        usia: v.usia,
        makan_dicover: v.makan_dicover,
        is_gratis: v.biaya > 0 ? 0 : 1,
      };
      editMap.set(anggotaId, sesudah);
      const berubah =
        sebelum.nama !== sesudah.nama ||
        sebelum.peran !== sesudah.peran ||
        sebelum.jenis_kelamin !== sesudah.jenis_kelamin ||
        sebelum.usia !== sesudah.usia ||
        sebelum.makan_dicover !== sesudah.makan_dicover;
      if (berubah) {
        perubahanAnggota.push({
          anggota_id: anggotaId,
          nomor_peserta: lama.nomor_peserta || null,
          sebelum,
          sesudah,
          delta_biaya: v.biaya - biayaOf(sebelum.usia, sebelum.makan_dicover),
        });
      }
    }

    // Peserta baru.
    for (let i = 0; i < tambahRaw.length; i++) {
      const m = tambahRaw[i] || {};
      const v: any = validasiOrang(m, `peserta baru ke-${i + 1}`);
      if (v.error) return c.json({ error: v.error }, 400);
      sanitizedTambah.push({
        id: 'tpi_' + nanoid(12),
        nama: v.nama,
        jenis_kelamin: v.jenis_kelamin,
        peran: v.peran,
        usia: v.usia,
        catatan_medis: typeof m.catatan_medis === 'string' && m.catatan_medis.trim() ? m.catatan_medis.trim() : null,
        provinsi: typeof m.provinsi === 'string' && m.provinsi.trim() ? m.provinsi.trim() : grup.provinsi || null,
        kota: typeof m.kota === 'string' && m.kota.trim() ? m.kota.trim() : grup.kota || null,
        is_gratis: v.biaya > 0 ? 0 : 1,
        makan_dicover: tarif.harga_balita > 0 && v.usia <= 5 ? 1 : v.makan_dicover ? 1 : 0,
        biaya: v.biaya,
      });
    }

    if (perubahanAnggota.length === 0 && hapusIds.length === 0 && sanitizedTambah.length === 0) {
      return c.json({ error: 'Belum ada perubahan peserta. Tambah peserta baru, edit data terdaftar, atau kurangi peserta terlebih dahulu.' }, 400);
    }

    // Duplikat persis nama+peran pada daftar akhir diblokir.
    const rosterAkhir = [
      ...sisaExisting.map((a: any) => {
        const e = editMap.get(a.id);
        return { nama: e?.nama ?? a.nama, peran: e?.peran ?? a.peran };
      }),
      ...sanitizedTambah.map((item) => ({ nama: item.nama, peran: item.peran })),
    ];
    const kunciDuplikat = new Map<string, string>();
    for (const orang of rosterAkhir) {
      const kunci = `${String(orang.nama).trim().toLowerCase().replace(/\s+/g, ' ')}|${String(orang.peran).trim().toLowerCase()}`;
      if (kunciDuplikat.has(kunci)) {
        return c.json(
          { error: `Nama "${orang.nama}" dengan peran ${orang.peran} sudah ada dalam grup ini. Periksa kembali agar tidak terjadi data ganda.` },
          400
        );
      }
      kunciDuplikat.set(kunci, orang.nama);
    }

    const pesertaDihapus = hapusIds.map((id) => anggotaMap.get(id));
    const deltaTambah = sanitizedTambah.reduce((sum, item) => sum + item.biaya, 0);
    const deltaEdit = perubahanAnggota.reduce((sum, item) => sum + item.delta_biaya, 0);
    const deltaHapus = -pesertaDihapus.reduce(
      (sum: number, a: any) => sum + biayaOf(Number(a.usia || 0), Boolean(a.makan_dicover)),
      0
    );
    deltaTotal = deltaTambah + deltaEdit + deltaHapus;

    const labelOrang = (o: any) => `${o.nama} (${o.peran}, ${o.usia} th, ${o.jenis_kelamin})`;
    const ringkasan: string[] = [
      ...sanitizedTambah.map((item) => `Tambah peserta baru: ${labelOrang(item)}`),
      ...perubahanAnggota.map((item) => `Edit peserta: ${labelOrang(item.sebelum)} → ${labelOrang(item.sesudah)}`),
      ...pesertaDihapus.map((a: any) => `Kurangi peserta: ${labelOrang(a)}`),
    ];

    snapshotAfter = {
      ...snapshotBefore,
      anggota: [
        ...sisaExisting.map((a: any) => {
          const e = editMap.get(a.id);
          return e
            ? { ...a, nama: e.nama, peran: e.peran, jenis_kelamin: e.jenis_kelamin, usia: e.usia, makan_dicover: e.makan_dicover ? 1 : 0, qr_token: undefined, punya_qr: !!a.qr_token }
            : { ...a, qr_token: undefined, punya_qr: !!a.qr_token };
        }),
        ...sanitizedTambah,
      ],
      peserta_tambahan: sanitizedTambah,
      perubahan_anggota: perubahanAnggota,
      perubahan_nama: perubahanAnggota
        .filter((item) => item.sebelum.nama !== item.sesudah.nama)
        .map((item) => ({ anggota_id: item.anggota_id, nama_lama: item.sebelum.nama, nama_baru: item.sesudah.nama })),
      hapus_anggota_ids: hapusIds,
      peserta_dihapus: pesertaDihapus.map((a: any) => ({ id: a.id, nomor_peserta: a.nomor_peserta, nama: a.nama, peran: a.peran, usia: a.usia })),
      penyesuaian_sewa: [],
      delta_tambah: deltaTambah,
      delta_edit: deltaEdit,
      delta_hapus: deltaHapus,
      delta_peserta: deltaTotal,
      delta_sewa: 0,
      ringkasan,
      delta_total: deltaTotal,
    };
  } else {
    const anggotaRes = await db
      .prepare(`SELECT * FROM anggota WHERE grup_id = ? ORDER BY created_at ASC`)
      .bind(grup.id)
      .all<any>();
    const anggota = anggotaRes.results || [];
    const anggotaMap = new Map(anggota.map((a: any) => [a.id, a]));
    const hapusIds = Array.isArray(payload.hapus_anggota_ids)
      ? [...new Set(payload.hapus_anggota_ids.map((id: any) => String(id)))]
      : [];
    const perubahanNamaRaw = Array.isArray(payload.perubahan_nama) ? payload.perubahan_nama : [];
    const perubahanNama: any[] = [];

    for (const id of hapusIds) {
      if (!anggotaMap.has(id)) return c.json({ error: 'Ada peserta yang akan dikurangi tidak ditemukan dalam grup ini.' }, 400);
    }
    const sisaAnggota = anggota.filter((a: any) => !hapusIds.includes(a.id));
    const minimalAnggota = grup.tipe === 'keluarga' ? 2 : 1;
    if (sisaAnggota.length < minimalAnggota) {
      return c.json(
        {
          error:
            grup.tipe === 'keluarga'
              ? 'Pendaftaran keluarga harus menyisakan minimal 2 peserta. Kurangi pilihan pengurangan atau hubungi admin.'
              : 'Minimal 1 peserta harus tersisa dalam pendaftaran.',
        },
        400
      );
    }

    for (const raw of perubahanNamaRaw) {
      const anggotaId = String(raw?.anggota_id || '');
      const namaBaru = typeof raw?.nama_baru === 'string' ? raw.nama_baru.trim() : '';
      const lama = anggotaMap.get(anggotaId);
      if (!lama || hapusIds.includes(anggotaId)) continue;
      if (namaBaru.length < 2) return c.json({ error: `Nama baru untuk ${lama.nama} minimal 2 karakter.` }, 400);
      if (namaBaru !== lama.nama) {
        perubahanNama.push({ anggota_id: anggotaId, nama_lama: lama.nama, nama_baru: namaBaru });
      }
    }

    const katalog = await getKatalogSewa(db);
    const katalogMap = new Map(katalog.map((item: any) => [item.id, item]));
    const currentSewa = await getSewaLunasGrup(db, grup.id);
    const paketSaatIni = currentSewa.filter((item: any) => katalogMap.get(item.addon_id)?.kategori === 'paket');
    const paketBaruId = typeof payload.paket_baru_id === 'string' && payload.paket_baru_id ? payload.paket_baru_id : null;
    let deltaSewa = 0;
    let finalSewa = currentSewa;
    let penyesuaianSewa: any[] = [];
    let paketBaru: any = null;
    let paketQty = 0;

    if (paketBaruId) {
      paketBaru = katalogMap.get(paketBaruId);
      if (!paketBaru || paketBaru.kategori !== 'paket') {
        return c.json({ error: 'Paket baru tidak ditemukan atau bukan kategori paket.' }, 400);
      }
      const qtyDefault = paketSaatIni.reduce((sum: number, item: any) => sum + Number(item.qty || 0), 0) || 1;
      paketQty = payload.paket_qty === undefined || payload.paket_qty === null || payload.paket_qty === ''
        ? qtyDefault
        : parseInt(payload.paket_qty, 10);
      if (!Number.isInteger(paketQty) || paketQty < 1 || paketQty > 20) {
        return c.json({ error: 'Jumlah paket baru harus 1-20.' }, 400);
      }
      const kapasitasPerPaket = paketBaru.kapasitas ?? kapasitasPaket(paketBaru);
      if (!kapasitasPerPaket) {
        return c.json({ error: `Kapasitas ${paketBaru.nama} belum tercatat di katalog. Hubungi admin sebelum mengganti paket.` }, 409);
      }
      const kapasitasTotal = kapasitasPerPaket * paketQty;
      if (sisaAnggota.length > kapasitasTotal) {
        return c.json(
          {
            error: `${paketBaru.nama} x${paketQty} hanya muat ${kapasitasTotal} peserta, sedangkan peserta setelah pengurangan masih ${sisaAnggota.length}. Kurangi peserta lagi, tambah jumlah paket, atau pilih paket yang lebih besar.`,
          },
          409
        );
      }

      const desired = new Map<string, number>(currentSewa.map((item: any) => [item.addon_id, Number(item.qty || 0)]));
      for (const paketLama of paketSaatIni) desired.set(paketLama.addon_id, 0);
      desired.set(paketBaruId, paketQty);
      const hasilSewa = hitungDeltaSewa(currentSewa, desired, katalog);
      deltaSewa = hasilSewa.delta;
      finalSewa = hasilSewa.finalItems;
      penyesuaianSewa = hasilSewa.adjustments;
      const stokError = await validasiStokSewa(db, grup.id, finalSewa, katalog);
      if (stokError) return c.json({ error: stokError }, 409);
    }

    const pesertaDihapus = hapusIds.map((id) => anggotaMap.get(id));
    const deltaPeserta = -pesertaDihapus.reduce((sum: number, a: any) => {
      const biaya = hitungBiayaWajib(
        [{ usia: Number(a.usia || 0), makan_dicover: Boolean(a.makan_dicover) }],
        tarif.harga_per_orang,
        tarif.harga_anak,
        tarif.harga_balita
      ).biaya_wajib;
      return sum + biaya;
    }, 0);

    if (perubahanNama.length === 0 && hapusIds.length === 0 && penyesuaianSewa.length === 0) {
      return c.json({ error: 'Belum ada perubahan nama, pengurangan peserta, atau pergantian paket.' }, 400);
    }

    deltaTotal = deltaPeserta + deltaSewa;
    const namaBaruMap = new Map(perubahanNama.map((item) => [item.anggota_id, item.nama_baru]));
    const ringkasan: string[] = [
      ...perubahanNama.map((item) => `Ganti nama ${item.nama_lama} → ${item.nama_baru}`),
      ...pesertaDihapus.map((a: any) => `Kurangi peserta ${a.nama} (${a.nomor_peserta || a.peran})`),
    ];
    if (paketBaru) {
      const paketLamaLabel = paketSaatIni.length
        ? paketSaatIni.map((item: any) => `${item.nama_item} x${item.qty}`).join(', ')
        : 'Belum ada paket';
      ringkasan.push(`Ganti paket ${paketLamaLabel} → ${paketBaru.nama} x${paketQty}`);
    }

    snapshotAfter = {
      ...snapshotBefore,
      anggota: sisaAnggota.map((a: any) => ({ ...a, nama: namaBaruMap.get(a.id) || a.nama, qr_token: undefined, punya_qr: !!a.qr_token })),
      sewa: finalSewa,
      perubahan_nama: perubahanNama,
      hapus_anggota_ids: hapusIds,
      peserta_dihapus: pesertaDihapus.map((a: any) => ({ id: a.id, nomor_peserta: a.nomor_peserta, nama: a.nama, peran: a.peran, usia: a.usia })),
      paket_lama: paketSaatIni,
      paket_baru: paketBaru ? { ...paketBaru, qty: paketQty } : null,
      penyesuaian_sewa: penyesuaianSewa,
      delta_peserta: deltaPeserta,
      delta_sewa: deltaSewa,
      ringkasan,
      delta_total: deltaTotal,
    };
  }

  const totalBayar = Math.max(deltaTotal, 0);
  const refundNominal = Math.max(-deltaTotal, 0);
  const refundStatus = refundNominal > 0 ? 'menunggu_keputusan_admin' : 'tidak_ada';
  let buktiUrl: string | null = null;

  if (totalBayar > 0) {
    const checked = await validateBuktiTransferFile(body['bukti']);
    if ('error' in checked) return c.json({ error: checked.error }, 400);
    const storageKey = `bukti-perubahan/${reqRow.id}.${checked.ext}`;
    const storage = new StorageService(c.env.STORAGE);
    await storage.upload(storageKey, await checked.file.arrayBuffer(), checked.file.type);
    buktiUrl = `/api/peserta/screenshot/${encodeURIComponent(storageKey)}`;
  }

  const nowIso = new Date().toISOString();
  const claim = await db
    .prepare(
      `UPDATE perubahan_requests
       SET status = 'menunggu_verifikasi',
           jenis = ?,
           total = ?,
           delta_total = ?,
           refund_status = ?,
           refund_nominal = ?,
           snapshot_before = ?,
           snapshot_after = ?,
           bukti_url = ?,
           alasan_tolak = NULL,
           submitted_at = ?,
           submitted_by = ?,
           paid_at = ?
       WHERE id = ? AND status = 'menunggu_pengisian' AND expires_at > ?`
    )
    .bind(
      jenis,
      totalBayar,
      deltaTotal,
      refundStatus,
      refundNominal,
      JSON.stringify(snapshotBefore),
      JSON.stringify(snapshotAfter),
      buktiUrl,
      nowIso,
      grup.pic_nama || 'Peserta',
      totalBayar > 0 ? nowIso : null,
      reqRow.id,
      nowIso
    )
    .run();

  if (!claim.meta?.changes) {
    return c.json(
      { error: 'Pengajuan perubahan ini sudah dikirim atau link sudah kedaluwarsa.', code: 'ALREADY_SUBMITTED' },
      409
    );
  }

  if (jenis === 'tambah_peserta' || (isUnifiedPeserta && sanitizedTambah.length > 0)) {
    try {
      await db.batch(
        sanitizedTambah.map((item) =>
          db
            .prepare(
              `INSERT INTO perubahan_items (
                id, request_id, nama, jenis_kelamin, peran, usia, catatan_medis,
                provinsi, kota, is_gratis, makan_dicover, biaya
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .bind(
              item.id,
              reqRow.id,
              item.nama,
              item.jenis_kelamin,
              item.peran,
              item.usia,
              item.catatan_medis,
              item.provinsi,
              item.kota,
              item.is_gratis,
              item.makan_dicover,
              item.biaya
            )
        )
      );
    } catch (err: any) {
      await db
        .prepare(
          `UPDATE perubahan_requests
           SET status = 'menunggu_pengisian', total = 0, delta_total = 0,
               refund_status = 'tidak_ada', refund_nominal = 0,
               snapshot_before = NULL, snapshot_after = NULL,
               bukti_url = NULL, submitted_at = NULL, submitted_by = NULL, paid_at = NULL
           WHERE id = ? AND status = 'menunggu_verifikasi' AND submitted_at = ?`
        )
        .bind(reqRow.id, nowIso)
        .run()
        .catch(() => undefined);
      console.error('Error simpan item tambah peserta:', err);
      return c.json({ error: 'Gagal menyimpan peserta tambahan: ' + err.message }, 500);
    }
  }

  return c.json({
    success: true,
    message:
      refundNominal > 0
        ? 'Pengajuan perubahan berhasil dikirim dan menunggu verifikasi admin. Selisih yang menguntungkan peserta dicatat sebagai kewajiban refund/saldo kredit menunggu keputusan admin; data utama belum berubah.'
        : 'Pengajuan perubahan berhasil dikirim dan menunggu verifikasi admin. Data utama belum berubah sebelum disetujui.',
    status: 'menunggu_verifikasi',
    jenis,
    jenis_label: LABEL_JENIS_PERUBAHAN[jenis],
    total: totalBayar,
    delta_total: deltaTotal,
    refund_nominal: refundNominal,
    refund_status: refundStatus,
    bukti_url: buktiUrl,
  });
});

/**
 * POST /api/peserta/perubahan/:token/upload-bukti
 * Unggah ulang bukti setelah ditolak admin, selama link belum kedaluwarsa.
 */
pesertaRoutes.post('/perubahan/:token/upload-bukti', async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'Database D1 tidak terhubung' }, 500);

  const token = c.req.param('token');
  const reqRow = await getPerubahanRequest(db, token);
  if (!reqRow) return c.json({ error: 'Link perubahan tidak ditemukan.', code: 'LINK_INVALID' }, 404);
  if (isPerubahanExpired(reqRow)) {
    return c.json(
      { error: 'Link perubahan sudah kedaluwarsa. Silakan meminta link baru dari admin.', code: 'LINK_EXPIRED' },
      410
    );
  }
  if (reqRow.status !== 'ditolak') {
    return c.json({ error: 'Bukti hanya dapat diunggah ulang setelah permintaan ditolak admin.' }, 409);
  }

  const body = await c.req.parseBody().catch(() => ({} as Record<string, unknown>));
  const checked = await validateBuktiTransferFile(body['bukti']);
  if ('error' in checked) return c.json({ error: checked.error }, 400);

  const storageKey = `bukti-perubahan/${reqRow.id}.${checked.ext}`;
  const storage = new StorageService(c.env.STORAGE);
  await storage.upload(storageKey, await checked.file.arrayBuffer(), checked.file.type);
  const buktiUrl = `/api/peserta/screenshot/${encodeURIComponent(storageKey)}`;
  const nowIso = new Date().toISOString();

  const claim = await db
    .prepare(
      `UPDATE perubahan_requests
       SET status = 'menunggu_verifikasi', bukti_url = ?, alasan_tolak = NULL, paid_at = ?,
           refund_status = CASE WHEN refund_nominal > 0 THEN 'menunggu_keputusan_admin' ELSE 'tidak_ada' END,
           confirmed_at = NULL, confirmed_by = NULL
       WHERE id = ? AND status = 'ditolak' AND expires_at > ?`
    )
    .bind(buktiUrl, nowIso, reqRow.id, nowIso)
    .run();
  if (!claim.meta?.changes) {
    return c.json({ error: 'Permintaan sudah berubah status atau link sudah kedaluwarsa.' }, 409);
  }

  return c.json({
    success: true,
    message: 'Bukti pembayaran berhasil diunggah ulang dan menunggu verifikasi panitia.',
    status: 'menunggu_verifikasi',
    bukti_url: buktiUrl,
  });
});

/**
 * GET /api/peserta/status-grup
 * Cek status pendaftaran dan tiket grup berdasarkan nomor WhatsApp PIC
 */
pesertaRoutes.get('/status-grup', async (c) => {
  const db = c.env.DB;
  if (!db) {
    return c.json({ error: 'Database D1 tidak terhubung' }, 500);
  }

  const wa = c.req.query('wa')?.trim();
  const token = c.req.query('token')?.trim();

  if (!wa && !token) {
    return c.json({ error: 'Nomor WhatsApp atau Token Pembayaran diperlukan.' }, 400);
  }

  try {
    let sql = `SELECT * FROM pendaftaran_grup WHERE 1=1`;
    const params: any[] = [];

    if (token) {
      sql += ` AND payment_token = ?`;
      params.push(token);
    } else if (wa) {
      // Cocokkan nomor utuh saja (format 62xxx atau 0xxx). Tidak ada pencocokan sebagian.
      const variants = getPhoneVariants(wa);
      if (variants[0].length < 10) {
        return c.json({ error: 'Nomor WhatsApp harus lengkap, minimal 10 digit.' }, 400);
      }
      sql += ` AND (pic_whatsapp = ? OR pic_whatsapp = ?)`;
      params.push(variants[0], variants[1]);
    }

    sql += ` ORDER BY created_at DESC LIMIT 5`;

    const grupRes = await db.prepare(sql).bind(...params).all<any>();
    const groups = grupRes.results || [];

    if (groups.length === 0) {
      return c.json({ error: 'Data pendaftaran dengan nomor WhatsApp tersebut tidak ditemukan.' }, 404);
    }

    // Ambil anggota untuk setiap grup (lengkap dengan nomor peserta, kategori usia, & log scan)
    const enrichedGroups = [];
    for (const g of groups) {
      const anggota = await db
        .prepare(
          `SELECT id, nomor_peserta, nama, peran, jenis_kelamin, usia, catatan_medis, is_gratis, makan_dicover,
                  qr_token, status_hadir, attended_at, provinsi, kota
           FROM anggota WHERE grup_id = ? ORDER BY nomor_peserta ASC`
        )
        .bind(g.id)
        .all<any>();

      const anggotaList = anggota.results || [];

      // Ambil log scan per anggota (status check-in & jatah makan)
      const ids = anggotaList.map((a: any) => a.id);
      const scanByAnggota: Record<string, Record<string, string>> = {};
      if (ids.length > 0) {
        const placeholders = ids.map(() => '?').join(',');
        const scanRes = await db
          .prepare(`SELECT anggota_id, sesi, scanned_at FROM scan_log WHERE anggota_id IN (${placeholders})`)
          .bind(...ids)
          .all<any>();
        for (const row of scanRes.results || []) {
          if (!scanByAnggota[row.anggota_id]) scanByAnggota[row.anggota_id] = {};
          scanByAnggota[row.anggota_id][row.sesi] = row.scanned_at;
        }
      }

      const enrichedAnggota = anggotaList.map((a: any) => ({
        ...a,
        kategori_usia: getKategoriUsia(a.usia),
        kategori_usia_label: getKategoriUsiaLabel(a.usia),
        scan_sesi: scanByAnggota[a.id] || {},
      }));

      // Kavling tenda grup ini (untuk ID Card)
      let kavling: string[] = [];
      let nonKavling = false;
      try {
        await db.prepare(`CREATE TABLE IF NOT EXISTS kavling (
          kode TEXT PRIMARY KEY, paket TEXT NOT NULL, nomor INTEGER NOT NULL,
          grup_id TEXT, updated_by TEXT, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )`).run();
        const kavRes = await db.prepare(`SELECT kode FROM kavling WHERE grup_id = ? ORDER BY kode`).bind(g.id).all<any>();
        kavling = (kavRes.results || []).map((r: any) => r.kode);
        const paketRes: any = await db.prepare(
          `SELECT
             (SELECT COALESCE(SUM(pa.qty),0) FROM pendaftaran_addons pa JOIN addon_items ai ON ai.id = pa.addon_id
              WHERE pa.grup_id = ? AND ai.kategori = 'paket')
             +
             (SELECT COALESCE(SUM(oi.qty),0) FROM addon_order_items oi
              JOIN addon_orders o ON o.id = oi.order_id
              JOIN addon_items ai2 ON ai2.id = oi.addon_id
              WHERE o.grup_id = ? AND o.status != 'ditolak' AND ai2.kategori = 'paket')
             AS total`
        ).bind(g.id, g.id).first();
        nonKavling = !(paketRes?.total > 0);
      } catch {}

      enrichedGroups.push({
        ...g,
        anggota: enrichedAnggota,
        kavling,
        non_kavling: nonKavling,
      });
    }

    return c.json({
      success: true,
      data: enrichedGroups,
    });
  } catch (err: any) {
    console.error('Error get status grup:', err);
    return c.json({ error: 'Gagal mengambil status: ' + err.message }, 500);
  }
});


// ===== Feedback peserta per anggota =====
// Anonim antar peserta, panitia tahu siapa. Satu anggota satu isian.
async function pastikanTabelFeedback(db: any) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS feedback_peserta (
    anggota_id TEXT PRIMARY KEY,
    grup_id TEXT NOT NULL,
    rating_acara INTEGER, rating_konsumsi INTEGER, rating_tenda INTEGER,
    rating_panitia INTEGER, rating_fasilitas INTEGER,
    kesan TEXT, saran TEXT, ikut_lagi TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`).run();
}
async function cariGrupFeedback(db: any, kode: string) {
  const k = (kode || '').trim();
  if (!k) return null;
  let g = await db.prepare(`SELECT id, nomor_grup, pic_nama FROM pendaftaran_grup WHERE payment_token = ?`).bind(k).first<any>();
  if (!g) {
    const v = getPhoneVariants(k);
    if (v[0].length >= 10) {
      g = await db.prepare(`SELECT id, nomor_grup, pic_nama FROM pendaftaran_grup WHERE pic_whatsapp = ? OR pic_whatsapp = ? ORDER BY created_at DESC`).bind(v[0], v[1]).first<any>();
    }
  }
  return g || null;
}

pesertaRoutes.get('/feedback/anggota', async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'Database tidak terhubung' }, 500);
  try {
    await pastikanTabelFeedback(db);
    const grup = await cariGrupFeedback(db, c.req.query('kode') || '');
    if (!grup) return c.json({ error: 'Kode akses / nomor WA PIC tidak ditemukan.' }, 404);
    const res = await db.prepare(
      `SELECT a.id, a.nomor_peserta, a.nama, a.peran, a.usia,
              CASE WHEN f.anggota_id IS NULL THEN 0 ELSE 1 END AS sudah_feedback
       FROM anggota a LEFT JOIN feedback_peserta f ON f.anggota_id = a.id
       WHERE a.grup_id = ? ORDER BY a.nomor_peserta ASC`
    ).bind(grup.id).all<any>();
    return c.json({ success: true, grup, anggota: res.results || [] });
  } catch (err: any) {
    return c.json({ error: 'Gagal memuat data: ' + err.message }, 500);
  }
});

pesertaRoutes.get('/feedback/saya', async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'Database tidak terhubung' }, 500);
  try {
    await pastikanTabelFeedback(db);
    const grup = await cariGrupFeedback(db, c.req.query('kode') || '');
    if (!grup) return c.json({ error: 'Kode akses tidak ditemukan.' }, 404);
    const anggotaId = c.req.query('anggota_id') || '';
    const anggota = await db.prepare(`SELECT id, nama FROM anggota WHERE id = ? AND grup_id = ?`).bind(anggotaId, grup.id).first<any>();
    if (!anggota) return c.json({ error: 'Anggota tidak ditemukan di grup ini.' }, 404);
    const fb = await db.prepare(`SELECT * FROM feedback_peserta WHERE anggota_id = ?`).bind(anggotaId).first<any>();
    return c.json({ success: true, anggota, feedback: fb || null });
  } catch (err: any) {
    return c.json({ error: 'Gagal memuat feedback: ' + err.message }, 500);
  }
});

pesertaRoutes.post('/feedback', async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'Database tidak terhubung' }, 500);
  try {
    await pastikanTabelFeedback(db);
    const body: any = await c.req.json().catch(() => ({}));
    const grup = await cariGrupFeedback(db, body.kode || '');
    if (!grup) return c.json({ error: 'Kode akses / nomor WA PIC tidak ditemukan.' }, 404);
    const anggota = await db.prepare(`SELECT id, nama FROM anggota WHERE id = ? AND grup_id = ?`).bind(body.anggota_id || '', grup.id).first<any>();
    if (!anggota) return c.json({ error: 'Anggota tidak ditemukan di grup ini.' }, 404);
    const rating = (v: any) => {
      const n = Number(v);
      return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
    };
    const kesan = String(body.kesan || '').trim().slice(0, 2000);
    const saran = String(body.saran || '').trim().slice(0, 2000);
    const wajib = ['rating_acara','rating_konsumsi','rating_tenda','rating_panitia','rating_fasilitas'];
    if (wajib.some((k) => rating(body[k]) === null)) {
      return c.json({ error: 'Semua bintang wajib diisi, nilai 1 sampai 5 untuk tiap aspek.' }, 400);
    }
    const ikut = null;
    await db.prepare(
      `INSERT INTO feedback_peserta (anggota_id, grup_id, rating_acara, rating_konsumsi, rating_tenda, rating_panitia, rating_fasilitas, kesan, saran, ikut_lagi, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
       ON CONFLICT(anggota_id) DO UPDATE SET
         rating_acara=excluded.rating_acara, rating_konsumsi=excluded.rating_konsumsi,
         rating_tenda=excluded.rating_tenda, rating_panitia=excluded.rating_panitia,
         rating_fasilitas=excluded.rating_fasilitas, kesan=excluded.kesan,
         saran=excluded.saran, ikut_lagi=excluded.ikut_lagi, updated_at=CURRENT_TIMESTAMP`
    ).bind(anggota.id, grup.id, rating(body.rating_acara), rating(body.rating_konsumsi),
      rating(body.rating_tenda), rating(body.rating_panitia), rating(body.rating_fasilitas),
      kesan || null, saran || null, ikut).run();
    return c.json({ success: true, message: 'Feedback tersimpan. Terima kasih.' });
  } catch (err: any) {
    return c.json({ error: 'Gagal menyimpan feedback: ' + err.message }, 500);
  }
});

/**
 * GET /api/peserta/:id
 * Detail data pendaftar legacy by ID (Diposisikan di paling bawah agar tidak memotong rute spesifik)
 */
pesertaRoutes.get('/:id', async (c) => {
  const db = c.env.DB;
  if (!db) {
    return c.json({ error: 'Database D1 tidak terhubung' }, 500);
  }

  const id = c.req.param('id');
  const record = await db
    .prepare(
      `SELECT id, nama, email, no_whatsapp, instansi, screenshot_url, qr_token, status, created_at
       FROM pendaftar WHERE id = ?`
    )
    .bind(id)
    .first();

  if (!record) {
    return c.json({ error: 'Data pendaftar tidak ditemukan' }, 404);
  }

  return c.json(record);
});

