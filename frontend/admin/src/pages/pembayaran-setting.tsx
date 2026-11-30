import { useEffect, useMemo, useState } from 'react';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8787';

interface RekeningItem {
  id: string;
  bank: string;
  nomor_rekening: string;
  atas_nama: string;
  aktif: number;
  created_at?: string;
}

type TarifKey = 'harga_balita' | 'harga_anak' | 'harga_per_orang';

interface TarifMeta {
  key: TarifKey;
  label: string;
  ket: string;
  allowZero: boolean;
  badgeClass: string;
}

const TARIF_LIST: TarifMeta[] = [
  {
    key: 'harga_balita',
    label: 'Usia 0 - 5 Tahun (Balita)',
    ket: 'Isi 0 jika gratis (tanpa biaya & tanpa jatah makan).',
    allowZero: true,
    badgeClass: 'text-emerald-700',
  },
  {
    key: 'harga_anak',
    label: 'Usia 6 - 10 Tahun (Anak-Anak)',
    ket: 'Tarif khusus anak usia 6 sampai 10 tahun.',
    allowZero: true,
    badgeClass: 'text-amber-700',
  },
  {
    key: 'harga_per_orang',
    label: 'Usia 11 Tahun ke Atas / Dewasa',
    ket: 'Tarif penuh untuk usia 11 tahun ke atas.',
    allowZero: false,
    badgeClass: 'text-[#06305d]',
  },
];

const emptyRekForm = {
  bank: '',
  nomor_rekening: '',
  atas_nama: '',
  aktif: true,
};

const formatRibuan = (raw: string | number): string => {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (!digits) return '';
  return Number(digits).toLocaleString('id-ID');
};

const parseDigits = (formatted: string): number => {
  const digits = formatted.replace(/\D/g, '');
  return digits ? parseInt(digits, 10) : 0;
};

const formatRupiah = (val: string | number) => {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return 'GRATIS (Rp 0)';
  return `Rp ${n.toLocaleString('id-ID')}`;
};

export function PembayaranSetting({ onBack }: { onBack: () => void }) {
  const [tab, setTab] = useState<'rekening' | 'tarif' | 'umum'>('rekening');
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // State Tab Rekening Tujuan
  const [rekeningList, setRekeningList] = useState<RekeningItem[]>([]);
  const [searchRek, setSearchRek] = useState('');
  const [showRekModal, setShowRekModal] = useState(false);
  const [editingRekId, setEditingRekId] = useState<string | null>(null);
  const [rekForm, setRekForm] = useState({ ...emptyRekForm });
  const [rekFormError, setRekFormError] = useState('');
  const [savingRek, setSavingRek] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RekeningItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  // State Tab Tarif Usia (klik dulu untuk edit via modal berpemisah titik)
  const [tarifValues, setTarifValues] = useState<Record<TarifKey, string>>({
    harga_balita: '0',
    harga_anak: '100000',
    harga_per_orang: '200000',
  });
  const [editingTarif, setEditingTarif] = useState<TarifMeta | null>(null);
  const [tarifDraftFormatted, setTarifDraftFormatted] = useState('');
  const [tarifError, setTarifError] = useState('');
  const [savingTarif, setSavingTarif] = useState(false);

  // State Tab Umum
  const [umumForm, setUmumForm] = useState({
    nama_acara: 'Family Camp',
    kontak_panitia_wa: '',
  });
  const [savingUmum, setSavingUmum] = useState(false);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const fetchAll = async (silent = false) => {
    if (!silent) setLoading(true);
    const headers = { Authorization: `Bearer ${localStorage.getItem('token') || ''}` };
    try {
      const [resApp, resRek] = await Promise.all([
        fetch(`${API_URL}/api/admin/settings/app`, { headers }),
        fetch(`${API_URL}/api/admin/rekening`, { headers }),
      ]);
      if (resApp.ok) {
        const json = await resApp.json();
        const d = json.data || {};
        setTarifValues({
          harga_balita: d.harga_balita ?? '0',
          harga_anak: d.harga_anak ?? '100000',
          harga_per_orang: d.harga_per_orang ?? '200000',
        });
        setUmumForm({
          nama_acara: d.nama_acara || 'Family Camp',
          kontak_panitia_wa: d.kontak_panitia_wa || '',
        });
      }
      if (resRek.ok) {
        const jsonRek = await resRek.json();
        setRekeningList(jsonRek.data || []);
      }
    } catch {
      setToast({ type: 'error', message: 'Gagal memuat pengaturan.' });
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll(false);
  }, []);

  const filteredRekening = useMemo(() => {
    const q = searchRek.trim().toLowerCase();
    if (!q) return rekeningList;
    return rekeningList.filter(
      (r) =>
        r.bank.toLowerCase().includes(q) ||
        r.nomor_rekening.toLowerCase().includes(q) ||
        r.atas_nama.toLowerCase().includes(q)
    );
  }, [rekeningList, searchRek]);

  const activeRekening = useMemo(
    () => rekeningList.find((r) => r.aktif === 1) || null,
    [rekeningList]
  );

  const openAddRek = () => {
    setEditingRekId(null);
    setRekForm({
      ...emptyRekForm,
      aktif: rekeningList.length === 0,
    });
    setRekFormError('');
    setShowRekModal(true);
  };

  const openEditRek = (item: RekeningItem) => {
    setEditingRekId(item.id);
    setRekForm({
      bank: item.bank,
      nomor_rekening: item.nomor_rekening,
      atas_nama: item.atas_nama,
      aktif: item.aktif === 1,
    });
    setRekFormError('');
    setShowRekModal(true);
  };

  const handleSaveRek = async (e: React.FormEvent) => {
    e.preventDefault();
    setRekFormError('');
    const bank = rekForm.bank.trim();
    const nomor_rekening = rekForm.nomor_rekening.trim();
    const atas_nama = rekForm.atas_nama.trim();

    if (!bank || !nomor_rekening || !atas_nama) {
      setRekFormError('Nama bank, nomor rekening, dan atas nama wajib diisi.');
      return;
    }

    setSavingRek(true);
    try {
      const url = editingRekId
        ? `${API_URL}/api/admin/rekening/${editingRekId}`
        : `${API_URL}/api/admin/rekening`;
      const method = editingRekId ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token') || ''}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ bank, nomor_rekening, atas_nama, aktif: rekForm.aktif }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setShowRekModal(false);
        setToast({
          type: 'success',
          message: editingRekId ? 'Data rekening diperbarui.' : 'Rekening tujuan ditambahkan.',
        });
        await fetchAll(true);
      } else {
        setRekFormError(data.error || 'Gagal menyimpan rekening.');
      }
    } catch {
      setRekFormError('Terjadi kesalahan jaringan.');
    } finally {
      setSavingRek(false);
    }
  };

  const handleToggleRekStatus = async (item: RekeningItem) => {
    setTogglingId(item.id);
    try {
      const nextAktif = item.aktif !== 1;
      const res = await fetch(`${API_URL}/api/admin/rekening/${item.id}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token') || ''}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ aktif: nextAktif }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setToast({
          type: 'success',
          message:
            data.message ||
            (nextAktif ? `Rekening ${item.bank} diaktifkan.` : `Rekening ${item.bank} dinonaktifkan.`),
        });
        await fetchAll(true);
      } else {
        setToast({ type: 'error', message: data.error || 'Gagal mengubah status rekening.' });
      }
    } catch {
      setToast({ type: 'error', message: 'Terjadi kesalahan jaringan.' });
    } finally {
      setTogglingId(null);
    }
  };

  const handleConfirmDeleteRek = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`${API_URL}/api/admin/rekening/${deleteTarget.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${localStorage.getItem('token') || ''}` },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setToast({ type: 'success', message: `Rekening ${deleteTarget.bank} dihapus.` });
        setDeleteTarget(null);
        await fetchAll(true);
      } else {
        setToast({ type: 'error', message: data.error || 'Gagal menghapus rekening.' });
      }
    } catch {
      setToast({ type: 'error', message: 'Terjadi kesalahan jaringan.' });
    } finally {
      setDeleting(false);
    }
  };

  const openEditTarif = (meta: TarifMeta) => {
    setEditingTarif(meta);
    setTarifDraftFormatted(formatRibuan(tarifValues[meta.key] || '0'));
    setTarifError('');
  };

  const handleSaveTarif = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTarif) return;
    setTarifError('');

    const rawDigits = tarifDraftFormatted.replace(/\D/g, '');
    if (!rawDigits) {
      setTarifError('Nominal tarif wajib diisi.');
      return;
    }
    const nominal = parseDigits(tarifDraftFormatted);
    if (!editingTarif.allowZero && nominal <= 0) {
      setTarifError(`Tarif ${editingTarif.label} harus lebih dari Rp 0.`);
      return;
    }

    setSavingTarif(true);
    try {
      const res = await fetch(`${API_URL}/api/admin/settings/app`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token') || ''}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ [editingTarif.key]: String(nominal) }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setTarifValues((prev) => ({ ...prev, [editingTarif.key]: String(nominal) }));
        setToast({ type: 'success', message: `Tarif ${editingTarif.label} berhasil diperbarui.` });
        setEditingTarif(null);
      } else {
        setTarifError(data.error || 'Gagal menyimpan tarif.');
      }
    } catch {
      setTarifError('Terjadi kesalahan jaringan.');
    } finally {
      setSavingTarif(false);
    }
  };

  const handleSaveUmum = async () => {
    setSavingUmum(true);
    try {
      const res = await fetch(`${API_URL}/api/admin/settings/app`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token') || ''}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          nama_acara: umumForm.nama_acara.trim(),
          kontak_panitia_wa: umumForm.kontak_panitia_wa.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setToast({ type: 'success', message: 'Pengaturan umum berhasil disimpan.' });
      } else {
        setToast({ type: 'error', message: data.error || 'Gagal menyimpan pengaturan.' });
      }
    } catch {
      setToast({ type: 'error', message: 'Terjadi kesalahan jaringan.' });
    } finally {
      setSavingUmum(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-xs font-bold text-slate-700 shadow-xs transition active:scale-95 cursor-pointer"
      >
        <svg className="w-4 h-4 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M15 19l-7-7 7-7" />
        </svg>
        <span>Kembali ke Pengaturan</span>
      </button>

      <div>
        <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">Pembayaran & Rekening</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Kelola rekening tujuan transfer, tarif pendaftaran peserta, serta informasi acara.
        </p>
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400">
          <div className="inline-block animate-spin rounded-full h-7 w-7 border-3 border-[#06305d] border-t-transparent"></div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* 3 Tab: Rekening Tujuan | Tarif | Umum */}
          <div className="grid grid-cols-3 sm:inline-flex w-full sm:w-auto p-1 bg-white border border-slate-200 rounded-xl shadow-xs gap-1">
            {(
              [
                { id: 'rekening', label: 'Rekening' },
                { id: 'tarif', label: 'Tarif Usia' },
                { id: 'umum', label: 'Umum' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-3 sm:px-4 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                  tab === t.id ? 'bg-[#06305d] text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab === 'rekening' && (
            <div className="space-y-4">
              {activeRekening ? (
                <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-start gap-2.5 text-xs text-emerald-900">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 mt-1 shrink-0" />
                  <div className="min-w-0">
                    <p className="font-bold">
                      Rekening Aktif di Pendaftaran: {activeRekening.bank} ({activeRekening.nomor_rekening})
                    </p>
                    <p className="text-[11px] text-emerald-700 mt-0.5">
                      a.n. {activeRekening.atas_nama} — Hanya 1 rekening yang dapat aktif dalam satu waktu.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 font-semibold">
                  ⚠ Belum ada rekening yang berstatus Aktif. Aktifkan salah satu rekening agar tampil pada form pendaftaran peserta.
                </div>
              )}

              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-2.5">
                <div className="relative flex-1 min-w-0">
                  <svg
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                  <input
                    type="text"
                    value={searchRek}
                    onChange={(e) => setSearchRek(e.target.value)}
                    placeholder="Cari nama bank, nomor rekening, atau atas nama..."
                    className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#06305d]/20 focus:border-[#06305d]"
                  />
                </div>
                <button
                  type="button"
                  onClick={openAddRek}
                  className="shrink-0 px-4 py-2.5 bg-[#06305d] hover:bg-[#0a4583] text-white rounded-xl text-xs font-bold shadow-xs transition active:scale-95 cursor-pointer inline-flex items-center justify-center gap-1.5"
                >
                  <span className="text-base leading-none">+</span>
                  <span>Tambah Rekening</span>
                </button>
              </div>

              {filteredRekening.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-400 space-y-1">
                  <p className="text-sm font-bold text-slate-700">
                    {searchRek ? 'Rekening tidak ditemukan' : 'Belum ada rekening tersimpan'}
                  </p>
                  <p className="text-xs">
                    {searchRek
                      ? 'Coba kata kunci pencarian lain.'
                      : 'Tambahkan rekening bank tujuan melalui tombol "+ Tambah Rekening".'}
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredRekening.map((rek) => {
                    const isAktif = rek.aktif === 1;
                    const busy = togglingId === rek.id;
                    return (
                      <div
                        key={rek.id}
                        className={`rounded-2xl border p-4 transition space-y-3 ${
                          isAktif
                            ? 'bg-white border-emerald-300 ring-2 ring-emerald-500/10 shadow-xs'
                            : 'bg-white border-slate-200 shadow-xs'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 space-y-0.5">
                            <p className="text-sm font-black text-slate-900 truncate">{rek.bank}</p>
                            <p className="text-xs font-mono font-bold text-[#06305d]">{rek.nomor_rekening}</p>
                            <p className="text-[11px] text-slate-500 truncate">a.n. {rek.atas_nama}</p>
                          </div>
                          <span
                            className={`shrink-0 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                              isAktif
                                ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                : 'bg-slate-100 text-slate-500 border-slate-200'
                            }`}
                          >
                            {isAktif ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </div>

                        <div className="pt-2.5 border-t border-slate-100 flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleToggleRekStatus(rek)}
                            className={`flex-1 sm:flex-none px-3.5 py-2 rounded-xl text-[11px] font-bold transition active:scale-95 disabled:opacity-50 cursor-pointer ${
                              isAktif
                                ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200'
                                : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs'
                            }`}
                          >
                            {busy ? 'Memproses...' : isAktif ? 'Nonaktifkan' : 'Aktifkan Rekening'}
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditRek(rek)}
                            className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold transition cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(rek)}
                            aria-label={`Hapus rekening ${rek.bank}`}
                            className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200/70 text-[11px] font-bold transition cursor-pointer"
                          >
                            Hapus
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'tarif' && (
            <div className="space-y-3">
              <div className="p-3.5 rounded-2xl bg-sky-50 border border-sky-200 text-[11px] text-sky-900 leading-relaxed">
                <strong>Mode Aman Anti-Salah Input:</strong> Nominal tarif dikunci pada tampilan awal. Klik salah satu kartu atau tombol <strong>Edit</strong> untuk mengubah nominal dengan pemisah titik ribuan.
              </div>

              {TARIF_LIST.map((meta) => (
                <button
                  key={meta.key}
                  type="button"
                  onClick={() => openEditTarif(meta)}
                  className="w-full text-left bg-white rounded-2xl border border-slate-200 hover:border-[#06305d]/40 hover:shadow-sm p-4 transition active:scale-[0.995] cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <p className="text-xs sm:text-sm font-black text-slate-900">{meta.label}</p>
                      <p className="text-[11px] text-slate-500">{meta.ket}</p>
                    </div>
                    <div className="shrink-0 flex items-center gap-2.5">
                      <div className="text-right">
                        <p className={`text-sm sm:text-base font-mono font-black whitespace-nowrap ${meta.badgeClass}`}>
                          {formatRupiah(tarifValues[meta.key])}
                        </p>
                      </div>
                      <span className="px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-bold">
                        Edit
                      </span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}

          {tab === 'umum' && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
              <div>
                <h2 className="text-sm font-black text-slate-900">Pengaturan Umum</h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Nama acara dan nomor WhatsApp panitia yang tampil di portal peserta serta template pesan.
                </p>
              </div>
              <div className="space-y-3">
                <label className="block text-xs font-bold text-slate-600">
                  Nama Acara
                  <input
                    type="text"
                    value={umumForm.nama_acara}
                    placeholder="Family Camp"
                    onChange={(e) => setUmumForm({ ...umumForm, nama_acara: e.target.value })}
                    className="mt-1 w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#06305d]/20 focus:border-[#06305d]"
                  />
                </label>
                <label className="block text-xs font-bold text-slate-600">
                  Kontak WA Panitia
                  <input
                    type="text"
                    value={umumForm.kontak_panitia_wa}
                    placeholder="081234567890"
                    onChange={(e) => setUmumForm({ ...umumForm, kontak_panitia_wa: e.target.value })}
                    className="mt-1 w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#06305d]/20 focus:border-[#06305d]"
                  />
                </label>
              </div>

              <div className="pt-1">
                <button
                  type="button"
                  onClick={handleSaveUmum}
                  disabled={savingUmum}
                  className="w-full sm:w-auto px-6 py-3 bg-[#06305d] hover:bg-[#0a4583] text-white rounded-xl text-xs font-bold shadow-xs transition active:scale-95 disabled:opacity-50 cursor-pointer"
                >
                  {savingUmum ? 'Menyimpan...' : 'Simpan Pengaturan Umum'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal Edit Tarif (dengan pemisah titik ribuan otomatis) */}
      {editingTarif && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-xs p-0 sm:p-4"
          onClick={() => {
            if (!savingTarif) setEditingTarif(null);
          }}
        >
          <div
            className="bg-white rounded-t-3xl sm:rounded-3xl w-full sm:max-w-md p-5 sm:p-6 shadow-2xl border border-slate-100 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Ubah Tarif Peserta</p>
                <h2 className="text-base font-black text-slate-900 mt-0.5">{editingTarif.label}</h2>
              </div>
              <button
                type="button"
                onClick={() => setEditingTarif(null)}
                className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveTarif} className="space-y-3 text-xs">
              {tarifError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
                  {tarifError}
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1.5">Nominal Tarif (Rp)</label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-black text-slate-400">
                    Rp
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoFocus
                    value={tarifDraftFormatted}
                    onChange={(e) => setTarifDraftFormatted(formatRibuan(e.target.value))}
                    placeholder="0"
                    className="w-full pl-10 pr-4 py-3 bg-slate-50 border border-slate-300 rounded-xl text-base font-mono font-black text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#06305d]/20 focus:border-[#06305d]"
                  />
                </div>
                <p className="text-[11px] text-slate-500 mt-1.5">{editingTarif.ket}</p>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingTarif(null)}
                  disabled={savingTarif}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold transition cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingTarif}
                  className="flex-1 py-2.5 rounded-xl bg-[#06305d] hover:bg-[#0a4583] text-white font-bold shadow-xs transition active:scale-95 disabled:opacity-50 cursor-pointer"
                >
                  {savingTarif ? 'Menyimpan...' : 'Simpan Tarif'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Tambah / Edit Rekening */}
      {showRekModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-xs p-0 sm:p-4"
          onClick={() => {
            if (!savingRek) setShowRekModal(false);
          }}
        >
          <div
            className="bg-white rounded-t-3xl sm:rounded-3xl w-full sm:max-w-md p-5 sm:p-6 shadow-2xl border border-slate-100 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-black text-slate-900">
                {editingRekId ? 'Edit Rekening Tujuan' : 'Tambah Rekening Tujuan'}
              </h2>
              <button
                type="button"
                onClick={() => setShowRekModal(false)}
                className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveRek} className="space-y-3 text-xs">
              {rekFormError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
                  {rekFormError}
                </div>
              )}

              <label className="block font-bold text-slate-700">
                Nama Bank <span className="text-rose-500">*</span>
                <input
                  type="text"
                  value={rekForm.bank}
                  onChange={(e) => setRekForm({ ...rekForm, bank: e.target.value })}
                  placeholder="Contoh: BCA Syariah"
                  className="mt-1 w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#06305d]/20 focus:border-[#06305d]"
                />
              </label>

              <label className="block font-bold text-slate-700">
                Nomor Rekening <span className="text-rose-500">*</span>
                <input
                  type="text"
                  value={rekForm.nomor_rekening}
                  onChange={(e) => setRekForm({ ...rekForm, nomor_rekening: e.target.value })}
                  placeholder="Contoh: 0680909090"
                  className="mt-1 w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#06305d]/20 focus:border-[#06305d]"
                />
              </label>

              <label className="block font-bold text-slate-700">
                Atas Nama <span className="text-rose-500">*</span>
                <input
                  type="text"
                  value={rekForm.atas_nama}
                  onChange={(e) => setRekForm({ ...rekForm, atas_nama: e.target.value })}
                  placeholder="Contoh: Yayasan Muslim Scene Official"
                  className="mt-1 w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#06305d]/20 focus:border-[#06305d]"
                />
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rekForm.aktif}
                  onChange={(e) => setRekForm({ ...rekForm, aktif: e.target.checked })}
                  className="mt-0.5 rounded"
                />
                <span>
                  <span className="font-bold text-slate-800 block">Jadikan rekening aktif</span>
                  <span className="text-[11px] text-slate-500">
                    Jika dicentang, rekening lain yang sedang aktif otomatis dinonaktifkan.
                  </span>
                </span>
              </label>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowRekModal(false)}
                  disabled={savingRek}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold transition cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingRek}
                  className="flex-1 py-2.5 rounded-xl bg-[#06305d] hover:bg-[#0a4583] text-white font-bold shadow-xs transition active:scale-95 disabled:opacity-50 cursor-pointer"
                >
                  {savingRek ? 'Menyimpan...' : 'Simpan Rekening'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus Rekening */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
          onClick={() => {
            if (!deleting) setDeleteTarget(null);
          }}
        >
          <div
            className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-slate-100 text-center space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center mx-auto">
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                />
              </svg>
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900">Hapus Rekening?</h3>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                Hapus rekening <strong>{deleteTarget.bank}</strong> ({deleteTarget.nomor_rekening}) dari daftar?
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteRek}
                disabled={deleting}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition disabled:opacity-50 cursor-pointer"
              >
                {deleting ? 'Menghapus...' : 'Ya, Hapus'}
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed top-6 inset-x-0 z-50 flex justify-center px-4 pointer-events-none">
          <div
            className={`pointer-events-auto w-full max-w-sm rounded-2xl border shadow-xl p-4 flex items-start gap-3 ${
              toast.type === 'success' ? 'bg-emerald-50/95 border-emerald-200' : 'bg-rose-50/95 border-rose-200'
            }`}
          >
            <div
              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 text-white ${
                toast.type === 'success' ? 'bg-emerald-500' : 'bg-rose-500'
              }`}
            >
              {toast.type === 'success' ? '✓' : '!'}
            </div>
            <p className="text-xs text-slate-700 leading-relaxed pt-1.5">{toast.message}</p>
          </div>
        </div>
      )}
    </div>
  );
}
