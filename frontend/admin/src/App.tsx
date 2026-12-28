import { Refine } from '@refinedev/core';
import { BrowserRouter, Routes, Route, Navigate, useParams } from 'react-router-dom';
import type { ReactNode } from 'react';
import dataProvider from '@refinedev/simple-rest';
import { Login } from './pages/login';
import { Peserta } from './pages/peserta';
import { Scanner } from './pages/scanner';
import { ScannerGrup } from './pages/scanner-grup';
import { Dashboard } from './pages/dashboard';
import { SewaDetail } from './pages/sewa-detail';
import { RiwayatKesehatanDetail } from './pages/riwayat-kesehatan';
import { RiwayatDetail } from './pages/riwayat-detail';
import { Pengaturan } from './pages/pengaturan';
import { KelolaAddon } from './pages/kelola-addon';
import { Keuangan } from './pages/keuangan';
import { Layout } from './components/Layout';
import { AuthGuard } from './components/AuthGuard';
import { getFirstAllowedPath, hasAnyPermission, SETTINGS_PERMISSION_IDS } from './utils/rbac';

import { API_URL } from './utils/api';

function RedirectAnggota() {
  const { id } = useParams();
  return <Navigate to={`/peserta/anggota/${id}`} replace />;
}

function PermissionGuard({
  anyOf,
  children,
}: {
  anyOf: readonly string[];
  children: ReactNode;
}) {
  if (!hasAnyPermission(anyOf)) {
    const fallback = getFirstAllowedPath();
    if (!hasAnyPermission(anyOf) && fallback === window.location.pathname + window.location.search) {
      return (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center text-sm text-rose-800 font-semibold">
          Anda tidak memiliki izin untuk mengakses halaman ini.
        </div>
      );
    }
    return <Navigate to={fallback} replace />;
  }
  return <>{children}</>;
}

function App() {
  return (
    <BrowserRouter>
      <Refine
        dataProvider={dataProvider(API_URL)}
        resources={[
          {
            name: 'grup',
            list: '/peserta',
          },
        ]}
      >
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route element={<AuthGuard />}>
            {/* Scanner layar penuh & halaman aksi grup di luar Layout utama */}
            <Route
              path="/scanner"
              element={
                <PermissionGuard anyOf={['scanner']}>
                  <Scanner />
                </PermissionGuard>
              }
            />
            <Route
              path="/scanner/grup"
              element={
                <PermissionGuard anyOf={['scanner']}>
                  <ScannerGrup />
                </PermissionGuard>
              }
            />

            <Route element={<Layout />}>
              <Route
                path="/"
                element={
                  <PermissionGuard anyOf={['dashboard']}>
                    <Dashboard />
                  </PermissionGuard>
                }
              />
              <Route
                path="/dashboard/sewa-detail"
                element={
                  <PermissionGuard anyOf={['dashboard']}>
                    <SewaDetail />
                  </PermissionGuard>
                }
              />
              <Route
                path="/dashboard/riwayat-kesehatan-detail"
                element={
                  <PermissionGuard anyOf={['dashboard']}>
                    <RiwayatKesehatanDetail />
                  </PermissionGuard>
                }
              />
              <Route
                path="/peserta"
                element={
                  <PermissionGuard anyOf={['peserta']}>
                    <Peserta />
                  </PermissionGuard>
                }
              />
              <Route
                path="/peserta/anggota/:id"
                element={
                  <PermissionGuard anyOf={['peserta']}>
                    <RiwayatDetail />
                  </PermissionGuard>
                }
              />
              <Route
                path="/kelola-addon"
                element={
                  <PermissionGuard anyOf={['addon']}>
                    <KelolaAddon />
                  </PermissionGuard>
                }
              />
              <Route
                path="/keuangan"
                element={
                  <PermissionGuard anyOf={['keuangan']}>
                    <Keuangan />
                  </PermissionGuard>
                }
              />
              <Route
                path="/pengaturan"
                element={
                  <PermissionGuard anyOf={SETTINGS_PERMISSION_IDS}>
                    <Pengaturan />
                  </PermissionGuard>
                }
              />
              <Route path="/feedback" element={<Navigate to="/peserta?tab=feedback" replace />} />
              {/* Redirect rute lama */}
              <Route path="/verifikasi" element={<Navigate to="/peserta" replace />} />
              <Route path="/riwayat-scan" element={<Navigate to="/peserta?tab=individu" replace />} />
              <Route path="/riwayat-scan/:id" element={<RedirectAnggota />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </Refine>
    </BrowserRouter>
  );
}

export default App;
