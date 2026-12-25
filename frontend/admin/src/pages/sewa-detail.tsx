import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { API_URL } from '../utils/api';

interface ItemSewa {
  nama: string;
  qty: number;
  fasilitas?: string | null;
}

interface GrupSewa {
  id: string;
  nomor_grup: string | null;
  pic_nama: string | null;
  tipe: string | null;
  status: string;
  jumlah_anggota: number;
  paket: ItemSewa[];
  satuan: ItemSewa[];
  kavling: string[];
  non_kavling: boolean;
}

const LABEL_STATUS: Record<string, { label: string; kelas: string }> = {
  lunas: { label: 'Lunas', kelas: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  menunggu_verifikasi: {
    label: 'Menunggu Verifikasi',
    kelas: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  menunggu_pembayaran: {
    label: 'Menunggu Pembayaran',
    kelas: 'bg-amber-50 text-amber-700 border-amber-200',
  },
};

function labelStatus(status: string): string {
  return LABEL_STATUS[status]?.label ?? status.replace(/_/g, ' ');
}

function BadgeStatus({ status }: { status: string }) {
  const meta = LABEL_STATUS[status] ?? {
    label: status.replace(/_/g, ' '),
    kelas: 'bg-slate-50 text-slate-600 border-slate-200',
  };
  return (
    <span
      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${meta.kelas}`}
    >
      {meta.label}
    </span>
  );
}

function teksKavling(g: GrupSewa): string {
  if (g.non_kavling) return 'Non-Kavling (Tenda Sendiri)';
  if (g.kavling.length === 0) return 'Kavling menyusul (belum lunas)';
  return g.kavling.join(', ');
}

function teksPaket(g: GrupSewa): string {
  if (g.paket.length === 0) return 'Tidak Menyewa';
  return g.paket.map((p) => (p.qty > 1 ? `${p.nama} x${p.qty}` : p.nama)).join(', ');
}

function teksDetailPerlengkapan(g: GrupSewa): string {
  const bagian: string[] = [];
  for (const p of g.paket) {
    if (p.fasilitas?.trim()) {
      bagian.push(
        p.fasilitas
          .split('|')
          .map((s) => s.trim())
          .filter(Boolean)
          .join(', ')
      );
    }
  }
  for (const s of g.satuan) {
    bagian.push(s.qty > 1 ? `${s.nama} x${s.qty}` : s.nama);
  }
  return bagian.length > 0 ? bagian.join('; ') : '-';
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

export function SewaDetail() {
  const [data, setData] = useState<GrupSewa[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<string>('semua');
  const [cari, setCari] = useState('');
  const [menuExport, setMenuExport] = useState(false);
  const [menuFilter, setMenuFilter] = useState(false);

  const fetchData = async () => {
      setLoading(true);
      try {
        const token = localStorage.getItem('token');
        const res = await fetch(`${API_URL}/api/absensi/sewa-detail`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        setData(json.data || []);
        setError(null);
      } catch (err) {
        console.error('Gagal memuat detail sewa:', err);
        setError('Gagal memuat detail sewa. Pastikan sesi login masih valid.');
      } finally {
        setLoading(false);
      }
    };

  useEffect(() => {
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const namaPaket = useMemo(() => {
    const set = new Set<string>();
    for (const g of data) for (const p of g.paket) set.add(p.nama);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [data]);

  const jumlahTidakMenyewa = useMemo(
    () => data.filter((g) => g.paket.length === 0).length,
    [data]
  );

  const pilihanFilter = useMemo(
    () => [
      { id: 'semua', label: 'Semua Grup', jumlah: data.length },
      ...namaPaket.map((nama) => ({
        id: nama,
        label: nama,
        jumlah: data.filter((g) => g.paket.some((p) => p.nama === nama)).length,
      })),
      { id: 'tidak-menyewa', label: 'Tidak Menyewa', jumlah: jumlahTidakMenyewa },
    ],
    [data, namaPaket, jumlahTidakMenyewa]
  );

  const dataTampil = useMemo(() => {
    const kata = cari.trim().toLowerCase();
    return data.filter((g) => {
      if (filter === 'tidak-menyewa' && g.paket.length > 0) return false;
      if (
        filter !== 'semua' &&
        filter !== 'tidak-menyewa' &&
        !g.paket.some((p) => p.nama === filter)
      )
        return false;
      if (!kata) return true;
      return (
        (g.pic_nama || '').toLowerCase().includes(kata) ||
        (g.nomor_grup || '').toLowerCase().includes(kata)
      );
    });
  }, [data, filter, cari]);

  const exportCsv = () => {
    const header = [
      'Nomor Grup',
      'Penanggung Jawab',
      'Kategori',
      'Jumlah Anggota',
      'Keterangan Pembayaran',
      'Paket',
      'Kavling',
      'Detail Perlengkapan',
    ];
    const baris = dataTampil.map((g) =>
      [
        g.nomor_grup || g.id,
        g.pic_nama || '',
        g.tipe || '',
        g.jumlah_anggota,
        labelStatus(g.status),
        teksPaket(g),
        teksKavling(g),
        teksDetailPerlengkapan(g),
      ]
        .map(escapeCsv)
        .join(',')
    );
    const isi = '\ufeff' + [header.join(','), ...baris].join('\r\n');
    const url = URL.createObjectURL(new Blob([isi], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'detail-sewa-per-grup.csv';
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
        (g, i) => `<tr>
          <td>${i + 1}</td>
          <td>${escapeHtml(g.nomor_grup || g.id)}</td>
          <td>${escapeHtml(g.pic_nama || '-')}</td>
          <td>${escapeHtml(g.tipe || '-')}</td>
          <td style="text-align:center">${g.jumlah_anggota}</td>
          <td>${escapeHtml(labelStatus(g.status))}</td>
          <td>${escapeHtml(teksPaket(g))}</td>
          <td>${escapeHtml(teksKavling(g))}</td>
          <td>${escapeHtml(teksDetailPerlengkapan(g))}</td>
        </tr>`
      )
      .join('');
    jendela.document.write(`<!DOCTYPE html>
<html lang="id"><head><meta charset="utf-8">
<title>Detail Sewa per Grup</title>
<style>
  body { font-family: Arial, sans-serif; color: #0f172a; margin: 24px; }
  h1 { font-size: 18px; margin: 0 0 4px; }
  p { font-size: 12px; color: #64748b; margin: 0 0 16px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; }
  th { background: #06305d; color: #fff; }
  tr:nth-child(even) td { background: #f8fafc; }
</style></head><body>
<h1>Detail Sewa per Grup</h1>
<p>Family Camp - dicetak ${escapeHtml(tanggal)} - ${dataTampil.length} grup</p>
<table>
  <thead><tr>
    <th>No</th><th>Nomor Grup</th><th>Penanggung Jawab</th><th>Kategori</th>
    <th>Anggota</th><th>Keterangan Pembayaran</th><th>Paket</th><th>Kavling</th><th>Detail Perlengkapan</th>
  </tr></thead>
  <tbody>${baris}</tbody>
</table>
<script>window.onload = function () { window.print(); };</script>
</body></html>`);
    jendela.document.close();
  };

  return (
    <div className="space-y-4">
      <div>
        <Link
          to="/?tab=sewa"
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-600 transition hover:border-slate-300"
        >
          <span aria-hidden="true">&larr;</span> Kembali ke Dashboard
        </Link>
        <h1 className="mt-3 text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
          Detail Sewa per Grup
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
          Semua grup terdaftar beserta paket yang disewa, termasuk yang tidak menyewa.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 text-rose-800 text-xs font-semibold px-3 py-2">
          {error}
        </div>
      )}

      <div className="flex items-center gap-2">
        <input
          type="search"
          value={cari}
          onChange={(e) => setCari(e.target.value)}
          placeholder="Cari nama penanggung jawab atau nomor grup..."
          className="min-w-0 flex-1 min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#06305d] focus:outline-none"
        />

        <div className="relative shrink-0">
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={menuFilter}
            aria-label={`Filter paket, terpilih: ${pilihanFilter.find((p) => p.id === filter)?.label ?? 'Semua Grup'}`}
            title="Filter paket"
            onClick={() => {
              setMenuFilter((v) => !v);
              setMenuExport(false);
            }}
            className={`relative flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 text-[11px] sm:text-xs font-bold transition ${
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
              aria-label="Pilihan filter paket sewa"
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
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-xs">
          <div className="w-8 h-8 border-3 border-[#06305d] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-xs text-slate-500 font-medium">Memuat detail sewa...</p>
        </div>
      ) : dataTampil.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center shadow-xs">
          <p className="text-xs text-slate-500">Tidak ada grup yang sesuai filter/pencarian.</p>
        </div>
      ) : (
        <>
        {/* Mobile/tablet: card */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 lg:hidden">
          {dataTampil.map((g) => (
            <div
              key={g.id}
              className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs"
            >
              <div className="flex items-start justify-between gap-3">
                {/* Kiri: baris 1 nama penanggung jawab,
                    baris 2 kode grup - kategori - jumlah anggota */}
                <div className="min-w-0 space-y-1">
                  <h3 className="font-bold text-slate-900 text-sm truncate">
                    {g.pic_nama || 'Tanpa nama'}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    {g.nomor_grup || g.id}
                    {g.tipe ? ` - ${g.tipe}` : ''} - {g.jumlah_anggota} anggota
                  </p>
                </div>

                {/* Kanan: baris 1 keterangan pembayaran, baris 2 nama paket */}
                <div className="flex shrink-0 flex-col items-end gap-1.5">
                  <BadgeStatus status={g.status} />
                  {g.paket.length > 0 ? (
                    g.paket.map((p) => (
                      <span
                        key={p.nama}
                        className="rounded-full bg-[#06305d] px-2.5 py-1 text-[11px] font-bold text-white whitespace-nowrap"
                      >
                        {p.nama}
                        {p.qty > 1 ? ` x${p.qty}` : ''}
                      </span>
                    ))
                  ) : (
                    <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-500 whitespace-nowrap">
                      Tidak Menyewa
                    </span>
                  )}
                  {g.non_kavling ? (
                    <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-700 whitespace-nowrap">
                      Non-Kavling (Tenda Sendiri)
                    </span>
                  ) : g.kavling.length > 0 ? (
                    <span className="flex flex-wrap justify-end gap-1">
                      {g.kavling.map((kode) => (
                        <span key={kode} className="rounded-full bg-emerald-600 px-2.5 py-1 text-[11px] font-black text-white whitespace-nowrap">{kode}</span>
                      ))}
                    </span>
                  ) : (
                    <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-500 whitespace-nowrap">
                      Kavling menyusul
                    </span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Desktop: tabel */}
        <div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs lg:block">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="bg-[#06305d] text-xs text-white">
                <th className="px-4 py-3 font-bold">No</th>
                <th className="px-4 py-3 font-bold">Kode Grup</th>
                <th className="px-4 py-3 font-bold">Penanggung Jawab</th>
                <th className="px-4 py-3 font-bold">Kategori</th>
                <th className="px-4 py-3 text-center font-bold">Jumlah Anggota</th>
                <th className="px-4 py-3 font-bold">Keterangan Pembayaran</th>
                <th className="px-4 py-3 font-bold">Nama Paket</th>
                <th className="px-4 py-3 font-bold">Kavling</th>
                <th className="px-4 py-3 font-bold">Detail Perlengkapan</th>
              </tr>
            </thead>
            <tbody>
              {dataTampil.map((g, i) => (
                <tr key={g.id} className="border-t border-slate-100 odd:bg-white even:bg-slate-50">
                  <td className="px-4 py-3 text-slate-500">{i + 1}</td>
                  <td className="px-4 py-3 font-semibold text-slate-700">
                    {g.nomor_grup || g.id}
                  </td>
                  <td className="px-4 py-3 font-bold text-slate-900">
                    {g.pic_nama || 'Tanpa nama'}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{g.tipe || '-'}</td>
                  <td className="px-4 py-3 text-center text-slate-600">{g.jumlah_anggota}</td>
                  <td className="px-4 py-3">
                    <BadgeStatus status={g.status} />
                  </td>
                  <td className="px-4 py-3">
                    {g.paket.length > 0 ? (
                      <span className="flex flex-wrap gap-1">
                        {g.paket.map((paket) => (
                          <span
                            key={paket.nama}
                            className="rounded-full bg-[#06305d] px-2.5 py-1 text-[11px] font-bold whitespace-nowrap text-white"
                          >
                            {paket.nama}
                            {paket.qty > 1 ? ` x${paket.qty}` : ''}
                          </span>
                        ))}
                      </span>
                    ) : (
                      <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold whitespace-nowrap text-slate-500">
                        Tidak Menyewa
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {g.non_kavling ? (
                      <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-bold whitespace-nowrap text-amber-700">
                        Non-Kavling (Tenda Sendiri)
                      </span>
                    ) : g.kavling.length > 0 ? (
                      <span className="flex flex-wrap gap-1">
                        {g.kavling.map((kode) => (
                          <span key={kode} className="rounded-full bg-emerald-600 px-2.5 py-1 text-[11px] font-black whitespace-nowrap text-white">{kode}</span>
                        ))}
                      </span>
                    ) : (
                      <span className="text-[11px] font-bold text-slate-400">Menyusul (belum lunas)</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    {teksDetailPerlengkapan(g)}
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
