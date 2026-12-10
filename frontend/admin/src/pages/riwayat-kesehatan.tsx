import { useEffect, useState } from 'react';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8787';

interface PesertaKesehatan {
  id: string;
  nama: string;
  catatan_medis: string | null;
}

function IsiRiwayat({ catatan }: { catatan: string | null }) {
  const teks = catatan?.trim();
  if (!teks) {
    return <span className="text-slate-400">Tidak ada riwayat kesehatan yang dicatat.</span>;
  }
  return <span className="font-semibold text-rose-700">⚠ {teks}</span>;
}

export function RiwayatKesehatan() {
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

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-xs">
        <div className="w-8 h-8 border-3 border-[#06305d] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p className="text-xs text-slate-500 font-medium">Memuat riwayat kesehatan...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 text-rose-800 text-xs font-semibold px-3 py-2">
        {error}
      </div>
    );
  }

  if (data.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center shadow-xs">
        <h3 className="text-sm font-bold text-slate-800 mb-1">Tidak Ada Data</h3>
        <p className="text-xs text-slate-500">Belum ada peserta terdaftar.</p>
      </div>
    );
  }

  return (
    <>
      {/* Mobile */}
      <div className="md:hidden space-y-2.5">
        {data.map((d) => (
          <div key={d.id} className="bg-white rounded-2xl p-3.5 border border-slate-200 shadow-xs">
            <h4 className="font-bold text-slate-900 text-sm">{d.nama}</h4>
            <p className="text-xs mt-1">
              <IsiRiwayat catatan={d.catatan_medis} />
            </p>
          </div>
        ))}
      </div>

      {/* Desktop */}
      <div className="hidden md:block bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Nama Peserta</th>
                <th className="py-3 px-4">Riwayat Kesehatan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {data.map((d) => (
                <tr key={d.id} className="hover:bg-slate-50/70 transition">
                  <td className="py-3 px-4 font-bold text-slate-900 whitespace-nowrap">{d.nama}</td>
                  <td className="py-3 px-4">
                    <IsiRiwayat catatan={d.catatan_medis} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
