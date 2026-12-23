import { useState, useEffect, useMemo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { API_URL } from '../utils/api';

interface Dompet {
  id: string;
  nama: string;
  jenis: 'tunai' | 'rekening';
  nomor_rekening: string | null;
  atas_nama: string | null;
  aktif: number;
  saldo?: number;
}

interface KasPos {
  id: string;
  nama: string;
  tipe: 'pemasukan' | 'pengeluaran';
  deskripsi: string | null;
  aktif: number;
}

interface Transaksi {
  id: string;
  tipe: 'pemasukan' | 'pengeluaran';
  pos_id: string;
  dompet_id: string;
  nominal: number;
  keterangan: string | null;
  grup_id: string | null;
  tanggal: string;
  dibatalkan: number;
  reversal_of: string | null;
  pos_nama?: string;
  dompet_nama?: string;
  grup_pic?: string | null;
  nomor_grup?: string | null;
}

interface Ringkasan {
  dari: string | null;
  sampai: string | null;
  total_pemasukan: number;
  total_pengeluaran: number;
  jumlah_pemasukan?: number;
  jumlah_pengeluaran?: number;
  saldo: number;
  per_dompet: Dompet[];
  per_pos: Array<{ id: string; nama: string; tipe: string; total: number }>;
  tagihan_peserta?: {
    total_tagihan: number;
    sudah_dibayar: number;
    sisa_bayar: number;
    kelebihan_bayar: number;
    jumlah_grup: number;
    jumlah_grup_lunas: number;
    jumlah_grup_belum_lunas: number;
    refund_menunggu: number;
    jumlah_refund_menunggu: number;
  };
  rincian_pemasukan?: {
    pendaftaran: { total_tagihan: number; sudah_dibayar: number; sisa_bayar: number };
    sewa: { total_tagihan: number; sudah_dibayar: number; sisa_bayar: number };
  };
}

const formatRupiah = (n: number): string => 'Rp ' + (Number(n) || 0).toLocaleString('id-ID');

function formatTanggal(iso?: string | null): string {
  if (!iso) return '-';
  try {
    const s = String(iso).trim();
    const d = s.length <= 10 ? new Date(s + 'T00:00:00') : new Date(s);
    if (isNaN(d.getTime())) return iso!;
    return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  } catch {
    return iso!;
  }
}

type Tab = 'ringkasan' | 'transaksi' | 'lpj' | 'pengaturan';

function authHeaders(json = false): Record<string, string> {
  const h: Record<string, string> = { Authorization: `Bearer ${localStorage.getItem('token') || ''}` };
  if (json) h['Content-Type'] = 'application/json';
  return h;
}

export function Keuangan() {
  const [tab, setTab] = useState<Tab>('ringkasan');
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [dompet, setDompet] = useState<Dompet[]>([]);
  const [pos, setPos] = useState<KasPos[]>([]);
  const [transaksi, setTransaksi] = useState<Transaksi[]>([]);
  const [ringkasan, setRingkasan] = useState<Ringkasan | null>(null);

  const [fTipe, setFTipe] = useState('semua');
  const [fDompet, setFDompet] = useState('');
  const [fPos, setFPos] = useState('');
  const [fSearch, setFSearch] = useState('');
  const [menuFilterKas, setMenuFilterKas] = useState(false);
  const [menuExportLpj, setMenuExportLpj] = useState<string | null>(null);
  const [detailPengaturan, setDetailPengaturan] = useState<
    null | 'pos-pemasukan' | 'pos-pengeluaran' | 'dompet'
  >(null);
  const [searchPengaturan, setSearchPengaturan] = useState('');

  const [viewCatat, setViewCatat] = useState<null | 'pilih' | 'form'>(null);
  const [form, setForm] = useState({
    tipe: 'pemasukan' as 'pemasukan' | 'pengeluaran',
    pos_id: '',
    dompet_id: '',
    nominal: '',
    keterangan: '',
    tanggal: new Date().toISOString().slice(0, 10),
  });

  const [dompetFormOpen, setDompetFormOpen] = useState(false);
  const [editDompetId, setEditDompetId] = useState<string | null>(null);
  const [dompetForm, setDompetForm] = useState({
    nama: '',
    jenis: 'rekening' as 'tunai' | 'rekening',
    nomor_rekening: '',
    atas_nama: '',
  });

  const [posFormOpen, setPosFormOpen] = useState(false);
  const [editPosId, setEditPosId] = useState<string | null>(null);
  const [posForm, setPosForm] = useState({
    nama: '',
    tipe: 'pengeluaran' as 'pemasukan' | 'pengeluaran',
    deskripsi: '',
  });

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Filter Buku Kas langsung diterapkan saat pilihan berubah (tanpa tombol Filter).
  const filterKasSiap = useState(false);
  useEffect(() => {
    if (!filterKasSiap[0]) {
      filterKasSiap[1](true);
      return;
    }
    const t = setTimeout(loadTransaksi, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fTipe, fDompet, fPos, fSearch]);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [dRes, pRes] = await Promise.all([
        fetch(`${API_URL}/api/keuangan/dompet?semua=1`, { headers: authHeaders() }),
        fetch(`${API_URL}/api/keuangan/pos?semua=1`, { headers: authHeaders() }),
      ]);
      if (dRes.ok) setDompet((await dRes.json()).data || []);
      if (pRes.ok) setPos((await pRes.json()).data || []);
      await Promise.all([loadRingkasan(), loadTransaksi()]);
    } catch (err) {
      console.error(err);
      setToast({ type: 'error', message: 'Gagal memuat data keuangan.' });
    } finally {
      setLoading(false);
    }
  };

  const queryParams = (extra: Record<string, string> = {}): string => {
    const p = new URLSearchParams();
    Object.entries(extra).forEach(([k, v]) => {
      if (v) p.set(k, v);
    });
    const qs = p.toString();
    return qs ? `?${qs}` : '';
  };

  const loadRingkasan = async () => {
    try {
      const res = await fetch(
        `${API_URL}/api/keuangan/ringkasan`,
        { headers: authHeaders() }
      );
      if (res.ok) setRingkasan(await res.json());
    } catch (err) {
      console.error(err);
    }
  };

  const loadTransaksi = async () => {
    try {
      const res = await fetch(
        `${API_URL}/api/keuangan/transaksi${queryParams({
          tipe: fTipe === 'semua' ? '' : fTipe,
          dompet_id: fDompet,
          pos_id: fPos,
          search: fSearch,
        })}`,
        { headers: authHeaders() }
      );
      if (res.ok) {
        const data = await res.json();
        setTransaksi(data.data || []);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const refresh = async () => {
    await Promise.all([loadRingkasan(), loadTransaksi()]);
  };

  const dompetAktif = useMemo(() => dompet.filter((d) => d.aktif === 1), [dompet]);
  const posByTipe = (tipe: 'pemasukan' | 'pengeluaran') => pos.filter((p) => p.tipe === tipe && p.aktif === 1);

  const submitTransaksi = async () => {
    const nominal = parseInt(form.nominal.replace(/\D/g, ''), 10);
    if (!form.pos_id || !form.dompet_id) {
      setToast({ type: 'error', message: 'Pilih pos dan dompet terlebih dahulu.' });
      return;
    }
    if (!nominal || nominal <= 0) {
      setToast({ type: 'error', message: 'Nominal harus lebih dari 0.' });
      return;
    }
    try {
      const res = await fetch(`${API_URL}/api/keuangan/transaksi`, {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify({ ...form, nominal }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setToast({ type: 'success', message: 'Transaksi berhasil disimpan.' });
        setViewCatat(null);
        setForm({ ...form, nominal: '', keterangan: '' });
        await refresh();
      } else {
        setToast({ type: 'error', message: data.error || 'Gagal menyimpan transaksi.' });
      }
    } catch {
      setToast({ type: 'error', message: 'Terjadi kesalahan jaringan.' });
    }
  };

  const batalTransaksi = async (t: Transaksi) => {
    if (!confirm(`Batalkan transaksi "${t.keterangan || t.id}"? Jurnal pembalik akan dibuat.`)) return;
    try {
      const res = await fetch(`${API_URL}/api/keuangan/transaksi/${t.id}/batal`, {
        method: 'PATCH',
        headers: authHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setToast({ type: 'success', message: 'Transaksi dibatalkan.' });
        await refresh();
      } else {
        setToast({ type: 'error', message: data.error || 'Gagal membatalkan transaksi.' });
      }
    } catch {
      setToast({ type: 'error', message: 'Terjadi kesalahan jaringan.' });
    }
  };

  const submitDompet = async () => {
    if (!dompetForm.nama.trim()) {
      setToast({ type: 'error', message: 'Nama dompet wajib diisi.' });
      return;
    }
    try {
      const res = await fetch(
        editDompetId ? `${API_URL}/api/keuangan/dompet/${editDompetId}` : `${API_URL}/api/keuangan/dompet`,
        {
          method: editDompetId ? 'PATCH' : 'POST',
          headers: authHeaders(true),
          body: JSON.stringify(dompetForm),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setToast({ type: 'success', message: editDompetId ? 'Dompet berhasil diubah.' : 'Dompet berhasil ditambahkan.' });
        setDompetFormOpen(false);
        setEditDompetId(null);
        setDompetForm({ nama: '', jenis: 'rekening', nomor_rekening: '', atas_nama: '' });
        await loadAll();
      } else {
        setToast({ type: 'error', message: data.error || 'Gagal menyimpan dompet.' });
      }
    } catch {
      setToast({ type: 'error', message: 'Terjadi kesalahan jaringan.' });
    }
  };

  const toggleDompetAktif = async (d: Dompet) => {
    try {
      const res = await fetch(`${API_URL}/api/keuangan/dompet/${d.id}`, {
        method: 'PATCH',
        headers: authHeaders(true),
        body: JSON.stringify({ aktif: d.aktif ? 0 : 1 }),
      });
      if (res.ok) await loadAll();
    } catch {
      setToast({ type: 'error', message: 'Gagal mengubah status dompet.' });
    }
  };

  const submitPos = async () => {
    if (!posForm.nama.trim()) {
      setToast({ type: 'error', message: 'Nama pos wajib diisi.' });
      return;
    }
    try {
      const res = await fetch(
        editPosId ? `${API_URL}/api/keuangan/pos/${editPosId}` : `${API_URL}/api/keuangan/pos`,
        {
          method: editPosId ? 'PATCH' : 'POST',
          headers: authHeaders(true),
          body: JSON.stringify(posForm),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setToast({ type: 'success', message: editPosId ? 'Pos berhasil diubah.' : 'Pos berhasil ditambahkan.' });
        setPosFormOpen(false);
        setEditPosId(null);
        setPosForm({ nama: '', tipe: 'pengeluaran', deskripsi: '' });
        await loadAll();
      } else {
        setToast({ type: 'error', message: data.error || 'Gagal menyimpan pos.' });
      }
    } catch {
      setToast({ type: 'error', message: 'Terjadi kesalahan jaringan.' });
    }
  };

  const togglePosAktif = async (p: KasPos) => {
    try {
      const res = await fetch(`${API_URL}/api/keuangan/pos/${p.id}`, {
        method: 'PATCH',
        headers: authHeaders(true),
        body: JSON.stringify({ aktif: p.aktif ? 0 : 1 }),
      });
      if (res.ok) await loadAll();
    } catch {
      setToast({ type: 'error', message: 'Gagal mengubah status pos.' });
    }
  };

  type LaporanLpj = {
    id: string;
    judul: string;
    keterangan: string;
    ambil: () => Promise<{ kolom: string[]; baris: (string | number)[][] }>;
  };

  const ambilGrup = async () => {
    const res = await fetch(`${API_URL}/api/admin/grup`, { headers: authHeaders() });
    if (!res.ok) throw new Error('grup');
    const data = await res.json();
    return ((data.data || []) as any[]).filter(
      (g) => g.status !== 'draft' && g.status !== 'ditolak'
    );
  };

  const daftarLaporanLpj: LaporanLpj[] = [
    {
      id: 'transaksi',
      judul: 'Laporan Transaksi Keuangan',
      keterangan: 'Seluruh transaksi pemasukan dan pengeluaran.',
      ambil: async () => {
        const res = await fetch(`${API_URL}/api/keuangan/lpj`, { headers: authHeaders() });
        if (!res.ok) throw new Error('lpj');
        const data = await res.json();
        const rows = (data.transaksi || []) as Transaksi[];
        return {
          kolom: ['Tanggal', 'Tipe', 'Pos', 'Dompet', 'Nominal', 'Grup', 'Keterangan'],
          baris: rows.map((t) => [
            t.tanggal,
            t.tipe,
            t.pos_nama || '',
            t.dompet_nama || '',
            t.nominal,
            t.grup_pic || t.nomor_grup || '',
            t.keterangan || '',
          ]),
        };
      },
    },
    {
      id: 'per-pos',
      judul: 'Laporan Pemasukan & Pengeluaran per Pos',
      keterangan: 'Rekap nominal tiap pos pemasukan dan pengeluaran.',
      ambil: async () => ({
        kolom: ['Pos', 'Tipe', 'Total'],
        baris: (ringkasan?.per_pos || []).map((pos) => [pos.nama, pos.tipe, pos.total]),
      }),
    },
    {
      id: 'pendaftaran-sewa',
      judul: 'Laporan Pemasukan Pendaftaran & Sewa per Grup',
      keterangan: 'Uang pendaftaran wajib dan uang sewa tiap grup.',
      ambil: async () => {
        const grup = await ambilGrup();
        return {
          kolom: [
            'Kode Grup',
            'Penanggung Jawab',
            'Kategori',
            'Jumlah Anggota',
            'Uang Pendaftaran Wajib',
            'Uang Sewa',
            'Grand Total',
            'Status',
          ],
          baris: grup.map((g) => [
            g.nomor_grup || '',
            g.pic_nama || '',
            g.tipe || '',
            g.jumlah_anggota ?? (g.anggota?.length || 0),
            g.biaya_wajib || 0,
            g.biaya_addon || 0,
            g.grand_total || 0,
            g.status || '',
          ]),
        };
      },
    },
    {
      id: 'tagihan',
      judul: 'Laporan Tagihan & Pembayaran Peserta',
      keterangan: 'Total tagihan, sudah dibayar, dan sisa bayar tiap grup.',
      ambil: async () => {
        const grup = await ambilGrup();
        return {
          kolom: [
            'Kode Grup',
            'Penanggung Jawab',
            'Total Tagihan',
            'Sudah Dibayar',
            'Sisa Bayar',
            'Status',
          ],
          baris: grup.map((g) => {
            const total = Number(g.grand_total) || 0;
            const dibayar = Number(g.nominal_dibayar) || 0;
            return [
              g.nomor_grup || '',
              g.pic_nama || '',
              total,
              dibayar,
              Math.max(total - dibayar, 0),
              g.status || '',
            ];
          }),
        };
      },
    },
    {
      id: 'dompet',
      judul: 'Laporan Saldo per Dompet',
      keterangan: 'Saldo akhir tiap dompet kas dan rekening.',
      ambil: async () => ({
        kolom: ['Dompet', 'Jenis', 'Nomor Rekening', 'Saldo'],
        baris: (ringkasan?.per_dompet || []).map((d) => [
          d.nama,
          d.jenis,
          d.nomor_rekening || '',
          d.saldo || 0,
        ]),
      }),
    },
  ];

  const eksporLaporan = async (laporan: LaporanLpj, versi: 'csv' | 'pdf') => {
    setMenuExportLpj(null);
    try {
      const { kolom, baris } = await laporan.ambil();
      if (versi === 'csv') {
        const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
        const csv =
          '\uFEFF' + [kolom.map(esc).join(','), ...baris.map((r) => r.map(esc).join(','))].join('\r\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${laporan.id}-${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        setToast({ type: 'success', message: `CSV ${laporan.judul} berhasil diunduh.` });
      } else {
        const escHtml = (v: string | number) =>
          String(v)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
        const w = window.open('', '_blank');
        if (!w) {
          setToast({ type: 'error', message: 'Izinkan pop-up untuk ekspor PDF.' });
          return;
        }
        w.document.write(`<!doctype html><html><head><title>${escHtml(laporan.judul)}</title>
<style>body{font-family:Arial,sans-serif;padding:24px;color:#0f172a}h1{font-size:18px;margin:0 0 16px}
table{width:100%;border-collapse:collapse;font-size:12px}th{background:#06305d;color:#fff;text-align:left;padding:8px}
td{border-bottom:1px solid #e2e8f0;padding:8px}</style></head><body>
<h1>${escHtml(laporan.judul)}</h1>
<table><thead><tr><th>No</th>${kolom.map((k) => `<th>${escHtml(k)}</th>`).join('')}</tr></thead>
<tbody>${baris
          .map(
            (r, i) =>
              `<tr><td>${i + 1}</td>${r.map((c) => `<td>${escHtml(c)}</td>`).join('')}</tr>`
          )
          .join('')}</tbody></table>
<script>window.onload=function(){window.print()}<\/script></body></html>`);
        w.document.close();
      }
    } catch {
      setToast({ type: 'error', message: 'Gagal mengambil data laporan.' });
    }
  };

  const filteredTransaksi = transaksi;

  // Ringkasan: hanya agregat pemasukan pendaftaran, non-pendaftaran, pengeluaran per pos, dan dompet.

  // =========================================================================
  const TabButton = ({ id, label }: { id: Tab; label: string }) => (
    <button
      type="button"
      onClick={() => setTab(id)}
      className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
        tab === id ? 'bg-[#06305d] text-white shadow-xs' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
      }`}
    >
      {label}
    </button>
  );


  const openCatatTransaksi = () => {
    setViewCatat((prev) => (prev === 'pilih' ? null : 'pilih'));
  };

  const pilihTipeCatat = (tipe: 'pemasukan' | 'pengeluaran') => {
    setForm({
      ...form,
      tipe,
      pos_id: posByTipe(tipe)[0]?.id || '',
      dompet_id: form.dompet_id || dompetAktif[0]?.id || '',
    });
    setViewCatat('form');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const pilihTabKeuangan = (id: Tab) => {
    setViewCatat(null);
    setTab(id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const NavKeuanganItem = ({ id, label, icon }: { id: Tab; label: string; icon: ReactNode }) => (
    <button
      type="button"
      onClick={() => pilihTabKeuangan(id)}
      aria-current={tab === id ? 'page' : undefined}
      aria-label={label}
      className={`flex flex-col items-center justify-center flex-1 min-w-0 h-full px-0.5 py-1.5 transition duration-150 active:scale-90 cursor-pointer ${
        tab === id ? 'text-[#06305d]' : 'text-slate-400 hover:text-slate-600'
      }`}
    >
      <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        {icon}
      </svg>
      <span className="text-[9.5px] leading-none font-semibold tracking-tight whitespace-nowrap mt-1">{label}</span>
      {tab === id ? (
        <span className="w-1.5 h-1.5 shrink-0 bg-[#06305d] rounded-full mt-1" />
      ) : (
        <span className="w-1.5 h-1.5 shrink-0 mt-1 opacity-0" />
      )}
    </button>
  );

  return (
    <div className="space-y-6">
      <div className={viewCatat === 'form' ? 'hidden' : 'flex flex-col sm:flex-row sm:items-center justify-between gap-3'}>
        <div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight">Keuangan & LPJ</h1>
          <p className="text-sm text-slate-500">Buku kas pemasukan, pengeluaran, dan laporan pertanggungjawaban.</p>
        </div>
        <button
          type="button"
          onClick={openCatatTransaksi}
          className="hidden md:block px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs transition active:scale-95 cursor-pointer"
        >
          + Catat Transaksi
        </button>
      </div>

      {/* Ringkasan kartu: angka utama kas keseluruhan, hanya di tab Ringkasan.
          Di Buku Kas tidak ada card saldo/total, cukup search, filter, dan data. */}
      {tab === 'ringkasan' && viewCatat !== 'form' && (
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div className="order-2 sm:order-none bg-white rounded-2xl p-3 sm:p-4 border border-emerald-200 shadow-xs min-w-0">
          <p className="text-[10px] sm:text-[11px] font-bold text-emerald-700 uppercase tracking-wide">Total Pemasukan</p>
          <p className="text-base sm:text-xl font-black text-emerald-800 mt-1 tabular-nums break-words">{formatRupiah(ringkasan?.total_pemasukan || 0)}</p>
          <p className="text-[10px] text-slate-400 mt-0.5">{ringkasan?.jumlah_pemasukan || 0} transaksi</p>
        </div>
        <div className="order-3 sm:order-none bg-white rounded-2xl p-3 sm:p-4 border border-rose-200 shadow-xs min-w-0">
          <p className="text-[10px] sm:text-[11px] font-bold text-rose-700 uppercase tracking-wide">Total Pengeluaran</p>
          <p className="text-base sm:text-xl font-black text-rose-800 mt-1 tabular-nums break-words">{formatRupiah(ringkasan?.total_pengeluaran || 0)}</p>
          <p className="text-[10px] text-slate-400 mt-0.5">{ringkasan?.jumlah_pengeluaran || 0} transaksi</p>
        </div>
        <div className="order-1 sm:order-none col-span-2 sm:col-span-1 bg-white rounded-2xl p-3 sm:p-4 border border-[#06305d]/20 shadow-xs min-w-0">
          <p className="text-[10px] sm:text-[11px] font-bold text-[#06305d] uppercase tracking-wide">Saldo</p>
          <p className="text-xl font-black text-[#06305d] mt-1 tabular-nums break-words">{formatRupiah(ringkasan?.saldo || 0)}</p>
          <p className="text-[10px] text-slate-400 mt-0.5">Pemasukan dikurangi pengeluaran</p>
        </div>
      </div>
      )}

      {/* Tab bar desktop; di mobile diganti bottom navbar khusus keuangan */}
      <div className={viewCatat === 'form' ? 'hidden' : 'hidden md:flex flex-wrap gap-2'}>
        <TabButton id="ringkasan" label="Ringkasan" />
        <TabButton id="transaksi" label="Buku Kas" />
        <TabButton id="lpj" label="LPJ" />
        <TabButton id="pengaturan" label="Dompet & Pos" />
      </div>

      {viewCatat === 'form' ? (
        <div className="space-y-4 max-w-xl">
          <h2 className="text-xl font-black text-slate-900 tracking-tight capitalize">
            Catat {form.tipe}
          </h2>
          <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs space-y-3">
            <label className="block text-xs font-bold text-slate-600">
              Tanggal
              <input
                type="date"
                onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* browser lama */ } }}
                value={form.tanggal}
                onChange={(e) => setForm({ ...form, tanggal: e.target.value })}
                className="mt-1 w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
              />
            </label>
            <label className="block text-xs font-bold text-slate-600">
              Pos {form.tipe === 'pemasukan' ? 'Pemasukan' : 'Pengeluaran'}
              <select
                value={form.pos_id}
                onChange={(e) => setForm({ ...form, pos_id: e.target.value })}
                className="mt-1 w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
              >
                <option value="">-- Pilih Pos --</option>
                {posByTipe(form.tipe).map((p) => (
                  <option key={p.id} value={p.id}>{p.nama}</option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-bold text-slate-600">
              Nominal (Rp)
              <input
                type="text"
                inputMode="numeric"
                value={form.nominal}
                onChange={(e) => setForm({ ...form, nominal: e.target.value.replace(/\D/g, '') })}
                placeholder="0"
                className="mt-1 w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
              />
            </label>
            <label className="block text-xs font-bold text-slate-600">
              Dompet
              <select
                value={form.dompet_id}
                onChange={(e) => setForm({ ...form, dompet_id: e.target.value })}
                className="mt-1 w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
              >
                <option value="">-- Pilih Dompet --</option>
                {dompetAktif.map((d) => (
                  <option key={d.id} value={d.id}>{d.nama}</option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-bold text-slate-600">
              Keterangan
              <textarea
                rows={2}
                value={form.keterangan}
                onChange={(e) => setForm({ ...form, keterangan: e.target.value })}
                placeholder="Misal: Beli gas & bahan bakar"
                className="mt-1 w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs resize-none"
              />
            </label>
            <div className="flex gap-2 pt-1">
              <button type="button" onClick={() => setViewCatat(null)} className="flex-1 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer">
                Batal
              </button>
              <button type="button" onClick={submitTransaksi} className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold cursor-pointer">
                Simpan
              </button>
            </div>
          </div>
        </div>
      ) : loading ? (
        <div className="text-center py-16 text-slate-400">
          <div className="inline-block animate-spin rounded-full h-7 w-7 border-3 border-[#06305d] border-t-transparent"></div>
        </div>
      ) : tab === 'ringkasan' ? (
        /* Ringkasan saja: agregat seluruh laporan keuangan.
           Rincian transaksi ada di Buku Kas, LPJ rinci di tab LPJ,
           pengaturan pos/dompet di tab Pengaturan. */
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs lg:col-span-2">
            <h2 className="text-sm font-black text-slate-900 mb-2">Pemasukan</h2>
            <div className="text-xs">
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400 mt-1 mb-1">
                Pemasukan dari Pendaftaran
              </p>
              <div className="flex items-baseline justify-between gap-3 py-2 border-b border-slate-100">
                <span className="text-slate-600">Uang Pendaftaran Wajib</span>
                <span className="font-bold text-emerald-700 tabular-nums text-right">
                  {formatRupiah(ringkasan?.rincian_pemasukan?.pendaftaran.sudah_dibayar || 0)}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-3 py-2 border-b border-slate-100">
                <span className="text-slate-600">Uang Sewa</span>
                <span className="font-bold text-emerald-700 tabular-nums text-right">
                  {formatRupiah(ringkasan?.rincian_pemasukan?.sewa.sudah_dibayar || 0)}
                </span>
              </div>

              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400 mt-3 mb-1">
                Pemasukan Non-Pendaftaran
              </p>
              {(ringkasan?.per_pos || [])
                .filter(
                  (pos) =>
                    pos.tipe === 'pemasukan' &&
                    pos.id !== 'pos_pendaftaran' &&
                    pos.nama.toLowerCase() !== 'pendaftaran'
                )
                .map((pos) => (
                  <div
                    key={pos.id}
                    className="flex items-baseline justify-between gap-3 py-2 border-b border-slate-100"
                  >
                    <span className="text-slate-600">{pos.nama}</span>
                    <span className="font-bold text-emerald-700 tabular-nums text-right">
                      {formatRupiah(pos.total)}
                    </span>
                  </div>
                ))}
              <div className="flex items-baseline justify-between gap-3 py-2">
                <span className="font-bold text-slate-800">Total Pemasukan</span>
                <span className="font-black text-[#06305d] tabular-nums text-right">
                  {formatRupiah(
                    (ringkasan?.rincian_pemasukan?.pendaftaran.sudah_dibayar || 0) +
                      (ringkasan?.rincian_pemasukan?.sewa.sudah_dibayar || 0) +
                      (ringkasan?.per_pos || [])
                        .filter(
                          (pos) =>
                            pos.tipe === 'pemasukan' &&
                            pos.id !== 'pos_pendaftaran' &&
                            pos.nama.toLowerCase() !== 'pendaftaran'
                        )
                        .reduce((jumlah, pos) => jumlah + (Number(pos.total) || 0), 0)
                  )}
                </span>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs lg:col-span-2">
            <div className="flex items-baseline justify-between gap-3 mb-3">
              <h2 className="text-sm font-black text-slate-900">Pengeluaran</h2>
            </div>
            <div className="text-xs">
              {(ringkasan?.per_pos || [])
                .filter((pos) => pos.tipe === 'pengeluaran')
                .map((pos) => (
                  <div
                    key={pos.id}
                    className="flex items-baseline justify-between gap-3 py-2 border-b border-slate-100"
                  >
                    <span className="text-slate-600">{pos.nama}</span>
                    <span className="font-bold text-rose-700 tabular-nums text-right">
                      {formatRupiah(pos.total)}
                    </span>
                  </div>
                ))}
              {(ringkasan?.per_pos || []).filter((pos) => pos.tipe === 'pengeluaran').length === 0 && (
                <p className="text-xs text-slate-400 italic">Belum ada pos pengeluaran.</p>
              )}
              <div className="flex items-baseline justify-between gap-3 py-2">
                <span className="font-bold text-slate-800">Total Pengeluaran</span>
                <span className="font-black text-[#06305d] tabular-nums text-right">
                  {formatRupiah(ringkasan?.total_pengeluaran || 0)}
                </span>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs lg:col-span-2">
            <div className="flex items-baseline justify-between gap-3 mb-3">
              <h2 className="text-sm font-black text-slate-900">Saldo per Dompet</h2>
              <span className="text-[10px] font-semibold text-slate-400">semua waktu</span>
            </div>
            <div className="space-y-2">
              {(ringkasan?.per_dompet || []).map((d) => (
                <div key={d.id} className="flex items-center justify-between gap-3 p-3 bg-slate-50 rounded-xl border border-slate-100">
                  <div className="min-w-0">
                    <p className="font-bold text-slate-800 text-sm">{d.nama}</p>
                    <p className="text-[11px] text-slate-500 capitalize">
                      {d.jenis}
                      {d.nomor_rekening ? ` • ${d.nomor_rekening}` : ''}
                    </p>
                  </div>
                  <span className="font-black text-[#06305d] text-sm tabular-nums text-right">{formatRupiah(d.saldo || 0)}</span>
                </div>
              ))}
              {(ringkasan?.per_dompet || []).length === 0 && (
                <p className="text-xs text-slate-400 italic">Belum ada dompet aktif.</p>
              )}
            </div>
          </div>

        </div>
      ) : tab === 'transaksi' ? (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <input
              type="search"
              placeholder="Cari keterangan / grup..."
              value={fSearch}
              onChange={(e) => setFSearch(e.target.value)}
              className="min-w-0 flex-1 min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#06305d] focus:outline-none"
            />
            <div className="relative shrink-0">
              <button
                type="button"
                aria-haspopup="true"
                aria-expanded={menuFilterKas}
                aria-label="Filter buku kas"
                title="Filter buku kas"
                onClick={() => setMenuFilterKas((v) => !v)}
                className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 text-[11px] sm:text-xs font-bold transition ${
                  fTipe === 'semua' && !fDompet && !fPos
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
                <span className="hidden sm:inline">Filter</span>
              </button>
              {menuFilterKas && (
                <div className="absolute right-0 top-full z-20 mt-1 w-64 space-y-3 rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
                  <label className="block">
                    <span className="text-[10px] font-bold uppercase text-slate-500">Tipe</span>
                    <select
                      value={fTipe}
                      onChange={(e) => setFTipe(e.target.value)}
                      className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs"
                    >
                      <option value="semua">Semua Tipe</option>
                      <option value="pemasukan">Pemasukan</option>
                      <option value="pengeluaran">Pengeluaran</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-[10px] font-bold uppercase text-slate-500">Dompet</span>
                    <select
                      value={fDompet}
                      onChange={(e) => setFDompet(e.target.value)}
                      className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs"
                    >
                      <option value="">Semua Dompet</option>
                      {dompet.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.nama}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-[10px] font-bold uppercase text-slate-500">Pos</span>
                    <select
                      value={fPos}
                      onChange={(e) => setFPos(e.target.value)}
                      className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs"
                    >
                      <option value="">Semua Pos</option>
                      {pos.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.nama}
                        </option>
                      ))}
                    </select>
                  </label>
                  {(fTipe !== 'semua' || fDompet || fPos) && (
                    <button
                      type="button"
                      onClick={() => {
                        setFTipe('semua');
                        setFDompet('');
                        setFPos('');
                      }}
                      className="w-full min-h-[44px] rounded-lg bg-slate-100 text-xs font-bold text-slate-600 transition hover:bg-slate-200"
                    >
                      Reset Filter
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Mobile: card per transaksi */}
          <div className="space-y-2 lg:hidden">
            {filteredTransaksi.map((t) => (
              <div
                key={t.id}
                className={`bg-white rounded-2xl p-3 border border-slate-200 shadow-xs ${t.dibatalkan ? 'opacity-50 line-through' : ''}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-slate-800 text-sm truncate">{t.pos_nama}</p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {t.keterangan || '-'}
                      {t.grup_pic ? ` • ${t.grup_pic}` : ''}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {formatTanggal(t.tanggal)} • {t.dompet_nama}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 font-black tabular-nums text-sm ${t.tipe === 'pemasukan' ? 'text-emerald-700' : 'text-rose-700'}`}
                  >
                    {t.tipe === 'pemasukan' ? '+' : '-'} {formatRupiah(t.nominal)}
                  </span>
                </div>
                {(!t.dibatalkan && !t.grup_id && !t.reversal_of) || t.grup_id ? (
                  <div className="mt-2 flex justify-end">
                    {!t.dibatalkan && !t.grup_id && !t.reversal_of ? (
                      <button
                        type="button"
                        onClick={() => batalTransaksi(t)}
                        className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-lg text-[11px] font-semibold cursor-pointer"
                      >
                        Batalkan
                      </button>
                    ) : (
                      <span className="text-[10px] text-slate-400">via Verifikasi</span>
                    )}
                  </div>
                ) : null}
              </div>
            ))}
            {filteredTransaksi.length === 0 && (
              <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center shadow-xs">
                <p className="text-xs text-slate-400 italic">Belum ada transaksi.</p>
              </div>
            )}
          </div>

          {/* Desktop: tabel */}
          <div className="hidden bg-white rounded-2xl border border-slate-200 shadow-xs overflow-x-auto lg:block">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                  <th className="px-4 py-3">Tanggal</th>
                  <th className="px-4 py-3">Pos / Ket</th>
                  <th className="px-4 py-3">Dompet</th>
                  <th className="px-4 py-3 text-right">Nominal</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTransaksi.map((t) => (
                  <tr key={t.id} className={t.dibatalkan ? 'opacity-50 line-through' : ''}>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{formatTanggal(t.tanggal)}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-800">{t.pos_nama}</div>
                      <div className="text-[11px] text-slate-500">
                        {t.keterangan || '-'}
                        {t.grup_pic ? ` • ${t.grup_pic}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{t.dompet_nama}</td>
                    <td className={`px-4 py-3 text-right font-bold ${t.tipe === 'pemasukan' ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {t.tipe === 'pemasukan' ? '+' : '-'} {formatRupiah(t.nominal)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {!t.dibatalkan && !t.grup_id && !t.reversal_of && (
                        <button
                          type="button"
                          onClick={() => batalTransaksi(t)}
                          className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-lg text-[11px] font-semibold cursor-pointer"
                        >
                          Batalkan
                        </button>
                      )}
                      {t.grup_id && <span className="text-[10px] text-slate-400">via Verifikasi</span>}
                    </td>
                  </tr>
                ))}
                {filteredTransaksi.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-slate-400 italic">
                      Belum ada transaksi.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === 'lpj' ? (
        <div className="space-y-3">
          {daftarLaporanLpj.map((laporan) => (
            <div
              key={laporan.id}
              className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-sm font-black text-slate-900">{laporan.judul}</h2>
                  <p className="text-xs text-slate-500 mt-0.5">{laporan.keterangan}</p>
                </div>
                <div className="relative shrink-0">
                  <button
                    type="button"
                    aria-haspopup="true"
                    aria-expanded={menuExportLpj === laporan.id}
                    onClick={() =>
                      setMenuExportLpj((v) => (v === laporan.id ? null : laporan.id))
                    }
                    className="min-h-[44px] px-4 bg-[#06305d] hover:bg-[#0a4583] text-white rounded-lg text-xs font-bold cursor-pointer"
                  >
                    Export
                  </button>
                  {menuExportLpj === laporan.id && (
                    <div className="absolute left-0 sm:left-auto sm:right-0 top-full z-20 mt-1 w-40 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
                      <button
                        type="button"
                        onClick={() => eksporLaporan(laporan, 'csv')}
                        className="block w-full px-4 py-3 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Versi CSV
                      </button>
                      <button
                        type="button"
                        onClick={() => eksporLaporan(laporan, 'pdf')}
                        className="block w-full px-4 py-3 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Versi PDF
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : detailPengaturan === null ? (
        <div className="space-y-3">
          {(
            [
              {
                id: 'pos-pemasukan' as const,
                judul: 'Kelola Pos Pemasukan',
                keterangan: `${pos.filter((p) => p.tipe === 'pemasukan').length} pos pemasukan`,
              },
              {
                id: 'pos-pengeluaran' as const,
                judul: 'Kelola Pos Pengeluaran',
                keterangan: `${pos.filter((p) => p.tipe === 'pengeluaran').length} pos pengeluaran`,
              },
              {
                id: 'dompet' as const,
                judul: 'Kelola Dompet',
                keterangan: `${dompet.length} dompet kas dan rekening`,
              },
            ]
          ).map((menu) => (
            <button
              key={menu.id}
              type="button"
              onClick={() => { setSearchPengaturan(''); setDetailPengaturan(menu.id); }}
              className="w-full text-left bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs hover:border-[#06305d] transition cursor-pointer"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-sm font-black text-slate-900">{menu.judul}</h2>
                  <p className="text-xs text-slate-500 mt-0.5">{menu.keterangan}</p>
                </div>
                <span aria-hidden="true" className="text-slate-400 text-lg shrink-0">
                  ›
                </span>
              </div>
            </button>
          ))}
          <Link
            to="/"
            className="flex items-center justify-center gap-2 w-full min-h-[48px] mt-6 bg-red-600 hover:bg-red-700 text-white rounded-2xl px-4 py-3 text-sm font-bold shadow-xs transition active:scale-[0.99]"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M15 19l-7-7 7-7" />
            </svg>
            Kembali ke Halaman Utama Admin
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => { setSearchPengaturan(''); setDetailPengaturan(null); }}
            className="min-h-[44px] text-xs font-bold text-[#06305d] hover:underline cursor-pointer"
          >
            ← Kembali ke Pengaturan
          </button>
          {(['pemasukan', 'pengeluaran'] as const)
              .filter((tipe) => detailPengaturan === `pos-${tipe}`)
              .map((tipe) => (
            <div
              key={tipe}
              className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs space-y-3"
            >
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-black text-slate-900 capitalize">
                  Kelola Pos {tipe}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setEditPosId(null);
                    setPosForm({ nama: '', tipe, deskripsi: '' });
                    setPosFormOpen(true);
                  }}
                  className="min-h-[44px] px-3 text-xs font-bold text-[#06305d] hover:underline cursor-pointer"
                >
                  + Tambah
                </button>
              </div>
              <input
                type="text"
                value={searchPengaturan}
                onChange={(e) => setSearchPengaturan(e.target.value)}
                placeholder={`Cari pos ${tipe}...`}
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs"
              />
              <div className="space-y-1.5">
                {pos
                  .filter((p) => p.tipe === tipe)
                  .filter(
                    (p) =>
                      p.nama.toLowerCase().includes(searchPengaturan.trim().toLowerCase()) ||
                      (p.deskripsi || '').toLowerCase().includes(searchPengaturan.trim().toLowerCase())
                  )
                  .map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-3 text-xs px-3 py-2 bg-slate-50 rounded-lg border border-slate-100"
                    >
                      <span className={p.aktif ? 'text-slate-700 font-semibold' : 'text-slate-400 line-through'}>
                        {p.nama}
                        {p.aktif ? '' : ' (nonaktif)'}
                      </span>
                      <span className="flex items-center shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditPosId(p.id);
                          setPosForm({ nama: p.nama, tipe: p.tipe, deskripsi: p.deskripsi || '' });
                          setPosFormOpen(true);
                        }}
                        className="min-h-[36px] px-2 text-[11px] font-semibold text-[#06305d] hover:underline cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => togglePosAktif(p)}
                        className="min-h-[36px] px-2 text-[11px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        {p.aktif ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
                      </span>
                    </div>
                  ))}
                {pos.filter((p) => p.tipe === tipe).length === 0 && (
                  <p className="text-xs text-slate-400 italic">Belum ada pos {tipe}.</p>
                )}
                {pos.filter((p) => p.tipe === tipe).length > 0 &&
                  pos
                    .filter((p) => p.tipe === tipe)
                    .filter(
                      (p) =>
                        p.nama.toLowerCase().includes(searchPengaturan.trim().toLowerCase()) ||
                        (p.deskripsi || '').toLowerCase().includes(searchPengaturan.trim().toLowerCase())
                    ).length === 0 && (
                    <p className="text-xs text-slate-400 italic">Tidak ada pos {tipe} yang cocok dengan pencarian.</p>
                  )}
              </div>
            </div>
          ))}

          {detailPengaturan === 'dompet' && (
          <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-black text-slate-900">Kelola Dompet</h2>
              <button
                type="button"
                onClick={() => {
                  setEditDompetId(null);
                  setDompetForm({ nama: '', jenis: 'rekening', nomor_rekening: '', atas_nama: '' });
                  setDompetFormOpen(true);
                }}
                className="min-h-[44px] px-3 text-xs font-bold text-[#06305d] hover:underline cursor-pointer"
              >
                + Tambah
              </button>
            </div>
            <input
              type="text"
              value={searchPengaturan}
              onChange={(e) => setSearchPengaturan(e.target.value)}
              placeholder="Cari dompet..."
              className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs"
            />
            <div className="space-y-2">
              {dompet
                .filter((d) =>
                  [d.nama, d.jenis, d.nomor_rekening || '', d.atas_nama || '']
                    .join(' ')
                    .toLowerCase()
                    .includes(searchPengaturan.trim().toLowerCase())
                )
                .map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between gap-3 p-3 bg-slate-50 rounded-xl border border-slate-100"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-slate-800 text-sm">
                      {d.nama}
                      {d.aktif ? '' : ' (nonaktif)'}
                    </p>
                    <p className="text-[11px] text-slate-500 capitalize">
                      {d.jenis}
                      {d.nomor_rekening ? ` • ${d.nomor_rekening}` : ''}
                      {d.atas_nama ? ` • ${d.atas_nama}` : ''}
                    </p>
                  </div>
                  <span className="flex items-center shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setEditDompetId(d.id);
                      setDompetForm({
                        nama: d.nama,
                        jenis: d.jenis,
                        nomor_rekening: d.nomor_rekening || '',
                        atas_nama: d.atas_nama || '',
                      });
                      setDompetFormOpen(true);
                    }}
                    className="min-h-[36px] px-2 text-[11px] font-semibold text-[#06305d] hover:underline cursor-pointer"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleDompetAktif(d)}
                    className="min-h-[36px] px-2 text-[11px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer shrink-0"
                  >
                    {d.aktif ? 'Nonaktifkan' : 'Aktifkan'}
                  </button>
                  </span>
                </div>
              ))}
              {dompet.length === 0 && (
                <p className="text-xs text-slate-400 italic">Belum ada dompet.</p>
              )}
              {dompet.length > 0 &&
                dompet.filter((d) =>
                  [d.nama, d.jenis, d.nomor_rekening || '', d.atas_nama || '']
                    .join(' ')
                    .toLowerCase()
                    .includes(searchPengaturan.trim().toLowerCase())
                ).length === 0 && (
                  <p className="text-xs text-slate-400 italic">Tidak ada dompet yang cocok dengan pencarian.</p>
                )}
            </div>
          </div>
          )}
        </div>
      )}

      {/* MODAL: Dompet */}
      {dompetFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-3">
            <h3 className="text-base font-black text-slate-900">{editDompetId ? 'Edit Dompet' : 'Tambah Dompet'}</h3>
            <label className="block text-xs font-bold text-slate-600">
              Nama
              <input type="text" value={dompetForm.nama} onChange={(e) => setDompetForm({ ...dompetForm, nama: e.target.value })} className="mt-1 w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs" />
            </label>
            <label className="block text-xs font-bold text-slate-600">
              Jenis
              <select disabled={!!editDompetId} value={dompetForm.jenis} onChange={(e) => setDompetForm({ ...dompetForm, jenis: e.target.value as 'tunai' | 'rekening' })} className="mt-1 w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                <option value="rekening">Rekening</option>
                <option value="tunai">Tunai</option>
              </select>
            </label>
            {dompetForm.jenis === 'rekening' && (
              <>
                <label className="block text-xs font-bold text-slate-600">
                  Nomor Rekening
                  <input type="text" value={dompetForm.nomor_rekening} onChange={(e) => setDompetForm({ ...dompetForm, nomor_rekening: e.target.value })} className="mt-1 w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs" />
                </label>
                <label className="block text-xs font-bold text-slate-600">
                  Atas Nama
                  <input type="text" value={dompetForm.atas_nama} onChange={(e) => setDompetForm({ ...dompetForm, atas_nama: e.target.value })} className="mt-1 w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs" />
                </label>
              </>
            )}
            <div className="flex gap-2 pt-1">
              <button type="button" onClick={() => setDompetFormOpen(false)} className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer">Batal</button>
              <button type="button" onClick={submitDompet} className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold cursor-pointer">Simpan</button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Pos */}
      {posFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-3">
            <h3 className="text-base font-black text-slate-900">{editPosId ? 'Edit Pos Kas' : 'Tambah Pos Kas'}</h3>
            <label className="block text-xs font-bold text-slate-600">
              Nama
              <input type="text" value={posForm.nama} onChange={(e) => setPosForm({ ...posForm, nama: e.target.value })} className="mt-1 w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs" />
            </label>
            <label className="block text-xs font-bold text-slate-600">
              Tipe
              <select disabled={!!editPosId} value={posForm.tipe} onChange={(e) => setPosForm({ ...posForm, tipe: e.target.value as 'pemasukan' | 'pengeluaran' })} className="mt-1 w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                <option value="pemasukan">Pemasukan</option>
                <option value="pengeluaran">Pengeluaran</option>
              </select>
            </label>
            <label className="block text-xs font-bold text-slate-600">
              Deskripsi
              <input type="text" value={posForm.deskripsi} onChange={(e) => setPosForm({ ...posForm, deskripsi: e.target.value })} className="mt-1 w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs" />
            </label>
            <div className="flex gap-2 pt-1">
              <button type="button" onClick={() => setPosFormOpen(false)} className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer">Batal</button>
              <button type="button" onClick={submitPos} className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold cursor-pointer">Simpan</button>
            </div>
          </div>
        </div>
      )}


      {/* Pop up pilihan dari bawah: Pemasukan / Pengeluaran.
          Klik button fast action lagi untuk menutup. */}
      {viewCatat === 'pilih' && (
        <>
          <div
            className="fixed inset-0 z-30 bg-slate-900/50"
            onClick={() => setViewCatat(null)}
            aria-hidden="true"
          />
          <div className="fixed inset-x-0 bottom-0 z-30 flex justify-center pointer-events-none">
            <div className="pointer-events-auto w-full max-w-md bg-white rounded-t-3xl shadow-2xl px-4 pt-3 pb-28 sm:pb-6 space-y-3">
              <div className="mx-auto w-10 h-1.5 rounded-full bg-slate-200" aria-hidden="true" />
              <h3 className="text-sm font-black text-slate-900 text-center">Catat Transaksi</h3>
              <button
                type="button"
                onClick={() => pilihTipeCatat('pemasukan')}
                className="w-full text-left bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl p-4 shadow-xs transition active:scale-[0.99] cursor-pointer"
              >
                <span className="block text-sm font-black">Pemasukan</span>
                <span className="block text-xs text-emerald-100 mt-0.5">Uang masuk ke kas, misalnya donasi atau sponsor.</span>
              </button>
              <button
                type="button"
                onClick={() => pilihTipeCatat('pengeluaran')}
                className="w-full text-left bg-rose-600 hover:bg-rose-700 text-white rounded-2xl p-4 shadow-xs transition active:scale-[0.99] cursor-pointer"
              >
                <span className="block text-sm font-black">Pengeluaran</span>
                <span className="block text-xs text-rose-100 mt-0.5">Uang keluar dari kas, misalnya konsumsi atau perlengkapan.</span>
              </button>
            </div>
          </div>
        </>
      )}

      {/* Bottom navbar khusus keuangan (mobile saja) */}
      <div className="md:hidden fixed bottom-3 inset-x-0 z-40 px-3 pointer-events-none flex justify-center">
        <div className="relative pointer-events-auto w-full max-w-md flex items-end">
          <div className="absolute inset-x-0 bottom-0 h-16 flex items-stretch filter drop-shadow-[0_10px_25px_rgba(6,48,93,0.18)]">
            <div className="flex-1 bg-white rounded-l-3xl border-t border-b border-l border-slate-200/90" />
            <svg className="w-[96px] h-16 shrink-0 text-white fill-current block -mx-[1px]" viewBox="0 0 96 64" fill="currentColor">
              <path d="M 0 0 C 24 0, 24 38, 48 38 C 72 38, 72 0, 96 0 L 96 64 L 0 64 Z" />
              <path d="M 0 0.5 C 24 0.5, 24 38.5, 48 38.5 C 72 38.5, 72 0.5, 96 0.5" fill="none" stroke="#e2e8f0" strokeWidth="1.2" />
            </svg>
            <div className="flex-1 bg-white rounded-r-3xl border-t border-b border-r border-slate-200/90" />
          </div>
          <nav className="relative z-10 w-full h-16 flex items-stretch justify-between px-1" aria-label="Navigasi keuangan">
            <NavKeuanganItem
              id="ringkasan"
              label="Ringkasan"
              icon={<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={tab === 'ringkasan' ? '2.4' : '1.8'} d="M5 20V11m7 9V4m7 16v-7" />}
            />
            <NavKeuanganItem
              id="transaksi"
              label="Buku Kas"
              icon={<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={tab === 'transaksi' ? '2.4' : '1.8'} d="M4 19.5A2.5 2.5 0 016.5 17H20V4H6.5A2.5 2.5 0 004 6.5v13zM4 19.5A2.5 2.5 0 006.5 22H20v-5" />}
            />
            <div className="w-[96px] shrink-0 h-16 relative flex items-center justify-center">
              <button
                type="button"
                onClick={openCatatTransaksi}
                title="Catat Transaksi"
                aria-label="Catat Transaksi"
                className="group absolute -top-7 left-1/2 -translate-x-1/2 w-[58px] h-[58px] rounded-full active:scale-95 transition-transform z-20 cursor-pointer"
              >
                <div className="w-[58px] h-[58px] rounded-full flex items-center justify-center text-white shadow-xl transition-all duration-200 border-[3.5px] border-white bg-gradient-to-tr from-emerald-700 to-emerald-500 shadow-emerald-900/30 group-hover:scale-105">
                  <svg className={`w-7 h-7 transition-transform duration-200 ${viewCatat === 'pilih' ? 'rotate-45' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                </div>
              </button>
            </div>
            <NavKeuanganItem
              id="lpj"
              label="LPJ"
              icon={<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={tab === 'lpj' ? '2.4' : '1.8'} d="M9 12h6m-6 4h6m-4-8h.01M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8l-5-5z" />}
            />
            <NavKeuanganItem
              id="pengaturan"
              label="Pengaturan"
              icon={(
                <>
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={tab === 'pengaturan' ? '2.4' : '1.8'} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={tab === 'pengaturan' ? '2.4' : '1.8'} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                </>
              )}
            />
          </nav>
        </div>
      </div>

      {toast && (
        <div className="fixed top-6 inset-x-0 z-50 flex justify-center px-4 pointer-events-none">
          <div className={`pointer-events-auto w-full max-w-sm rounded-2xl border shadow-xl p-4 flex items-start gap-3 ${
            toast.type === 'success' ? 'bg-emerald-50/95 border-emerald-200' : 'bg-rose-50/95 border-rose-200'
          }`}>
            <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 text-white ${toast.type === 'success' ? 'bg-emerald-500' : 'bg-rose-500'}`}>
              {toast.type === 'success' ? '✓' : '!'}
            </div>
            <div className="flex-1 min-w-0">
              <p className={`text-sm font-black ${toast.type === 'success' ? 'text-emerald-900' : 'text-rose-900'}`}>
                {toast.type === 'success' ? 'Berhasil' : 'Gagal'}
              </p>
              <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{toast.message}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
