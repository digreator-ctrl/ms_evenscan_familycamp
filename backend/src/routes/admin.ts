import { Hono } from 'hono';
import { nanoid } from 'nanoid';
import { authMiddleware, createAdminToken, getJwtSecret, requireRole, requirePermission, AdminJwtPayload } from '../middlewares/auth';
import { getRbacRoles, saveRbacRoles, resolveUserPermissions } from '../services/rbac';
import { WALinkService, renderWaTemplate, ensureWaLtr } from '../services/wa-link';
import { verifyPassword, hashPassword } from '../services/auth-helper';
import { StorageService } from '../services/storage';
import { getKategoriUsia, getKategoriUsiaLabel, isBerbayar, KATEGORI_USIA } from '../services/peserta-rules';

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

    // Sertakan preview anggota ringkas
    const enriched = [];
    for (const g of groups) {
      const anggotaRes = await db
        .prepare(`SELECT id, nama, peran, jenis_kelamin, usia, ukuran_kaos, catatan_medis, is_gratis, qr_token, status_hadir FROM anggota WHERE grup_id = ? ORDER BY created_at ASC`)
        .bind(g.id)
        .all();
      enriched.push({
        ...g,
        anggota: anggotaRes.results || [],
      });
    }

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

    return c.json({
      data: {
        ...grup,
        anggota: anggotaRes.results || [],
        addons: addonsRes.results || [],
        addon_orders: addonOrders,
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
         WHERE grup_id = ? AND addon_order_id IS NULL AND reversal_of IS NULL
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
         WHERE grup_id = ? AND addon_order_id IS NULL AND dibatalkan = 0 AND reversal_of IS NULL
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
        a.ukuran_kaos,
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
    if (ids.length > 0) {
      const placeholders = ids.map(() => '?').join(',');
      const scanRes = await db
        .prepare(`SELECT anggota_id, sesi FROM scan_log WHERE anggota_id IN (${placeholders})`)
        .bind(...ids)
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

    return c.json({
      data: {
        ...anggota,
        kategori_usia: getKategoriUsia(anggota.usia),
        kategori_usia_label: getKategoriUsiaLabel(anggota.usia),
        scan_log: scanLogRes.results || [],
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
