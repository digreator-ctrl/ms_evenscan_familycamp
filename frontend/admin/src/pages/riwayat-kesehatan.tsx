import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { API_URL } from '../utils/api';

interface PesertaKesehatan {
  id: string;
  nama: string;
  catatan_medis: string | null;
  nomor_grup?: string | null;
  pic_nama?: string | null;
}

type FilterKesehatan = 'semua' | 'sudah' | 'belum';

function sudahInput(d: PesertaKesehatan): boolean {
  return Boolean(d.catatan_medis?.trim());
}

function useDataKesehatan() {
  const [data, setData] = useState<PesertaKesehatan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const token = localStorage.getItem('token');
        const res = await fetch(`${API_URL}/api/absensi/riwayat-kesehatan`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        setData(json.data || []);
        setError(null);
      } catch (err) {
        console.error('Gagal memuat riwayat kesehatan:', err);
        setError('Gagal memuat riwayat kesehatan. Pastikan sesi login masih valid.');
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  const jumlahSudah = useMemo(() => data.filter(sudahInput).length, [data]);
  const jumlahBelum = data.length - jumlahSudah;

  return { data, loading, error, jumlahSudah, jumlahBelum };
}

function escapeCsv(nilai: string | number): string {
  const teks = String(nilai ?? '');
  return /[",\n;]/.test(teks) ? `"${teks.replace(/"/g, '""')}"` : teks;
}

function escapeHtml(teks: string): string {
  return teks
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function IsiRiwayat({ catatan }: { catatan: string | null }) {
  const teks = catatan?.trim();
  if (!teks) {
    return <span className="text-slate-400">Tidak ada riwayat kesehatan yang dicatat.</span>;
  }
  return <span className="font-semibold text-rose-700">{teks}</span>;
}

function BadgeStatus({ sudah }: { sudah: boolean }) {
  return sudah ? (
    <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 border border-emerald-200">
      Sudah Input
    </span>
  ) : (
    <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700 border border-amber-200">
      Belum Input
    </span>
  );
}

function Memuat() {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-xs">
      <div className="w-8 h-8 border-3 border-[#06305d] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
      <p className="text-xs text-slate-500 font-medium">Memuat riwayat kesehatan...</p>
    </div>
  );
}

function PesanError({ error }: { error: string }) {
  return (
    <div className="rounded-xl border border-rose-200 bg-rose-50 text-rose-800 text-xs font-semibold px-3 py-2">
      {error}
    </div>
  );
}

/**
 * Isi tab Riwayat Kesehatan pada dashboard: hanya rekapan jumlah yang
 * sudah/belum menginput kolom riwayat, plus tombol ke halaman detail.
 */
export function RiwayatKesehatanRingkas() {
  const { data, loading, error, jumlahSudah, jumlahBelum } = useDataKesehatan();

  if (loading) return <Memuat />;
  if (error) return <PesanError error={error} />;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
        <div className="border rounded-2xl p-4 sm:p-5 shadow-xs bg-emerald-50/70 border-emerald-200 text-emerald-950">
          <span className="text-xs font-bold uppercase tracking-wider opacity-70">
            Sudah Input Riwayat
          </span>
          <span className="block text-2xl sm:text-3xl font-black mt-1 leading-tight tabular-nums">
            {jumlahSudah}
          </span>
          <p className="text-[11px] opacity-70 mt-1">
            dari {data.length} peserta terdaftar
          </p>
        </div>
        <div className="border rounded-2xl p-4 sm:p-5 shadow-xs bg-amber-50/70 border-amber-200 text-amber-950">
          <span className="text-xs font-bold uppercase tracking-wider opacity-70">
            Belum Input Riwayat
          </span>
          <span className="block text-2xl sm:text-3xl font-black mt-1 leading-tight tabular-nums">
            {jumlahBelum}
          </span>
          <p className="text-[11px] opacity-70 mt-1">
            dari {data.length} peserta terdaftar
          </p>
        </div>
      </div>

      <Link
        to="/dashboard/riwayat-kesehatan-detail"
        className="inline-flex w-full sm:w-auto min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#06305d] px-4 text-xs font-bold text-white transition hover:bg-[#0a4479]"
      >
        Lihat Detail Riwayat Kesehatan per Peserta
        <span aria-hidden="true">&rarr;</span>
      </Link>
    </div>
  );
}

/**
 * Halaman detail riwayat kesehatan: card per peserta berisi riwayatnya,
 * dengan filter Semua / Sudah Input / Belum Input.
 */
export function RiwayatKesehatanDetail() {
  const { data, loading, error, jumlahSudah, jumlahBelum } = useDataKesehatan();
  const [filter, setFilter] = useState<FilterKesehatan>('semua');
  const [cari, setCari] = useState('');
  const [menuFilter, setMenuFilter] = useState(false);
  const [menuExport, setMenuExport] = useState(false);

  const dataTampil = useMemo(() => {
    const kata = cari.trim().toLowerCase();
    return data.filter((d) => {
      if (filter === 'sudah' && !sudahInput(d)) return false;
      if (filter === 'belum' && sudahInput(d)) return false;
      if (!kata) return true;
      return (
        d.nama.toLowerCase().includes(kata) ||
        (d.nomor_grup || '').toLowerCase().includes(kata) ||
        (d.pic_nama || '').toLowerCase().includes(kata)
      );
    });
  }, [data, filter, cari]);

  const exportCsv = () => {
    const header = ['Nama Peserta', 'Kode Grup', 'Penanggung Jawab', 'Status Input', 'Riwayat Kesehatan'];
    const baris = dataTampil.map((d) =>
      [
        d.nama,
        d.nomor_grup || '',
        d.pic_nama || '',
        sudahInput(d) ? 'Sudah Input' : 'Belum Input',
        d.catatan_medis?.trim() || '',
      ]
        .map(escapeCsv)
        .join(',')
    );
    const isi = '\ufeff' + [header.join(','), ...baris].join('\r\n');
    const url = URL.createObjectURL(new Blob([isi], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'detail-riwayat-kesehatan.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportPdf = () => {
    const jendela = window.open('', '_blank');
    if (!jendela) {
      alert('Jendela cetak diblokir browser. Izinkan pop-up untuk halaman ini, lalu coba lagi.');
      return;
    }
    const tanggal = new Date().toLocaleString('id-ID');
    const baris = dataTampil
      .map(
        (d, i) => `<tr>
          <td>${i + 1}</td>
          <td>${escapeHtml(d.nama)}</td>
          <td>${escapeHtml(d.nomor_grup || '-')}</td>
          <td>${escapeHtml(d.pic_nama || '-')}</td>
          <td>${sudahInput(d) ? 'Sudah Input' : 'Belum Input'}</td>
          <td>${escapeHtml(d.catatan_medis?.trim() || '-')}</td>
        </tr>`
      )
      .join('');
    jendela.document.write(`<!DOCTYPE html>
<html lang="id"><head><meta charset="utf-8">
<title>Detail Riwayat Kesehatan</title>
<style>
  body { font-family: Arial, sans-serif; color: #0f172a; margin: 24px; }
  h1 { font-size: 18px; margin: 0 0 4px; }
  p { font-size: 12px; color: #64748b; margin: 0 0 16px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; }
  th { background: #06305d; color: #fff; }
  tr:nth-child(even) td { background: #f8fafc; }
</style></head><body>
<h1>Detail Riwayat Kesehatan</h1>
<p>Family Camp - dicetak ${escapeHtml(tanggal)} - ${dataTampil.length} peserta</p>
<table>
  <thead><tr>
    <th>No</th><th>Nama Peserta</th><th>Kode Grup</th><th>Penanggung Jawab</th>
    <th>Status Input</th><th>Riwayat Kesehatan</th>
  </tr></thead>
  <tbody>${baris}</tbody>
</table>
<script>window.onload = function () { window.print(); };</script>
</body></html>`);
    jendela.document.close();
  };

  const pilihanFilter: { id: FilterKesehatan; label: string; jumlah: number }[] = [
    { id: 'semua', label: 'Semua', jumlah: data.length },
    { id: 'sudah', label: 'Sudah Input', jumlah: jumlahSudah },
    { id: 'belum', label: 'Belum Input', jumlah: jumlahBelum },
  ];

  return (
    <div className="space-y-4">
      <div>
        <Link
          to="/?tab=kesehatan"
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-600 transition hover:border-slate-300"
        >
          <span aria-hidden="true">&larr;</span> Kembali ke Dashboard
        </Link>
        <h1 className="mt-3 text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
          Detail Riwayat Kesehatan
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
          Riwayat kesehatan per peserta terdaftar.
        </p>
      </div>

      <div className="flex items-center gap-2">
        <input
          type="search"
          value={cari}
          onChange={(e) => setCari(e.target.value)}
          placeholder="Cari nama peserta, kode grup, atau penanggung jawab..."
          className="min-w-0 flex-1 min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#06305d] focus:outline-none"
        />

        <div className="relative shrink-0">
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={menuFilter}
            aria-label={`Filter riwayat kesehatan, terpilih: ${pilihanFilter.find((p) => p.id === filter)?.label ?? 'Semua'}`}
            title="Filter riwayat kesehatan"
            onClick={() => {
              setMenuFilter((v) => !v);
              setMenuExport(false);
            }}
            className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 text-[11px] sm:text-xs font-bold transition ${
              filter === 'semua'
                ? 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                : 'border-[#06305d] bg-[#06305d] text-white'
            }`}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M22 3H2l8 9.46V19l4 2v-8.54L22 3z" />
            </svg>
            <span className="hidden sm:inline">
              {pilihanFilter.find((p) => p.id === filter)?.label ?? 'Filter'}
            </span>
          </button>
          {menuFilter && (
            <div
              role="menu"
              aria-label="Pilihan filter riwayat kesehatan"
              className="absolute right-0 top-full z-20 mt-1 w-52 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg"
            >
              {pilihanFilter.map((p) => {
                const aktif = filter === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={aktif}
                    onClick={() => {
                      setFilter(p.id);
                      setMenuFilter(false);
                    }}
                    className={`flex min-h-[44px] w-full items-center justify-between px-3 text-left text-xs font-bold transition hover:bg-slate-50 ${
                      aktif ? 'text-[#06305d]' : 'text-slate-700'
                    }`}
                  >
                    <span>
                      {aktif ? '\u2713 ' : ''}
                      {p.label}
                    </span>
                    <span className="text-slate-400">({p.jumlah})</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="relative shrink-0">
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={menuExport}
            onClick={() => {
              setMenuExport((v) => !v);
              setMenuFilter(false);
            }}
            disabled={loading || dataTampil.length === 0}
            className="min-h-[44px] px-4 rounded-xl bg-[#06305d] text-[11px] sm:text-xs font-bold text-white transition hover:bg-[#0a4480] disabled:opacity-50"
          >
            Export <span aria-hidden="true">&#9662;</span>
          </button>
          {menuExport && (
            <div
              role="menu"
              className="absolute right-0 top-full z-20 mt-1 w-40 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuExport(false);
                  exportCsv();
                }}
                className="block min-h-[44px] w-full px-3 text-left text-xs font-bold text-slate-700 transition hover:bg-slate-50"
              >
                Versi CSV
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuExport(false);
                  exportPdf();
                }}
                className="block min-h-[44px] w-full px-3 text-left text-xs font-bold text-slate-700 transition hover:bg-slate-50"
              >
                Versi PDF
              </button>
            </div>
          )}
        </div>
      </div>

      {loading ? (
        <Memuat />
      ) : error ? (
        <PesanError error={error} />
      ) : data.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center shadow-xs">
          <h3 className="text-sm font-bold text-slate-800 mb-1">Tidak Ada Data</h3>
          <p className="text-xs text-slate-500">Belum ada peserta terdaftar.</p>
        </div>
      ) : dataTampil.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center shadow-xs">
          <p className="text-xs text-slate-500">
            {cari.trim()
              ? 'Tidak ada peserta yang sesuai pencarian.'
              : filter === 'sudah'
                ? 'Belum ada peserta yang menginput riwayat kesehatan.'
                : 'Semua peserta sudah menginput riwayat kesehatan.'}
          </p>
        </div>
      ) : (
        <>
        {/* Mobile/tablet: card */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 lg:hidden">
          {dataTampil.map((d) => (
            <div
              key={d.id}
              className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="font-bold text-slate-900 text-sm truncate">{d.nama}</h3>
                  {(d.nomor_grup || d.pic_nama) && (
                    <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                      {d.nomor_grup || ''}
                      {d.nomor_grup && d.pic_nama ? ' - ' : ''}
                      {d.pic_nama || ''}
                    </p>
                  )}
                </div>
                <BadgeStatus sudah={sudahInput(d)} />
              </div>
              <p className="text-xs mt-2">
                <IsiRiwayat catatan={d.catatan_medis} />
              </p>
            </div>
          ))}
        </div>

        {/* Desktop: tabel */}
        <div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs lg:block">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="bg-[#06305d] text-xs text-white">
                <th className="px-4 py-3 font-bold">No</th>
                <th className="px-4 py-3 font-bold">Nama Peserta</th>
                <th className="px-4 py-3 font-bold">Kode Grup</th>
                <th className="px-4 py-3 font-bold">Penanggung Jawab</th>
                <th className="px-4 py-3 font-bold">Status Input</th>
                <th className="px-4 py-3 font-bold">Riwayat Kesehatan</th>
              </tr>
            </thead>
            <tbody>
              {dataTampil.map((d, i) => (
                <tr key={d.id} className="border-t border-slate-100 odd:bg-white even:bg-slate-50">
                  <td className="px-4 py-3 text-slate-500">{i + 1}</td>
                  <td className="px-4 py-3 font-bold text-slate-900">{d.nama}</td>
                  <td className="px-4 py-3 font-semibold text-slate-700">{d.nomor_grup || '-'}</td>
                  <td className="px-4 py-3 text-slate-600">{d.pic_nama || '-'}</td>
                  <td className="px-4 py-3">
                    <BadgeStatus sudah={sudahInput(d)} />
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <IsiRiwayat catatan={d.catatan_medis} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
      )}
    </div>
  );
}
