import type { D1Database } from '@cloudflare/workers-types';

export interface StoredRoleDefinition {
  id: string;
  nama: string;
  deskripsi: string;
  isDefault?: boolean;
  permissions: string[];
}

export const ALL_PERMISSION_IDS: string[] = [
  'dashboard',
  'peserta',
  'scanner',
  'keuangan',
  'profil',
  'addon',
  'rbac',
  'kuota',
  'pembayaran',
  'template_wa',
];

export const DEFAULT_RBAC_ROLES: StoredRoleDefinition[] = [
  {
    id: 'superadmin',
    nama: 'Superadmin',
    deskripsi: 'Akses administrator tertinggi dengan wewenang mutlak atas seluruh modul dan manajemen RBAC.',
    isDefault: true,
    permissions: ALL_PERMISSION_IDS,
  },
  {
    id: 'panitia',
    nama: 'Panitia',
    deskripsi: 'Mengelola pendaftaran grup, verifikasi pembayaran, dan operasional acara harian.',
    isDefault: true,
    permissions: ['dashboard', 'peserta', 'scanner', 'profil'],
  },
  {
    id: 'scanner',
    nama: 'Scanner',
    deskripsi: 'Petugas lapangan khusus yang bertugas memindai QR code tiket peserta di pintu masuk.',
    isDefault: true,
    permissions: ['scanner', 'profil'],
  },
  {
    id: 'bendahara',
    nama: 'Bendahara',
    deskripsi: 'Mengelola buku kas, dompet rekening, dan laporan keuangan LPJ acara.',
    isDefault: true,
    permissions: ['dashboard', 'keuangan', 'profil'],
  },
];

const RBAC_SETTINGS_KEY = 'rbac_roles';

/**
 * Membaca daftar definisi role & permissions dari app_settings.
 * Jika belum pernah disimpan, mengembalikan DEFAULT_RBAC_ROLES.
 */
export async function getRbacRoles(db: D1Database | undefined): Promise<StoredRoleDefinition[]> {
  if (!db) return DEFAULT_RBAC_ROLES;
  try {
    const row = await db
      .prepare(`SELECT value FROM app_settings WHERE key = ?`)
      .bind(RBAC_SETTINGS_KEY)
      .first<{ value: string }>();
    if (!row?.value) return DEFAULT_RBAC_ROLES;
    const parsed = JSON.parse(row.value);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch (err) {
    console.warn('[RBAC] Gagal membaca rbac_roles dari app_settings:', err);
  }
  return DEFAULT_RBAC_ROLES;
}

/**
 * Menyimpan daftar definisi role & permissions ke app_settings.
 */
export async function saveRbacRoles(db: D1Database, roles: StoredRoleDefinition[]): Promise<void> {
  await db
    .prepare(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES (?, ?, CURRENT_TIMESTAMP)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP`
    )
    .bind(RBAC_SETTINGS_KEY, JSON.stringify(roles))
    .run();
}

/**
 * Menyelesaikan daftar permission efektif untuk sebuah role.
 * Superadmin selalu memperoleh seluruh permission.
 */
export async function resolveUserPermissions(db: D1Database | undefined, role: string): Promise<string[]> {
  const normalized = (role || '').trim();
  if (!normalized) return [];
  if (normalized === 'superadmin') return ALL_PERMISSION_IDS;

  const roles = await getRbacRoles(db);
  const found = roles.find(
    (r) => r.id === normalized || r.nama.toLowerCase() === normalized.toLowerCase()
  );
  if (found && Array.isArray(found.permissions)) {
    return found.permissions;
  }

  const fallback = DEFAULT_RBAC_ROLES.find(
    (r) => r.id === normalized || r.nama.toLowerCase() === normalized.toLowerCase()
  );
  return fallback ? fallback.permissions : [];
}
