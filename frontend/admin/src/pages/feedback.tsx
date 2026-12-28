import { useEffect, useState } from 'react';
import { API_URL } from '../utils/api';

type Feedback = {
  anggota_id: string; nama: string; nomor_peserta: string | null; peran: string | null;
  usia: number | null; nomor_grup: string | null; pic_nama: string; kavling: string | null;
  rating_acara: number | null; rating_konsumsi: number | null; rating_tenda: number | null;
  rating_panitia: number | null; rating_fasilitas: number | null;
  kesan: string | null; saran: string | null; ikut_lagi: string | null; updated_at: string;
};

const ASPEK: [keyof Feedback, string][] = [
  ['rating_acara', 'Acara'],
  ['rating_konsumsi', 'Konsumsi'],
  ['rating_tenda', 'Tenda'],
  ['rating_panitia', 'Panitia'],
  ['rating_fasilitas', 'Fasilitas'],
];

export function FeedbackPeserta() {
  const [data, setData] = useState<Feedback[]>([]);
  const [belum, setBelum] = useState<any[]>([]);
  const [tabFeedback, setTabFeedback] = useState<'sudah' | 'belum'>('sudah');
  const [ringkasan, setRingkasan] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const token = localStorage.getItem('token') || sessionStorage.getItem('token') || '';
        const res = await fetch(`${API_URL}/api/admin/feedback`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Gagal memuat feedback.');
        setData(json.data || []);
        setBelum(json.belum || []);
        setRingkasan(json.ringkasan || null);
      } catch (e: any) {
        setError(e.message);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const filtered = data.filter((d) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return [d.nama, d.nomor_grup, d.pic_nama, d.kavling, d.kesan, d.saran]
      .some((v) => (v || '').toLowerCase().includes(q));
  });

  const eksporCsv = () => {
    const head = ['Nama', 'Nomor Peserta', 'Grup', 'PIC', 'Kavling', 'Usia', 'Acara', 'Konsumsi', 'Tenda', 'Panitia', 'Fasilitas', 'Kesan', 'Saran'];
    const rows = filtered.map((d) => [d.nama, d.nomor_peserta, d.nomor_grup, d.pic_nama, d.kavling, d.usia,
      d.rating_acara, d.rating_konsumsi, d.rating_tenda, d.rating_panitia, d.rating_fasilitas,
      d.kesan, d.saran].map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','));
    const blob = new Blob(['\ufeff' + [head.join(','), ...rows].join('\n')], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'feedback-peserta.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-black text-slate-900">Feedback Peserta</h1>
        <p className="text-xs text-slate-500 mt-1">
          Per anggota. Anonim antar peserta, panitia tahu siapa yang menyampaikan.
        </p>
      </div>

      {ringkasan && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="bg-white border border-slate-200 rounded-2xl p-4">
            <p className="text-[11px] font-bold text-slate-400 uppercase">Sudah Mengisi</p>
            <p className="text-2xl font-black text-slate-900 mt-1">{ringkasan.total_feedback}<span className="text-sm text-slate-400"> / {ringkasan.total_anggota}</span></p>
          </div>
          {ASPEK.map(([key, label]) => (
            <div key={key} className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-[11px] font-bold text-slate-400 uppercase">{label}</p>
              <p className="text-2xl font-black text-slate-900 mt-1">{ringkasan[key] ?? '-'}<span className="text-amber-400 text-lg"> ★</span></p>
            </div>
          ))}
        </div>
      )}

      <div className="flex gap-2">
        <input value={search} onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari nama, grup, PIC, kavling, kesan, saran..."
          className="flex-1 border border-slate-300 rounded-xl px-4 py-2.5 text-sm outline-none focus:border-[#06305d]" />
        <button onClick={eksporCsv} disabled={filtered.length === 0}
          className="bg-[#06305d] text-white text-xs font-bold rounded-xl px-4 disabled:opacity-50">Export CSV</button>
      </div>

      <div className="inline-flex w-full sm:w-auto p-1 bg-white border border-slate-200 rounded-xl shadow-xs gap-1">
        <button type="button" onClick={() => setTabFeedback('sudah')}
          className={`flex-1 sm:flex-none px-4 py-2 rounded-lg text-xs font-bold whitespace-nowrap ${tabFeedback === 'sudah' ? 'bg-[#06305d] text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
          Sudah Input ({data.length})
        </button>
        <button type="button" onClick={() => setTabFeedback('belum')}
          className={`flex-1 sm:flex-none px-4 py-2 rounded-lg text-xs font-bold whitespace-nowrap ${tabFeedback === 'belum' ? 'bg-[#06305d] text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
          Belum Input ({belum.length})
        </button>
      </div>

      {loading ? (
        <p className="text-sm text-slate-400 py-10 text-center">Memuat feedback...</p>
      ) : error ? (
        <p className="text-sm text-rose-600 py-10 text-center font-semibold">{error}</p>
      ) : tabFeedback === 'belum' ? (
        belum.filter((d) => {
          const q = search.trim().toLowerCase();
          return !q || [d.nama, d.nomor_grup, d.pic_nama, d.kavling].some((v) => (v || '').toLowerCase().includes(q));
        }).length === 0 ? (
          <p className="text-sm text-emerald-600 py-10 text-center font-semibold">Semua peserta sudah mengisi feedback.</p>
        ) : (
          <div className="space-y-2">
            {belum.filter((d) => {
              const q = search.trim().toLowerCase();
              return !q || [d.nama, d.nomor_grup, d.pic_nama, d.kavling].some((v) => (v || '').toLowerCase().includes(q));
            }).map((d) => (
              <div key={d.id} className="bg-white border border-slate-200 rounded-2xl px-4 py-3 flex flex-wrap items-center gap-2">
                <span className="font-bold text-slate-900 text-sm">{d.nama}</span>
                <span className="text-[11px] text-slate-400">{d.nomor_peserta || ''} • {d.nomor_grup || ''} • PIC {d.pic_nama}{d.usia != null ? ` • ${d.usia} th` : ''}</span>
                {d.kavling && <span className="text-[10px] font-bold bg-emerald-600 text-white rounded-full px-2 py-0.5">Kavling {d.kavling}</span>}
                <span className="ml-auto text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 rounded-full px-2 py-0.5">Belum input</span>
              </div>
            ))}
          </div>
        )
      ) : filtered.length === 0 ? (
        <p className="text-sm text-slate-400 py-10 text-center">Belum ada feedback masuk.</p>
      ) : (
        <div className="space-y-3">
          {filtered.map((d) => (
            <div key={d.anggota_id} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-slate-900 text-sm">{d.nama}</span>
                <span className="text-[11px] text-slate-400">{d.nomor_peserta || ''} • {d.nomor_grup || ''} • PIC {d.pic_nama}{d.usia != null ? ` • ${d.usia} th` : ''}</span>
                {d.kavling && <span className="text-[10px] font-bold bg-emerald-600 text-white rounded-full px-2 py-0.5">Kavling {d.kavling}</span>}
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                {ASPEK.map(([key, label]) => (
                  <span key={key}>{label}: <strong className="text-amber-500">{d[key] ? `${d[key]} ★` : '-'}</strong></span>
                ))}
              </div>
              {d.kesan && <p className="text-sm text-slate-700"><strong className="text-slate-900">Kesan:</strong> {d.kesan}</p>}
              {d.saran && <p className="text-sm text-slate-700"><strong className="text-slate-900">Saran:</strong> {d.saran}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
