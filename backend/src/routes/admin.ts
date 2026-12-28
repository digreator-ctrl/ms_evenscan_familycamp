import { Hono } from 'hono';
import { nanoid } from 'nanoid';
import { authMiddleware, createAdminToken, getJwtSecret, requireRole, requirePermission, AdminJwtPayload } from '../middlewares/auth';
import { getRbacRoles, saveRbacRoles, resolveUserPermissions } from '../services/rbac';
import { WALinkService, renderWaTemplate, ensureWaLtr } from '../services/wa-link';
import { verifyPassword, hashPassword } from '../services/auth-helper';
import { StorageService } from '../services/storage';
import { getKategoriUsia, getKategoriUsiaLabel, isBerbayar, KATEGORI_USIA, ambilNomorUrutGrup, formatNomorPeserta } from '../services/peserta-rules';
import {
  LABEL_JENIS_PERUBAHAN,
  getKatalogSewa,
  getSewaLunasGrup,
  getSewaDetailGrup,
  enrichAnggotaProvenance,
  parseJsonSafe,
  validasiStokSewa,
  type JenisPerubahan,
} from '../services/perubahan';

type Bindings = {
  DB: D1Database;
  STORAGE: R2Bucket;
  JWT_SECRET: string;
  PESERTA_BASE_URL?: string;
};

type Variables = {
  user: AdminJwtPayload;
  jwtPayload: AdminJwtPayload;
};

export const adminRoutes = new Hono<{ Bindings: Bindings; Variables: Variables }>();

/**
 * POST /api/admin/login
 * Login panitia/admin menggunakan username & password
 */
adminRoutes.post('/login', async (c) => {
  const db = c.env.DB;

  const body = await c.req.json().catch(() => ({}));
  const username = (body.username as string)?.trim();
  const password = body.password as string;

  if (!username || !password) {
    return c.json({ error: 'Username dan password wajib diisi' }, 400);
  }

  let secret: string;
  try {
    secret = getJwtSecret(c);
  } catch (configErr: any) {
    console.error('[Auth] Konfigurasi JWT tidak valid:', configErr.message);
    return c.json({ error: 'Konfigurasi server tidak valid: JWT_SECRET belum diatur' }, 500);
  }

  if (!db) {
    return c.json({ error: 'Database tidak terhubung' }, 500);
  }

  try {
    const user = await db
      .prepare(`SELECT id, username, password_hash, nama, role FROM admin_users WHERE username = ?`)
      .bind(username)
      .first<{
        id: string;
        username: string;
        password_hash: string;
        nama: string;
        role: string;
      }>();

    if (!user) {
      return c.json({ error: 'Username atau password salah' }, 401);
    }

    const isValid = await verifyPassword(password, user.password_hash);
    if (!isValid) {
      return c.json({ error: 'Username atau password salah' }, 401);
    }

    const token = await createAdminToken(
      {
        id: user.id,
        username: user.username,
        nama: user.nama,
        role: user.role,
      },
      secret
    );

    const permissions = await resolveUserPermissions(db, user.role);

    return c.json({
      token,
      user: {
        id: user.id,
        username: user.username,
        nama: user.nama,
        role: user.role,
        permissions,
      },
    });
  } catch (err: any) {
    console.error('Error saat login admin:', err);
    return c.json({ error: 'Terjadi kesalahan sistem saat login: ' + err.message }, 500);
  }
});

/**
 * Route di bawah ini membutuhkan otentikasi admin
 */
adminRoutes.use('/*', authMiddleware);

/**
 * GET /api/admin/me
 * Mendapatkan profil admin yang sedang login
 */
adminRoutes.get('/me', async (c) => {
  const user = c.get('user');
  if (!user) {
    return c.json({ error: 'Tidak terotentikasi' }, 401);
  }
  const permissions = await resolveUserPermissions(c.env?.DB, user.role);
  return c.json({
    user: {
      id: user.id,
      username: user.username,
      nama: user.nama,
      role: user.role,
      permissions,
    },
  });
});

/**
 * GET /api/admin/rbac/roles
 * Mengambil daftar role & permissions RBAC dari database
 */
adminRoutes.get('/rbac/roles', async (c) => {
  const roles = await getRbacRoles(c.env?.DB);
  return c.json({ roles });
});

/**
 * PUT /api/admin/rbac/roles
 * Menyimpan daftar role & permissions RBAC ke database (Khusus Superadmin)
 */
adminRoutes.put('/rbac/roles', requireRole('superadmin'), async (c) => {
  const db = c.env.DB;
  if (!db) {
    return c.json({ error: 'Database tidak terhubung' }, 500);
  }
  const body = await c.req.json().catch(() => ({}));
  if (!Array.isArray(body.roles) || body.roles.length === 0) {
    return c.json({ error: 'Daftar roles tidak valid' }, 400);
  }
  await saveRbacRoles(db, body.roles);
  return c.json({ message: 'Konfigurasi RBAC berhasil disimpan', roles: body.roles });
});

/**
 * GET /api/admin/users
 * Mendapatkan daftar admin/pengguna (Khusus Superadmin)
 */
adminRoutes.get('/users', async (c) => {
  const currentUser = c.get('user');
  if (!currentUser || currentUser.role !== 'superadmin') {
    return c.json({ error: 'Akses terbatas hanya untuk Superadmin' }, 403);
  }

  const db = c.env.DB;
  if (!db) {
    return c.json({ error: 'Database tidak terhubung' }, 500);
  }

  try {
    const result = await db
      .prepare(`SELECT id, username, nama, role, created_at FROM admin_users ORDER BY created_at DESC`)
      .all();
    return c.json({ users: result.results || [] });
  } catch (err: any) {
    return c.json({ error: 'Gagal mengambil daftar pengguna: ' + err.message }, 500);
  }
});

/**
 * POST /api/admin/users
 * Menambahkan admin/pengguna baru (Khusus Superadmin)
 */
adminRoutes.post('/users', async (c) => {
  const currentUser = c.get('user');
  if (!currentUser || currentUser.role !== 'superadmin') {
    return c.json({ error: 'Akses terbatas hanya untuk Superadmin' }, 403);
  }

  const db = c.env.DB;
  if (!db) {
    return c.json({ error: 'Database tidak terhubung' }, 500);
  }

  const body = await c.req.json().catch(() => ({}));
  const username = (body.username as string)?.trim().toLowerCase();
  const password = body.password as string;
  const nama = (body.nama as string)?.trim();
  const role = (body.role as string)?.trim().toLowerCase() || 'panitia';

  if (!username || !password || !nama) {
    return c.json({ error: 'Nama, username, dan password wajib diisi' }, 400);
  }

  if (password.length < 6) {
    return c.json({ error: 'Password minimal 6 karakter' }, 400);
  }

  if (!role || role.length < 2) {
    return c.json({ error: 'Role wajib diisi (minimal 2 karakter)' }, 400);
  }

  try {
    const existing = await db
      .prepare(`SELECT id FROM admin_users WHERE username = ?`)
      .bind(username)
      .first();

    if (existing) {
      return c.json({ error: 'Username sudah digunakan' }, 400);
    }

    const id = 'usr_' + nanoid(10);
    const passwordHash = await hashPassword(password);

    await db
      .prepare(
        `INSERT INTO admin_users (id, username, password_hash, nama, role)
         VALUES (?, ?, ?, ?, ?)`
      )
      .bind(id, username, passwordHash, nama, role)
      .run();

    return c.json(
      {
        success: true,
        message: 'Pengguna berhasil ditambahkan',
        user: { id, username, nama, role },
      },
      201
    );
  } catch (err: any) {
    return c.json({ error: 'Gagal menambahkan pengguna: ' + err.message }, 500);
  }
});

/**
 * PATCH /api/admin/users/:id
 * Memperbarui data admin/pengguna (Khusus Superadmin)
 */
adminRoutes.patch('/users/:id', async (c) => {
  const currentUser = c.get('user');
  if (!currentUser || currentUser.role !== 'superadmin') {
    return c.json({ error: 'Akses terbatas hanya untuk Superadmin' }, 403);
  }

  const db = c.env.DB;
  if (!db) {
    return c.json({ error: 'Database tidak terhubung' }, 500);
  }

  const id = c.req.param('id');
  const body = await c.req.json().catch(() => ({}));

  try {
    const target = await db
      .prepare(`SELECT id, username, nama, role FROM admin_users WHERE id = ?`)
      .bind(id)
      .first<{ id: string; username: string; nama: string; role: string }>();

    if (!target) {
      return c.json({ error: 'Pengguna tidak ditemukan' }, 404);
    }

    const nama = typeof body.nama === 'string' ? body.nama.trim() : target.nama;
    const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : target.username;
    const requestedRole = typeof body.role === 'string' ? body.role.trim().toLowerCase() : target.role;
    const password = typeof body.password === 'string' ? body.password : '';

    if (!nama || !username) {
      return c.json({ error: 'Nama dan username wajib diisi' }, 400);
    }
    if (!requestedRole || requestedRole.length < 2) {
      return c.json({ error: 'Role wajib diisi (minimal 2 karakter)' }, 400);
    }
    if (password && password.length < 6) {
      return c.json({ error: 'Password baru minimal 6 karakter' }, 400);
    }

    const isProtectedSuperadmin = id === 'admin_master' || id === currentUser.id;
    const finalRole = isProtectedSuperadmin ? target.role : requestedRole;

    if (username !== target.username) {
      const duplicate = await db
        .prepare(`SELECT id FROM admin_users WHERE username = ? AND id != ?`)
        .bind(username, id)
        .first();
      if (duplicate) {
        return c.json({ error: 'Username sudah digunakan pengguna lain' }, 400);
      }
    }

    if (password) {
      const passwordHash = await hashPassword(password);
      await db
        .prepare(`UPDATE admin_users SET nama = ?, username = ?, role = ?, password_hash = ? WHERE id = ?`)
        .bind(nama, username, finalRole, passwordHash, id)
        .run();
    } else {
      await db
        .prepare(`UPDATE admin_users SET nama = ?, username = ?, role = ? WHERE id = ?`)
        .bind(nama, username, finalRole, id)
        .run();
    }

    return c.json({
      success: true,
      message: 'Data pengguna berhasil diperbarui',
      user: { id, username, nama, role: finalRole },
    });
  } catch (err: any) {
    return c.json({ error: 'Gagal memperbarui pengguna: ' + err.message }, 500);
  }
});

/**
 * DELETE /api/admin/users/:id
 * Menghapus admin/pengguna (Khusus Superadmin)
 */
adminRoutes.delete('/users/:id', async (c) => {
  const currentUser = c.get('user');
  if (!currentUser || currentUser.role !== 'superadmin') {
    return c.json({ error: 'Akses terbatas hanya untuk Superadmin' }, 403);
  }

  const id = c.req.param('id');
  if (id === currentUser.id || id === 'admin_master') {
    return c.json({ error: 'Tidak dapat menghapus akun Anda sendiri atau akun master' }, 400);
  }

  const db = c.env.DB;
  if (!db) {
    return c.json({ error: 'Database tidak terhubung' }, 500);
  }

  try {
    await db.prepare(`DELETE FROM admin_users WHERE id = ?`).bind(id).run();
    return c.json({ success: true, message: 'Pengguna berhasil dihapus' });
  } catch (err: any) {
    return c.json({ error: 'Gagal menghapus pengguna: ' + err.message }, 500);
  }
});

/**
 * GET /api/admin/settings/pendaftaran
 * Mendapatkan status buka/tutup pendaftaran peserta (Khusus Superadmin)
 */
adminRoutes.get('/settings/pendaftaran', requirePermission('kuota'), async (c) => {
  const currentUser = c.get('user');
  if (!currentUser || currentUser.role !== 'superadmin') {
    return c.json({ error: 'Akses terbatas hanya untuk Superadmin' }, 403);
  }

  const db = c.env.DB;
  if (!db) {
    return c.json({ error: 'Database tidak terhubung' }, 500);
  }

  try {
    const row = await db
      .prepare(`SELECT value, updated_at FROM app_settings WHERE key = 'pendaftaran_buka'`)
      .first<{ value: string; updated_at?: string }>();

    const pendaftaran_buka = row ? row.value === 'true' || row.value === '1' : true;

    return c.json({
      success: true,
      pendaftaran_buka,
      updated_at: row?.updated_at || null,
    });
  } catch (err: any) {
    return c.json({
      success: true,
      pendaftaran_buka: true,
      updated_at: null,
    });
  }
});

/**
 * PATCH /api/admin/settings/pendaftaran
 * Mengubah status buka/tutup pendaftaran peserta (Khusus Superadmin)
 */
adminRoutes.patch('/settings/pendaftaran', requirePermission('kuota'), async (c) => {
  const currentUser = c.get('user');
  if (!currentUser || currentUser.role !== 'superadmin') {
    return c.json({ error: 'Akses terbatas hanya untuk Superadmin' }, 403);
  }

  const db = c.env.DB;
  if (!db) {
    return c.json({ error: 'Database tidak terhubung' }, 500);
  }

  const body = await c.req.json().catch(() => ({}));
  const pendaftaran_buka = Boolean(body.pendaftaran_buka);

  try {
    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS app_settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )`
      )
      .run();

    await db
      .prepare(
        `INSERT INTO app_settings (key, value, updated_at)
         VALUES ('pendaftaran_buka', ?, CURRENT_TIMESTAMP)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP`
      )
      .bind(pendaftaran_buka ? 'true' : 'false')
      .run();

    return c.json({
      success: true,
      message: `Pendaftaran berhasil ${pendaftaran_buka ? 'dibuka' : 'ditutup'}`,
      pendaftaran_buka,
      updated_at: new Date().toISOString(),
    });
  } catch (err: any) {
    return c.json({ error: 'Gagal memperbarui status pendaftaran: ' + err.message }, 500);
  }
});

// =========================================================================
// ENDPOINT ADMIN: Kelola Grup Pendaftar Family Camp & Add-on
// =========================================================================

/**
 * GET /api/admin/grup
 * Mengambil daftar pendaftaran grup Family Camp
 */
adminRoutes.get('/grup', requirePermission('peserta'), async (c) => {
  const db = c.env.DB;
  if (!db) {
    return c.json({ error: 'Database tidak terhubung' }, 500);
  }

  const status = c.req.query('status');
  const search = c.req.query('search')?.trim();

  try {
    let sql = `SELECT * FROM pendaftaran_grup WHERE 1=1`;
    const params: any[] = [];

    if (status && status !== 'semua') {
      sql += ` AND status = ?`;
      params.push(status);
    }

    if (search) {
      sql += ` AND (pic_nama LIKE ? OR pic_whatsapp LIKE ? OR id LIKE ?)`;
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }

    sql += ` ORDER BY created_at DESC`;

    const stmt = db.prepare(sql);
    const result = params.length > 0 ? await stmt.bind(...params).all<any>() : await stmt.all<any>();
    const groups = result.results || [];

    // Sertakan preview anggota ringkas: satu query untuk semua grup,
    // lalu dipilah per grup (hindari query berurutan per grup yang bikin delay)
    const anggotaByGrup = new Map<string, any[]>();
    if (groups.length > 0) {
      const anggotaRes = await db
        .prepare(`SELECT id, grup_id, nama, peran, jenis_kelamin, usia, catatan_medis, is_gratis, qr_token, status_hadir FROM anggota ORDER BY created_at ASC`)
        .all<any>();
      for (const a of anggotaRes.results || []) {
        const { grup_id, ...anggota } = a;
        if (!anggotaByGrup.has(grup_id)) anggotaByGrup.set(grup_id, []);
        anggotaByGrup.get(grup_id)!.push(anggota);
      }
    }
    // Kavling tenda per grup (satu query)
    const kavlingByGrup = new Map<string, string[]>();
    const grupPaket = new Set<string>();
    try {
      await db.prepare(`CREATE TABLE IF NOT EXISTS kavling (
        kode TEXT PRIMARY KEY, paket TEXT NOT NULL, nomor INTEGER NOT NULL,
        grup_id TEXT, updated_by TEXT, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`).run();
      const kavRes = await db.prepare(`SELECT kode, grup_id FROM kavling WHERE grup_id IS NOT NULL ORDER BY kode`).all<any>();
      for (const r of kavRes.results || []) {
        if (!kavlingByGrup.has(r.grup_id)) kavlingByGrup.set(r.grup_id, []);
        kavlingByGrup.get(r.grup_id)!.push(r.kode);
      }
      const paketRes = await db.prepare(
        `SELECT grup_id FROM (
           SELECT pa.grup_id AS grup_id, pa.qty AS qty FROM pendaftaran_addons pa
           JOIN addon_items ai ON ai.id = pa.addon_id WHERE ai.kategori = 'paket'
           UNION ALL
           SELECT o.grup_id AS grup_id, oi.qty AS qty FROM addon_order_items oi
           JOIN addon_orders o ON o.id = oi.order_id
           JOIN addon_items ai2 ON ai2.id = oi.addon_id
           WHERE o.status != 'ditolak' AND ai2.kategori = 'paket'
         ) GROUP BY grup_id HAVING SUM(qty) > 0`
      ).all<any>();
      for (const r of paketRes.results || []) grupPaket.add(r.grup_id);
    } catch {}

    const enriched = groups.map((g: any) => ({
      ...g,
      anggota: anggotaByGrup.get(g.id) || [],
      kavling: kavlingByGrup.get(g.id) || [],
      non_kavling: !grupPaket.has(g.id),
    }));

    c.header('x-total-count', String(enriched.length));
    return c.json({
      data: enriched,
      total: enriched.length,
    });
  } catch (err: any) {
    console.error('Error list pendaftaran grup:', err);
    return c.json({ error: 'Gagal mengambil data pendaftaran grup: ' + err.message }, 500);
  }
});
/**
 * GET /api/admin/grup/:id
 * Detail pendaftaran grup beserta seluruh anggota dan add-on yang dipilih
 */
adminRoutes.get('/grup/:id', requirePermission('peserta'), async (c) => {
  const db = c.env.DB;
  if (!db) {
    return c.json({ error: 'Database tidak terhubung' }, 500);
  }

  const id = c.req.param('id');

  try {
    const grup = await db.prepare(`SELECT * FROM pendaftaran_grup WHERE id = ?`).bind(id).first<any>();
    if (!grup) {
      return c.json({ error: 'Pendaftaran grup tidak ditemukan' }, 404);
    }

    const anggotaRes = await db
      .prepare(`SELECT * FROM anggota WHERE grup_id = ? ORDER BY created_at ASC`)
      .bind(id)
      .all();

    const addonsRes = await db
      .prepare(`SELECT * FROM pendaftaran_addons WHERE grup_id = ?`)
      .bind(id)
      .all();

    const addonOrdersRes = await db
      .prepare(`SELECT * FROM addon_orders WHERE grup_id = ? ORDER BY created_at DESC`)
      .bind(id)
      .all<any>();

    const addonOrders = [];
    for (const ord of addonOrdersRes.results || []) {
      const ordItems = await db
        .prepare(`SELECT * FROM addon_order_items WHERE order_id = ?`)
        .bind(ord.id)
        .all();
      addonOrders.push({
        ...ord,
        items: ordItems.results || [],
      });
    }

    const perubahanRes = await db
      .prepare(`SELECT * FROM perubahan_requests WHERE grup_id = ? ORDER BY created_at DESC`)
      .bind(id)
      .all<any>();
    const perubahanRequests = [];
    for (const reqRow of perubahanRes.results || []) {
      const enriched = await enrichPerubahanRequest(db, reqRow);
      // Baris lama yang ditolak sebelum perbaikan bisa masih menyimpan
      // refund_status menunggu; itu bukan kewajiban. Nominal tetap riwayat.
      if (enriched.status === 'ditolak' && enriched.refund_status === 'menunggu_keputusan_admin') {
        enriched.refund_status = 'tidak_ada';
      }
      perubahanRequests.push(enriched);
    }

    const buktiTransfer: any[] = [];
    if (grup.bukti_url) {
      buktiTransfer.push({
        id: `awal-${grup.id}`,
        jenis: 'pendaftaran_awal',
        label: 'Pendaftaran Awal',
        bukti_url: grup.bukti_url,
        status: grup.status,
        total: grup.grand_total,
        nominal_dibayar: grup.nominal_dibayar,
        waktu: grup.paid_at || grup.created_at,
        confirmed_at: grup.confirmed_at,
        confirmed_by: grup.confirmed_by,
        alasan_tolak: grup.alasan_tolak,
      });
    }
    for (const ord of addonOrders) {
      if (!ord.bukti_url || ord.bukti_url === 'null') continue;
      buktiTransfer.push({
        id: `addon-${ord.id}`,
        jenis: 'tambah_sewa',
        label: 'Tambah Sewa via Link — Tagihan Tambahan Sewa',
        bukti_url: ord.bukti_url,
        status: ord.status,
        total: ord.total,
        nominal_dibayar: ord.nominal_dibayar,
        waktu: ord.paid_at || ord.created_at,
        confirmed_at: ord.confirmed_at,
        confirmed_by: ord.confirmed_by,
        alasan_tolak: ord.alasan_tolak,
        rincian: (ord.items || []).map((it: any) => `${it.nama_item} x${it.qty}`).join(', '),
      });
    }
    for (const reqRow of perubahanRequests) {
      if (!reqRow.submitted_at) continue;
      const jenisPerubahan = (reqRow.jenis || 'tambah_peserta') as JenisPerubahan;
      const ringkasan = reqRow.snapshot_after?.ringkasan || [];
      const buktiUrlPerubahan = reqRow.bukti_url && reqRow.bukti_url !== 'null' ? reqRow.bukti_url : null;
      if (buktiUrlPerubahan || Number(reqRow.total || 0) === 0) {
        buktiTransfer.push({
          id: `perubahan-${reqRow.id}`,
          jenis: jenisPerubahan,
          label: LABEL_JENIS_PERUBAHAN[jenisPerubahan] || 'Perubahan Pendaftaran',
          bukti_url: buktiUrlPerubahan,
          status: reqRow.status,
          total: reqRow.total,
          delta_total: reqRow.delta_total || 0,
          refund_nominal: reqRow.refund_nominal || 0,
          refund_status: reqRow.refund_status || 'tidak_ada',
          nominal_dibayar: reqRow.nominal_dibayar,
          waktu: reqRow.paid_at || reqRow.submitted_at || reqRow.created_at,
          confirmed_at: reqRow.confirmed_at,
          confirmed_by: reqRow.confirmed_by,
          alasan_tolak: reqRow.alasan_tolak,
          rincian: ringkasan.length ? ringkasan.join('; ') : (reqRow.items || []).map((it: any) => it.nama).join(', '),
        });
      }
      if (reqRow.refund_bukti_url || reqRow.refund_processed_at) {
        buktiTransfer.push({
          id: `refund-${reqRow.id}`,
          jenis: 'refund_perubahan',
          label: `Refund / Saldo Kredit — ${LABEL_JENIS_PERUBAHAN[jenisPerubahan] || 'Perubahan'}`,
          bukti_url: reqRow.refund_bukti_url,
          status: reqRow.refund_status,
          total: reqRow.refund_nominal || 0,
          delta_total: reqRow.delta_total || 0,
          refund_nominal: reqRow.refund_nominal || 0,
          refund_status: reqRow.refund_status,
          nominal_dibayar: reqRow.refund_nominal || 0,
          waktu: reqRow.refund_processed_at || reqRow.confirmed_at || reqRow.submitted_at,
          confirmed_at: reqRow.refund_processed_at,
          confirmed_by: reqRow.refund_processed_by,
          alasan_tolak: null,
          rincian: [reqRow.refund_metode, reqRow.refund_catatan].filter(Boolean).join(' — '),
        });
      }
    }
    buktiTransfer.sort((a, b) => String(a.waktu || '').localeCompare(String(b.waktu || '')));

    // Riwayat Perubahan via Link menggabungkan pengajuan link perubahan
    // 12 jam DAN tagihan tambahan sewa lama (addon_orders) yang juga masuk
    // lewat link tambah-sewa, agar riwayatnya tidak hilang/terpisah.
    // Baris dibedakan lewat `sumber` supaya aksi ACC masing-masing tetap
    // memakai endpoint aslinya.
    const statusLabelRiwayat = (sumber: string, status: string) =>
      status === 'lunas'
        ? sumber === 'tagihan_tambahan_sewa'
          ? 'Lunas'
          : 'Disetujui'
        : status === 'menunggu_verifikasi'
          ? 'Menunggu'
          : status === 'menunggu_pembayaran'
            ? 'Menunggu Pembayaran'
            : status === 'ditolak'
              ? 'Ditolak'
              : status;
    const riwayatPerubahan = [
      ...perubahanRequests
        .filter((r: any) => r.submitted_at)
        .map((r: any) => {
          const buktiUrl = r.bukti_url && r.bukti_url !== 'null' ? r.bukti_url : null;
          const ringkasan = r.snapshot_after?.ringkasan || [];
          return {
            sumber: 'perubahan_link',
            id: r.id,
            waktu: r.submitted_at,
            jenis_label: r.jenis_label || 'Perubahan Pendaftaran',
            rincian: ringkasan.length
              ? ringkasan
              : (r.items || []).map((it: any) => `${it.nama} (${it.peran}, ${it.usia} th)`),
            delta_total: Number(r.delta_total || 0),
            total: Number(r.total || 0),
            kekurangan:
              r.status === 'menunggu_verifikasi' || r.status === 'menunggu_pembayaran'
                ? Number(r.total || 0)
                : 0,
            status: r.status,
            status_label: statusLabelRiwayat('perubahan_link', r.status),
            refund_nominal: Number(r.refund_nominal || 0),
            refund_status: r.refund_status || 'tidak_ada',
            bukti_id: buktiUrl || Number(r.total || 0) === 0 ? `perubahan-${r.id}` : null,
            bukti_url: buktiUrl,
            catatan: r.catatan || null,
            alasan_tolak: r.alasan_tolak || null,
            confirmed_at: r.confirmed_at || null,
            confirmed_by: r.confirmed_by || null,
            submitted_by: r.submitted_by || 'Peserta',
            request: r,
            order: null,
          };
        }),
      ...addonOrders.map((ord: any) => {
        const buktiUrl = ord.bukti_url && ord.bukti_url !== 'null' ? ord.bukti_url : null;
        return {
          sumber: 'tagihan_tambahan_sewa',
          id: ord.id,
          waktu: ord.paid_at || ord.created_at,
          jenis_label: 'Tambah Sewa via Link — Tagihan Tambahan Sewa',
          rincian: (ord.items || []).map(
            (it: any) => `${it.nama_item} x${it.qty} — Rp ${Number(it.subtotal || 0).toLocaleString('id-ID')}`
          ),
          delta_total: Number(ord.total || 0),
          total: Number(ord.total || 0),
          kekurangan:
            ord.status === 'lunas' || ord.status === 'ditolak'
              ? 0
              : Math.max(Number(ord.total || 0) - Number(ord.nominal_dibayar || 0), 0),
          status: ord.status,
          status_label: statusLabelRiwayat('tagihan_tambahan_sewa', ord.status),
          refund_nominal: 0,
          refund_status: 'tidak_ada',
          bukti_id: buktiUrl ? `addon-${ord.id}` : null,
          bukti_url: buktiUrl,
          catatan: ord.catatan || null,
          alasan_tolak: ord.alasan_tolak || null,
          confirmed_at: ord.confirmed_at || null,
          confirmed_by: ord.confirmed_by || null,
          submitted_by: ord.created_by || 'Admin',
          request: null,
          order: ord,
        };
      }),
    ].sort((a, b) => String(b.waktu || '').localeCompare(String(a.waktu || '')));

    return c.json({
      data: {
        ...grup,
        anggota: await enrichAnggotaProvenance(db, id, anggotaRes.results || []),
        addons: addonsRes.results || [],
        addon_orders: addonOrders,
        perubahan_requests: perubahanRequests,
        riwayat_perubahan: riwayatPerubahan,
        bukti_transfer: buktiTransfer,
        // Item sewa yang sedang sah dimiliki grup (net, termasuk satuan yang
        // sudah terlanjur disewa) untuk section Barang/Item Add-on di admin.
        sewa_saat_ini: await getSewaDetailGrup(db, id),
      },
    });
  } catch (err: any) {
    return c.json({ error: 'Gagal mengambil detail grup: ' + err.message }, 500);
  }
});

/**
 * PATCH /api/admin/grup/:id/konfirmasi
 * Konfirmasi pendaftaran grup: set lunas, generate QR token semua anggota,
 * dan catat pemasukan kas otomatis (idempotent).
 *
 * Body (opsional):
 *   - nominal_dibayar: nominal uang yang benar-benar diterima (default = grand_total)
 *   - dompet_id: dompet tujuan (default = dmp_bca_syariah / dompet rekening aktif pertama)
 *
 * Aturan selisih:
 *   - nominal > 0 & < grand_total: pemasukan sebesar nominal, status tetap lunas,
 *     selisih negatif (kekurangan) disimpan di selisih_bayar.
 *   - nominal > grand_total: pendaftaran sebesar grand_total, kelebihannya dicatat
 *     ke pos "Kelebihan Bayar".
 */
adminRoutes.patch('/grup/:id/konfirmasi', requirePermission('peserta'), async (c) => {
  const db = c.env.DB;
  if (!db) {
    return c.json({ error: 'Database tidak terhubung' }, 500);
  }

  const id = c.req.param('id');
  const user = c.get('user');
  const confirmedBy = user?.nama || user?.username || 'Panitia';
  const body = await c.req.json().catch(() => ({}));

  try {
    const grup = await db
      .prepare(`SELECT * FROM pendaftaran_grup WHERE id = ?`)
      .bind(id)
      .first<any>();

    if (!grup) {
      return c.json({ error: 'Pendaftaran grup tidak ditemukan' }, 404);
    }

    if (grup.status === 'lunas') {
      return c.json({ error: 'Grup sudah berstatus LUNAS. Gunakan Batalkan Lunas bila perlu perubahan.' }, 409);
    }

    const grandTotal = Number(grup.grand_total) || 0;
    let nominalDibayar =
      body.nominal_dibayar !== undefined && body.nominal_dibayar !== null && body.nominal_dibayar !== ''
        ? parseInt(body.nominal_dibayar, 10)
        : grandTotal;

    if (!Number.isFinite(nominalDibayar) || nominalDibayar <= 0) {
      return c.json({ error: 'Nominal diterima harus angka lebih dari 0' }, 400);
    }

    // Dompet tujuan
    let dompetId: string | undefined = (body.dompet_id as string)?.trim() || undefined;
    if (!dompetId) {
      const d = await db
        .prepare(`SELECT id FROM dompet WHERE aktif = 1 AND jenis = 'rekening' ORDER BY urutan ASC LIMIT 1`)
        .first<{ id: string }>();
      dompetId = d?.id;
    }
    if (!dompetId) {
      return c.json({ error: 'Belum ada dompet rekening aktif. Atur dompet pada menu Keuangan.' }, 400);
    }
    const dompetTujuanId = dompetId;
    const dompet = await db.prepare(`SELECT id, nama FROM dompet WHERE id = ?`).bind(dompetTujuanId).first<any>();
    if (!dompet) {
      return c.json({ error: 'Dompet tujuan tidak ditemukan' }, 400);
    }

    const posTujuan = await db
      .prepare(`SELECT id, nama FROM kas_pos WHERE id = 'pos_pendaftaran'`)
      .first<{ id: string; nama: string }>();
    const posKelebihan = await db.prepare(`SELECT id FROM kas_pos WHERE id = 'pos_kelebihan_bayar'`).first<{ id: string }>();

    if (!posTujuan?.id || !posKelebihan?.id) {
      return c.json({ error: 'Pos pemasukan "Pendaftaran" / "Kelebihan Bayar" tidak ditemukan.' }, 500);
    }

    const selisih = nominalDibayar - grandTotal;
    const nominalPendaftaran = selisih > 0 ? grandTotal : nominalDibayar;
    const nominalKelebihan = selisih > 0 ? selisih : 0;
    const tanggal = new Date().toISOString().slice(0, 10);

    // 1. Update status grup menjadi 'lunas'
    await db
      .prepare(
        `UPDATE pendaftaran_grup
         SET status = 'lunas',
             nominal_dibayar = ?,
             selisih_bayar = ?,
             confirmed_at = CURRENT_TIMESTAMP,
             confirmed_by = ?
         WHERE id = ?`
      )
      .bind(nominalDibayar, selisih, confirmedBy, id)
      .run();

    // 2. Catat pemasukan kas. Baris yang sudah dibalik (memiliki reversal) diabaikan
    //    sehingga konfirmasi ulang setelah batal-lunas mencatat baris baru dengan benar.
    const existingKas = await db
      .prepare(
        `SELECT id FROM kas_transaksi
         WHERE grup_id = ? AND addon_order_id IS NULL AND perubahan_request_id IS NULL AND reversal_of IS NULL
           AND id NOT IN (SELECT reversal_of FROM kas_transaksi WHERE reversal_of IS NOT NULL)
         LIMIT 1`
      )
      .bind(id)
      .first<{ id: string }>();

    if (!existingKas) {
      const kasId = 'kas_' + nanoid(10);
      const kat = grup.pic_nama || grup.nomor_grup || id;
      const statements: D1PreparedStatement[] = [
        db
          .prepare(
            `INSERT INTO kas_transaksi (id, tipe, pos_id, dompet_id, nominal, keterangan, grup_id, tanggal, created_by)
             VALUES (?, 'pemasukan', ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            kasId,
            posTujuan.id,
            dompetTujuanId,
            nominalPendaftaran,
            `Pendaftaran ${grup.nomor_grup || ''} - ${kat}`.trim(),
            id,
            tanggal,
            confirmedBy
          ),
      ];
      if (nominalKelebihan > 0) {
        statements.push(
          db
            .prepare(
              `INSERT INTO kas_transaksi (id, tipe, pos_id, dompet_id, nominal, keterangan, grup_id, tanggal, created_by)
               VALUES (?, 'pemasukan', ?, ?, ?, ?, ?, ?, ?)`
            )
            .bind(
              'kas_' + nanoid(10),
              posKelebihan.id,
              dompetTujuanId,
              nominalKelebihan,
              `Kelebihan bayar ${grup.nomor_grup || ''} - ${kat}`.trim(),
              id,
              tanggal,
              confirmedBy
            )
        );
      }
      await db.batch(statements);
    }

    // 3. Generate QR token untuk setiap anggota jika belum punya
    const anggotaRes = await db
      .prepare(`SELECT id, nama, peran, qr_token FROM anggota WHERE grup_id = ?`)
      .bind(id)
      .all<any>();

    const anggotaList = anggotaRes.results || [];
    for (const a of anggotaList) {
      if (!a.qr_token) {
        const qrToken = 'qr_' + nanoid(12);
        const qrCodeUrl = `/api/peserta/qr/${qrToken}`;
        await db
          .prepare(`UPDATE anggota SET qr_token = ?, qr_code_url = ? WHERE id = ?`)
          .bind(qrToken, qrCodeUrl, a.id)
          .run();
      }
    }

    // 4. Link cek status untuk PIC (halaman status ada di FE Peserta)
    const cleanPhone = WALinkService.normalizePhoneNumber(grup.pic_whatsapp);
    const pesertaUrl = (c.env.PESERTA_BASE_URL || 'http://localhost:3001').replace(/\/+$/, '');
    const linkTiket = `${pesertaUrl}/status?token=${encodeURIComponent(grup.payment_token)}`;
    const kodeAkses = grup.payment_token || '';
    const namaAcaraRow = await db.prepare(`SELECT value FROM app_settings WHERE key = 'nama_acara'`).first<{ value: string }>();
    const namaAcara = namaAcaraRow?.value || 'Family Camp';

    let pesanWa: string;
    const tpl = await db.prepare(`SELECT body FROM wa_templates WHERE id = 'wa_lunas' AND aktif = 1`).first<{ body: string }>();
    if (tpl?.body) {
      pesanWa = renderWaTemplate(tpl.body, {
        nama_pic: grup.pic_nama || '',
        nama_acara: namaAcara,
        total: `Rp ${nominalDibayar.toLocaleString('id-ID')}`,
        jumlah_anggota: String(grup.jumlah_anggota ?? anggotaList.length),
        nomor_grup: grup.nomor_grup || '',
        link_status: linkTiket,
        link_pembayaran: linkTiket,
        kode_akses: kodeAkses,
      });
    } else {
      pesanWa = ensureWaLtr(`بسم الله
السلام عليكم ورحمة الله وبركاته
Halo *${grup.pic_nama}*,

Alhamdulillah, pembayaran *${namaAcara}* Anda telah kami verifikasi *LUNAS* ✅

Total Peserta: ${grup.jumlah_anggota} orang
Total Pembayaran: Rp ${nominalDibayar.toLocaleString('id-ID')}

Silakan cek status pendaftaran dan unduh *ID/QR kehadiran* seluruh anggota melalui tautan berikut:
🔗 ${linkTiket}

*Kode Akses Tiket:* ${kodeAkses}

Mohon tunjukkan QR Code masing-masing anggota kepada panitia saat registrasi di lokasi acara.

جزاكم الله خيرا
_Panitia ${namaAcara}_`);
    }

    const waUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(pesanWa)}`;

    return c.json({
      success: true,
      message: 'Pendaftaran grup berhasil dikonfirmasi, kas tercatat, dan QR tiket telah diterbitkan',
      wa_url: waUrl,
      kode_akses: kodeAkses,
      link_status: linkTiket,
      nominal_dibayar: nominalDibayar,
      selisih_bayar: selisih,
      dompet: dompet.nama,
      pos: posTujuan.nama,
    });
  } catch (err: any) {
    console.error('Error konfirmasi grup:', err);
    return c.json({ error: 'Gagal mengonfirmasi grup: ' + err.message }, 500);
  }
});

/**
 * PATCH /api/admin/grup/:id/batal-lunas
 * Batalkan konfirmasi LUNAS: status kembali ke menunggu_verifikasi dan
 * seluruh pemasukan kas terkait grup dicatat sebagai jurnal pembalik.
 */
adminRoutes.patch('/grup/:id/batal-lunas', requirePermission('peserta'), async (c) => {
  const db = c.env.DB;
  if (!db) {
    return c.json({ error: 'Database tidak terhubung' }, 500);
  }

  const id = c.req.param('id');
  const user = c.get('user');
  const actor = user?.nama || user?.username || 'Panitia';

  try {
    const grup = await db.prepare(`SELECT * FROM pendaftaran_grup WHERE id = ?`).bind(id).first<any>();
    if (!grup) return c.json({ error: 'Pendaftaran grup tidak ditemukan' }, 404);
    if (grup.status !== 'lunas') {
      return c.json({ error: 'Grup tidak dalam status LUNAS.' }, 400);
    }

    // Pulihkan status grup
    await db
      .prepare(
        `UPDATE pendaftaran_grup
         SET status = 'menunggu_verifikasi', confirmed_at = NULL, confirmed_by = NULL
         WHERE id = ?`
      )
      .bind(id)
      .run();

    // Buat jurnal pembalik untuk setiap pemasukan aktif terkait grup ini
    const rows = await db
      .prepare(
        `SELECT * FROM kas_transaksi
         WHERE grup_id = ? AND addon_order_id IS NULL AND perubahan_request_id IS NULL AND dibatalkan = 0 AND reversal_of IS NULL
           AND id NOT IN (SELECT reversal_of FROM kas_transaksi WHERE reversal_of IS NOT NULL)`
      )
      .bind(id)
      .all<any>();

    const existing = rows.results || [];
    const tanggal = new Date().toISOString().slice(0, 10);
    const stmts: D1PreparedStatement[] = [];
    for (const t of existing) {
      // Jurnal pembalik bertipe berkebalikan; baris asli tetap aktif sehingga
      // keduanya saling menihilkan di laporan (tidak dihitung ganda).
      const tipeBalik = t.tipe === 'pemasukan' ? 'pengeluaran' : 'pemasukan';
      stmts.push(
        db
          .prepare(
            `INSERT INTO kas_transaksi (id, tipe, pos_id, dompet_id, nominal, keterangan, grup_id, reversal_of, tanggal, created_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            'kas_' + nanoid(10),
            tipeBalik,
            t.pos_id,
            t.dompet_id,
            t.nominal,
            `Pembatalan lunas: ${t.keterangan || t.id}`,
            id,
            t.id,
            tanggal,
            actor
          )
      );
    }
    if (stmts.length) await db.batch(stmts);

    return c.json({ success: true, message: 'Konfirmasi lunas dibatalkan dan jurnal pembalik dicatat.' });
  } catch (err: any) {
    return c.json({ error: 'Gagal membatalkan lunas: ' + err.message }, 500);
  }
});

/**
 * PATCH /api/admin/grup/:id/tolak
 * Tolak pendaftaran grup dengan alasan tertentu
 */
adminRoutes.patch('/grup/:id/tolak', requirePermission('peserta'), async (c) => {
  const db = c.env.DB;
  if (!db) {
    return c.json({ error: 'Database tidak terhubung' }, 500);
  }

  const id = c.req.param('id');
  const body = await c.req.json().catch(() => ({}));
  const alasan = (body.alasan as string)?.trim() || 'Bukti transfer tidak valid atau belum sesuai';

  try {
    await db
      .prepare(
        `UPDATE pendaftaran_grup
         SET status = 'ditolak',
             alasan_tolak = ?
         WHERE id = ?`
      )
      .bind(alasan, id)
      .run();

    return c.json({
      success: true,
      message: 'Pendaftaran grup telah ditolak',
    });
  } catch (err: any) {
    return c.json({ error: 'Gagal menolak pendaftaran grup: ' + err.message }, 500);
  }
});

/**
 * DELETE /api/admin/grup/:id
 * Hapus data grup, anggota, dan addons
 */
adminRoutes.delete('/grup/:id', requirePermission('peserta'), async (c) => {
  const db = c.env.DB;
  if (!db) {
    return c.json({ error: 'Database tidak terhubung' }, 500);
  }

  const id = c.req.param('id');
  const storage = new StorageService(c.env.STORAGE);

  try {
    const grup = await db
      .prepare(`SELECT id, pic_nama, bukti_url FROM pendaftaran_grup WHERE id = ?`)
      .bind(id)
      .first<{ id: string; pic_nama: string; bukti_url: string | null }>();

    if (!grup) {
      return c.json({ error: 'Pendaftaran grup tidak ditemukan' }, 404);
    }

    if (grup.bukti_url) {
      try {
        const match = grup.bukti_url.match(/\/api\/peserta\/screenshot\/(.+)$/);
        if (match) {
          const key = decodeURIComponent(match[1]);
          await storage.delete(key);
        }
      } catch (fileErr) {}
    }

    await db.prepare(`DELETE FROM perubahan_items WHERE request_id IN (SELECT id FROM perubahan_requests WHERE grup_id = ?)`).bind(id).run();
    await db.prepare(`DELETE FROM perubahan_requests WHERE grup_id = ?`).bind(id).run();
    await db.prepare(`DELETE FROM pendaftaran_addons WHERE grup_id = ?`).bind(id).run();
    await db.prepare(`DELETE FROM anggota WHERE grup_id = ?`).bind(id).run();
    await db.prepare(`DELETE FROM pendaftaran_grup WHERE id = ?`).bind(id).run();

    return c.json({
      success: true,
      message: `Pendaftaran grup ${grup.pic_nama} berhasil dihapus`,
    });
  } catch (err: any) {
    return c.json({ error: 'Gagal menghapus pendaftaran grup: ' + err.message }, 500);
  }
});

/**
 * CRUD ADD-ON ITEMS (Kelola Katalog Barang Sewa)
 */

// GET /api/admin/addon-items (Semua item termasuk non-aktif)
adminRoutes.get('/addon-items', requirePermission('addon', 'peserta'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'Database tidak terhubung' }, 500);

  try {
    const result = await db
      .prepare(`SELECT * FROM addon_items ORDER BY urutan ASC, created_at ASC`)
      .all();
    return c.json({ data: result.results || [] });
  } catch (err: any) {
    return c.json({ error: 'Gagal mengambil add-on: ' + err.message }, 500);
  }
});

// POST /api/admin/addon-items (Tambah item baru)
adminRoutes.post('/addon-items', requirePermission('addon'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'Database tidak terhubung' }, 500);

  const body = await c.req.json().catch(() => ({}));
  const nama = (body.nama as string)?.trim();
  const deskripsi = ((body.deskripsi as string) || '').trim();
  const harga = parseInt(body.harga, 10);
  const stok = body.stok !== undefined ? parseInt(body.stok, 10) : -1;
  const aktif = body.aktif !== undefined ? (body.aktif ? 1 : 0) : 1;
  const urutan = body.urutan !== undefined ? parseInt(body.urutan, 10) : 0;
  const kategori = body.kategori === 'paket' ? 'paket' : 'satuan';
  const fasilitas = Array.isArray(body.fasilitas)
    ? body.fasilitas.map((f: any) => String(f).trim()).filter(Boolean).join('|')
    : String(body.fasilitas || '').trim();

  if (!nama) {
    return c.json({ error: 'Nama item add-on wajib diisi' }, 400);
  }
  if (isNaN(harga) || harga < 0) {
    return c.json({ error: 'Harga item wajib berupa angka positif' }, 400);
  }

  const id = 'addon_' + nanoid(8);

  try {
    await db
      .prepare(
        `INSERT INTO addon_items (id, nama, deskripsi, harga, stok, aktif, urutan, kategori, fasilitas)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(id, nama, deskripsi, harga, stok, aktif, urutan, kategori, fasilitas)
      .run();

    return c.json({
      success: true,
      message: 'Item add-on berhasil ditambahkan',
      data: { id, nama, deskripsi, harga, stok, aktif, urutan, kategori, fasilitas },
    }, 201);
  } catch (err: any) {
    return c.json({ error: 'Gagal menambahkan add-on: ' + err.message }, 500);
  }
});

// PATCH /api/admin/addon-items/:id (Edit item)
adminRoutes.patch('/addon-items/:id', requirePermission('addon'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'Database tidak terhubung' }, 500);

  const id = c.req.param('id');
  const body = await c.req.json().catch(() => ({}));

  try {
    const existing = await db.prepare(`SELECT * FROM addon_items WHERE id = ?`).bind(id).first<any>();
    if (!existing) {
      return c.json({ error: 'Item add-on tidak ditemukan' }, 404);
    }

    const nama = body.nama !== undefined ? (body.nama as string).trim() : existing.nama;
    const deskripsi = body.deskripsi !== undefined ? (body.deskripsi as string).trim() : existing.deskripsi;
    const harga = body.harga !== undefined ? parseInt(body.harga, 10) : existing.harga;
    const stok = body.stok !== undefined ? parseInt(body.stok, 10) : existing.stok;
    const aktif = body.aktif !== undefined ? (body.aktif ? 1 : 0) : existing.aktif;
    const urutan = body.urutan !== undefined ? parseInt(body.urutan, 10) : existing.urutan;
    const kategori =
      body.kategori !== undefined ? (body.kategori === 'paket' ? 'paket' : 'satuan') : existing.kategori || 'satuan';
    const fasilitas =
      body.fasilitas !== undefined
        ? Array.isArray(body.fasilitas)
          ? body.fasilitas.map((f: any) => String(f).trim()).filter(Boolean).join('|')
          : String(body.fasilitas).trim()
        : existing.fasilitas;

    await db
      .prepare(
        `UPDATE addon_items
         SET nama = ?, deskripsi = ?, harga = ?, stok = ?, aktif = ?, urutan = ?, kategori = ?, fasilitas = ?
         WHERE id = ?`
      )
      .bind(nama, deskripsi, harga, stok, aktif, urutan, kategori, fasilitas, id)
      .run();

    return c.json({
      success: true,
      message: 'Item add-on berhasil diperbarui',
    });
  } catch (err: any) {
    return c.json({ error: 'Gagal memperbarui add-on: ' + err.message }, 500);
  }
});

// DELETE /api/admin/addon-items/:id (Hapus item)
adminRoutes.delete('/addon-items/:id', requirePermission('addon'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'Database tidak terhubung' }, 500);

  const id = c.req.param('id');

  try {
    await db.prepare(`DELETE FROM addon_items WHERE id = ?`).bind(id).run();
    return c.json({ success: true, message: 'Item add-on berhasil dihapus' });
  } catch (err: any) {
    return c.json({ error: 'Gagal menghapus add-on: ' + err.message }, 500);
  }
});

// =========================================================================
// ENDPOINT ADMIN: Data Peserta (Anggota) Family Camp
// =========================================================================

/**
 * GET /api/admin/anggota
 * Mengambil daftar seluruh anggota/peserta Family Camp dengan filter dan pencarian
 *
 * Query params:
 *   - status_hadir: 'hadir' | 'belum_hadir' | 'semua' (default: semua)
 *   - kategori_usia: 'balita' | 'anak' | 'remaja' | 'dewasa' | 'lansia' | 'semua'
 *   - jenis_kelamin: 'L' | 'P' | 'semua'
 *   - is_gratis: '1' | '0' | 'semua'
 *   - grup_status: 'lunas' | 'menunggu_verifikasi' | 'menunggu_pembayaran' | 'ditolak' | 'semua'
 *   - search: pencarian nama, nomor peserta, PIC
 *   - page: nomor halaman (default 1)
 *   - limit: jumlah per halaman (default 50, max 200)
 */
adminRoutes.get('/anggota', requirePermission('peserta'), async (c) => {
  const db = c.env.DB;
  if (!db) {
    return c.json({ error: 'Database tidak terhubung' }, 500);
  }

  // Parse query params
  const statusHadir = c.req.query('status_hadir') || 'semua';
  const kategoriUsia = c.req.query('kategori_usia') || 'semua';
  const jenisKelamin = c.req.query('jenis_kelamin') || 'semua';
  const isGratis = c.req.query('is_gratis') || 'semua';
  const grupStatus = c.req.query('grup_status') || 'semua';
  const search = c.req.query('search')?.trim();
  const page = Math.max(1, parseInt(c.req.query('page') || '1', 10));
  const limit = Math.min(200, Math.max(1, parseInt(c.req.query('limit') || '50', 10)));
  const offset = (page - 1) * limit;

  try {
    // Build query dengan filter
    let sql = `
      SELECT
        a.id,
        a.nama,
        a.nomor_peserta,
        a.peran,
        a.jenis_kelamin,
        a.usia,
        a.catatan_medis,
        a.is_gratis,
        a.makan_dicover,
        a.qr_token,
        a.qr_code_url,
        a.status_hadir,
        a.attended_at,
        a.created_at,
        g.id as grup_id,
        g.nomor_grup,
        g.tipe as grup_tipe,
        g.pic_nama,
        g.pic_whatsapp,
        g.status as grup_status
      FROM anggota a
      JOIN pendaftaran_grup g ON a.grup_id = g.id
      WHERE 1=1
    `;
    const params: any[] = [];

    // Filter: status hadir
    if (statusHadir === 'hadir') {
      sql += ` AND a.status_hadir = 'hadir'`;
    } else if (statusHadir === 'belum_hadir') {
      sql += ` AND (a.status_hadir IS NULL OR a.status_hadir = 'belum_hadir')`;
    }

    // Filter: kategori usia
    if (kategoriUsia && kategoriUsia !== 'semua') {
      const kat = KATEGORI_USIA.find((k) => k.id === kategoriUsia);
      if (kat) {
        sql += ` AND a.usia >= ? AND a.usia <= ?`;
        params.push(kat.min, kat.max);
      }
    }

    // Filter: jenis kelamin (DB menyimpan 'Ikhwan'/'Akhwat'; terima juga 'L'/'P')
    if (jenisKelamin && jenisKelamin !== 'semua') {
      const jkMap: Record<string, string> = { L: 'Ikhwan', P: 'Akhwat', Ikhwan: 'Ikhwan', Akhwat: 'Akhwat' };
      const jkValue = jkMap[jenisKelamin] || jenisKelamin;
      sql += ` AND a.jenis_kelamin = ?`;
      params.push(jkValue);
    }

    // Filter: is_gratis
    if (isGratis === '1') {
      sql += ` AND a.is_gratis = 1`;
    } else if (isGratis === '0') {
      sql += ` AND (a.is_gratis = 0 OR a.is_gratis IS NULL)`;
    }

    // Filter: grup_status
    if (grupStatus && grupStatus !== 'semua') {
      sql += ` AND g.status = ?`;
      params.push(grupStatus);
    }

    // Filter: search
    if (search) {
      sql += ` AND (
        a.nama LIKE ? OR
        a.nomor_peserta LIKE ? OR
        g.pic_nama LIKE ? OR
        g.pic_whatsapp LIKE ? OR
        g.nomor_grup LIKE ?
      )`;
      const searchTerm = `%${search}%`;
      params.push(searchTerm, searchTerm, searchTerm, searchTerm, searchTerm);
    }

    // Count total
    const countSql = `SELECT COUNT(*) as total FROM anggota a JOIN pendaftaran_grup g ON a.grup_id = g.id WHERE 1=1` +
      sql.split('WHERE 1=1')[1].split('ORDER BY')[0];
    const countStmt = db.prepare(countSql.replace(/LIMIT \d+ OFFSET \d+/g, ''));
    const countResult = params.length > 0
      ? await countStmt.bind(...params).first<{ total: number }>()
      : await countStmt.first<{ total: number }>();
    const total = countResult?.total || 0;

    // Add ordering and pagination
    sql += ` ORDER BY g.nomor_grup ASC, a.nomor_peserta ASC LIMIT ? OFFSET ?`;
    params.push(limit, offset);

    const stmt = db.prepare(sql);
    const result = params.length > 0 ? await stmt.bind(...params).all<any>() : await stmt.all<any>();
    const data = result.results || [];

    // Enrich data dengan kategori_usia_label + status scan per sesi
    const ids = data.map((a: any) => a.id);
    const scanByAnggota: Record<string, Record<string, boolean>> = {};
    // D1 membatasi 100 variabel per query, jadi pecah per 90 id
    for (let i = 0; i < ids.length; i += 90) {
      const chunk = ids.slice(i, i + 90);
      const placeholders = chunk.map(() => '?').join(',');
      const scanRes = await db
        .prepare(`SELECT anggota_id, sesi FROM scan_log WHERE anggota_id IN (${placeholders})`)
        .bind(...chunk)
        .all<any>();
      for (const row of scanRes.results || []) {
        if (!scanByAnggota[row.anggota_id]) scanByAnggota[row.anggota_id] = {};
        scanByAnggota[row.anggota_id][row.sesi] = true;
      }
    }

    const enrichedData = data.map((a: any) => ({
      ...a,
      kategori_usia: getKategoriUsia(a.usia),
      kategori_usia_label: getKategoriUsiaLabel(a.usia),
      scan_sesi: scanByAnggota[a.id] || {},
    }));

    c.header('x-total-count', String(total));
    return c.json({
      data: enrichedData,
      total,
      page,
      limit,
      total_pages: Math.ceil(total / limit),
    });
  } catch (err: any) {
    console.error('Error list anggota:', err);
    return c.json({ error: 'Gagal mengambil data anggota: ' + err.message }, 500);
  }
});

/**
 * GET /api/admin/anggota/:id
 * Detail anggota/peserta beserta info grup dan scan log
 */
adminRoutes.get('/anggota/:id', requirePermission('peserta'), async (c) => {
  const db = c.env.DB;
  if (!db) {
    return c.json({ error: 'Database tidak terhubung' }, 500);
  }

  const id = c.req.param('id');

  try {
    const anggota = await db
      .prepare(`
        SELECT
          a.*,
          g.id as grup_id,
          g.nomor_grup,
          g.tipe as grup_tipe,
          g.pic_nama,
          g.pic_whatsapp,
          g.status as grup_status,
          g.grand_total as grup_total
        FROM anggota a
        JOIN pendaftaran_grup g ON a.grup_id = g.id
        WHERE a.id = ?
      `)
      .bind(id)
      .first<any>();

    if (!anggota) {
      return c.json({ error: 'Anggota tidak ditemukan' }, 404);
    }

    // Ambil scan log jika ada
    const scanLogRes = await db
      .prepare(`SELECT * FROM scan_log WHERE anggota_id = ? ORDER BY scanned_at DESC`)
      .bind(id)
      .all<any>();

    // Kavling tenda grup peserta ini
    let kavling: string[] = [];
    let nonKavling = false;
    try {
      await db.prepare(`CREATE TABLE IF NOT EXISTS kavling (
        kode TEXT PRIMARY KEY, paket TEXT NOT NULL, nomor INTEGER NOT NULL,
        grup_id TEXT, updated_by TEXT, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`).run();
      const kavRes = await db.prepare(`SELECT kode FROM kavling WHERE grup_id = ? ORDER BY kode`).bind(anggota.grup_id).all<any>();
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
      ).bind(anggota.grup_id, anggota.grup_id).first();
      nonKavling = !(paketRes?.total > 0);
    } catch {}

    return c.json({
      data: {
        ...anggota,
        kategori_usia: getKategoriUsia(anggota.usia),
        kategori_usia_label: getKategoriUsiaLabel(anggota.usia),
        scan_log: scanLogRes.results || [],
        kavling,
        non_kavling: nonKavling,
      },
    });
  } catch (err: any) {
    return c.json({ error: 'Gagal mengambil detail anggota: ' + err.message }, 500);
  }
});

// =========================================================================
// PENGATURAN PEMBAYARAN & TEMPLATE WHATSAPP
// =========================================================================

const APP_SETTING_KEYS = [
  'rekening_bank',
  'rekening_nomor',
  'rekening_atas_nama',
  'kontak_panitia_wa',
  'nama_acara',
  'harga_balita',
  'harga_anak',
  'harga_per_orang',
] as const;

const APP_SETTING_DEFAULTS: Record<string, string> = {
  harga_balita: '0',
  harga_anak: '100000',
  harga_per_orang: '200000',
  nama_acara: 'Family Camp',
};

async function syncActiveRekeningToAppSettings(
  db: D1Database,
  rek: { bank: string; nomor_rekening: string; atas_nama: string }
) {
  const pairs: [string, string][] = [
    ['rekening_bank', rek.bank],
    ['rekening_nomor', rek.nomor_rekening],
    ['rekening_atas_nama', rek.atas_nama],
  ];
  await db.batch(
    pairs.map(([k, v]) =>
      db
        .prepare(
          `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP`
        )
        .bind(k, v)
    )
  );
}

/**
 * GET /api/admin/settings/app
 * Membaca pengaturan pembayaran umum (rekening, kontak, harga). Khusus superadmin.
 */
adminRoutes.get('/settings/app', requirePermission('pembayaran'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'Database tidak terhubung' }, 500);

  try {
    const res = await db.prepare(`SELECT key, value FROM app_settings`).all<{ key: string; value: string }>();
    const map = new Map((res.results || []).map((s) => [s.key, s.value]));
    const settings: Record<string, string> = {};
    for (const k of APP_SETTING_KEYS) {
      settings[k] = map.get(k) ?? APP_SETTING_DEFAULTS[k] ?? '';
    }
    return c.json({ data: settings });
  } catch (err: any) {
    return c.json({ error: 'Gagal memuat pengaturan: ' + err.message }, 500);
  }
});

/**
 * PATCH /api/admin/settings/app
 * Menyimpan pengaturan pembayaran umum. Khusus superadmin.
 */
adminRoutes.patch('/settings/app', requirePermission('pembayaran'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'Database tidak terhubung' }, 500);

  const body = await c.req.json().catch(() => ({}));

  try {
    if (body.harga_balita !== undefined) {
      const hargaBalita = parseInt(body.harga_balita, 10);
      if (!Number.isFinite(hargaBalita) || hargaBalita < 0) {
        return c.json({ error: 'Harga usia 0-5 tahun harus angka 0 atau lebih' }, 400);
      }
    }
    if (body.harga_anak !== undefined) {
      const hargaAnak = parseInt(body.harga_anak, 10);
      if (!Number.isFinite(hargaAnak) || hargaAnak < 0) {
        return c.json({ error: 'Harga usia 6-10 tahun harus angka 0 atau lebih' }, 400);
      }
    }
    if (body.harga_per_orang !== undefined) {
      const harga = parseInt(body.harga_per_orang, 10);
      if (!Number.isFinite(harga) || harga <= 0) {
        return c.json({ error: 'Harga usia 11+ tahun harus angka lebih dari 0' }, 400);
      }
    }

    const stmts: D1PreparedStatement[] = [];
    for (const k of APP_SETTING_KEYS) {
      if (body[k] === undefined) continue;
      const val = String(body[k] ?? '').trim();
      stmts.push(
        db
          .prepare(
            `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP`
          )
          .bind(k, val)
      );
    }
    if (stmts.length) await db.batch(stmts);

    return c.json({ success: true, message: 'Pengaturan berhasil disimpan' });
  } catch (err: any) {
    return c.json({ error: 'Gagal menyimpan pengaturan: ' + err.message }, 500);
  }
});

/**
 * GET /api/admin/rekening
 * Daftar seluruh rekening tujuan pembayaran (maksimal 1 aktif). Khusus superadmin.
 */
adminRoutes.get('/rekening', requirePermission('pembayaran'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'Database tidak terhubung' }, 500);

  try {
    const res = await db
      .prepare(`SELECT id, bank, nomor_rekening, atas_nama, aktif, created_at FROM rekening_tujuan ORDER BY aktif DESC, created_at DESC`)
      .all();
    return c.json({ data: res.results || [] });
  } catch (err: any) {
    return c.json({ error: 'Gagal memuat daftar rekening: ' + err.message }, 500);
  }
});

/**
 * POST /api/admin/rekening
 * Menambahkan rekening tujuan baru. Jika diaktifkan, rekening lain otomatis dinonaktifkan.
 */
adminRoutes.post('/rekening', requirePermission('pembayaran'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'Database tidak terhubung' }, 500);

  const body = await c.req.json().catch(() => ({}));
  const bank = String(body.bank ?? '').trim();
  const nomorRekening = String(body.nomor_rekening ?? '').trim();
  const atasNama = String(body.atas_nama ?? '').trim();

  if (!bank || !nomorRekening || !atasNama) {
    return c.json({ error: 'Nama bank, nomor rekening, dan atas nama wajib diisi' }, 400);
  }

  try {
    const countRow = await db.prepare(`SELECT COUNT(*) as total FROM rekening_tujuan`).first<{ total: number }>();
    const shouldActivate = Boolean(body.aktif) || (countRow?.total || 0) === 0;
    const id = 'rek_' + nanoid(8);

    const stmts: D1PreparedStatement[] = [];
    if (shouldActivate) {
      stmts.push(db.prepare(`UPDATE rekening_tujuan SET aktif = 0`));
    }
    stmts.push(
      db
        .prepare(
          `INSERT INTO rekening_tujuan (id, bank, nomor_rekening, atas_nama, aktif)
           VALUES (?, ?, ?, ?, ?)`
        )
        .bind(id, bank, nomorRekening, atasNama, shouldActivate ? 1 : 0)
    );
    await db.batch(stmts);

    if (shouldActivate) {
      await syncActiveRekeningToAppSettings(db, {
        bank,
        nomor_rekening: nomorRekening,
        atas_nama: atasNama,
      });
    }

    return c.json(
      {
        success: true,
        message: 'Rekening tujuan berhasil ditambahkan',
        data: { id, bank, nomor_rekening: nomorRekening, atas_nama: atasNama, aktif: shouldActivate ? 1 : 0 },
      },
      201
    );
  } catch (err: any) {
    return c.json({ error: 'Gagal menambahkan rekening: ' + err.message }, 500);
  }
});

/**
 * PATCH /api/admin/rekening/:id
 * Mengubah data rekening atau status aktif/nonaktif (hanya 1 rekening bisa aktif).
 */
adminRoutes.patch('/rekening/:id', requirePermission('pembayaran'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'Database tidak terhubung' }, 500);

  const id = c.req.param('id');
  const body = await c.req.json().catch(() => ({}));

  try {
    const existing = await db
      .prepare(`SELECT id, bank, nomor_rekening, atas_nama, aktif FROM rekening_tujuan WHERE id = ?`)
      .bind(id)
      .first<{ id: string; bank: string; nomor_rekening: string; atas_nama: string; aktif: number }>();

    if (!existing) {
      return c.json({ error: 'Rekening tidak ditemukan' }, 404);
    }

    const bank = body.bank !== undefined ? String(body.bank).trim() : existing.bank;
    const nomorRekening = body.nomor_rekening !== undefined ? String(body.nomor_rekening).trim() : existing.nomor_rekening;
    const atasNama = body.atas_nama !== undefined ? String(body.atas_nama).trim() : existing.atas_nama;
    const aktif = body.aktif !== undefined ? (body.aktif ? 1 : 0) : existing.aktif;

    if (!bank || !nomorRekening || !atasNama) {
      return c.json({ error: 'Nama bank, nomor rekening, dan atas nama wajib diisi' }, 400);
    }

    const stmts: D1PreparedStatement[] = [];
    if (aktif === 1) {
      stmts.push(db.prepare(`UPDATE rekening_tujuan SET aktif = 0`));
    }
    stmts.push(
      db
        .prepare(`UPDATE rekening_tujuan SET bank = ?, nomor_rekening = ?, atas_nama = ?, aktif = ? WHERE id = ?`)
        .bind(bank, nomorRekening, atasNama, aktif, id)
    );
    await db.batch(stmts);

    if (aktif === 1) {
      await syncActiveRekeningToAppSettings(db, {
        bank,
        nomor_rekening: nomorRekening,
        atas_nama: atasNama,
      });
    }

    return c.json({
      success: true,
      message:
        body.aktif !== undefined
          ? aktif === 1
            ? `Rekening ${bank} diaktifkan sebagai tujuan pembayaran`
            : `Rekening ${bank} dinonaktifkan`
          : 'Data rekening berhasil diperbarui',
    });
  } catch (err: any) {
    return c.json({ error: 'Gagal memperbarui rekening: ' + err.message }, 500);
  }
});

/**
 * DELETE /api/admin/rekening/:id
 * Menghapus rekening tujuan dari daftar.
 */
adminRoutes.delete('/rekening/:id', requirePermission('pembayaran'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'Database tidak terhubung' }, 500);

  const id = c.req.param('id');
  try {
    await db.prepare(`DELETE FROM rekening_tujuan WHERE id = ?`).bind(id).run();
    return c.json({ success: true, message: 'Rekening berhasil dihapus' });
  } catch (err: any) {
    return c.json({ error: 'Gagal menghapus rekening: ' + err.message }, 500);
  }
});

/**
 * GET /api/admin/wa-templates
 * Daftar 3 template WhatsApp (undangan, pengingat, lunas). Khusus superadmin.
 */
adminRoutes.get('/wa-templates', requirePermission('template_wa'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'Database tidak terhubung' }, 500);

  try {
    const res = await db
      .prepare(`SELECT id, nama, body, aktif, updated_at FROM wa_templates ORDER BY id ASC`)
      .all<any>();
    return c.json({ data: res.results || [] });
  } catch (err: any) {
    return c.json({ error: 'Gagal memuat template: ' + err.message }, 500);
  }
});

/**
 * PATCH /api/admin/wa-templates/:id
 * Menyimpan isi/aktif template. Khusus superadmin.
 */
adminRoutes.patch('/wa-templates/:id', requirePermission('template_wa'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'Database tidak terhubung' }, 500);

  const id = c.req.param('id');
  const body = await c.req.json().catch(() => ({}));

  try {
    const existing = await db.prepare(`SELECT id FROM wa_templates WHERE id = ?`).bind(id).first<{ id: string }>();
    if (!existing) return c.json({ error: 'Template tidak ditemukan' }, 404);

    if (body.body !== undefined) {
      const bodyText = String(body.body);
      if (!bodyText.trim()) return c.json({ error: 'Isi template tidak boleh kosong' }, 400);
      await db.prepare(`UPDATE wa_templates SET body = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`).bind(bodyText, id).run();
    }
    if (body.aktif !== undefined) {
      await db.prepare(`UPDATE wa_templates SET aktif = ? WHERE id = ?`).bind(body.aktif ? 1 : 0, id).run();
    }

    return c.json({ success: true, message: 'Template berhasil disimpan' });
  } catch (err: any) {
    return c.json({ error: 'Gagal menyimpan template: ' + err.message }, 500);
  }
});

/**
 * GET /api/admin/grup/:id/wa-link?jenis=undangan|pengingat|lunas
 * Membuat link wa.me terisi template untuk PIC grup tertentu.
 * Bisa diakses superadmin & bendahara.
 */
adminRoutes.get('/grup/:id/wa-link', requirePermission('peserta'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'Database tidak terhubung' }, 500);

  const id = c.req.param('id');
  const jenis = (c.req.query('jenis') || 'undangan').trim();

  const tplIdMap: Record<string, string> = {
    undangan: 'wa_undangan_bayar',
    pengingat: 'wa_pengingat_bayar',
    lunas: 'wa_lunas',
  };
  const tplId = tplIdMap[jenis];
  if (!tplId) return c.json({ error: 'Jenis template tidak dikenal (undangan/pengingat/lunas)' }, 400);

  try {
    const grup = await db.prepare(`SELECT * FROM pendaftaran_grup WHERE id = ?`).bind(id).first<any>();
    if (!grup) return c.json({ error: 'Grup tidak ditemukan' }, 404);

    const tpl = await db.prepare(`SELECT body, aktif FROM wa_templates WHERE id = ?`).bind(tplId).first<{ body: string; aktif: number }>();
    const namaAcaraRow = await db.prepare(`SELECT value FROM app_settings WHERE key = 'nama_acara'`).first<{ value: string }>();
    const namaAcara = namaAcaraRow?.value || 'Family Camp';

    const pesertaUrl = (c.env.PESERTA_BASE_URL || 'http://localhost:3001').replace(/\/+$/, '');
    const linkPembayaran = `${pesertaUrl}/pembayaran?token=${encodeURIComponent(grup.payment_token)}`;
    const linkStatus = `${pesertaUrl}/status?token=${encodeURIComponent(grup.payment_token)}`;

    const fallback =
      jenis === 'lunas'
        ? `Halo {nama_pic}, pembayaran {nama_acara} Anda sudah LUNAS ✅. Cek tiket QR di: {link_status}\n\nKode Akses: {kode_akses}`
        : jenis === 'pengingat'
        ? `Halo {nama_pic}, tagihan {nama_acara} sebesar {total} belum kami terima. Bayar di: {link_pembayaran}\n\nKode Akses (cek status): {kode_akses}`
        : `Halo {nama_pic}, terima kasih telah mendaftar {nama_acara}. Total {total}. Bayar di: {link_pembayaran}\n\nKode Akses (cek status): {kode_akses}`;

    const bodyTpl = tpl?.aktif ? tpl.body : fallback;

    const pesan = renderWaTemplate(bodyTpl, {
      nama_pic: grup.pic_nama || '',
      nama_acara: namaAcara,
      total: `Rp ${Number(grup.grand_total || 0).toLocaleString('id-ID')}`,
      jumlah_anggota: String(grup.jumlah_anggota ?? ''),
      nomor_grup: grup.nomor_grup || '',
      link_pembayaran: linkPembayaran,
      link_status: linkStatus,
      kode_akses: grup.payment_token || '',
    });

    const cleanPhone = WALinkService.normalizePhoneNumber(grup.pic_whatsapp || '');
    const waUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(pesan)}`;

    return c.json({ success: true, jenis, wa_url: waUrl, pesan });
  } catch (err: any) {
    return c.json({ error: 'Gagal membuat link WA: ' + err.message }, 500);
  }
});

// =========================================================================
// ORDER TAMBAHAN SEWA / ADD-ON SUSULAN (Admin-Initiated)
// =========================================================================

async function buildAddonOrderWa(
  db: D1Database,
  pesertaBaseUrl: string | undefined,
  order: any,
  grup: any,
  items: any[],
  jenis: 'tagihan' | 'lunas'
) {
  const namaAcaraRow = await db.prepare(`SELECT value FROM app_settings WHERE key = 'nama_acara'`).first<{ value: string }>();
  const namaAcara = namaAcaraRow?.value || 'Family Camp';
  const baseUrl = (pesertaBaseUrl || 'http://localhost:3001').replace(/\/+$/, '');
  const linkOrder = `${baseUrl}/pembayaran?order=${encodeURIComponent(order.order_token)}`;
  const rincianItem = items.map((i) => `- ${i.nama_item} x${i.qty} (Rp ${Number(i.subtotal || 0).toLocaleString('id-ID')})`).join('\n');

  const pesan =
    jenis === 'lunas'
      ? ensureWaLtr(`بسم الله
السلام عليكم ورحمة الله وبركاته
Halo *${grup.pic_nama}*,

Alhamdulillah, pembayaran *Tambahan Sewa ${namaAcara}* Anda telah kami verifikasi *LUNAS* ✅

Rincian Tambahan:
${rincianItem}
Total Dibayar: *Rp ${Number(order.nominal_dibayar ?? order.total ?? 0).toLocaleString('id-ID')}*

Terima kasih.

جزاكم الله خيرا
_Panitia ${namaAcara}_`)
      : ensureWaLtr(`بسم الله
السلام عليكم ورحمة الله وبركاته
Halo *${grup.pic_nama}*,

Berikut tagihan *Tambahan Sewa ${namaAcara}* untuk grup Anda (${grup.nomor_grup || grup.pic_nama}):

${rincianItem}
Total Tagihan Tambahan: *Rp ${Number(order.total || 0).toLocaleString('id-ID')}*

Silakan lakukan transfer & unggah bukti pembayaran melalui tautan berikut:
🔗 ${linkOrder}

جزاكم الله خيرا
_Panitia ${namaAcara}_`);

  const cleanPhone = WALinkService.normalizePhoneNumber(grup.pic_whatsapp || '');
  return {
    link_order: linkOrder,
    pesan,
    wa_url: `https://wa.me/${cleanPhone}?text=${encodeURIComponent(pesan)}`,
  };
}

/**
 * GET /api/admin/addon-orders
 * Daftar semua order tambahan sewa (bisa difilter ?status= atau ?grup_id=)
 */
adminRoutes.get('/addon-orders', requirePermission('peserta'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'Database tidak terhubung' }, 500);

  const status = c.req.query('status');
  const grupId = c.req.query('grup_id');

  try {
    let sql = `
      SELECT o.*, g.pic_nama, g.pic_whatsapp, g.nomor_grup, g.payment_token, g.status as grup_status
      FROM addon_orders o
      JOIN pendaftaran_grup g ON g.id = o.grup_id
      WHERE 1=1
    `;
    const params: any[] = [];
    if (status && status !== 'semua') {
      sql += ` AND o.status = ?`;
      params.push(status);
    }
    if (grupId) {
      sql += ` AND o.grup_id = ?`;
      params.push(grupId);
    }
    sql += ` ORDER BY o.created_at DESC`;

    const stmt = db.prepare(sql);
    const res = params.length > 0 ? await stmt.bind(...params).all<any>() : await stmt.all<any>();
    const orders = res.results || [];

    const enriched = [];
    for (const ord of orders) {
      const itemsRes = await db
        .prepare(`SELECT * FROM addon_order_items WHERE order_id = ?`)
        .bind(ord.id)
        .all();
      enriched.push({
        ...ord,
        items: itemsRes.results || [],
      });
    }

    return c.json({ data: enriched, total: enriched.length });
  } catch (err: any) {
    return c.json({ error: 'Gagal mengambil daftar order tambahan: ' + err.message }, 500);
  }
});

/**
 * POST /api/admin/grup/:id/addon-orders
 * Buat order tambahan sewa untuk grup yang sudah terdaftar/lunas
 */
adminRoutes.post('/grup/:id/addon-orders', requirePermission('peserta'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'Database tidak terhubung' }, 500);

  const grupId = c.req.param('id');
  const user = c.get('user');
  const actor = user?.nama || user?.username || 'Panitia';
  const body = await c.req.json().catch(() => ({}));
  const rawItems = Array.isArray(body.items) ? body.items : [];
  const catatan = typeof body.catatan === 'string' ? body.catatan.trim() : null;

  if (rawItems.length === 0) {
    return c.json({ error: 'Pilih minimal 1 item tambahan sewa.' }, 400);
  }

  try {
    const grup = await db.prepare(`SELECT * FROM pendaftaran_grup WHERE id = ?`).bind(grupId).first<any>();
    if (!grup) return c.json({ error: 'Grup tidak ditemukan' }, 404);

    const catalogRes = await db.prepare(`SELECT id, nama, harga FROM addon_items WHERE kategori = 'paket'`).all<{ id: string; nama: string; harga: number }>();
    const catalogMap = new Map((catalogRes.results || []).map((i) => [i.id, i]));

    const items: { id: string; addon_id: string; nama_item: string; qty: number; harga_satuan: number; subtotal: number }[] = [];
    let total = 0;

    for (const sel of rawItems) {
      const cat = catalogMap.get(sel.addon_id);
      const qty = parseInt(sel.qty, 10);
      if (cat && qty > 0) {
        const subtotal = cat.harga * qty;
        total += subtotal;
        items.push({
          id: 'oi_' + nanoid(10),
          addon_id: cat.id,
          nama_item: cat.nama,
          qty,
          harga_satuan: cat.harga,
          subtotal,
        });
      }
    }

    if (items.length === 0) {
      return c.json({ error: 'Item tambahan tidak valid atau jumlah <= 0.' }, 400);
    }

    const orderId = 'ord_' + nanoid(10);
    const orderToken = 'add_' + nanoid(10);

    const stmts: D1PreparedStatement[] = [
      db
        .prepare(
          `INSERT INTO addon_orders (id, grup_id, order_token, total, status, catatan, created_by)
           VALUES (?, ?, ?, ?, 'menunggu_pembayaran', ?, ?)`
        )
        .bind(orderId, grupId, orderToken, total, catatan, actor),
    ];

    for (const it of items) {
      stmts.push(
        db
          .prepare(
            `INSERT INTO addon_order_items (id, order_id, addon_id, nama_item, qty, harga_satuan, subtotal)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(it.id, orderId, it.addon_id, it.nama_item, it.qty, it.harga_satuan, it.subtotal)
      );
    }

    await db.batch(stmts);

    const order = await db.prepare(`SELECT * FROM addon_orders WHERE id = ?`).bind(orderId).first<any>();
    const wa = await buildAddonOrderWa(db, c.env.PESERTA_BASE_URL, order, grup, items, 'tagihan');

    return c.json(
      {
        success: true,
        message: 'Tagihan tambahan sewa berhasil dibuat.',
        data: { ...order, items },
        wa_url: wa.wa_url,
        link_order: wa.link_order,
      },
      201
    );
  } catch (err: any) {
    return c.json({ error: 'Gagal membuat tagihan tambahan: ' + err.message }, 500);
  }
});

/**
 * GET /api/admin/addon-orders/:orderId/wa-link
 * Membuat link WA tagihan atau konfirmasi lunas untuk order tambahan
 */
adminRoutes.get('/addon-orders/:orderId/wa-link', requirePermission('peserta'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'Database tidak terhubung' }, 500);

  const orderId = c.req.param('orderId');
  const jenis = c.req.query('jenis') === 'lunas' ? 'lunas' : 'tagihan';

  try {
    const order = await db.prepare(`SELECT * FROM addon_orders WHERE id = ?`).bind(orderId).first<any>();
    if (!order) return c.json({ error: 'Order tambahan tidak ditemukan' }, 404);

    const grup = await db.prepare(`SELECT * FROM pendaftaran_grup WHERE id = ?`).bind(order.grup_id).first<any>();
    if (!grup) return c.json({ error: 'Grup terkait tidak ditemukan' }, 404);

    const itemsRes = await db.prepare(`SELECT * FROM addon_order_items WHERE order_id = ?`).bind(orderId).all<any>();
    const wa = await buildAddonOrderWa(db, c.env.PESERTA_BASE_URL, order, grup, itemsRes.results || [], jenis);

    return c.json({ success: true, jenis, ...wa });
  } catch (err: any) {
    return c.json({ error: 'Gagal membuat link WA order tambahan: ' + err.message }, 500);
  }
});

/**
 * PATCH /api/admin/addon-orders/:orderId/konfirmasi
 * Konfirmasi lunas order tambahan sewa + catat kas_transaksi
 */
adminRoutes.patch('/addon-orders/:orderId/konfirmasi', requirePermission('peserta'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'Database tidak terhubung' }, 500);

  const orderId = c.req.param('orderId');
  const user = c.get('user');
  const confirmedBy = user?.nama || user?.username || 'Panitia';
  const body = await c.req.json().catch(() => ({}));

  try {
    const order = await db.prepare(`SELECT * FROM addon_orders WHERE id = ?`).bind(orderId).first<any>();
    if (!order) return c.json({ error: 'Order tambahan tidak ditemukan' }, 404);

    const grup = await db.prepare(`SELECT * FROM pendaftaran_grup WHERE id = ?`).bind(order.grup_id).first<any>();
    if (!grup) return c.json({ error: 'Grup terkait tidak ditemukan' }, 404);

    const total = Number(order.total || 0);
    const nominalInput =
      body.nominal_dibayar !== undefined && body.nominal_dibayar !== null && body.nominal_dibayar !== ''
        ? parseInt(body.nominal_dibayar, 10)
        : total;

    if (isNaN(nominalInput) || nominalInput <= 0) {
      return c.json({ error: 'Nominal yang dibayarkan harus lebih besar dari 0.' }, 400);
    }

    let dompetId = typeof body.dompet_id === 'string' && body.dompet_id.trim() ? body.dompet_id.trim() : null;
    if (!dompetId) {
      const def = await db
        .prepare(`SELECT id FROM dompet WHERE aktif = 1 ORDER BY CASE WHEN id = 'dmp_bca_syariah' THEN 0 ELSE 1 END, urutan ASC LIMIT 1`)
        .first<{ id: string }>();
      dompetId = def?.id || 'dmp_bca_syariah';
    }

    const dompet = await db.prepare(`SELECT id, nama FROM dompet WHERE id = ?`).bind(dompetId).first<{ id: string; nama: string }>();
    if (!dompet) return c.json({ error: 'Dompet kas tujuan tidak ditemukan.' }, 400);

    const posTujuan = await db.prepare(`SELECT id, nama FROM kas_pos WHERE id = 'pos_pendaftaran'`).first<{ id: string; nama: string }>();
    const posKelebihan = await db.prepare(`SELECT id FROM kas_pos WHERE id = 'pos_kelebihan_bayar'`).first<{ id: string }>();
    if (!posTujuan?.id || !posKelebihan?.id) {
      return c.json({ error: 'Pos pemasukan kas tidak ditemukan.' }, 500);
    }

    const selisih = nominalInput - total;
    const nominalPokok = selisih > 0 ? total : nominalInput;
    const nominalKelebihan = selisih > 0 ? selisih : 0;
    const tanggal = new Date().toISOString().slice(0, 10);

    await db
      .prepare(
        `UPDATE addon_orders
         SET status = 'lunas',
             nominal_dibayar = ?,
             selisih_bayar = ?,
             alasan_tolak = NULL,
             confirmed_at = CURRENT_TIMESTAMP,
             confirmed_by = ?
         WHERE id = ?`
      )
      .bind(nominalInput, selisih, confirmedBy, orderId)
      .run();

    const existingKas = await db
      .prepare(
        `SELECT id FROM kas_transaksi
         WHERE addon_order_id = ? AND reversal_of IS NULL
           AND id NOT IN (SELECT reversal_of FROM kas_transaksi WHERE reversal_of IS NOT NULL)
         LIMIT 1`
      )
      .bind(orderId)
      .first<{ id: string }>();

    if (!existingKas) {
      const label = grup.pic_nama || grup.nomor_grup || grup.id;
      const stmts: D1PreparedStatement[] = [
        db
          .prepare(
            `INSERT INTO kas_transaksi (id, tipe, pos_id, dompet_id, nominal, keterangan, grup_id, addon_order_id, tanggal, created_by)
             VALUES (?, 'pemasukan', ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            'kas_' + nanoid(10),
            posTujuan.id,
            dompetId,
            nominalPokok,
            `Tambahan Sewa ${grup.nomor_grup || ''} - ${label}`.trim(),
            grup.id,
            orderId,
            tanggal,
            confirmedBy
          ),
      ];
      if (nominalKelebihan > 0) {
        stmts.push(
          db
            .prepare(
              `INSERT INTO kas_transaksi (id, tipe, pos_id, dompet_id, nominal, keterangan, grup_id, addon_order_id, tanggal, created_by)
               VALUES (?, 'pemasukan', ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .bind(
              'kas_' + nanoid(10),
              posKelebihan.id,
              dompetId,
              nominalKelebihan,
              `Kelebihan bayar tambahan sewa ${grup.nomor_grup || ''} - ${label}`.trim(),
              grup.id,
              orderId,
              tanggal,
              confirmedBy
            )
        );
      }
      await db.batch(stmts);
    }

    const updatedOrder = await db.prepare(`SELECT * FROM addon_orders WHERE id = ?`).bind(orderId).first<any>();
    const itemsRes = await db.prepare(`SELECT * FROM addon_order_items WHERE order_id = ?`).bind(orderId).all<any>();
    const wa = await buildAddonOrderWa(db, c.env.PESERTA_BASE_URL, updatedOrder, grup, itemsRes.results || [], 'lunas');

    return c.json({
      success: true,
      message: 'Pembayaran tambahan sewa dikonfirmasi LUNAS dan dicatat ke kas.',
      wa_url: wa.wa_url,
      nominal_dibayar: nominalInput,
      selisih_bayar: selisih,
      dompet: dompet.nama,
      pos: posTujuan.nama,
    });
  } catch (err: any) {
    return c.json({ error: 'Gagal mengonfirmasi order tambahan: ' + err.message }, 500);
  }
});

/**
 * PATCH /api/admin/addon-orders/:orderId/batal-lunas
 * Batalkan lunas order tambahan sewa dan catat jurnal pembalik khusus order ini
 */
adminRoutes.patch('/addon-orders/:orderId/batal-lunas', requirePermission('peserta'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'Database tidak terhubung' }, 500);

  const orderId = c.req.param('orderId');
  const user = c.get('user');
  const actor = user?.nama || user?.username || 'Panitia';

  try {
    const order = await db.prepare(`SELECT * FROM addon_orders WHERE id = ?`).bind(orderId).first<any>();
    if (!order) return c.json({ error: 'Order tambahan tidak ditemukan' }, 404);
    if (order.status !== 'lunas') {
      return c.json({ error: 'Order tambahan tidak dalam status LUNAS.' }, 400);
    }

    await db
      .prepare(
        `UPDATE addon_orders
         SET status = 'menunggu_verifikasi', confirmed_at = NULL, confirmed_by = NULL
         WHERE id = ?`
      )
      .bind(orderId)
      .run();

    const rows = await db
      .prepare(
        `SELECT * FROM kas_transaksi
         WHERE addon_order_id = ? AND dibatalkan = 0 AND reversal_of IS NULL
           AND id NOT IN (SELECT reversal_of FROM kas_transaksi WHERE reversal_of IS NOT NULL)`
      )
      .bind(orderId)
      .all<any>();

    const tanggal = new Date().toISOString().slice(0, 10);
    const stmts: D1PreparedStatement[] = [];
    for (const t of rows.results || []) {
      const tipeBalik = t.tipe === 'pemasukan' ? 'pengeluaran' : 'pemasukan';
      stmts.push(
        db
          .prepare(
            `INSERT INTO kas_transaksi (id, tipe, pos_id, dompet_id, nominal, keterangan, grup_id, addon_order_id, reversal_of, tanggal, created_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            'kas_' + nanoid(10),
            tipeBalik,
            t.pos_id,
            t.dompet_id,
            t.nominal,
            `Pembatalan lunas tambahan sewa: ${t.keterangan || t.id}`,
            order.grup_id,
            orderId,
            t.id,
            tanggal,
            actor
          )
      );
    }
    if (stmts.length) await db.batch(stmts);

    return c.json({ success: true, message: 'Status lunas order tambahan dibatalkan dan jurnal pembalik dicatat.' });
  } catch (err: any) {
    return c.json({ error: 'Gagal membatalkan lunas order tambahan: ' + err.message }, 500);
  }
});

/**
 * PATCH /api/admin/addon-orders/:orderId/tolak
 * Tolak bukti pembayaran order tambahan sewa
 */
adminRoutes.patch('/addon-orders/:orderId/tolak', requirePermission('peserta'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'Database tidak terhubung' }, 500);

  const orderId = c.req.param('orderId');
  const body = await c.req.json().catch(() => ({}));
  const alasan = typeof body.alasan_tolak === 'string' && body.alasan_tolak.trim()
    ? body.alasan_tolak.trim()
    : 'Bukti pembayaran tidak valid atau nominal tidak sesuai.';

  try {
    const order = await db.prepare(`SELECT id, status FROM addon_orders WHERE id = ?`).bind(orderId).first<any>();
    if (!order) return c.json({ error: 'Order tambahan tidak ditemukan' }, 404);
    if (order.status === 'lunas') {
      return c.json({ error: 'Batalkan lunas terlebih dahulu sebelum menolak order ini.' }, 400);
    }

    await db
      .prepare(`UPDATE addon_orders SET status = 'ditolak', alasan_tolak = ? WHERE id = ?`)
      .bind(alasan, orderId)
      .run();

    return c.json({ success: true, message: 'Order tambahan ditolak.' });
  } catch (err: any) {
    return c.json({ error: 'Gagal menolak order tambahan: ' + err.message }, 500);
  }
});

/**
 * DELETE /api/admin/addon-orders/:orderId
 * Hapus order tambahan (hanya jika belum lunas)
 */
adminRoutes.delete('/addon-orders/:orderId', requirePermission('peserta'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'Database tidak terhubung' }, 500);

  const orderId = c.req.param('orderId');
  try {
    const order = await db.prepare(`SELECT id, status FROM addon_orders WHERE id = ?`).bind(orderId).first<any>();
    if (!order) return c.json({ error: 'Order tambahan tidak ditemukan' }, 404);
    if (order.status === 'lunas') {
      return c.json({ error: 'Order tambahan yang sudah LUNAS tidak dapat dihapus. Batalkan lunas terlebih dahulu.' }, 400);
    }

    await db.prepare(`DELETE FROM addon_orders WHERE id = ?`).bind(orderId).run();
    return c.json({ success: true, message: 'Order tambahan berhasil dihapus.' });
  } catch (err: any) {
    return c.json({ error: 'Gagal menghapus order tambahan: ' + err.message }, 500);
  }
});

// =========================================================================
// SATU LINK PERUBAHAN (Admin membuat link 12 jam; peserta memilih 1 dari 3 perubahan)
// =========================================================================

const PERUBAHAN_LINK_HOURS = 12;

function isPerubahanRequestExpired(reqRow: any): boolean {
  const expires = Date.parse(reqRow?.expires_at || '');
  return Number.isFinite(expires) && expires <= Date.now();
}

async function enrichPerubahanRequest(db: D1Database, reqRow: any) {
  const itemsRes = await db
    .prepare(`SELECT * FROM perubahan_items WHERE request_id = ? ORDER BY created_at ASC`)
    .bind(reqRow.id)
    .all();
  const jenis = (reqRow.jenis || 'tambah_peserta') as JenisPerubahan;
  return {
    ...reqRow,
    jenis,
    jenis_label: LABEL_JENIS_PERUBAHAN[jenis] || 'Perubahan Pendaftaran',
    snapshot_before: parseJsonSafe<any>(reqRow.snapshot_before, null),
    snapshot_after: parseJsonSafe<any>(reqRow.snapshot_after, null),
    expired: isPerubahanRequestExpired(reqRow),
    items: itemsRes.results || [],
  };
}

async function buildPerubahanWa(
  db: D1Database,
  pesertaBaseUrl: string | undefined,
  reqRow: any,
  grup: any,
  items: any[],
  jenis: 'link' | 'lunas'
) {
  const namaAcaraRow = await db.prepare(`SELECT value FROM app_settings WHERE key = 'nama_acara'`).first<{ value: string }>();
  const namaAcara = namaAcaraRow?.value || 'Family Camp';
  const baseUrl = (pesertaBaseUrl || 'http://localhost:3001').replace(/\/+$/, '');
  const linkTambah = `${baseUrl}/perubahan?token=${encodeURIComponent(reqRow.request_token)}`;
  const expiresLabel = new Date(reqRow.expires_at).toLocaleString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jakarta',
  });
  const snapshotAfter = parseJsonSafe<any>(reqRow.snapshot_after, null);
  const jenisLabel = LABEL_JENIS_PERUBAHAN[(reqRow.jenis || 'tambah_peserta') as JenisPerubahan] || 'Perubahan Pendaftaran';
  const rincian = snapshotAfter?.ringkasan?.length
    ? snapshotAfter.ringkasan.map((r: string) => `- ${r}`).join('\n')
    : items.map((i) => `- ${i.nama} (${i.peran}, ${i.usia} th)`).join('\n');

  const pesan =
    jenis === 'lunas'
      ? ensureWaLtr(`بسم الله
السلام عليكم ورحمة الله وبركاته
Halo *${grup.pic_nama}*,

Alhamdulillah, pengajuan *${jenisLabel}* *${namaAcara}* untuk grup Anda (${grup.nomor_grup || grup.pic_nama}) telah kami verifikasi *LUNAS* ✅

Rincian perubahan:
${rincian}
Total Dibayar: *Rp ${Number(reqRow.nominal_dibayar ?? reqRow.total ?? 0).toLocaleString('id-ID')}*

Data terbaru dan QR peserta dapat dilihat melalui halaman cek status pendaftaran Anda.

جزاكم الله خيرا
_Panitia ${namaAcara}_`)
      : ensureWaLtr(`بسم الله
السلام عليكم ورحمة الله وبركاته
Halo *${grup.pic_nama}*,

Berikut link khusus perubahan pendaftaran *${namaAcara}* grup Anda (${grup.nomor_grup || grup.pic_nama}):

🔗 ${linkTambah}

Di dalam satu link ini ada dua pilihan: tambah atau edit peserta, dan tambah atau edit paket sewa (Paket A/B/C). Pilih satu perubahan, isi datanya, transfer bila ada kekurangan biaya, lalu unggah bukti pembayaran melalui link tersebut. Perubahan baru berlaku setelah admin memverifikasi.
Link hanya berlaku 12 jam, sampai *${expiresLabel} WIB*. Jika sudah kedaluwarsa, silakan meminta link baru kepada admin.

جزاكم الله خيرا
_Panitia ${namaAcara}_`);

  const cleanPhone = WALinkService.normalizePhoneNumber(grup.pic_whatsapp || '');
  return {
    link_perubahan: linkTambah,
    link_tambah_peserta: linkTambah,
    pesan,
    wa_url: `https://wa.me/${cleanPhone}?text=${encodeURIComponent(pesan)}`,
  };
}

/**
 * GET /api/admin/perubahan-requests
 * Daftar permintaan perubahan pendaftaran (filter ?status= atau ?grup_id=)
 */
adminRoutes.get('/perubahan-requests', requirePermission('peserta'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'Database tidak terhubung' }, 500);

  const status = c.req.query('status');
  const grupId = c.req.query('grup_id');
  try {
    let sql = `
      SELECT r.*, g.pic_nama, g.pic_whatsapp, g.nomor_grup, g.status AS grup_status
      FROM perubahan_requests r
      JOIN pendaftaran_grup g ON g.id = r.grup_id
      WHERE 1=1
    `;
    const params: any[] = [];
    if (status && status !== 'semua') {
      sql += ` AND r.status = ?`;
      params.push(status);
    }
    if (grupId) {
      sql += ` AND r.grup_id = ?`;
      params.push(grupId);
    }
    sql += ` ORDER BY r.created_at DESC`;
    const stmt = db.prepare(sql);
    const res = params.length ? await stmt.bind(...params).all<any>() : await stmt.all<any>();
    const enriched = [];
    for (const row of res.results || []) enriched.push(await enrichPerubahanRequest(db, row));
    return c.json({ data: enriched, total: enriched.length });
  } catch (err: any) {
    return c.json({ error: 'Gagal mengambil daftar perubahan: ' + err.message }, 500);
  }
});

/**
 * POST /api/admin/grup/:id/perubahan-requests
 * Buat satu link perubahan 12 jam (dua pilihan) untuk grup yang sudah lunas.
 * Link lama yang belum diisi dibatalkan agar hanya ada satu link aktif.
 */
adminRoutes.post('/grup/:id/perubahan-requests', requirePermission('peserta'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'Database tidak terhubung' }, 500);

  const grupId = c.req.param('id');
  const user = c.get('user');
  const actor = user?.nama || user?.username || 'Panitia';
  const body = await c.req.json().catch(() => ({}));
  const catatan = typeof body.catatan === 'string' && body.catatan.trim() ? body.catatan.trim() : null;

  try {
    const grup = await db.prepare(`SELECT * FROM pendaftaran_grup WHERE id = ?`).bind(grupId).first<any>();
    if (!grup) return c.json({ error: 'Grup tidak ditemukan' }, 404);
    if (grup.status !== 'lunas') {
      return c.json({ error: 'Link perubahan hanya dapat dibuat untuk pendaftaran yang sudah LUNAS.' }, 409);
    }

    const pending = await db
      .prepare(
        `SELECT id FROM perubahan_requests
         WHERE grup_id = ? AND status = 'menunggu_verifikasi'
         LIMIT 1`
      )
      .bind(grupId)
      .first();
    if (pending) {
      return c.json(
        { error: 'Masih ada pengajuan perubahan yang menunggu verifikasi. Selesaikan verifikasi itu terlebih dahulu.' },
        409
      );
    }

    await db
      .prepare(
        `UPDATE perubahan_requests
         SET status = 'dibatalkan'
         WHERE grup_id = ? AND status = 'menunggu_pengisian'`
      )
      .bind(grupId)
      .run();

    const requestId = 'prb_' + nanoid(12);
    const requestToken = 'prb_' + nanoid(32);
    const expiresAt = new Date(Date.now() + PERUBAHAN_LINK_HOURS * 60 * 60 * 1000).toISOString();

    await db
      .prepare(
        `INSERT INTO perubahan_requests (
          id, grup_id, request_token, status, catatan, created_by, expires_at
        ) VALUES (?, ?, ?, 'menunggu_pengisian', ?, ?, ?)`
      )
      .bind(requestId, grupId, requestToken, catatan, actor, expiresAt)
      .run();

    const reqRow = await db.prepare(`SELECT * FROM perubahan_requests WHERE id = ?`).bind(requestId).first<any>();
    const wa = await buildPerubahanWa(db, c.env.PESERTA_BASE_URL, reqRow, grup, [], 'link');

    return c.json(
      {
        success: true,
        message: 'Satu link perubahan berhasil dibuat dan berlaku 12 jam.',
        data: await enrichPerubahanRequest(db, reqRow),
        link_perubahan: wa.link_perubahan,
        link_tambah_peserta: wa.link_tambah_peserta,
        wa_url: wa.wa_url,
        pesan: wa.pesan,
        expires_at: expiresAt,
      },
      201
    );
  } catch (err: any) {
    return c.json({ error: 'Gagal membuat link perubahan: ' + err.message }, 500);
  }
});

/**
 * GET /api/admin/perubahan-requests/:requestId/wa-link?jenis=link|lunas
 */
adminRoutes.get('/perubahan-requests/:requestId/wa-link', requirePermission('peserta'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'Database tidak terhubung' }, 500);

  const requestId = c.req.param('requestId');
  const jenis = c.req.query('jenis') === 'lunas' ? 'lunas' : 'link';
  try {
    const reqRow = await db.prepare(`SELECT * FROM perubahan_requests WHERE id = ?`).bind(requestId).first<any>();
    if (!reqRow) return c.json({ error: 'Permintaan perubahan tidak ditemukan' }, 404);
    if (jenis === 'link' && (reqRow.status !== 'menunggu_pengisian' || isPerubahanRequestExpired(reqRow))) {
      return c.json({ error: 'Link perubahan sudah tidak aktif. Buat link baru dari detail peserta.' }, 410);
    }
    const grup = await db.prepare(`SELECT * FROM pendaftaran_grup WHERE id = ?`).bind(reqRow.grup_id).first<any>();
    if (!grup) return c.json({ error: 'Grup terkait tidak ditemukan' }, 404);
    const itemsRes = await db
      .prepare(`SELECT * FROM perubahan_items WHERE request_id = ? ORDER BY created_at ASC`)
      .bind(requestId)
      .all<any>();
    const wa = await buildPerubahanWa(db, c.env.PESERTA_BASE_URL, reqRow, grup, itemsRes.results || [], jenis);
    return c.json({ success: true, jenis, ...wa });
  } catch (err: any) {
    return c.json({ error: 'Gagal membuat link WA perubahan: ' + err.message }, 500);
  }
});

/**
 * PATCH /api/admin/perubahan-requests/:requestId/konfirmasi
 * Verifikasi perubahan: data utama, QR, sewa/paket, total grup, dan kas
 * baru diterapkan setelah admin menyetujui. Selisih negatif menjadi
 * kewajiban refund/saldo kredit menunggu keputusan admin.
 */
adminRoutes.patch('/perubahan-requests/:requestId/konfirmasi', requirePermission('peserta'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'Database tidak terhubung' }, 500);

  const requestId = c.req.param('requestId');
  const user = c.get('user');
  const confirmedBy = user?.nama || user?.username || 'Panitia';
  const body = await c.req.json().catch(() => ({}));

  try {
    const reqRow = await db.prepare(`SELECT * FROM perubahan_requests WHERE id = ?`).bind(requestId).first<any>();
    if (!reqRow) return c.json({ error: 'Permintaan perubahan tidak ditemukan' }, 404);
    if (reqRow.status === 'lunas') return c.json({ error: 'Pengajuan perubahan sudah disetujui/LUNAS.' }, 409);
    if (reqRow.status !== 'menunggu_verifikasi') {
      return c.json({ error: 'Permintaan belum dikirim peserta atau tidak menunggu verifikasi.' }, 409);
    }

    const grup = await db.prepare(`SELECT * FROM pendaftaran_grup WHERE id = ?`).bind(reqRow.grup_id).first<any>();
    if (!grup) return c.json({ error: 'Grup terkait tidak ditemukan' }, 404);
    if (grup.status !== 'lunas') return c.json({ error: 'Pendaftaran utama tidak lagi berstatus LUNAS.' }, 409);

    const itemsRes = await db
      .prepare(`SELECT * FROM perubahan_items WHERE request_id = ? ORDER BY created_at ASC`)
      .bind(requestId)
      .all<any>();
    const items = itemsRes.results || [];
    const jenisPerubahan = (reqRow.jenis || 'tambah_peserta') as JenisPerubahan;
    const jenisLabel = LABEL_JENIS_PERUBAHAN[jenisPerubahan] || 'Perubahan Pendaftaran';
    const snapshotBefore = parseJsonSafe<any>(reqRow.snapshot_before, null);
    const snapshotAfter = parseJsonSafe<any>(reqRow.snapshot_after, null);
    if (jenisPerubahan === 'tambah_peserta' && items.length === 0) {
      return c.json({ error: 'Data peserta tambahan kosong.' }, 400);
    }
    if (jenisPerubahan !== 'tambah_peserta' && !snapshotAfter) {
      return c.json({ error: 'Snapshot pengajuan perubahan tidak ditemukan.' }, 400);
    }

    const total = Number(reqRow.total || 0);
    const deltaTotal = Number(reqRow.delta_total ?? total);
    const nominalInput =
      body.nominal_dibayar !== undefined && body.nominal_dibayar !== null && body.nominal_dibayar !== ''
        ? parseInt(body.nominal_dibayar, 10)
        : total;
    if (!Number.isFinite(nominalInput) || nominalInput < 0 || (total > 0 && nominalInput <= 0) || (total === 0 && nominalInput !== 0)) {
      return c.json({ error: 'Nominal yang dibayarkan tidak valid.' }, 400);
    }

    let dompetId = typeof body.dompet_id === 'string' && body.dompet_id.trim() ? body.dompet_id.trim() : null;
    let dompet: any = null;
    let posTujuan: any = null;
    let posKelebihan: any = null;
    if (nominalInput > 0) {
      if (!dompetId) {
        const def = await db
          .prepare(`SELECT id FROM dompet WHERE aktif = 1 ORDER BY CASE WHEN id = 'dmp_bca_syariah' THEN 0 ELSE 1 END, urutan ASC LIMIT 1`)
          .first<{ id: string }>();
        dompetId = def?.id || 'dmp_bca_syariah';
      }
      dompet = await db.prepare(`SELECT id, nama FROM dompet WHERE id = ?`).bind(dompetId).first<any>();
      if (!dompet) return c.json({ error: 'Dompet kas tujuan tidak ditemukan.' }, 400);
      posTujuan = await db.prepare(`SELECT id, nama FROM kas_pos WHERE id = 'pos_pendaftaran'`).first<any>();
      posKelebihan = await db.prepare(`SELECT id FROM kas_pos WHERE id = 'pos_kelebihan_bayar'`).first<any>();
      if (!posTujuan?.id || !posKelebihan?.id) return c.json({ error: 'Pos pemasukan kas tidak ditemukan.' }, 500);
    }

    // Validasi ulang kondisi terkini sebelum klaim: stok, anggota, dan snapshot sewa.
    if (jenisPerubahan !== 'tambah_peserta') {
      const katalog = await getKatalogSewa(db);
      const finalSewa = Array.isArray(snapshotAfter?.sewa) ? snapshotAfter.sewa : [];
      const stokError = await validasiStokSewa(db, grup.id, finalSewa, katalog);
      if (stokError) return c.json({ error: stokError }, 409);

      const currentSewa = await getSewaLunasGrup(db, grup.id);
      const currentMap = new Map(currentSewa.map((item: any) => [item.addon_id, Number(item.qty || 0)]));
      const beforeMap = new Map((snapshotBefore?.sewa || []).map((item: any) => [item.addon_id, Number(item.qty || 0)]));
      const adjustmentIds = new Set((snapshotAfter?.penyesuaian_sewa || []).map((item: any) => item.addon_id));
      for (const addonId of adjustmentIds) {
        if ((currentMap.get(addonId) || 0) !== (beforeMap.get(addonId) || 0)) {
          return c.json(
            { error: 'Data barang sewa/paket sudah berubah sejak peserta mengajukan. Tolak pengajuan ini dan buat link perubahan baru agar snapshot terbaru.' },
            409
          );
        }
      }
    }
    if (jenisPerubahan === 'edit_peserta_paket') {
      const anggotaNowRes = await db.prepare(`SELECT id, nama FROM anggota WHERE grup_id = ?`).bind(grup.id).all<any>();
      const anggotaNow = new Map((anggotaNowRes.results || []).map((a: any) => [a.id, a]));
      for (const id of snapshotAfter?.hapus_anggota_ids || []) {
        if (!anggotaNow.has(id)) return c.json({ error: 'Ada peserta yang akan dikurangi sudah tidak ada. Buat link perubahan baru.' }, 409);
      }
      for (const change of snapshotAfter?.perubahan_nama || []) {
        const current = anggotaNow.get(change.anggota_id);
        if (!current || current.nama !== change.nama_lama) {
          return c.json({ error: 'Nama peserta sudah berubah sejak pengajuan. Buat link perubahan baru.' }, 409);
        }
      }
      const anggotaDetailRes = await db
        .prepare(`SELECT id, nama, peran, jenis_kelamin, usia, makan_dicover FROM anggota WHERE grup_id = ?`)
        .bind(grup.id)
        .all<any>();
      const anggotaDetail = new Map((anggotaDetailRes.results || []).map((a: any) => [a.id, a]));
      for (const change of snapshotAfter?.perubahan_anggota || []) {
        const current = anggotaDetail.get(change.anggota_id);
        const sebelum = change.sebelum || {};
        if (
          !current ||
          current.nama !== sebelum.nama ||
          current.peran !== sebelum.peran ||
          current.jenis_kelamin !== sebelum.jenis_kelamin ||
          Number(current.usia || 0) !== Number(sebelum.usia || 0) ||
          Boolean(current.makan_dicover) !== Boolean(sebelum.makan_dicover)
        ) {
          return c.json({ error: 'Data peserta sudah berubah sejak pengajuan. Buat link perubahan baru.' }, 409);
        }
      }
    }

    const selisih = nominalInput - total;
    const nominalPokok = selisih > 0 ? total : nominalInput;
    const nominalKelebihan = selisih > 0 ? selisih : 0;
    const tanggal = new Date().toISOString().slice(0, 10);
    const confirmedAt = new Date().toISOString();

    // Klaim status lebih dulu agar klik ganda / request bersamaan tidak menggandakan anggota.
    const claim = await db
      .prepare(
        `UPDATE perubahan_requests
         SET status = 'lunas', nominal_dibayar = ?, selisih_bayar = ?, alasan_tolak = NULL,
             confirmed_at = ?, confirmed_by = ?
         WHERE id = ? AND status = 'menunggu_verifikasi'`
      )
      .bind(nominalInput, selisih, confirmedAt, confirmedBy, requestId)
      .run();
    if (!claim.meta?.changes) {
      return c.json({ error: 'Permintaan sudah diproses admin lain.' }, 409);
    }

    try {
      const anggotaRes = await db
        .prepare(`SELECT id, nomor_peserta FROM anggota WHERE grup_id = ? ORDER BY created_at ASC`)
        .bind(grup.id)
        .all<any>();
      const existingAnggota = anggotaRes.results || [];

      let urutGrup: number | null = null;
      const nomorGrupMatch = String(grup.nomor_grup || '').match(/^[KN]-(\d+)$/i);
      if (nomorGrupMatch) urutGrup = parseInt(nomorGrupMatch[1], 10);
      if (!urutGrup) {
        for (const a of existingAnggota) {
          const m = String(a.nomor_peserta || '').match(/^[KN]-(\d+)-(\d+)$/i);
          if (m) {
            urutGrup = parseInt(m[1], 10);
            break;
          }
        }
      }
      if (!urutGrup) urutGrup = await ambilNomorUrutGrup(db, grup.tipe);

      let maxUrutAnggota = existingAnggota.length;
      for (const a of existingAnggota) {
        const m = String(a.nomor_peserta || '').match(/^[KN]-\d+-(\d+)$/i);
        if (m) maxUrutAnggota = Math.max(maxUrutAnggota, parseInt(m[1], 10));
      }

      const statements: D1PreparedStatement[] = [];
      const oldNominal = grup.nominal_dibayar === null || grup.nominal_dibayar === undefined
        ? Number(grup.grand_total || 0)
        : Number(grup.nominal_dibayar || 0);
      const newNominal = oldNominal + nominalInput;
      let newJumlahAnggota = existingAnggota.length;
      let newBiayaWajib = Number(grup.biaya_wajib || 0);
      let newBiayaAddon = Number(grup.biaya_addon || 0);

      const tambahPenyesuaianSewa = (adjustments: any[]) => {
        for (const adj of adjustments || []) {
          statements.push(
            db
              .prepare(
                `INSERT INTO pendaftaran_addons (
                  id, grup_id, addon_id, nama_item, qty, harga_satuan, subtotal,
                  sumber, perubahan_request_id, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 'perubahan_link', ?, ?)`
              )
              .bind(
                'pa_' + nanoid(12),
                grup.id,
                adj.addon_id,
                `Penyesuaian perubahan: ${adj.nama_item}`,
                adj.qty,
                adj.harga_satuan,
                adj.subtotal,
                requestId,
                confirmedAt
              )
          );
        }
      };

      if (jenisPerubahan === 'tambah_peserta') {
      items.forEach((item: any, idx: number) => {
        const anggotaId = item.anggota_id || 'mbr_' + nanoid(10);
        const nomorPeserta = formatNomorPeserta(grup.tipe, urutGrup!, maxUrutAnggota + idx + 1);
        const qrToken = 'qr_' + nanoid(12);
        statements.push(
          db
            .prepare(
              `INSERT INTO anggota (
                id, grup_id, nomor_peserta, nama, jenis_kelamin, peran, usia,
                catatan_medis, provinsi, kota, is_gratis, makan_dicover, qr_token, qr_code_url,
                sumber, sumber_perubahan_id, sumber_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'tambahan_link', ?, ?)`
            )
            .bind(
              anggotaId,
              grup.id,
              nomorPeserta,
              item.nama,
              item.jenis_kelamin,
              item.peran,
              item.usia,
              item.catatan_medis,
              item.provinsi,
              item.kota,
              item.is_gratis,
              item.makan_dicover,
              qrToken,
              `/api/peserta/qr/${qrToken}`,
              requestId,
              confirmedAt
            ),
          db.prepare(`UPDATE perubahan_items SET anggota_id = ? WHERE id = ?`).bind(anggotaId, item.id)
        );
      });

      newJumlahAnggota = existingAnggota.length + items.length;
      newBiayaWajib += deltaTotal;
      } else if (jenisPerubahan === 'ubah_sewa') {
        tambahPenyesuaianSewa(snapshotAfter?.penyesuaian_sewa || []);
        newBiayaAddon += deltaTotal;
      } else {
        const perubahanAnggota = snapshotAfter?.perubahan_anggota || [];
        if (perubahanAnggota.length > 0) {
          for (const change of perubahanAnggota) {
            const sesudah = change.sesudah || {};
            statements.push(
              db
                .prepare(
                  `UPDATE anggota
                   SET nama = ?, peran = ?, jenis_kelamin = ?, usia = ?, makan_dicover = ?,
                       is_gratis = ?, diubah_via_link_at = ?, diubah_perubahan_id = ?
                   WHERE id = ? AND grup_id = ?`
                )
                .bind(
                  sesudah.nama,
                  sesudah.peran,
                  sesudah.jenis_kelamin,
                  Number(sesudah.usia || 0),
                  sesudah.makan_dicover ? 1 : 0,
                  Number(sesudah.is_gratis || 0),
                  confirmedAt,
                  requestId,
                  change.anggota_id,
                  grup.id
                )
            );
          }
        } else {
          for (const change of snapshotAfter?.perubahan_nama || []) {
            statements.push(
              db.prepare(`UPDATE anggota SET nama = ?, diubah_via_link_at = ?, diubah_perubahan_id = ? WHERE id = ? AND grup_id = ?`).bind(change.nama_baru, confirmedAt, requestId, change.anggota_id, grup.id)
            );
          }
        }
        for (const anggotaId of snapshotAfter?.hapus_anggota_ids || []) {
          statements.push(
            db.prepare(`DELETE FROM scan_log WHERE anggota_id = ?`).bind(anggotaId),
            db.prepare(`DELETE FROM anggota WHERE id = ? AND grup_id = ?`).bind(anggotaId, grup.id)
          );
        }
        // Peserta baru dalam pengajuan campuran tambah/edit peserta.
        items.forEach((item: any, idx: number) => {
          const anggotaId = item.anggota_id || 'mbr_' + nanoid(10);
          const nomorPeserta = formatNomorPeserta(grup.tipe, urutGrup!, maxUrutAnggota + idx + 1);
          const qrToken = 'qr_' + nanoid(12);
          statements.push(
            db
              .prepare(
                `INSERT INTO anggota (
                  id, grup_id, nomor_peserta, nama, jenis_kelamin, peran, usia,
                  catatan_medis, provinsi, kota, is_gratis, makan_dicover, qr_token, qr_code_url,
                  sumber, sumber_perubahan_id, sumber_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'tambahan_link', ?, ?)`
              )
              .bind(
                anggotaId,
                grup.id,
                nomorPeserta,
                item.nama,
                item.jenis_kelamin,
                item.peran,
                item.usia,
                item.catatan_medis,
                item.provinsi,
                item.kota,
                item.is_gratis,
                item.makan_dicover,
                qrToken,
                `/api/peserta/qr/${qrToken}`,
                requestId,
                confirmedAt
              ),
            db.prepare(`UPDATE perubahan_items SET anggota_id = ? WHERE id = ?`).bind(anggotaId, item.id)
          );
        });
        tambahPenyesuaianSewa(snapshotAfter?.penyesuaian_sewa || []);
        newJumlahAnggota =
          existingAnggota.length - (snapshotAfter?.hapus_anggota_ids || []).length + items.length;
        newBiayaWajib += Number(snapshotAfter?.delta_peserta || 0);
        newBiayaAddon += Number(snapshotAfter?.delta_sewa || 0);
      }

      const newGrandTotal = Number(grup.grand_total || 0) + deltaTotal;
      statements.push(
        db
          .prepare(
            `UPDATE pendaftaran_grup
             SET jumlah_anggota = ?, biaya_wajib = ?, biaya_addon = ?, grand_total = ?,
                 nominal_dibayar = ?, selisih_bayar = ?,
                 nomor_grup = COALESCE(nomor_grup, ?)
             WHERE id = ?`
          )
          .bind(
            newJumlahAnggota,
            newBiayaWajib,
            newBiayaAddon,
            newGrandTotal,
            newNominal,
            newNominal - newGrandTotal,
            `${grup.tipe === 'keluarga' ? 'K' : 'N'}-${String(urutGrup).padStart(3, '0')}`,
            grup.id
          )
      );

      if (nominalInput > 0) {
        const existingKas = await db
          .prepare(
            `SELECT id FROM kas_transaksi
             WHERE perubahan_request_id = ? AND reversal_of IS NULL
               AND id NOT IN (SELECT reversal_of FROM kas_transaksi WHERE reversal_of IS NOT NULL)
             LIMIT 1`
          )
          .bind(requestId)
          .first();
        if (!existingKas) {
          const label = grup.pic_nama || grup.nomor_grup || grup.id;
          if (nominalPokok > 0) {
            statements.push(
              db
                .prepare(
                  `INSERT INTO kas_transaksi (
                    id, tipe, pos_id, dompet_id, nominal, keterangan, grup_id,
                    perubahan_request_id, tanggal, created_by
                  ) VALUES (?, 'pemasukan', ?, ?, ?, ?, ?, ?, ?, ?)`
                )
                .bind(
                  'kas_' + nanoid(10),
                  posTujuan.id,
                  dompetId,
                  nominalPokok,
                  `${jenisLabel} ${grup.nomor_grup || ''} - ${label}`.trim(),
                  grup.id,
                  requestId,
                  tanggal,
                  confirmedBy
                )
            );
          }
          if (nominalKelebihan > 0) {
            statements.push(
              db
                .prepare(
                  `INSERT INTO kas_transaksi (
                    id, tipe, pos_id, dompet_id, nominal, keterangan, grup_id,
                    perubahan_request_id, tanggal, created_by
                  ) VALUES (?, 'pemasukan', ?, ?, ?, ?, ?, ?, ?, ?)`
                )
                .bind(
                  'kas_' + nanoid(10),
                  posKelebihan.id,
                  dompetId,
                  nominalKelebihan,
                  `Kelebihan bayar ${jenisLabel.toLowerCase()} ${grup.nomor_grup || ''} - ${label}`.trim(),
                  grup.id,
                  requestId,
                  tanggal,
                  confirmedBy
                )
            );
          }
        }
      }

      await db.batch(statements);
    } catch (applyErr) {
      await db
        .prepare(
          `UPDATE perubahan_requests
           SET status = 'menunggu_verifikasi', nominal_dibayar = NULL, selisih_bayar = 0,
               confirmed_at = NULL, confirmed_by = NULL
           WHERE id = ? AND status = 'lunas' AND confirmed_at = ?`
        )
        .bind(requestId, confirmedAt)
        .run()
        .catch(() => undefined);
      throw applyErr;
    }

    const updatedReq = await db.prepare(`SELECT * FROM perubahan_requests WHERE id = ?`).bind(requestId).first<any>();
    const wa = await buildPerubahanWa(db, c.env.PESERTA_BASE_URL, updatedReq, grup, items, 'lunas');
    return c.json({
      success: true,
      message: `${jenisLabel} disetujui dan diterapkan. ${Number(reqRow.refund_nominal || 0) > 0 ? 'Selisih dicatat sebagai kewajiban refund/saldo kredit menunggu keputusan admin.' : 'Kas dicatat bila ada pembayaran.'}`,
      wa_url: wa.wa_url,
      nominal_dibayar: nominalInput,
      selisih_bayar: selisih,
      dompet: dompet?.nama || null,
      pos: posTujuan?.nama || null,
    });
  } catch (err: any) {
    console.error('Error konfirmasi perubahan:', err);
    return c.json({ error: 'Gagal mengonfirmasi perubahan: ' + err.message }, 500);
  }
});

/**
 * PATCH /api/admin/perubahan-requests/:requestId/refund
 * Multipart: metode (transfer|tunai|saldo_kredit), nominal, dompet_id,
 * catatan, bukti (opsional). Hanya untuk perubahan disetujui yang selisihnya
 * menguntungkan peserta dan masih menunggu keputusan admin.
 */
adminRoutes.patch('/perubahan-requests/:requestId/refund', requirePermission('peserta'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'Database tidak terhubung' }, 500);

  const requestId = c.req.param('requestId');
  const user = c.get('user');
  const processedBy = user?.nama || user?.username || 'Panitia';
  const body = await c.req.parseBody().catch(() => ({} as Record<string, unknown>));
  const metode = String(body['metode'] || 'transfer');
  const catatan = typeof body['catatan'] === 'string' && body['catatan'].trim() ? body['catatan'].trim() : null;

  try {
    const reqRow = await db.prepare(`SELECT * FROM perubahan_requests WHERE id = ?`).bind(requestId).first<any>();
    if (!reqRow) return c.json({ error: 'Pengajuan perubahan tidak ditemukan' }, 404);
    if (reqRow.status !== 'lunas' || reqRow.refund_status !== 'menunggu_keputusan_admin') {
      return c.json({ error: 'Refund/saldo kredit tidak menunggu keputusan admin untuk pengajuan ini.' }, 409);
    }
    if (!['transfer', 'tunai', 'saldo_kredit'].includes(metode)) {
      return c.json({ error: 'Metode refund harus transfer, tunai, atau saldo_kredit.' }, 400);
    }

    const kewajiban = Number(reqRow.refund_nominal || 0);
    const nominalRaw = body['nominal'];
    const nominal = nominalRaw === undefined || nominalRaw === null || nominalRaw === ''
      ? kewajiban
      : parseInt(String(nominalRaw), 10);
    if (!Number.isFinite(nominal) || nominal <= 0 || nominal > kewajiban) {
      return c.json({ error: `Nominal refund harus 1 sampai ${kewajiban}.` }, 400);
    }

    const grup = await db.prepare(`SELECT * FROM pendaftaran_grup WHERE id = ?`).bind(reqRow.grup_id).first<any>();
    if (!grup) return c.json({ error: 'Grup terkait tidak ditemukan' }, 404);

    let dompetId = typeof body['dompet_id'] === 'string' && body['dompet_id'].trim() ? body['dompet_id'].trim() : null;
    let dompet: any = null;
    let posPengeluaran: any = null;
    if (metode !== 'saldo_kredit') {
      if (!dompetId) {
        const def = await db
          .prepare(`SELECT id FROM dompet WHERE aktif = 1 ORDER BY CASE WHEN id = 'dmp_bca_syariah' THEN 0 ELSE 1 END, urutan ASC LIMIT 1`)
          .first<{ id: string }>();
        dompetId = def?.id || 'dmp_bca_syariah';
      }
      dompet = await db.prepare(`SELECT id, nama FROM dompet WHERE id = ?`).bind(dompetId).first<any>();
      if (!dompet) return c.json({ error: 'Dompet kas sumber refund tidak ditemukan.' }, 400);
      posPengeluaran = await db
        .prepare(`SELECT id, nama FROM kas_pos WHERE tipe = 'pengeluaran' AND aktif = 1 ORDER BY CASE WHEN id = 'pos_lain_lain' THEN 0 ELSE 1 END, urutan ASC LIMIT 1`)
        .first<any>();
      if (!posPengeluaran) return c.json({ error: 'Pos pengeluaran kas tidak ditemukan.' }, 500);
    }

    let refundBuktiUrl: string | null = null;
    const bukti = body['bukti'];
    if (bukti && typeof bukti !== 'string') {
      const file = bukti as File;
      const allowedTypes = ['image/jpeg', 'image/png', 'image/jpg', 'image/webp'];
      if (!allowedTypes.includes(file.type)) return c.json({ error: 'Format bukti refund harus JPG, PNG, atau WEBP.' }, 400);
      if (file.size > 5 * 1024 * 1024) return c.json({ error: 'Ukuran file bukti refund maksimal 5MB.' }, 400);
      let ext = 'jpg';
      if (file.type === 'image/png') ext = 'png';
      else if (file.type === 'image/webp') ext = 'webp';
      const storageKey = `bukti-refund-perubahan/${reqRow.id}.${ext}`;
      await new StorageService(c.env.STORAGE).upload(storageKey, await file.arrayBuffer(), file.type);
      refundBuktiUrl = `/api/peserta/screenshot/${encodeURIComponent(storageKey)}`;
    }

    const processedAt = new Date().toISOString();
    const refundStatusBaru = metode === 'saldo_kredit' ? 'saldo_kredit' : 'selesai';
    const claim = await db
      .prepare(
        `UPDATE perubahan_requests
         SET refund_status = ?, refund_metode = ?, refund_catatan = ?, refund_bukti_url = ?,
             refund_processed_at = ?, refund_processed_by = ?
         WHERE id = ? AND status = 'lunas' AND refund_status = 'menunggu_keputusan_admin'`
      )
      .bind(refundStatusBaru, metode, catatan, refundBuktiUrl, processedAt, processedBy, requestId)
      .run();
    if (!claim.meta?.changes) return c.json({ error: 'Refund sudah diproses admin lain.' }, 409);

    try {
      const statements: D1PreparedStatement[] = [];
      if (metode !== 'saldo_kredit') {
        const jenisLabel = LABEL_JENIS_PERUBAHAN[(reqRow.jenis || 'tambah_peserta') as JenisPerubahan] || 'Perubahan';
        statements.push(
          db
            .prepare(
              `INSERT INTO kas_transaksi (
                id, tipe, pos_id, dompet_id, nominal, keterangan, grup_id,
                perubahan_request_id, tanggal, created_by
              ) VALUES (?, 'pengeluaran', ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .bind(
              'kas_' + nanoid(10),
              posPengeluaran.id,
              dompetId,
              nominal,
              `Refund ${jenisLabel} ${grup.nomor_grup || ''} - ${grup.pic_nama || grup.id}`.trim(),
              grup.id,
              requestId,
              processedAt.slice(0, 10),
              processedBy
            )
        );

        const oldNominal = grup.nominal_dibayar === null || grup.nominal_dibayar === undefined
          ? Number(grup.grand_total || 0)
          : Number(grup.nominal_dibayar || 0);
        const newNominal = oldNominal - nominal;
        statements.push(
          db
            .prepare(`UPDATE pendaftaran_grup SET nominal_dibayar = ?, selisih_bayar = ? WHERE id = ?`)
            .bind(newNominal, newNominal - Number(grup.grand_total || 0), grup.id)
        );
      }
      if (statements.length) await db.batch(statements);
    } catch (applyErr) {
      await db
        .prepare(
          `UPDATE perubahan_requests
           SET refund_status = 'menunggu_keputusan_admin', refund_metode = NULL, refund_catatan = NULL,
               refund_bukti_url = NULL, refund_processed_at = NULL, refund_processed_by = NULL
           WHERE id = ? AND refund_processed_at = ?`
        )
        .bind(requestId, processedAt)
        .run()
        .catch(() => undefined);
      throw applyErr;
    }

    return c.json({
      success: true,
      message: metode === 'saldo_kredit'
        ? 'Selisih dicatat sebagai saldo kredit peserta.'
        : 'Refund dicatat sebagai pengeluaran kas dan bukti masuk chat bukti transfer.',
      refund_status: refundStatusBaru,
      nominal,
      dompet: dompet?.nama || null,
      pos: posPengeluaran?.nama || null,
    });
  } catch (err: any) {
    console.error('Error proses refund perubahan:', err);
    return c.json({ error: 'Gagal memproses refund/saldo kredit: ' + err.message }, 500);
  }
});

/**
 * PATCH /api/admin/perubahan-requests/:requestId/tolak
 */
adminRoutes.patch('/perubahan-requests/:requestId/tolak', requirePermission('peserta'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'Database tidak terhubung' }, 500);

  const requestId = c.req.param('requestId');
  const user = c.get('user');
  const confirmedBy = user?.nama || user?.username || 'Panitia';
  const body = await c.req.json().catch(() => ({}));
  const alasan =
    typeof body.alasan_tolak === 'string' && body.alasan_tolak.trim()
      ? body.alasan_tolak.trim()
      : 'Bukti pembayaran tidak valid atau nominal tidak sesuai.';
  try {
    // Penolakan membatalkan calon refund: refund_status kembali terminal
    // 'tidak_ada' (satu-satunya nilai terminal yang diizinkan CHECK),
    // refund_nominal dipertahankan sebagai riwayat nominal pengajuan.
    const result = await db
      .prepare(
        `UPDATE perubahan_requests
         SET status = 'ditolak', alasan_tolak = ?, refund_status = 'tidak_ada',
             confirmed_at = ?, confirmed_by = ?
         WHERE id = ? AND status = 'menunggu_verifikasi'`
      )
      .bind(alasan, new Date().toISOString(), confirmedBy, requestId)
      .run();
    if (!result.meta?.changes) {
      return c.json({ error: 'Permintaan tidak ditemukan atau tidak menunggu verifikasi.' }, 409);
    }
    return c.json({ success: true, message: 'Pengajuan perubahan ditolak. Bila penolakan karena bukti, peserta dapat unggah ulang bukti selama link belum kedaluwarsa; bila isi perubahan tidak disetujui, buat link baru untuk pengajuan revisi.' });
  } catch (err: any) {
    return c.json({ error: 'Gagal menolak perubahan: ' + err.message }, 500);
  }
});

/**
 * DELETE /api/admin/perubahan-requests/:requestId
 * Hapus permintaan yang belum lunas.
 */
adminRoutes.delete('/perubahan-requests/:requestId', requirePermission('peserta'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'Database tidak terhubung' }, 500);

  const requestId = c.req.param('requestId');
  try {
    const reqRow = await db.prepare(`SELECT * FROM perubahan_requests WHERE id = ?`).bind(requestId).first<any>();
    if (!reqRow) return c.json({ error: 'Permintaan perubahan tidak ditemukan' }, 404);
    if (reqRow.status === 'lunas') {
      return c.json({ error: 'Pengajuan perubahan yang sudah disetujui/LUNAS tidak dapat dihapus.' }, 400);
    }
    for (const buktiUrl of [reqRow.bukti_url, reqRow.refund_bukti_url]) {
      if (!buktiUrl) continue;
      const match = String(buktiUrl).match(/\/api\/peserta\/screenshot\/(.+)$/);
      if (match) await new StorageService(c.env.STORAGE).delete(decodeURIComponent(match[1])).catch(() => undefined);
    }
    await db.batch([
      db.prepare(`DELETE FROM perubahan_items WHERE request_id = ?`).bind(requestId),
      db.prepare(`DELETE FROM perubahan_requests WHERE id = ?`).bind(requestId),
    ]);
    return c.json({ success: true, message: 'Pengajuan perubahan berhasil dihapus.' });
  } catch (err: any) {
    return c.json({ error: 'Gagal menghapus perubahan: ' + err.message }, 500);
  }
});


/**
 * GET /api/admin/feedback
 * Rekap feedback peserta per anggota (panitia tahu siapa, peserta tidak saling tahu)
 */
adminRoutes.get('/feedback', requirePermission('peserta'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'Database tidak terhubung' }, 500);
  try {
    await db.prepare(`CREATE TABLE IF NOT EXISTS feedback_peserta (
      anggota_id TEXT PRIMARY KEY, grup_id TEXT NOT NULL,
      rating_acara INTEGER, rating_konsumsi INTEGER, rating_tenda INTEGER,
      rating_panitia INTEGER, rating_fasilitas INTEGER,
      kesan TEXT, saran TEXT, ikut_lagi TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`).run();
    const res = await db.prepare(
      `SELECT f.*, a.nama, a.nomor_peserta, a.peran, a.usia,
              g.nomor_grup, g.pic_nama,
              (SELECT GROUP_CONCAT(k.kode, ', ') FROM kavling k WHERE k.grup_id = g.id) AS kavling
       FROM feedback_peserta f
       JOIN anggota a ON a.id = f.anggota_id
       JOIN pendaftaran_grup g ON g.id = f.grup_id
       ORDER BY f.updated_at DESC`
    ).all<any>();
    const data = res.results || [];
    const totalAnggota: any = await db.prepare(
      `SELECT COUNT(*) AS total FROM anggota a JOIN pendaftaran_grup g ON g.id = a.grup_id
       WHERE g.status NOT IN ('draft','ditolak')`
    ).first();
    const rata = (key: string) => {
      const vals = data.map((d: any) => d[key]).filter((v: any) => v != null);
      return vals.length ? Math.round((vals.reduce((a: number, b: number) => a + b, 0) / vals.length) * 10) / 10 : null;
    };
    const belumRes = await db.prepare(
      `SELECT a.id, a.nama, a.nomor_peserta, a.peran, a.usia,
              g.nomor_grup, g.pic_nama, g.pic_whatsapp,
              (SELECT GROUP_CONCAT(k.kode, ', ') FROM kavling k WHERE k.grup_id = g.id) AS kavling
       FROM anggota a
       JOIN pendaftaran_grup g ON g.id = a.grup_id
       LEFT JOIN feedback_peserta f ON f.anggota_id = a.id
       WHERE f.anggota_id IS NULL AND g.status NOT IN ('draft','ditolak')
       ORDER BY g.nomor_grup ASC, a.nomor_peserta ASC`
    ).all<any>();
    return c.json({
      success: true,
      data,
      belum: belumRes.results || [],
      ringkasan: {
        total_feedback: data.length,
        total_anggota: totalAnggota?.total || 0,
        rating_acara: rata('rating_acara'),
        rating_konsumsi: rata('rating_konsumsi'),
        rating_tenda: rata('rating_tenda'),
        rating_panitia: rata('rating_panitia'),
        rating_fasilitas: rata('rating_fasilitas'),
        ikut_lagi: {
          ya: data.filter((d: any) => d.ikut_lagi === 'ya').length,
          mungkin: data.filter((d: any) => d.ikut_lagi === 'mungkin').length,
          tidak: data.filter((d: any) => d.ikut_lagi === 'tidak').length,
        },
      },
    });
  } catch (err: any) {
    return c.json({ error: 'Gagal memuat feedback: ' + err.message }, 500);
  }
});
