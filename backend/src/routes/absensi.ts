import { Hono } from 'hono';
import { authMiddleware, requirePermission, AdminJwtPayload } from '../middlewares/auth';
import { getPhoneVariants } from '../services/wa-link';
import {
  getKategoriUsia,
  getKategoriUsiaLabel,
  isBerbayar,
  dapatJatahMakan,
  KATEGORI_USIA,
  SESI_MAKAN,
  isSesiScanValid,
  getSesiLabel,
} from '../services/peserta-rules';

type Bindings = {
  DB: D1Database;
};

type Variables = {
  user: AdminJwtPayload;
};

export const absensiRoutes = new Hono<{ Bindings: Bindings; Variables: Variables }>();

// Seluruh endpoint absensi (statistik, lookup QR, scan presensi) hanya untuk admin terautentikasi.
absensiRoutes.use('/*', authMiddleware);

/**
 * GET /api/absensi/stats
 * Rekap statistik pendaftaran & kehadiran Family Camp untuk dashboard admin
 *
 * Statistik meliputi:
 * - Total anggota peserta
 * - Breakdown kategori usia (balita, anak, remaja, dewasa, lansia)
 * - Breakdown jenis kelamin (L/P)
 * - Breakdown status bayar (berbayar/gratis)
 * - Status grup (lunas, menunggu_verifikasi, menunggu_pembayaran)
 * - Kehadiran check-in & makan (dari scan_log)
 */
absensiRoutes.get('/stats', requirePermission('dashboard'), async (c) => {
  const db = c.env.DB;
  if (!db) {
    return c.json({
      total_anggota: 0,
      breakdown_usia: {},
      breakdown_gender: { L: 0, P: 0, tidak_diketahui: 0 },
      breakdown_bayar: { berbayar: 0, gratis: 0 },
      breakdown_grup_status: {},
      kehadiran: {},
      persentase_checkin: 0,
    });
  }

  try {
    // 1. Statistik dasar anggota
    const anggotaRes = await db
      .prepare(`SELECT a.usia, a.jenis_kelamin, a.is_gratis, a.makan_dicover, a.status_hadir, g.status as grup_status
                FROM anggota a
                JOIN pendaftaran_grup g ON a.grup_id = g.id`)
      .all<any>();
    const anggotaList = anggotaRes.results || [];

    // Hitung breakdown
    const breakdownUsia: Record<string, number> = {
      balita: 0,
      anak: 0,
      remaja: 0,
      dewasa: 0,
      lansia: 0,
      tidak_diketahui: 0,
    };
    const breakdownGender: Record<string, number> = { L: 0, P: 0, tidak_diketahui: 0 };
    const breakdownBayar = { berbayar: 0, gratis: 0 };
    const breakdownGrupStatus: Record<string, number> = {
      lunas: 0,
      menunggu_verifikasi: 0,
      menunggu_pembayaran: 0,
      ditolak: 0,
    };

    let totalHadir = 0;
    let totalDariGrupLunas = 0;

    for (const a of anggotaList) {
      // Usia
      const kat = getKategoriUsia(a.usia);
      breakdownUsia[kat] = (breakdownUsia[kat] || 0) + 1;

      // Gender (DB menyimpan 'Ikhwan'/'Akhwat'; dukung juga 'L'/'P')
      const jk = String(a.jenis_kelamin || '').toLowerCase();
      const g = jk === 'ikhwan' || jk === 'l' ? 'L' : jk === 'akhwat' || jk === 'p' ? 'P' : 'tidak_diketahui';
      breakdownGender[g] = (breakdownGender[g] || 0) + 1;

      // Bayar
      if (a.is_gratis) {
        breakdownBayar.gratis++;
      } else {
        breakdownBayar.berbayar++;
      }

      // Grup status
      const gs = a.grup_status || 'menunggu_pembayaran';
      breakdownGrupStatus[gs] = (breakdownGrupStatus[gs] || 0) + 1;

      // Kehadiran (hanya hitung grup lunas)
      if (gs === 'lunas') {
        totalDariGrupLunas++;
        if (a.status_hadir === 'hadir') {
          totalHadir++;
        }
      }
    }

    // 2. Statistik scan per sesi dari scan_log
    const kehadiran: Record<string, { hadir: number; total: number; persentase: number }> = {};

    for (const sesi of SESI_MAKAN) {
      const scanRes = await db
        .prepare(`
          SELECT COUNT(DISTINCT sl.anggota_id) as hadir
          FROM scan_log sl
          JOIN anggota a ON sl.anggota_id = a.id
          JOIN pendaftaran_grup g ON a.grup_id = g.id
          WHERE sl.sesi = ? AND g.status = 'lunas'
        `)
        .bind(sesi.id)
        .first<{ hadir: number }>();

      const hadir = scanRes?.hadir || 0;
      kehadiran[sesi.id] = {
        hadir,
        total: totalDariGrupLunas,
        persentase: totalDariGrupLunas > 0 ? Math.round((hadir / totalDariGrupLunas) * 100) : 0,
      };
    }

    const persentaseCheckin = kehadiran['checkin']?.persentase || 0;

    return c.json({
      total_anggota: anggotaList.length,
      total_grup_lunas: totalDariGrupLunas,
      breakdown_usia: breakdownUsia,
      breakdown_gender: breakdownGender,
      breakdown_bayar: breakdownBayar,
      breakdown_grup_status: breakdownGrupStatus,
      kehadiran,
      persentase_checkin: persentaseCheckin,
      sudah_hadir: totalHadir,
      belum_hadir: totalDariGrupLunas - totalHadir,
      // Backward compatibility untuk Dashboard lama
      total: anggotaList.length,
      menunggu: breakdownGrupStatus.menunggu_verifikasi || 0,
      dikonfirmasi: totalDariGrupLunas,
      ditolak: breakdownGrupStatus.ditolak || 0,
      hadir: totalHadir,
    });
  } catch (err: any) {
    console.error('Error stats absensi:', err);
    return c.json({ error: 'Gagal memuat statistik: ' + err.message }, 500);
  }
});

/**
 * GET /api/absensi/stats-grup
 * Rekap statistik Family Camp untuk dashboard admin: total grup, anggota, & revenue
 */
absensiRoutes.get('/stats-grup', requirePermission('dashboard'), async (c) => {
  const db = c.env.DB;
  if (!db) {
    return c.json({
      total_grup: 0,
      menunggu_pembayaran: 0,
      menunggu_verifikasi: 0,
      lunas: 0,
      ditolak: 0,
      total_anggota: 0,
      total_hadir: 0,
      total_revenue: 0,
    });
  }

  try {
    const grupStats = await db
      .prepare(
        `SELECT
           COUNT(*) as total_grup,
           COALESCE(SUM(CASE WHEN status = 'menunggu_pembayaran' THEN 1 ELSE 0 END), 0) as menunggu_pembayaran,
           COALESCE(SUM(CASE WHEN status = 'menunggu_verifikasi' THEN 1 ELSE 0 END), 0) as menunggu_verifikasi,
           COALESCE(SUM(CASE WHEN status = 'lunas' THEN 1 ELSE 0 END), 0) as lunas,
           COALESCE(SUM(CASE WHEN status = 'ditolak' THEN 1 ELSE 0 END), 0) as ditolak,
           COALESCE(SUM(jumlah_anggota), 0) as total_anggota,
           COALESCE(SUM(CASE WHEN status = 'lunas' THEN grand_total ELSE 0 END), 0) + COALESCE((SELECT SUM(ao.total) FROM addon_orders ao JOIN pendaftaran_grup g2 ON g2.id = ao.grup_id WHERE ao.status = 'lunas' AND g2.status != 'draft'), 0) as total_revenue
         FROM pendaftaran_grup`
      )
      .first<{
        total_grup: number;
        menunggu_pembayaran: number;
        menunggu_verifikasi: number;
        lunas: number;
        ditolak: number;
        total_anggota: number;
        total_revenue: number;
      }>();

    const totalHadirRes = await db
      .prepare(`SELECT COUNT(*) as count FROM anggota WHERE status_hadir = 'hadir'`)
      .first<{ count: number }>();

    return c.json({
      total_grup: grupStats?.total_grup || 0,
      menunggu_pembayaran: grupStats?.menunggu_pembayaran || 0,
      menunggu_verifikasi: grupStats?.menunggu_verifikasi || 0,
      lunas: grupStats?.lunas || 0,
      ditolak: grupStats?.ditolak || 0,
      total_anggota: grupStats?.total_anggota || 0,
      total_hadir: totalHadirRes?.count || 0,
      total_revenue: grupStats?.total_revenue || 0,
    });
  } catch (err: any) {
    console.error('Error stats grup:', err);
    return c.json({ error: 'Gagal memuat statistik grup: ' + err.message }, 500);
  }
});

/**
 * GET /api/absensi/dashboard
 * Ringkasan dashboard admin bertab: pembayaran & grup, peserta, kehadiran & konsumsi.
 *
 * Aturan hitung:
 * - "Terdaftar" = anggota pada grup selain 'ditolak' (dan 'draft' dianggap belum terdaftar).
 * - "Hadir" = anggota terdaftar dengan status_hadir = 'hadir'.
 * - Konsumsi hanya menghitung peserta grup 'lunas' yang berjatah makan (dapatJatahMakan).
 */
type GenderKey = 'ikhwan' | 'akhwat' | 'tidak_diketahui';

interface KategoriBreakdown {
  total: number;
  ikhwan: number;
  akhwat: number;
}

interface PesertaBreakdown {
  total: number;
  gender: Record<GenderKey, number>;
  per_kategori: Record<string, KategoriBreakdown>;
}

const KATEGORI_DASHBOARD = [...KATEGORI_USIA.map((k) => k.id), 'tidak_diketahui'];

function normalizeGender(jenisKelamin: unknown): GenderKey {
  const jk = String(jenisKelamin ?? '').trim().toLowerCase();
  if (jk === 'ikhwan' || jk === 'l') return 'ikhwan';
  if (jk === 'akhwat' || jk === 'p') return 'akhwat';
  return 'tidak_diketahui';
}

function buatBreakdownPeserta(): PesertaBreakdown {
  const per_kategori: Record<string, KategoriBreakdown> = {};
  for (const id of KATEGORI_DASHBOARD) {
    per_kategori[id] = { total: 0, ikhwan: 0, akhwat: 0 };
  }
  return {
    total: 0,
    gender: { ikhwan: 0, akhwat: 0, tidak_diketahui: 0 },
    per_kategori,
  };
}

function tambahKeBreakdown(target: PesertaBreakdown, usia: unknown, gender: GenderKey): void {
  const kategori = getKategoriUsia(usia === null || usia === undefined ? null : Number(usia));
  const row = target.per_kategori[kategori] || (target.per_kategori[kategori] = { total: 0, ikhwan: 0, akhwat: 0 });

  target.total++;
  target.gender[gender]++;
  row.total++;
  if (gender === 'ikhwan') row.ikhwan++;
  if (gender === 'akhwat') row.akhwat++;
}

function normalizeFasilitasNama(nama: string): string {
  const n = nama.toLowerCase();
  if (n.includes('lampu')) return 'Lampu Tenda';
  if (n.includes('matras')) return 'Matras';
  if (n.includes('sleeping') || n.includes('kantong tidur')) return 'Sleeping Bag';
  if (n.includes('tenda')) return 'Tenda';
  return nama.charAt(0).toUpperCase() + nama.slice(1);
}

function dashboardKosong() {
  return {
    pembayaran: {
      menunggu_pembayaran: { jumlah_grup: 0, jumlah_peserta: 0, tagihan: 0, diterima: 0 },
      menunggu_verifikasi: { jumlah_grup: 0, jumlah_peserta: 0, tagihan: 0, diterima: 0 },
      lunas: { jumlah_grup: 0, jumlah_peserta: 0, tagihan: 0, diterima: 0, kurang: 0, lebih: 0 },
      ditolak: { jumlah_grup: 0, jumlah_peserta: 0, tagihan: 0, diterima: 0 },
      total: { jumlah_grup: 0, jumlah_peserta: 0, tagihan: 0, diterima: 0 },
    },
    peserta: {
      terdaftar: buatBreakdownPeserta(),
      hadir: buatBreakdownPeserta(),
    },
    konsumsi: {
      total_berjatah: 0,
      tanpa_jatah: 0,
      sesi: Object.fromEntries(
        SESI_MAKAN.filter((s) => s.id !== 'checkin').map((s) => [
          s.id,
          { sudah: 0, belum: 0, total: 0, persentase: 0 },
        ])
      ) as Record<string, { sudah: number; belum: number; total: number; persentase: number }>,
    },
    persentase_kehadiran: { terhadap_semua_terdaftar: 0, terhadap_lunas: 0 },
    sewa: {
      total_grup: 0,
      total_qty: 0,
      total_nominal: 0,
      ringkasan_paket: {
        total_qty: 0,
        total_nominal: 0,
        per_status: [
          { status: 'lunas', total_qty: 0, total_nominal: 0 },
          { status: 'menunggu_verifikasi', total_qty: 0, total_nominal: 0 },
          { status: 'menunggu_pembayaran', total_qty: 0, total_nominal: 0 },
        ] as { status: string; total_qty: number; total_nominal: number }[],
      },
      per_paket: [] as { id: string; nama: string; harga: number; jumlah_grup: number; total_qty: number; total_nominal: number }[],
      rekap_fasilitas: [] as { nama: string; total: number }[],
      tenda_per_status: [] as { status: string; total: number }[],
    },
    generated_at: new Date().toISOString(),
  };
}

absensiRoutes.get('/dashboard', requirePermission('dashboard'), async (c) => {
  const db = c.env.DB;
  if (!db) {
    return c.json(dashboardKosong());
  }

  try {
    const hasil = dashboardKosong();

    // Query independen dijalankan paralel agar tidak menambah latensi D1 berganda.
    const [grupRes, addonOrdersSummaryRes, perubahanSummaryRes, anggotaRes, scanRes] = await Promise.all([
      db
        .prepare(
          `SELECT status,
                  COUNT(*) as jumlah_grup,
                  COALESCE(SUM(grand_total), 0) as tagihan,
                  COALESCE(SUM(CASE WHEN status = 'lunas'
                                    THEN COALESCE(nominal_dibayar, grand_total, 0)
                                    ELSE COALESCE(nominal_dibayar, 0) END), 0) as diterima
           FROM pendaftaran_grup
           GROUP BY status`
        )
        .all<{ status: string; jumlah_grup: number; tagihan: number; diterima: number }>(),
      db
        .prepare(
          `SELECT ao.status,
                  COALESCE(SUM(ao.total), 0) as tagihan,
                  COALESCE(SUM(CASE WHEN ao.status = 'lunas'
                                    THEN COALESCE(ao.nominal_dibayar, ao.total, 0)
                                    ELSE COALESCE(ao.nominal_dibayar, 0) END), 0) as diterima
           FROM addon_orders ao
           JOIN pendaftaran_grup g ON g.id = ao.grup_id
           WHERE g.status != 'draft'
           GROUP BY ao.status`
        )
        .all<{ status: string; tagihan: number; diterima: number }>(),
      db
        .prepare(
          `SELECT r.status,
                  COALESCE(SUM(r.total), 0) as tagihan,
                  COALESCE(SUM(COALESCE(r.nominal_dibayar, 0)), 0) as diterima
           FROM perubahan_requests r
           JOIN pendaftaran_grup g ON g.id = r.grup_id
           WHERE g.status != 'draft'
             AND r.status IN ('menunggu_verifikasi', 'ditolak')
           GROUP BY r.status`
        )
        .all<{ status: string; tagihan: number; diterima: number }>(),
      db
        .prepare(
          `SELECT a.id, a.usia, a.jenis_kelamin, a.makan_dicover, a.status_hadir, g.status as grup_status
           FROM anggota a
           JOIN pendaftaran_grup g ON a.grup_id = g.id`
        )
        .all<{
          id: string;
          usia: number | null;
          jenis_kelamin: string | null;
          makan_dicover: number | null;
          status_hadir: string | null;
          grup_status: string | null;
        }>(),
      db
        .prepare(
          `SELECT DISTINCT sl.sesi, sl.anggota_id
           FROM scan_log sl
           JOIN anggota a ON sl.anggota_id = a.id
           JOIN pendaftaran_grup g ON a.grup_id = g.id
           WHERE g.status = 'lunas'`
        )
        .all<{ sesi: string; anggota_id: string }>(),
    ]);

    // 1. Pembayaran & grup per status

    const statusUtama = ['menunggu_pembayaran', 'menunggu_verifikasi', 'lunas', 'ditolak'] as const;
    let totalGrup = 0;
    let totalTagihan = 0;
    let totalDiterima = 0;

    for (const row of grupRes.results || []) {
      const status = String(row.status || '');
      // 'draft' dianggap pendaftaran yang belum jadi; tidak dihitung pada rekap.
      if (status === 'draft') continue;

      const jumlah = Number(row.jumlah_grup) || 0;
      const tagihan = Number(row.tagihan) || 0;
      const diterima = Number(row.diterima) || 0;

      totalGrup += jumlah;
      totalTagihan += tagihan;
      totalDiterima += diterima;

      if ((statusUtama as readonly string[]).includes(status)) {
        const target = hasil.pembayaran[status as (typeof statusUtama)[number]] as any;
        target.jumlah_grup = jumlah;
        target.tagihan = tagihan;
        target.diterima = diterima;
      }
    }

    // Gabungkan tagihan & penerimaan dari order tambahan sewa (addon_orders) berdasarkan status order-nya,
    // tanpa menambah jumlah_grup agar grup tidak terhitung ganda.
    for (const row of addonOrdersSummaryRes.results || []) {
      const status = String(row.status || '');
      const tagihan = Number(row.tagihan) || 0;
      const diterima = Number(row.diterima) || 0;

      totalTagihan += tagihan;
      totalDiterima += diterima;

      if ((statusUtama as readonly string[]).includes(status)) {
        const target = hasil.pembayaran[status as (typeof statusUtama)[number]] as any;
        target.tagihan += tagihan;
        target.diterima += diterima;
      }
    }

    // Perubahan pendaftaran yang sudah lunas sudah masuk grand_total grup, jadi hanya
    // permintaan menunggu verifikasi/ditolak yang digabung agar tidak dobel hitung.
    for (const row of perubahanSummaryRes.results || []) {
      const status = String(row.status || '');
      const tagihan = Number(row.tagihan) || 0;
      const diterima = Number(row.diterima) || 0;
      totalTagihan += tagihan;
      totalDiterima += diterima;
      if ((statusUtama as readonly string[]).includes(status)) {
        const target = hasil.pembayaran[status as (typeof statusUtama)[number]] as any;
        target.tagihan += tagihan;
        target.diterima += diterima;
      }
    }

    hasil.pembayaran.lunas.kurang = Math.max(hasil.pembayaran.lunas.tagihan - hasil.pembayaran.lunas.diterima, 0);
    hasil.pembayaran.lunas.lebih = Math.max(hasil.pembayaran.lunas.diterima - hasil.pembayaran.lunas.tagihan, 0);
    hasil.pembayaran.total.jumlah_grup = totalGrup;
    hasil.pembayaran.total.tagihan = totalTagihan;
    hasil.pembayaran.total.diterima = totalDiterima;

    // 2. Peserta terdaftar & hadir
    const jatahMap = new Map<string, boolean>();
    const pesertaPerStatus: Record<string, number> = {};
    let totalLunas = 0;
    let hadirLunas = 0;

    for (const a of anggotaRes.results || []) {
      const grupStatus = String(a.grup_status || '');
      pesertaPerStatus[grupStatus] = (pesertaPerStatus[grupStatus] || 0) + 1;

      if (grupStatus === 'lunas') {
        totalLunas++;
        jatahMap.set(a.id, dapatJatahMakan(a.usia, Boolean(a.makan_dicover)));
        if (dapatJatahMakan(a.usia, Boolean(a.makan_dicover))) {
          hasil.konsumsi.total_berjatah++;
        } else {
          hasil.konsumsi.tanpa_jatah++;
        }
        if (a.status_hadir === 'hadir') {
          hadirLunas++;
        }
      }

      // 'ditolak' & 'draft' bukan peserta terdaftar.
      if (grupStatus === 'ditolak' || grupStatus === 'draft') continue;

      const gender = normalizeGender(a.jenis_kelamin);
      tambahKeBreakdown(hasil.peserta.terdaftar, a.usia, gender);
      if (a.status_hadir === 'hadir') {
        tambahKeBreakdown(hasil.peserta.hadir, a.usia, gender);
      }
    }

    for (const status of statusUtama) {
      (hasil.pembayaran[status] as any).jumlah_peserta = pesertaPerStatus[status] || 0;
    }
    (hasil.pembayaran.total as any).jumlah_peserta = hasil.peserta.terdaftar.total;

    // 3. Scan konsumsi per sesi makan (peserta lunas & berjatah makan)
    const scanPerSesi = new Map<string, Set<string>>();
    for (const row of scanRes.results || []) {
      const set = scanPerSesi.get(row.sesi) || new Set<string>();
      if (jatahMap.get(row.anggota_id)) set.add(row.anggota_id);
      scanPerSesi.set(row.sesi, set);
    }

    for (const sesi of Object.keys(hasil.konsumsi.sesi)) {
      const sudah = scanPerSesi.get(sesi)?.size || 0;
      const total = hasil.konsumsi.total_berjatah;
      hasil.konsumsi.sesi[sesi] = {
        sudah,
        belum: Math.max(total - sudah, 0),
        total,
        persentase: total > 0 ? Math.round((sudah / total) * 100) : 0,
      };
    }

    // 5. Sewa perlengkapan (add-on / paket sewa): per paket jumlah grup & rekap fasilitas
    const [itemsRes, pendaftaranAddonsRes, addonOrderItemsRes] = await Promise.all([
      db
        .prepare(`SELECT id, nama, harga, kategori, fasilitas FROM addon_items`)
        .all<{ id: string; nama: string; harga: number; kategori: string | null; fasilitas: string | null }>(),
      db
        .prepare(`
          SELECT pa.grup_id, pa.addon_id, pa.qty, pa.subtotal, g.status as grup_status
          FROM pendaftaran_addons pa
          JOIN pendaftaran_grup g ON g.id = pa.grup_id
          WHERE g.status != 'draft'
        `)
        .all<{ grup_id: string; addon_id: string; qty: number; subtotal: number; grup_status: string }>(),
      db
        .prepare(`
          SELECT o.grup_id, oi.addon_id, oi.qty, oi.subtotal, o.status as grup_status
          FROM addon_order_items oi
          JOIN addon_orders o ON o.id = oi.order_id
          JOIN pendaftaran_grup g ON g.id = o.grup_id
          WHERE g.status != 'draft' AND o.status != 'ditolak'
        `)
        .all<{ grup_id: string; addon_id: string; qty: number; subtotal: number; grup_status: string }>(),
    ]);

    const itemMap = new Map<string, { nama: string; harga: number; kategori: string | null; fasilitas: string | null }>();
    for (const it of itemsRes.results || []) itemMap.set(it.id, it);

    // Aggregate by (grup_id, addon_id) agar tidak terhitung dua kali antar dua sumber data
    type SewaEntry = { qty: number; nominal: number; grupStatus: string };
    const sewaByGrupAddon = new Map<string, SewaEntry>();

    function tambahSewaEntry(grupId: string, addonId: string, qty: number, nominal: number, grupStatus: string) {
      if (!grupId || !addonId) return;
      const key = `${grupId}|${addonId}`;
      const existing = sewaByGrupAddon.get(key);
      if (existing) {
        existing.qty += Number(qty) || 0;
        existing.nominal += Number(nominal) || 0;
      } else {
        sewaByGrupAddon.set(key, { qty: Number(qty) || 0, nominal: Number(nominal) || 0, grupStatus });
      }
    }

    for (const row of pendaftaranAddonsRes.results || []) tambahSewaEntry(row.grup_id, row.addon_id, row.qty, row.subtotal, row.grup_status);
    for (const row of addonOrderItemsRes.results || []) tambahSewaEntry(row.grup_id, row.addon_id, row.qty, row.subtotal, row.grup_status);

    const FASILITAS_ORDER = ['Tenda', 'Sleeping Bag', 'Matras', 'Lampu Tenda'];
    const TENDA_STATUS_ORDER = ['lunas', 'menunggu_verifikasi', 'menunggu_pembayaran'];

    const perPaketMap = new Map<string, { id: string; nama: string; harga: number; jumlah_grup: number; total_qty: number; total_nominal: number }>();
    const fasilitasTotal = new Map<string, number>();
    const tendaByStatus = new Map<string, number>();
    const paketByStatus = new Map<string, { total_qty: number; total_nominal: number }>(
      TENDA_STATUS_ORDER.map((s) => [s, { total_qty: 0, total_nominal: 0 }])
    );
    const totalGrupSewa = new Set<string>();
    let totalQtySewa = 0;
    let totalNominalSewa = 0;

    for (const [key, entry] of sewaByGrupAddon) {
      // Qty neto 0 (paket diganti/dikurangi habis) bukan penyewa aktif; jangan hitung grup/paketnya.
      if (entry.qty <= 0) continue;
      const [grupId, addonId] = key.split('|');
      const item = itemMap.get(addonId);
      if (!item) continue;

      totalGrupSewa.add(grupId);
      totalQtySewa += entry.qty;
      totalNominalSewa += entry.nominal;

      if (item.kategori === 'paket') {
        const statusBucket = paketByStatus.get(entry.grupStatus);
        if (statusBucket) {
          statusBucket.total_qty += entry.qty;
          statusBucket.total_nominal += entry.nominal;
        }

        // Sewa per Paket hanya fokus pada status Lunas
        if (entry.grupStatus === 'lunas') {
          let p = perPaketMap.get(addonId);
          if (!p) {
            p = { id: addonId, nama: item.nama, harga: Number(item.harga) || 0, jumlah_grup: 0, total_qty: 0, total_nominal: 0 };
            perPaketMap.set(addonId, p);
          }
          p.jumlah_grup += 1;
          p.total_qty += entry.qty;
          p.total_nominal += entry.nominal;
        }
      }

      // Hitung fasilitas dari item yang dipesan.
      // - Paket: pecah isi fasilitas paket, dikali qty paket yang dipesan.
      // - Satuan: fasilitas kosong, gunakan nama item sebagai satu fasilitas.
      const fasilitasSegments: { fNama: string; fQty: number }[] = [];
      if (item.kategori === 'paket' && item.fasilitas) {
        for (const seg of item.fasilitas.split('|')) {
          const m = seg.trim().match(/^(\d+)\s+(.+)$/);
          if (!m) continue;
          fasilitasSegments.push({ fNama: normalizeFasilitasNama(m[2]), fQty: Number(m[1]) || 0 });
        }
      } else if (item.kategori === 'satuan') {
        fasilitasSegments.push({ fNama: normalizeFasilitasNama(item.nama), fQty: 1 });
      }

      for (const { fNama, fQty } of fasilitasSegments) {
        const tambah = fQty * entry.qty;
        // Rincian Fasilitas Paket hanya fokus pada status Lunas
        if (entry.grupStatus === 'lunas') {
          fasilitasTotal.set(fNama, (fasilitasTotal.get(fNama) || 0) + tambah);
        }
        if (fNama === 'Tenda') {
          tendaByStatus.set(entry.grupStatus, (tendaByStatus.get(entry.grupStatus) || 0) + tambah);
        }
      }
    }

    const perPaket = Array.from(perPaketMap.values()).sort((a, b) => b.jumlah_grup - a.jumlah_grup || b.total_qty - a.total_qty);

    const rekapFasilitas = Array.from(fasilitasTotal.entries())
      .map(([nama, total]) => ({ nama, total }))
      .sort((a, b) => {
        const ia = FASILITAS_ORDER.indexOf(a.nama);
        const ib = FASILITAS_ORDER.indexOf(b.nama);
        if (ia !== -1 && ib !== -1) return ia - ib;
        if (ia !== -1) return -1;
        if (ib !== -1) return 1;
        return a.nama.localeCompare(b.nama);
      });

    const tendaPerStatus = TENDA_STATUS_ORDER
      .filter((s) => (tendaByStatus.get(s) || 0) > 0)
      .map((s) => ({ status: s, total: tendaByStatus.get(s) || 0 }));

    const paketPerStatusList = TENDA_STATUS_ORDER.map((s) => {
      const bucket = paketByStatus.get(s) || { total_qty: 0, total_nominal: 0 };
      return { status: s, total_qty: bucket.total_qty, total_nominal: bucket.total_nominal };
    });

    hasil.sewa = {
      total_grup: totalGrupSewa.size,
      total_qty: totalQtySewa,
      total_nominal: totalNominalSewa,
      ringkasan_paket: {
        total_qty: paketPerStatusList.reduce((acc, r) => acc + r.total_qty, 0),
        total_nominal: paketPerStatusList.reduce((acc, r) => acc + r.total_nominal, 0),
        per_status: paketPerStatusList,
      },
      per_paket: perPaket,
      rekap_fasilitas: rekapFasilitas,
      tenda_per_status: tendaPerStatus,
    };

    // 4. Persentase kehadiran
    hasil.persentase_kehadiran.terhadap_semua_terdaftar =
      hasil.peserta.terdaftar.total > 0
        ? Math.round((hasil.peserta.hadir.total / hasil.peserta.terdaftar.total) * 100)
        : 0;
    hasil.persentase_kehadiran.terhadap_lunas =
      totalLunas > 0 ? Math.round((hadirLunas / totalLunas) * 100) : 0;

    return c.json(hasil);
  } catch (err: any) {
    console.error('Error dashboard absensi:', err);
    return c.json(dashboardKosong());
  }
});

/**
 * GET /api/absensi/riwayat-kesehatan
 * Daftar nama seluruh peserta terdaftar beserta riwayat kesehatannya
 * (catatan_medis) untuk tab Riwayat Kesehatan pada dashboard admin.
 *
 * Mengikuti definisi peserta terdaftar pada /dashboard: grup berstatus
 * 'ditolak' & 'draft' dikecualikan. Urutan alfabetis berdasarkan nama.
 */
absensiRoutes.get('/riwayat-kesehatan', requirePermission('dashboard', 'peserta'), async (c) => {
  const db = c.env.DB;
  if (!db) {
    return c.json({ data: [], total: 0 });
  }

  try {
    const res = await db
      .prepare(
        `SELECT a.id, a.nama, a.catatan_medis, g.nomor_grup, g.pic_nama
         FROM anggota a
         JOIN pendaftaran_grup g ON a.grup_id = g.id
         WHERE g.status NOT IN ('ditolak', 'draft')
         ORDER BY a.nama COLLATE NOCASE ASC`
      )
      .all<{ id: string; nama: string; catatan_medis: string | null; nomor_grup: string | null; pic_nama: string | null }>();

    const data = res.results || [];
    return c.json({ data, total: data.length });
  } catch (err: any) {
    console.error('Error riwayat kesehatan:', err);
    return c.json({ error: 'Gagal mengambil riwayat kesehatan: ' + err.message }, 500);
  }
});


// ===== Kavling tenda =====
// Kavling lahir dari pesanan paket yang lunas: Paket A x10 -> A-01..A-10.
// Nomor stabil (tidak digeser), hanya panitia (admin) yang bisa mengubah.
// Grup tanpa paket = non-kavling (tenda sendiri, area khusus tanpa nomor).
async function pastikanTabelKavling(db: D1Database) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS kavling (
      kode TEXT PRIMARY KEY,
      paket TEXT NOT NULL,
      nomor INTEGER NOT NULL,
      grup_id TEXT,
      updated_by TEXT,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS kavling_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kode TEXT NOT NULL,
      grup_dari TEXT,
      grup_ke TEXT,
      diubah_oleh TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`),
  ]);
}

function hurufPaket(nama: string): string {
  const m = nama.trim().match(/([A-Za-z])\s*$/);
  return (m ? m[1] : nama.trim().charAt(0)).toUpperCase();
}

async function sinkronKavling(
  db: D1Database,
  data: { id: string; status: string; paket: { nama: string; qty: number }[] }[]
): Promise<Map<string, string[]>> {
  await pastikanTabelKavling(db);
  const rows = (await db.prepare(`SELECT kode, paket, nomor, grup_id FROM kavling ORDER BY paket, nomor`).all<any>()).results || [];

  // Kebutuhan kavling per grup per paket (hanya grup lunas)
  const butuh = new Map<string, number>(); // grupId|paket -> qty
  for (const g of data) {
    if (g.status !== 'lunas') continue;
    for (const p of g.paket) butuh.set(g.id + '|' + p.nama, (butuh.get(g.id + '|' + p.nama) || 0) + p.qty);
  }

  const terpakai = new Map<string, number>();
  const bebas: any[] = [];
  const stmts: any[] = [];
  for (const r of rows) {
    const key = r.grup_id ? r.grup_id + '|' + r.paket : '';
    if (r.grup_id && (terpakai.get(key) || 0) < (butuh.get(key) || 0)) {
      terpakai.set(key, (terpakai.get(key) || 0) + 1);
    } else {
      if (r.grup_id) stmts.push(db.prepare(`UPDATE kavling SET grup_id = NULL, updated_by = 'sistem', updated_at = CURRENT_TIMESTAMP WHERE kode = ?`).bind(r.kode));
      bebas.push({ ...r, grup_id: null });
    }
  }

  const hasil = new Map<string, string[]>();
  const catat = (grupId: string, kode: string) => {
    if (!hasil.has(grupId)) hasil.set(grupId, []);
    hasil.get(grupId)!.push(kode);
  };
  for (const r of rows) {
    const key = r.grup_id ? r.grup_id + '|' + r.paket : '';
    if (r.grup_id && (butuh.get(key) || 0) > 0) {
      // hanya yang masih dipertahankan di atas
    }
  }
  // kumpulkan yang dipertahankan
  const hitung = new Map<string, number>();
  for (const r of rows) {
    if (!r.grup_id) continue;
    const key = r.grup_id + '|' + r.paket;
    if ((hitung.get(key) || 0) < (butuh.get(key) || 0)) {
      hitung.set(key, (hitung.get(key) || 0) + 1);
      catat(r.grup_id, r.kode);
    }
  }

  const nomorTerbesar = new Map<string, number>();
  for (const r of rows) nomorTerbesar.set(r.paket, Math.max(nomorTerbesar.get(r.paket) || 0, r.nomor));

  for (const [key, qty] of butuh) {
    const pisah = key.indexOf('|');
    const grupId = key.slice(0, pisah);
    const paket = key.slice(pisah + 1);
    let kurang = qty - (hitung.get(key) || 0);
    while (kurang > 0) {
      const idx = bebas.findIndex((r) => r.paket === paket);
      if (idx >= 0) {
        const r = bebas.splice(idx, 1)[0];
        stmts.push(db.prepare(`UPDATE kavling SET grup_id = ?, updated_by = 'sistem', updated_at = CURRENT_TIMESTAMP WHERE kode = ?`).bind(grupId, r.kode));
        catat(grupId, r.kode);
      } else {
        const nomor = (nomorTerbesar.get(paket) || 0) + 1;
        nomorTerbesar.set(paket, nomor);
        const kode = hurufPaket(paket) + '-' + String(nomor).padStart(2, '0');
        stmts.push(db.prepare(`INSERT INTO kavling (kode, paket, nomor, grup_id, updated_by) VALUES (?, ?, ?, ?, 'sistem')`).bind(kode, paket, nomor, grupId));
        catat(grupId, kode);
      }
      kurang--;
    }
  }

  if (stmts.length > 0) await db.batch(stmts);
  for (const list of hasil.values()) list.sort();
  return hasil;
}

/**
 * PATCH /api/absensi/kavling/:kode
 * Hanya panitia: pindahkan kavling ke grup lain atau kosongkan (grup_id null).
 */
absensiRoutes.patch('/kavling/:kode', requirePermission('dashboard'), async (c) => {
  const db = c.env.DB;
  const kode = c.req.param('kode');
  const body = await c.req.json().catch(() => ({}));
  const grupBaru = body.grup_id || null;
  await pastikanTabelKavling(db);
  const lama: any = await db.prepare(`SELECT kode, grup_id FROM kavling WHERE kode = ?`).bind(kode).first();
  if (!lama) return c.json({ error: 'Kavling tidak ditemukan' }, 404);
  if (grupBaru) {
    const grup: any = await db.prepare(`SELECT id FROM pendaftaran_grup WHERE id = ?`).bind(grupBaru).first();
    if (!grup) return c.json({ error: 'Grup tidak ditemukan' }, 404);
  }
  const user = c.get('user');
  const oleh = user?.nama || user?.username || 'Panitia';
  await db.batch([
    db.prepare(`UPDATE kavling SET grup_id = ?, updated_by = ?, updated_at = CURRENT_TIMESTAMP WHERE kode = ?`).bind(grupBaru, oleh, kode),
    db.prepare(`INSERT INTO kavling_log (kode, grup_dari, grup_ke, diubah_oleh) VALUES (?, ?, ?, ?)`).bind(kode, lama.grup_id, grupBaru, oleh),
  ]);
  return c.json({ ok: true, kode, grup_id: grupBaru });
});


/**
 * GET /api/absensi/kavling/grup/:grupId
 * Kavling milik satu grup + daftar semua kavling (untuk pilihan pindah di halaman detail).
 */
absensiRoutes.get('/kavling/grup/:grupId', requirePermission('dashboard'), async (c) => {
  const db = c.env.DB;
  const grupId = c.req.param('grupId');
  await pastikanTabelKavling(db);
  const rows = (await db.prepare(
    `SELECT k.kode, k.paket, k.grup_id, g.nomor_grup, g.pic_nama
     FROM kavling k LEFT JOIN pendaftaran_grup g ON g.id = k.grup_id
     ORDER BY k.paket, k.nomor`
  ).all<any>()).results || [];
  return c.json({
    kavling: rows.filter((r: any) => r.grup_id === grupId).map((r: any) => r.kode),
    semua: rows,
  });
});

/**
 * POST /api/absensi/kavling/tukar
 * Hanya panitia: tukar pemilik dua kavling (dipakai dari halaman detail grup).
 */
absensiRoutes.post('/kavling/tukar', requirePermission('dashboard'), async (c) => {
  const db = c.env.DB;
  const body = await c.req.json().catch(() => ({}));
  const { kode_a, kode_b } = body;
  if (!kode_a || !kode_b || kode_a === kode_b) return c.json({ error: 'Pilih kavling tujuan yang berbeda' }, 400);
  await pastikanTabelKavling(db);
  const a: any = await db.prepare(`SELECT kode, paket, grup_id FROM kavling WHERE kode = ?`).bind(kode_a).first();
  const b: any = await db.prepare(`SELECT kode, paket, grup_id FROM kavling WHERE kode = ?`).bind(kode_b).first();
  if (!a || !b) return c.json({ error: 'Kavling tidak ditemukan' }, 404);
  if (a.paket !== b.paket) return c.json({ error: 'Kavling hanya bisa pindah sesama paket: ' + a.paket + ' tetap di kavling ' + a.paket }, 400);
  const user = c.get('user');
  const oleh = user?.nama || user?.username || 'Panitia';
  await db.batch([
    db.prepare(`UPDATE kavling SET grup_id = ?, updated_by = ?, updated_at = CURRENT_TIMESTAMP WHERE kode = ?`).bind(b.grup_id, oleh, kode_a),
    db.prepare(`UPDATE kavling SET grup_id = ?, updated_by = ?, updated_at = CURRENT_TIMESTAMP WHERE kode = ?`).bind(a.grup_id, oleh, kode_b),
    db.prepare(`INSERT INTO kavling_log (kode, grup_dari, grup_ke, diubah_oleh) VALUES (?, ?, ?, ?)`).bind(kode_a, a.grup_id, b.grup_id, oleh),
    db.prepare(`INSERT INTO kavling_log (kode, grup_dari, grup_ke, diubah_oleh) VALUES (?, ?, ?, ?)`).bind(kode_b, b.grup_id, a.grup_id, oleh),
  ]);
  return c.json({ ok: true });
});

/**
 * GET /api/absensi/sewa-detail
 * Detail sewa per grup untuk halaman Detail Sewa pada dashboard admin:
 * semua grup terdaftar (draft & ditolak dikecualikan) beserta paket
 * (kategori paket, mis. Paket A/B/C) dan item satuan yang disewa.
 * Qty neto dihitung dari pendaftaran_addons + addon_order_items,
 * sama seperti agregat sewa pada /dashboard; qty neto <= 0 tidak tampil.
 */
absensiRoutes.get('/sewa-detail', requirePermission('dashboard'), async (c) => {
  const db = c.env.DB;
  if (!db) {
    return c.json({ data: [], total: 0 });
  }

  try {
    const [grupRes, itemsRes, pendaftaranAddonsRes, addonOrderItemsRes] = await Promise.all([
      db
        .prepare(
          `SELECT g.id, g.nomor_grup, g.pic_nama, g.tipe, g.status,
                  (SELECT COUNT(*) FROM anggota a WHERE a.grup_id = g.id) AS jumlah_anggota
           FROM pendaftaran_grup g
           WHERE g.status NOT IN ('ditolak', 'draft')
           ORDER BY g.nomor_grup ASC`
        )
        .all<{ id: string; nomor_grup: string | null; pic_nama: string | null; tipe: string | null; status: string; jumlah_anggota: number }>(),
      db
        .prepare(`SELECT id, nama, kategori, fasilitas FROM addon_items`)
        .all<{ id: string; nama: string; kategori: string | null; fasilitas: string | null }>(),
      db
        .prepare(`
          SELECT pa.grup_id, pa.addon_id, pa.qty
          FROM pendaftaran_addons pa
          JOIN pendaftaran_grup g ON g.id = pa.grup_id
          WHERE g.status NOT IN ('ditolak', 'draft')
        `)
        .all<{ grup_id: string; addon_id: string; qty: number }>(),
      db
        .prepare(`
          SELECT o.grup_id, oi.addon_id, oi.qty
          FROM addon_order_items oi
          JOIN addon_orders o ON o.id = oi.order_id
          JOIN pendaftaran_grup g ON g.id = o.grup_id
          WHERE g.status NOT IN ('ditolak', 'draft') AND o.status != 'ditolak'
        `)
        .all<{ grup_id: string; addon_id: string; qty: number }>(),
    ]);

    const itemMap = new Map<string, { nama: string; kategori: string | null; fasilitas: string | null }>();
    for (const it of itemsRes.results || []) itemMap.set(it.id, it);

    const qtyByGrupAddon = new Map<string, number>();
    const tambah = (grupId: string, addonId: string, qty: number) => {
      if (!grupId || !addonId) return;
      const key = grupId + "|" + addonId;
      qtyByGrupAddon.set(key, (qtyByGrupAddon.get(key) || 0) + (Number(qty) || 0));
    };
    for (const row of pendaftaranAddonsRes.results || []) tambah(row.grup_id, row.addon_id, row.qty);
    for (const row of addonOrderItemsRes.results || []) tambah(row.grup_id, row.addon_id, row.qty);

    const data = (grupRes.results || []).map((g) => {
      const paket: { nama: string; qty: number; fasilitas: string | null }[] = [];
      const satuan: { nama: string; qty: number }[] = [];
      for (const [key, qty] of qtyByGrupAddon) {
        if (qty <= 0) continue;
        const pisah = key.indexOf("|");
        if (key.slice(0, pisah) !== g.id) continue;
        const item = itemMap.get(key.slice(pisah + 1));
        if (!item) continue;
        if (item.kategori === 'paket') paket.push({ nama: item.nama, qty, fasilitas: item.fasilitas });
        else satuan.push({ nama: item.nama, qty });
      }
      paket.sort((x, y) => x.nama.localeCompare(y.nama));
      satuan.sort((x, y) => x.nama.localeCompare(y.nama));
      return {
        id: g.id,
        nomor_grup: g.nomor_grup,
        pic_nama: g.pic_nama,
        tipe: g.tipe,
        status: g.status,
        jumlah_anggota: Number(g.jumlah_anggota) || 0,
        paket,
        satuan,
      };
    });

    const kavlingByGrup = await sinkronKavling(db, data);
    const dataKavling = data.map((g) => ({
      ...g,
      kavling: kavlingByGrup.get(g.id) || [],
      non_kavling: g.paket.length === 0,
    }));
    return c.json({ data: dataKavling, total: dataKavling.length });
  } catch (err: any) {
    console.error('Error detail sewa:', err);
    return c.json({ error: 'Gagal mengambil detail sewa: ' + err.message }, 500);
  }
});

async function fetchGrupScanPayload(
  db: D1Database,
  grupId: string,
  scannedAnggotaId: string | null = null
) {
  const grup = await db
    .prepare(
      `SELECT id, nomor_grup, tipe, pic_nama, pic_whatsapp, status, jumlah_anggota
       FROM pendaftaran_grup
       WHERE id = ?`
    )
    .bind(grupId)
    .first<any>();

  if (!grup) return null;

  const [anggotaRes, scanLogRes] = await Promise.all([
    db
      .prepare(
        `SELECT id, nomor_peserta, nama, peran, jenis_kelamin, usia,
                catatan_medis, is_gratis, makan_dicover, status_hadir, attended_at, qr_token
         FROM anggota
         WHERE grup_id = ?
         ORDER BY nomor_peserta ASC, created_at ASC`
      )
      .bind(grup.id)
      .all<any>(),
    db
      .prepare(`SELECT anggota_id, sesi, scanned_at, scanned_by FROM scan_log WHERE grup_id = ? ORDER BY scanned_at ASC`)
      .bind(grup.id)
      .all<any>(),
  ]);

  const scanByAnggota = new Map<string, Map<string, { scanned_at: string; scanned_by?: string }>>();
  for (const row of scanLogRes.results || []) {
    let map = scanByAnggota.get(row.anggota_id);
    if (!map) {
      map = new Map();
      scanByAnggota.set(row.anggota_id, map);
    }
    map.set(row.sesi, { scanned_at: row.scanned_at, scanned_by: row.scanned_by });
  }

  const anggotaList = (anggotaRes.results || []).map((m: any) => {
    const memberLogs = scanByAnggota.get(m.id);
    const scanHistory: Record<string, { scanned: boolean; scanned_at?: string; scanned_by?: string }> = {};
    for (const s of SESI_MAKAN) {
      const log = memberLogs?.get(s.id);
      scanHistory[s.id] = log
        ? { scanned: true, scanned_at: log.scanned_at, scanned_by: log.scanned_by }
        : { scanned: false };
    }

    return {
      id: m.id,
      nomor_peserta: m.nomor_peserta,
      nama: m.nama,
      peran: m.peran,
      jenis_kelamin: m.jenis_kelamin,
      usia: m.usia,
      kategori_usia: getKategoriUsia(m.usia),
      kategori_usia_label: getKategoriUsiaLabel(m.usia),
      catatan_medis: m.catatan_medis,
      is_gratis: Boolean(m.is_gratis),
      makan_dicover: Boolean(m.makan_dicover),
      dapat_jatah_makan: isBerbayar(m.usia, m.makan_dicover),
      status_hadir: m.status_hadir || 'belum',
      attended_at: m.attended_at,
      qr_token: m.qr_token,
      scan_history: scanHistory,
    };
  });

  // Kavling tenda grup ini
  let kavling: string[] = [];
  let nonKavling = false;
  try {
    await pastikanTabelKavling(db);
    const kavRes = await db.prepare(`SELECT kode FROM kavling WHERE grup_id = ? ORDER BY kode`).bind(grup.id).all<any>();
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
    ).bind(grup.id, grup.id).first();
    nonKavling = !(paketRes?.total > 0);
  } catch {}

  const namaGrup = `${grup.tipe === 'keluarga' ? 'Keluarga' : 'Grup'} ${grup.pic_nama}`;
  return {
    grup: {
      id: grup.id,
      nomor_grup: grup.nomor_grup,
      tipe: grup.tipe,
      nama_grup: namaGrup,
      pic_nama: grup.pic_nama,
      pic_whatsapp: grup.pic_whatsapp,
      status: grup.status,
      jumlah_anggota: anggotaList.length,
    },
    scanned_anggota_id: scannedAnggotaId,
    kavling,
    non_kavling: nonKavling,
    anggota: anggotaList,
    sesi_tersedia: SESI_MAKAN.map((s) => ({ id: s.id, label: s.label })),
  };
}

/**
 * POST /api/absensi/lookup
 * Mencari data grup & seluruh anggotanya berdasarkan:
 * - token QR anggota (`token` / `query`)
 * - kode akses grup (`payment_token`)
 * - nomor WA penanggung jawab grup (`pic_whatsapp`)
 * - atau `grup_id` (+ opsional `anggota_id`) untuk muat ulang halaman
 */
absensiRoutes.post('/lookup', requirePermission('scanner'), async (c) => {
  const db = c.env.DB;
  if (!db) {
    return c.json({ error: 'Database D1 tidak terhubung' }, 500);
  }

  const body = await c.req.json().catch(() => ({}));
  const grupIdParam = typeof body.grup_id === 'string' ? body.grup_id.trim() : '';
  const anggotaIdParam = typeof body.anggota_id === 'string' ? body.anggota_id.trim() : '';
  const rawInput = String(body.query ?? body.token ?? '').trim();

  if (!grupIdParam && !rawInput) {
    return c.json({ error: 'QR Code, kode akses, atau nomor WA PIC wajib diisi' }, 400);
  }

  try {
    let targetGrupId: string | null = grupIdParam || null;
    let scannedAnggotaId: string | null = anggotaIdParam || null;

    if (!targetGrupId && rawInput) {
      // 1. Cek berdasarkan QR token anggota
      const byQr = await db
        .prepare(`SELECT id, grup_id FROM anggota WHERE qr_token = ? LIMIT 1`)
        .bind(rawInput)
        .first<{ id: string; grup_id: string }>();

      if (byQr) {
        targetGrupId = byQr.grup_id;
        scannedAnggotaId = byQr.id;
      }

      // 2. Cek berdasarkan Kode Akses grup (payment_token)
      if (!targetGrupId) {
        const byKode = await db
          .prepare(`SELECT id FROM pendaftaran_grup WHERE LOWER(payment_token) = LOWER(?) AND status != 'draft' LIMIT 1`)
          .bind(rawInput)
          .first<{ id: string }>();
        if (byKode) {
          targetGrupId = byKode.id;
        }
      }

      // 3. Cek berdasarkan Nomor WhatsApp PIC grup
      if (!targetGrupId) {
        const digits = rawInput.replace(/\D/g, '');
        if (!rawInput.toLowerCase().startsWith('qr_') && digits.length >= 9) {
          const [phone62, phone08] = getPhoneVariants(rawInput);
          const byWa = await db
            .prepare(
              `SELECT id FROM pendaftaran_grup
               WHERE (
                 replace(replace(replace(pic_whatsapp, ' ', ''), '-', ''), '+', '') IN (?, ?)
                 OR pic_whatsapp IN (?, ?)
               )
               AND status != 'draft'
               ORDER BY CASE
                 WHEN status = 'lunas' THEN 0
                 WHEN status != 'ditolak' THEN 1
                 ELSE 2
               END, created_at DESC
               LIMIT 1`
            )
            .bind(phone62, phone08, phone62, phone08)
            .first<{ id: string }>();
          if (byWa) {
            targetGrupId = byWa.id;
          }
        }
      }
    }

    if (!targetGrupId) {
      return c.json(
        { error: 'Data tidak ditemukan. Periksa kembali QR Code, kode akses, atau nomor WA PIC grup.' },
        404
      );
    }

    const payload = await fetchGrupScanPayload(db, targetGrupId, scannedAnggotaId);
    if (!payload) {
      return c.json({ error: 'Data grup peserta tidak ditemukan.' }, 404);
    }

    return c.json({ success: true, data: payload });
  } catch (err: any) {
    return c.json({ error: 'Gagal mencari data grup: ' + err.message }, 500);
  }
});

/**
 * POST /api/absensi/scan-batch
 * Mencatat check-in atau konsumsi makan untuk satu, sebagian, atau seluruh anggota dalam 1 grup sekaligus.
 */
absensiRoutes.post('/scan-batch', requirePermission('scanner'), async (c) => {
  const db = c.env.DB;
  if (!db) {
    return c.json({ error: 'Database D1 tidak terhubung' }, 500);
  }

  const body = await c.req.json().catch(() => ({}));
  const grupId = typeof body.grup_id === 'string' ? body.grup_id.trim() : '';
  const sesi = typeof body.sesi === 'string' ? body.sesi.trim() : '';
  const rawIds: unknown[] = Array.isArray(body.anggota_ids) ? body.anggota_ids : [];
  const anggotaIds = Array.from(
    new Set(rawIds.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map((x) => x.trim()))
  );
  const scannedAnggotaId = typeof body.scanned_anggota_id === 'string' ? body.scanned_anggota_id.trim() : null;

  const user = c.get('user');
  const scannedBy = user?.nama || user?.username || 'Panitia';

  if (!grupId) {
    return c.json({ error: 'ID grup wajib dikirim.' }, 400);
  }
  if (!isSesiScanValid(sesi)) {
    return c.json(
      { error: `Sesi "${sesi}" tidak valid. Pilih: ${SESI_MAKAN.map((s) => s.id).join(', ')}` },
      400
    );
  }
  if (anggotaIds.length === 0) {
    return c.json({ error: 'Pilih minimal 1 peserta untuk dicatat.' }, 400);
  }

  try {
    const grup = await db
      .prepare(`SELECT id, status, pic_nama FROM pendaftaran_grup WHERE id = ?`)
      .bind(grupId)
      .first<{ id: string; status: string; pic_nama: string }>();

    if (!grup) {
      return c.json({ error: 'Grup peserta tidak ditemukan.' }, 404);
    }
    if (grup.status !== 'lunas') {
      return c.json(
        { error: `Status pendaftaran grup belum lunas (${grup.status}). Tidak dapat mencatat presensi.` },
        400
      );
    }

    const placeholders = anggotaIds.map(() => '?').join(',');
    const [membersRes, existingRes] = await Promise.all([
      db
        .prepare(
          `SELECT id, nama, usia, is_gratis, makan_dicover, status_hadir
           FROM anggota
           WHERE grup_id = ? AND id IN (${placeholders})`
        )
        .bind(grupId, ...anggotaIds)
        .all<any>(),
      db
        .prepare(
          `SELECT anggota_id FROM scan_log
           WHERE sesi = ? AND anggota_id IN (${placeholders})`
        )
        .bind(sesi, ...anggotaIds)
        .all<{ anggota_id: string }>(),
    ]);

    const existingSet = new Set((existingRes.results || []).map((r) => r.anggota_id));
    const statements: D1PreparedStatement[] = [];
    const recorded: string[] = [];
    const skipped: { id: string; nama: string; reason: 'sudah_scan' | 'tanpa_jatah' }[] = [];

    for (const m of membersRes.results || []) {
      if (sesi !== 'checkin' && m.is_gratis && !m.makan_dicover) {
        skipped.push({ id: m.id, nama: m.nama, reason: 'tanpa_jatah' });
        continue;
      }
      if (existingSet.has(m.id)) {
        skipped.push({ id: m.id, nama: m.nama, reason: 'sudah_scan' });
        continue;
      }

      const scanLogId = 'scan_' + crypto.randomUUID().slice(0, 12);
      statements.push(
        db
          .prepare(
            `INSERT INTO scan_log (id, anggota_id, grup_id, sesi, scanned_at, scanned_by)
             VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP, ?)`
          )
          .bind(scanLogId, m.id, grupId, sesi, scannedBy)
      );

      if (sesi === 'checkin' && m.status_hadir !== 'hadir') {
        statements.push(
          db
            .prepare(`UPDATE anggota SET status_hadir = 'hadir', attended_at = CURRENT_TIMESTAMP WHERE id = ?`)
            .bind(m.id)
        );
      }
      recorded.push(m.nama);
    }

    if (statements.length === 0) {
      return c.json(
        {
          error: 'Peserta yang dipilih sudah tercatat atau tidak berhak pada sesi ini.',
          skipped,
        },
        409
      );
    }

    await db.batch(statements);

    const payload = await fetchGrupScanPayload(db, grupId, scannedAnggotaId);
    const sesiLabel = getSesiLabel(sesi);

    return c.json({
      success: true,
      message: `${sesiLabel} berhasil dicatat untuk ${recorded.length} peserta (${recorded.join(', ')}).`,
      recorded_count: recorded.length,
      skipped,
      data: payload,
    });
  } catch (err: any) {
    console.error('Error scan batch:', err);
    return c.json({ error: 'Gagal menyimpan presensi batch: ' + err.message }, 500);
  }
});

/**
 * POST /api/absensi/scan-undo
 * Membatalkan catatan check-in atau sesi makan untuk 1 anggota (koreksi salah centang).
 */
absensiRoutes.post('/scan-undo', requirePermission('scanner'), async (c) => {
  const db = c.env.DB;
  if (!db) {
    return c.json({ error: 'Database D1 tidak terhubung' }, 500);
  }

  const body = await c.req.json().catch(() => ({}));
  const anggotaId = typeof body.anggota_id === 'string' ? body.anggota_id.trim() : '';
  const sesi = typeof body.sesi === 'string' ? body.sesi.trim() : '';
  const scannedAnggotaId = typeof body.scanned_anggota_id === 'string' ? body.scanned_anggota_id.trim() : null;

  if (!anggotaId) {
    return c.json({ error: 'ID peserta wajib dikirim.' }, 400);
  }
  if (!isSesiScanValid(sesi)) {
    return c.json({ error: `Sesi "${sesi}" tidak valid.` }, 400);
  }

  try {
    const member = await db
      .prepare(`SELECT id, grup_id, nama FROM anggota WHERE id = ?`)
      .bind(anggotaId)
      .first<{ id: string; grup_id: string; nama: string }>();

    if (!member) {
      return c.json({ error: 'Data peserta tidak ditemukan.' }, 404);
    }

    const statements: D1PreparedStatement[] = [
      db.prepare(`DELETE FROM scan_log WHERE anggota_id = ? AND sesi = ?`).bind(member.id, sesi),
    ];

    if (sesi === 'checkin') {
      statements.push(
        db.prepare(`UPDATE anggota SET status_hadir = 'belum', attended_at = NULL WHERE id = ?`).bind(member.id)
      );
    }

    await db.batch(statements);

    const payload = await fetchGrupScanPayload(db, member.grup_id, scannedAnggotaId);
    return c.json({
      success: true,
      message: `${getSesiLabel(sesi)} untuk ${member.nama} berhasil dibatalkan.`,
      data: payload,
    });
  } catch (err: any) {
    console.error('Error undo scan:', err);
    return c.json({ error: 'Gagal membatalkan catatan: ' + err.message }, 500);
  }
});

/**
 * POST /api/absensi/scan
 * Validasi QR code kehadiran saat di-scan oleh kamera HP panitia
 *
 * Body:
 *   - token: QR token peserta
 *   - sesi: 'checkin' | 'makan_sabtu_siang' | 'makan_sabtu_malam' | 'makan_ahad_pagi' (default: checkin)
 *
 * Flow:
 *   1. Validasi sesi dan token
 *   2. Cek apakah peserta sudah scan sesi ini sebelumnya
 *   3. Jika belum, catat ke scan_log
 *   4. Jika sesi = checkin dan belum pernah hadir, update status_hadir & attended_at
 */
absensiRoutes.post('/scan', requirePermission('scanner'), async (c) => {
  const db = c.env.DB;
  if (!db) {
    return c.json({ error: 'Database D1 tidak terhubung' }, 500);
  }

  const body = await c.req.json().catch(() => ({}));
  const token = (body.token as string)?.trim();
  const sesi = (body.sesi as string)?.trim() || 'checkin';
  const user = c.get('user');
  const scannedBy = user?.nama || user?.username || 'Panitia';

  if (!token) {
    return c.json({ error: 'Kode token QR wajib dikirim' }, 400);
  }

  if (!isSesiScanValid(sesi)) {
    return c.json({
      error: `Sesi "${sesi}" tidak valid. Pilih: ${SESI_MAKAN.map((s) => s.id).join(', ')}`,
    }, 400);
  }

  const sesiLabel = getSesiLabel(sesi);

  try {
    // 1. Cek tabel Anggota Family Camp
    const member = await db
      .prepare(
        `SELECT a.id, a.nama, a.nomor_peserta, a.peran, a.usia, a.jenis_kelamin, a.is_gratis, a.makan_dicover,
                a.catatan_medis, a.status_hadir, a.attended_at,
                g.id as grup_id, g.nomor_grup, g.tipe as grup_tipe, g.pic_nama, g.pic_whatsapp, g.status as grup_status
         FROM anggota a
         JOIN pendaftaran_grup g ON a.grup_id = g.id
         WHERE a.qr_token = ?`
      )
      .bind(token)
      .first<any>();

    if (member) {
      // Validasi status grup
      if (member.grup_status !== 'lunas') {
        return c.json(
          {
            error: `Status pendaftaran grup belum lunas (${member.grup_status}).`,
            nama: member.nama,
            nomor_peserta: member.nomor_peserta,
            status: member.grup_status,
          },
          400
        );
      }

      // Validasi jatah makan: peserta gratis tanpa cover tidak dapat jatah makan
      if (sesi !== 'checkin' && member.is_gratis && !member.makan_dicover) {
        return c.json(
          {
            error: `Peserta ${member.nama} (usia ${member.usia} th) tidak mendapat jatah makan. Status: Gratis tanpa fasilitas.`,
            nama: member.nama,
            nomor_peserta: member.nomor_peserta,
            is_gratis: true,
            makan_dicover: false,
          },
          400
        );
      }

      // Cek apakah sudah scan sesi ini sebelumnya
      const existingScan = await db
        .prepare(`SELECT id, scanned_at FROM scan_log WHERE anggota_id = ? AND sesi = ?`)
        .bind(member.id, sesi)
        .first<{ id: string; scanned_at: string }>();

      if (existingScan) {
        return c.json(
          {
            error: `Peserta ${member.nama} sudah tercatat untuk ${sesiLabel} pada ${existingScan.scanned_at}`,
            nama: member.nama,
            nomor_peserta: member.nomor_peserta,
            peran: member.peran,
            grup: `${member.grup_tipe === 'keluarga' ? 'Keluarga' : 'Grup'} ${member.pic_nama}`,
            sesi,
            sesi_label: sesiLabel,
            scanned_at: existingScan.scanned_at,
            status: 'sudah_scan',
          },
          409
        );
      }

      const now = new Date().toISOString();

      // Insert scan log
      const scanLogId = 'scan_' + crypto.randomUUID().slice(0, 12);
      await db
        .prepare(
          `INSERT INTO scan_log (id, anggota_id, grup_id, sesi, scanned_at, scanned_by)
           VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP, ?)`
        )
        .bind(scanLogId, member.id, member.grup_id, sesi, scannedBy)
        .run();

      // Jika check-in dan belum pernah hadir, update status_hadir
      if (sesi === 'checkin' && member.status_hadir !== 'hadir') {
        await db
          .prepare(
            `UPDATE anggota
             SET status_hadir = 'hadir',
                 attended_at = CURRENT_TIMESTAMP
             WHERE id = ?`
          )
          .bind(member.id)
          .run();
      }

      const kategoriUsiaLabel = getKategoriUsiaLabel(member.usia);

      return c.json({
        success: true,
        message: sesi === 'checkin'
          ? `✅ Check-in Berhasil: Selamat Datang, ${member.nama}!`
          : `✅ ${sesiLabel} tercatat untuk ${member.nama}`,
        nama: member.nama,
        nomor_peserta: member.nomor_peserta,
        peran: member.peran,
        usia: member.usia,
        kategori_usia: kategoriUsiaLabel,
        jenis_kelamin: member.jenis_kelamin,
        catatan_medis: member.catatan_medis,
        is_gratis: Boolean(member.is_gratis),
        grup: `${member.grup_tipe === 'keluarga' ? 'Keluarga' : 'Grup'} ${member.pic_nama} (${member.nomor_grup})`,
        pic_nama: member.pic_nama,
        pic_whatsapp: member.pic_whatsapp,
        sesi,
        sesi_label: sesiLabel,
        scanned_at: now,
        status: 'berhasil',
      });
    }

    // 2. QR tidak terdaftar pada tabel anggota Family Camp
    return c.json({ error: 'QR Code tidak terdaftar / tidak valid!' }, 404);
  } catch (err: any) {
    console.error('Error scan kehadiran:', err);
    return c.json({ error: 'Gagal memproses validasi kehadiran: ' + err.message }, 500);
  }
});
