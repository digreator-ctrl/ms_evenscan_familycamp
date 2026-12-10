export const SETTINGS_PERMISSION_IDS = [
  'profil',
  'addon',
  'rbac',
  'kuota',
  'pembayaran',
  'template_wa',
] as const;

export interface StoredAdminUser {
  id: string;
  username: string;
  nama: string;
  role: string;
  permissions?: string[];
}

export function readStoredUser(): StoredAdminUser | null {
  try {
    const raw = localStorage.getItem('user');
    if (raw) return JSON.parse(raw) as StoredAdminUser;
  } catch {
    /* ignore */
  }
  return null;
}

export function getUserPermissions(): string[] {
  const user = readStoredUser();
  if (!user) return [];
  if (user.role === 'superadmin') {
    return ['dashboard', 'peserta', 'scanner', 'keuangan', ...SETTINGS_PERMISSION_IDS];
  }
  if (Array.isArray(user.permissions)) {
    return user.permissions;
  }
  if (user.role === 'bendahara') return ['dashboard', 'keuangan', 'profil'];
  if (user.role === 'scanner') return ['scanner', 'profil'];
  if (user.role === 'panitia') return ['dashboard', 'peserta', 'scanner', 'profil'];
  return [];
}

export function hasPermission(permission: string): boolean {
  const user = readStoredUser();
  if (!user) return false;
  if (user.role === 'superadmin') return true;
  return getUserPermissions().includes(permission);
}

export function hasAnyPermission(permissions: readonly string[]): boolean {
  return permissions.some((p) => hasPermission(p));
}

export function getFirstAllowedPath(): string {
  if (hasPermission('dashboard')) return '/';
  if (hasPermission('peserta')) return '/peserta';
  if (hasPermission('scanner')) return '/scanner';
  if (hasPermission('keuangan')) return '/keuangan';
  if (hasAnyPermission(SETTINGS_PERMISSION_IDS)) return '/pengaturan';
  return '/pengaturan?sub=profil';
}
