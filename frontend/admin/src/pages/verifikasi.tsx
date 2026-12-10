import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8787';

interface Anggota {
  id: string;
  nama: string;
  jenis_kelamin: string;
  peran: string;
  usia: number | null;
  ukuran_kaos: string | null;
  catatan_medis: string | null;
  is_gratis: number;
  qr_token: string | null;
  status_hadir: string;
  attended_at: string | null;
}

interface AddonPesanan {
  id: string;
  addon_id: string;
  nama_item: string;
  qty: number;
  harga_satuan: number;
  subtotal: number;
}

interface AddonOrderItem {
  id: string;
  order_id: string;
  addon_id: string;
  nama_item: string;
  qty: number;
  harga_satuan: number;
  subtotal: number;
}

interface AddonOrder {
  id: string;
  grup_id: string;
  order_token: string;
  total: number;
  bukti_url: string | null;
  status: 'menunggu_pembayaran' | 'menunggu_verifikasi' | 'lunas' | 'ditolak';
  nominal_dibayar: number | null;
  selisih_bayar: number;
  alasan_tolak: string | null;
  catatan: string | null;
  created_by: string | null;
  created_at: string;
  paid_at: string | null;
  confirmed_at: string | null;
  confirmed_by: string | null;
  items: AddonOrderItem[];
  pic_nama?: string;
  pic_whatsapp?: string;
  nomor_grup?: string | null;
}

interface CatalogAddonItem {
  id: string;
  nama: string;
  deskripsi: string | null;
  harga: number;
  aktif: number;
  kategori?: string;
}

interface Grup {
  id: string;
  tipe: 'keluarga' | 'non_keluarga';
  pic_nama: string;
  pic_whatsapp: string;
  pic_email: string | null;
  jumlah_anggota: number;
  biaya_wajib: number;
  biaya_addon: number;
  kode_unik: number;
  grand_total: number;
  bukti_url: string | null;
  payment_token: string;
  status: 'draft' | 'menunggu_pembayaran' | 'menunggu_verifikasi' | 'lunas' | 'ditolak';
  alasan_tolak: string | null;
  created_at: string;
  paid_at: string | null;
  confirmed_at: string | null;
  confirmed_by: string | null;
  nominal_dibayar: number | null;
  selisih_bayar: number;
  nomor_grup: string | null;
  anggota: Anggota[];
  addons?: AddonPesanan[];
  addon_orders?: AddonOrder[];
}

interface DompetOpt {
  id: string;
  nama: string;
  jenis: string;
}

const formatRupiah = (n: number): string => {
  return 'Rp ' + (n || 0).toLocaleString('id-ID');
};

function formatTanggal(isoString?: string): string {
  if (!isoString) return '-';
  try {
    const s = String(isoString).trim();
    const hasTz = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(s);
    const iso = hasTz ? s : s.replace(' ', 'T') + 'Z';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return isoString;
    return d.toLocaleString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Jakarta',
    });
  } catch {
    return isoString;
  }
}

function statusBadge(status: string) {
  const styles: Record<string, string> = {
    draft: 'bg-slate-100 text-slate-700 border border-slate-200',
    menunggu_pembayaran: 'bg-amber-100 text-amber-800 border border-amber-200',
    menunggu_verifikasi: 'bg-sky-100 text-sky-800 border border-sky-200',
    lunas: 'bg-emerald-100 text-emerald-800 border border-emerald-200',
    ditolak: 'bg-rose-100 text-rose-800 border border-rose-200',
  };
  return styles[status] || 'bg-slate-100 text-slate-800 border border-slate-200';
}

function statusLabel(status: string): string {
  const map: Record<string, string> = {
    draft: 'Draft',
    menunggu_pembayaran: 'Menunggu Pembayaran',
    menunggu_verifikasi: 'Menunggu Verifikasi',
    lunas: 'Lunas',
    ditolak: 'Ditolak',
  };
  return map[status] || status;
}

export function Verifikasi() {
  const [searchParams, setSearchParams] = useSearchParams();
  const detailId = searchParams.get('id');

  const [grup, setGrup] = useState<Grup[]>([]);
  const [addonOrders, setAddonOrders] = useState<AddonOrder[]>([]);
  const [activeTab, setActiveTab] = useState<'grup' | 'addon'>('grup');
  const [filter, setFilter] = useState<string>('semua');
  const [showFilter, setShowFilter] = useState(false);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  const [waModal, setWaModal] = useState<{ waUrl: string; nama: string; kodeAkses?: string; title?: string; subtitle?: string } | null>(null);
  const [batalLunasModal, setBatalLunasModal] = useState<Grup | null>(null);
  const [hapusModal, setHapusModal] = useState<Grup | null>(null);
  const [konfirmasiModal, setKonfirmasiModal] = useState<Grup | null>(null);
  const [konfirmasiNominal, setKonfirmasiNominal] = useState('');
  const [konfirmasiDompet, setKonfirmasiDompet] = useState('');
  const [dompetList, setDompetList] = useState<DompetOpt[]>([]);

  const [createAddonModal, setCreateAddonModal] = useState<Grup | null>(null);
  const [catalogAddons, setCatalogAddons] = useState<CatalogAddonItem[]>([]);
  const [addonQtyMap, setAddonQtyMap] = useState<Record<string, number>>({});
  const [addonCatatan, setAddonCatatan] = useState('');
  const [addonKonfirmasiModal, setAddonKonfirmasiModal] = useState<AddonOrder | null>(null);
  const [addonKonfirmasiNominal, setAddonKonfirmasiNominal] = useState('');
  const [addonKonfirmasiDompet, setAddonKonfirmasiDompet] = useState('');
  const [addonTolakModal, setAddonTolakModal] = useState<AddonOrder | null>(null);
  const [addonTolakAlasan, setAddonTolakAlasan] = useState('');

  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    fetchGrup(false);
    fetchAddonOrders();
    const interval = setInterval(() => {
      fetchGrup(true);
      fetchAddonOrders();
    }, 5000);
    const handleFocus = () => {
      fetchGrup(true);
      fetchAddonOrders();
    };
    window.addEventListener('focus', handleFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
    };
  }, []);

  const fetchAddonOrders = async () => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/admin/addon-orders`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setAddonOrders(data.data || []);
      }
    } catch (err) {
      console.error('Failed to fetch addon orders:', err);
    }
  };

  const fetchGrup = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/admin/grup`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        const incoming: Grup[] = data.data || [];
        setGrup((prev) => {
          const prevMap = new Map(prev.map((x) => [x.id, x]));
          return incoming.map((g) => {
            const old = prevMap.get(g.id);
            return old ? { ...g, addons: old.addons, addon_orders: old.addon_orders } : g;
          });
        });
      }
    } catch (err) {
      console.error('Failed to fetch grup:', err);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const fetchGrupDetail = async (id: string): Promise<Grup | null> => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/admin/grup/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        return data.data as Grup;
      }
    } catch (err) {
      console.error('Failed to fetch detail grup:', err);
    }
    return null;
  };

  const fetchDompet = async () => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/keuangan/dompet`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        const list: DompetOpt[] = data.data || [];
        setDompetList(list);
        return list;
      }
    } catch (err) {
      console.error('Failed to fetch dompet:', err);
    }
    return [];
  };

  const openKonfirmasi = async (g: Grup) => {
    setKonfirmasiNominal(String(g.grand_total || 0));
    setKonfirmasiModal(g);
    const dList = await fetchDompet();
    const defDompet = dList.find((d) => d.jenis === 'rekening') || dList[0];
    setKonfirmasiDompet(defDompet?.id || '');
  };

  const submitKonfirmasi = async () => {
    if (!konfirmasiModal) return;
    const nominal = parseInt(String(konfirmasiNominal).replace(/\D/g, ''), 10);
    if (!nominal || nominal <= 0) {
      setToast({ type: 'error', message: 'Nominal diterima harus lebih dari 0.' });
      return;
    }
    setActionLoading(konfirmasiModal.id);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/admin/grup/${konfirmasiModal.id}/konfirmasi`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nominal_dibayar: nominal,
          dompet_id: konfirmasiDompet || undefined,
          pos_id: 'pos_pendaftaran',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const nama = konfirmasiModal.pic_nama;
        setKonfirmasiModal(null);
        await fetchGrup(true);
        if (data.wa_url) {
          setWaModal({ waUrl: data.wa_url, nama, kodeAkses: data.kode_akses });
        } else {
          setToast({ type: 'success', message: 'Pendaftaran grup berhasil dikonfirmasi (Lunas).' });
        }
      } else {
        setToast({ type: 'error', message: data.error || 'Gagal mengonfirmasi grup.' });
      }
    } catch {
      setToast({ type: 'error', message: 'Terjadi kesalahan saat mengonfirmasi grup.' });
    } finally {
      setActionLoading(null);
    }
  };

  const handleBatalLunas = (g: Grup) => {
    setBatalLunasModal(g);
  };

  const confirmBatalLunas = async () => {
    if (!batalLunasModal) return;
    setActionLoading(batalLunasModal.id);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/admin/grup/${batalLunasModal.id}/batal-lunas`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setBatalLunasModal(null);
        await fetchGrup(true);
        setToast({ type: 'success', message: 'Status lunas dibatalkan & jurnal pembalik dicatat.' });
      } else {
        setToast({ type: 'error', message: data.error || 'Gagal membatalkan lunas.' });
      }
    } catch {
      setToast({ type: 'error', message: 'Terjadi kesalahan.' });
    } finally {
      setActionLoading(null);
    }
  };

  const handleKonfirmasi = (g: Grup) => {
    void openKonfirmasi(g);
  };

  const handleKirimWa = async (g: Grup, jenis: 'undangan' | 'pengingat' | 'lunas') => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/admin/grup/${g.id}/wa-link?jenis=${jenis}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.wa_url) {
        window.open(data.wa_url, '_blank');
      } else {
        setToast({ type: 'error', message: data.error || 'Gagal membuat link WhatsApp.' });
      }
    } catch {
      setToast({ type: 'error', message: 'Terjadi kesalahan saat membuat link WhatsApp.' });
    }
  };

  const confirmHapus = async () => {
    if (!hapusModal) return;
    setActionLoading(hapusModal.id);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/admin/grup/${hapusModal.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        await fetchGrup(true);
        setSearchParams({});
        setToast({ type: 'success', message: `Data grup "${hapusModal.pic_nama}" berhasil dihapus.` });
      } else {
        setToast({ type: 'error', message: data.error || 'Gagal menghapus grup.' });
      }
    } catch (err) {
      setToast({ type: 'error', message: 'Terjadi kesalahan saat menghapus data.' });
    } finally {
      setActionLoading(null);
      setHapusModal(null);
    }
  };

  const refreshDetailIfOpen = async (grupId?: string) => {
    await fetchAddonOrders();
    if (detailId && (!grupId || detailId === grupId)) {
      const d = await fetchGrupDetail(detailId);
      if (d) setGrup((prev) => prev.map((x) => (x.id === detailId ? d : x)));
    }
  };

  const openCreateAddonModal = async (g: Grup) => {
    setCreateAddonModal(g);
    setAddonQtyMap({});
    setAddonCatatan('');
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/admin/addon-items`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setCatalogAddons((data.data || []).filter((i: CatalogAddonItem) => i.kategori === 'paket'));
      }
    } catch (err) {
      console.error('Failed to load addon catalog:', err);
    }
  };

  const submitCreateAddonOrder = async () => {
    if (!createAddonModal) return;
    const items = Object.entries(addonQtyMap)
      .filter(([, qty]) => qty > 0)
      .map(([addon_id, qty]) => ({ addon_id, qty }));
    if (items.length === 0) {
      setToast({ type: 'error', message: 'Pilih minimal 1 item tambahan sewa.' });
      return;
    }
    setActionLoading(createAddonModal.id);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/admin/grup/${createAddonModal.id}/addon-orders`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ items, catatan: addonCatatan.trim() || undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const nama = createAddonModal.pic_nama;
        const gId = createAddonModal.id;
        setCreateAddonModal(null);
        await refreshDetailIfOpen(gId);
        if (data.wa_url) {
          setWaModal({
            waUrl: data.wa_url,
            nama,
            title: 'Tagihan Tambahan Sewa Dibuat!',
            subtitle: `Tagihan tambahan untuk ${nama} telah dibuat. Kirim link pembayaran ke WhatsApp peserta sekarang?`,
          });
        } else {
          setToast({ type: 'success', message: 'Tagihan tambahan sewa berhasil dibuat.' });
        }
      } else {
        setToast({ type: 'error', message: data.error || 'Gagal membuat tagihan tambahan.' });
      }
    } catch {
      setToast({ type: 'error', message: 'Terjadi kesalahan saat membuat tagihan tambahan.' });
    } finally {
      setActionLoading(null);
    }
  };

  const handleAddonWaLink = async (order: AddonOrder, jenis: 'tagihan' | 'lunas') => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/admin/addon-orders/${order.id}/wa-link?jenis=${jenis}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.wa_url) {
        window.open(data.wa_url, '_blank');
      } else {
        setToast({ type: 'error', message: data.error || 'Gagal membuat link WA.' });
      }
    } catch {
      setToast({ type: 'error', message: 'Gagal membuat link WA.' });
    }
  };

  const openAddonKonfirmasi = async (order: AddonOrder) => {
    setAddonKonfirmasiNominal(String(order.total || 0));
    setAddonKonfirmasiModal(order);
    const dList = await fetchDompet();
    const defDompet = dList.find((d) => d.jenis === 'rekening') || dList[0];
    setAddonKonfirmasiDompet(defDompet?.id || '');
  };

  const submitAddonKonfirmasi = async () => {
    if (!addonKonfirmasiModal) return;
    const nominal = parseInt(String(addonKonfirmasiNominal).replace(/\D/g, ''), 10);
    if (!nominal || nominal <= 0) {
      setToast({ type: 'error', message: 'Nominal diterima harus lebih dari 0.' });
      return;
    }
    setActionLoading(addonKonfirmasiModal.id);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/admin/addon-orders/${addonKonfirmasiModal.id}/konfirmasi`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nominal_dibayar: nominal,
          dompet_id: addonKonfirmasiDompet || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const gId = addonKonfirmasiModal.grup_id;
        const nama = addonKonfirmasiModal.pic_nama || 'Peserta';
        setAddonKonfirmasiModal(null);
        await refreshDetailIfOpen(gId);
        if (data.wa_url) {
          setWaModal({
            waUrl: data.wa_url,
            nama,
            title: 'Tambahan Sewa Dikonfirmasi Lunas!',
            subtitle: `Pembayaran tambahan sewa untuk ${nama} telah dicatat ke kas. Kirim konfirmasi ke WhatsApp peserta?`,
          });
        } else {
          setToast({ type: 'success', message: 'Tambahan sewa dikonfirmasi lunas.' });
        }
      } else {
        setToast({ type: 'error', message: data.error || 'Gagal mengonfirmasi order tambahan.' });
      }
    } catch {
      setToast({ type: 'error', message: 'Terjadi kesalahan saat konfirmasi order tambahan.' });
    } finally {
      setActionLoading(null);
    }
  };

  const submitAddonTolak = async () => {
    if (!addonTolakModal) return;
    setActionLoading(addonTolakModal.id);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/admin/addon-orders/${addonTolakModal.id}/tolak`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ alasan_tolak: addonTolakAlasan.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const gId = addonTolakModal.grup_id;
        setAddonTolakModal(null);
        setAddonTolakAlasan('');
        await refreshDetailIfOpen(gId);
        setToast({ type: 'success', message: 'Bukti tambahan sewa ditolak.' });
      } else {
        setToast({ type: 'error', message: data.error || 'Gagal menolak order tambahan.' });
      }
    } catch {
      setToast({ type: 'error', message: 'Terjadi kesalahan saat menolak order tambahan.' });
    } finally {
      setActionLoading(null);
    }
  };

  const handleAddonBatalLunas = async (order: AddonOrder) => {
    setActionLoading(order.id);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/admin/addon-orders/${order.id}/batal-lunas`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        await refreshDetailIfOpen(order.grup_id);
        setToast({ type: 'success', message: 'Status lunas order tambahan dibatalkan & jurnal pembalik dicatat.' });
      } else {
        setToast({ type: 'error', message: data.error || 'Gagal membatalkan lunas order tambahan.' });
      }
    } catch {
      setToast({ type: 'error', message: 'Terjadi kesalahan.' });
    } finally {
      setActionLoading(null);
    }
  };

  const handleAddonHapus = async (order: AddonOrder) => {
    setActionLoading(order.id);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/admin/addon-orders/${order.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        await refreshDetailIfOpen(order.grup_id);
        setToast({ type: 'success', message: 'Tagihan tambahan berhasil dihapus.' });
      } else {
        setToast({ type: 'error', message: data.error || 'Gagal menghapus tagihan tambahan.' });
      }
    } catch {
      setToast({ type: 'error', message: 'Terjadi kesalahan.' });
    } finally {
      setActionLoading(null);
    }
  };

  const renderModals = () => (
    <>
      {waModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-emerald-100 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center mx-auto">
              <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <div>
              <span className="inline-block px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold uppercase tracking-wider mb-1">
                Proses 2: Kirim Tiket WA
              </span>
              <h3 className="text-base font-black text-slate-900">{waModal.title || 'Pembayaran Dikonfirmasi Lunas!'}</h3>
              <p className="text-xs text-slate-500 leading-relaxed mt-1">
                {waModal.subtitle || (
                  <>
                    Grup <strong className="text-slate-800">{waModal.nama}</strong> telah lunas dan QR Code diterbitkan. Kirim
                    pesan WA lunas berisi kode akses untuk cek status &amp; QR Code sekarang?
                  </>
                )}
              </p>
            </div>
            {waModal.kodeAkses && (
              <div className="bg-slate-50 rounded-xl p-2.5 border border-slate-200 text-xs">
                <span className="text-[10px] text-slate-400 uppercase font-bold block">Kode Akses Cek Status</span>
                <span className="font-mono font-bold text-[#06305d] select-all">{waModal.kodeAkses}</span>
              </div>
            )}
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setWaModal(null)}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition active:scale-95 cursor-pointer"
              >
                Nanti
              </button>
              <button
                type="button"
                onClick={() => {
                  window.open(waModal.waUrl, '_blank');
                  setWaModal(null);
                }}
                className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition shadow-sm active:scale-95 cursor-pointer"
              >
                Kirim WA Sekarang
              </button>
            </div>
          </div>
        </div>
      )}

      {batalLunasModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-rose-100 text-center">
            <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center mx-auto mb-4">
              <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </div>
            <h3 className="text-base font-black text-slate-900 mb-1.5">Batalkan Status Lunas?</h3>
            <p className="text-xs text-slate-500 leading-relaxed mb-6">
              Batalkan status LUNAS untuk grup <strong className="text-slate-800">{batalLunasModal.pic_nama}</strong>?
              Status akan dikembalikan dan jurnal pembalik kas akan dicatat secara otomatis.
            </p>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setBatalLunasModal(null)}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition active:scale-95 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={confirmBatalLunas}
                disabled={actionLoading === batalLunasModal.id}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition shadow-sm active:scale-95 disabled:opacity-50 cursor-pointer"
              >
                {actionLoading === batalLunasModal.id ? 'Memproses...' : 'Ya, Batalkan Lunas'}
              </button>
            </div>
          </div>
        </div>
      )}

      {hapusModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-slate-100 text-center">
            <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center mx-auto mb-4">
              <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                />
              </svg>
            </div>
            <h3 className="text-base font-black text-slate-900 mb-1.5">Hapus Grup?</h3>
            <p className="text-xs text-slate-500 leading-relaxed mb-6">
              Hapus data grup <strong className="text-slate-800">{hapusModal.pic_nama}</strong> beserta seluruh
              anggota & add-on? Tindakan ini tidak dapat dipulihkan.
            </p>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setHapusModal(null)}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition active:scale-95 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={confirmHapus}
                disabled={actionLoading === hapusModal.id}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition shadow-sm active:scale-95 disabled:opacity-50 cursor-pointer"
              >
                {actionLoading === hapusModal.id ? 'Menghapus...' : 'Ya, Hapus'}
              </button>
            </div>
          </div>
        </div>
      )}

      {konfirmasiModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-emerald-100 space-y-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center shrink-0">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <div className="min-w-0">
                <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-emerald-700">Proses 1: Catat Pemasukan</span>
                <h3 className="text-base font-black text-slate-900">Konfirmasi Lunas & Terbitkan QR</h3>
                <p className="text-xs text-slate-500 truncate">PIC: <span className="font-bold text-slate-700">{konfirmasiModal.pic_nama}</span></p>
              </div>
            </div>

            <div className="bg-slate-50 rounded-xl p-3 text-xs space-y-1 border border-slate-100">
              <div className="flex justify-between"><span className="text-slate-500">Grand Total Tagihan</span><span className="font-bold text-slate-800">{formatRupiah(konfirmasiModal.grand_total)}</span></div>
            </div>

            <label className="block text-xs font-bold text-slate-600">
              Nominal Pembayaran (Sesuai Bukti Transfer)
              <input
                type="text"
                inputMode="numeric"
                value={konfirmasiNominal}
                onChange={(e) => setKonfirmasiNominal(e.target.value.replace(/\D/g, ''))}
                className="mt-1 w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              />
            </label>

            {(() => {
              const nom = parseInt(String(konfirmasiNominal).replace(/\D/g, ''), 10) || 0;
              const selisih = nom - (konfirmasiModal.grand_total || 0);
              if (!nom) return null;
              if (selisih < 0) return <p className="text-[11px] font-semibold text-rose-600">⚠ Kurang {formatRupiah(Math.abs(selisih))} dari tagihan.</p>;
              if (selisih > 0) return <p className="text-[11px] font-semibold text-amber-600">ℹ Lebih {formatRupiah(selisih)} dicatat ke pos Kelebihan Bayar.</p>;
              return <p className="text-[11px] font-semibold text-emerald-600">✓ Nominal sesuai tagihan.</p>;
            })()}

            <div>
              <span className="block text-xs font-bold text-slate-600 mb-1">Pos Pemasukan</span>
              <div className="w-full px-3.5 py-2.5 bg-slate-100 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 flex items-center justify-between cursor-not-allowed select-none">
                <span>Pendaftaran</span>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-200/80 text-slate-600">Otomatis / Paten</span>
              </div>
            </div>

            <label className="block text-xs font-bold text-slate-600">
              Dompet Tujuan
              <select
                value={konfirmasiDompet}
                onChange={(e) => setKonfirmasiDompet(e.target.value)}
                className="mt-1 w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700"
              >
                <option value="">-- Pilih Dompet --</option>
                {dompetList.map((d) => (
                  <option key={d.id} value={d.id}>{d.nama}</option>
                ))}
              </select>
            </label>

            <p className="text-[11px] text-slate-400">
              Setelah konfirmasi, akan dilanjutkan ke pengiriman WA lunas beserta kode akses cek status &amp; QR Code peserta.
            </p>

            <div className="flex gap-2.5 pt-1">
              <button type="button" onClick={() => setKonfirmasiModal(null)} className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer">
                Batal
              </button>
              <button
                type="button"
                onClick={submitKonfirmasi}
                disabled={actionLoading === konfirmasiModal.id}
                className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-sm disabled:opacity-50 cursor-pointer"
              >
                {actionLoading === konfirmasiModal.id ? 'Memproses...' : 'Konfirmasi & Lanjut'}
              </button>
            </div>
          </div>
        </div>
      )}

      {createAddonModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] overflow-y-auto">
            <div>
              <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-[#06305d]">Tambahan Sewa Susulan</span>
              <h3 className="text-base font-black text-slate-900">Buat Tagihan Tambahan Sewa</h3>
              <p className="text-xs text-slate-500">PIC: <strong className="text-slate-800">{createAddonModal.pic_nama}</strong></p>
            </div>

            <div className="space-y-2">
              {catalogAddons.length === 0 ? (
                <p className="text-xs text-slate-400 italic p-3 bg-slate-50 rounded-xl text-center">Belum ada paket sewa aktif.</p>
              ) : (
                catalogAddons.map((item) => {
                  const qty = addonQtyMap[item.id] || 0;
                  return (
                    <div key={item.id} className="flex items-center justify-between gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200/80">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">
                          {item.nama}
                          {item.aktif === 0 && (
                            <span className="ml-1.5 text-[10px] font-semibold text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded">Nonaktif di form</span>
                          )}
                        </p>
                        {item.deskripsi && (
                          <p className="text-[11px] text-slate-500 truncate">{item.deskripsi}</p>
                        )}
                        <p className="text-[11px] text-slate-600 font-mono font-semibold">{formatRupiah(item.harga)}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setAddonQtyMap((prev) => ({ ...prev, [item.id]: Math.max(0, (prev[item.id] || 0) - 1) }))}
                          className="w-7 h-7 rounded-lg bg-white border border-slate-200 font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          -
                        </button>
                        <span className="w-6 text-center text-xs font-black font-mono">{qty}</span>
                        <button
                          type="button"
                          onClick={() => setAddonQtyMap((prev) => ({ ...prev, [item.id]: (prev[item.id] || 0) + 1 }))}
                          className="w-7 h-7 rounded-lg bg-[#06305d] text-white font-bold hover:bg-[#0a4583] cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <label className="block text-xs font-bold text-slate-600">
              Catatan (Opsional)
              <input
                type="text"
                placeholder="Misal: Tambah 1 tenda karena keluarga ikut"
                value={addonCatatan}
                onChange={(e) => setAddonCatatan(e.target.value)}
                className="mt-1 w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800"
              />
            </label>

            <div className="bg-slate-900 text-white rounded-2xl p-3.5 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-300">Total Tagihan Tambahan</span>
              <span className="text-base font-black text-amber-400 font-mono">
                {formatRupiah(
                  catalogAddons.reduce((sum, item) => sum + item.harga * (addonQtyMap[item.id] || 0), 0)
                )}
              </span>
            </div>

            <div className="flex gap-2.5">
              <button type="button" onClick={() => setCreateAddonModal(null)} className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer">
                Batal
              </button>
              <button
                type="button"
                onClick={submitCreateAddonOrder}
                disabled={actionLoading === createAddonModal.id}
                className="flex-1 py-2.5 bg-[#06305d] hover:bg-[#0a4583] text-white rounded-xl text-xs font-bold shadow-sm disabled:opacity-50 cursor-pointer"
              >
                {actionLoading === createAddonModal.id ? 'Menyimpan...' : 'Buat Tagihan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {addonKonfirmasiModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-emerald-100 space-y-3">
            <div>
              <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-emerald-700">Verifikasi Tambahan Sewa</span>
              <h3 className="text-base font-black text-slate-900">Konfirmasi Lunas Tambahan Sewa</h3>
              <p className="text-xs text-slate-500">Order: <span className="font-mono font-bold text-slate-700">{addonKonfirmasiModal.id}</span></p>
            </div>

            <div className="bg-slate-50 rounded-xl p-3 text-xs space-y-1 border border-slate-100">
              <div className="flex justify-between"><span className="text-slate-500">Total Tagihan Tambahan</span><span className="font-bold text-slate-800">{formatRupiah(addonKonfirmasiModal.total)}</span></div>
            </div>

            <label className="block text-xs font-bold text-slate-600">
              Nominal Pembayaran (Sesuai Bukti Transfer)
              <input
                type="text"
                inputMode="numeric"
                value={addonKonfirmasiNominal}
                onChange={(e) => setAddonKonfirmasiNominal(e.target.value.replace(/\D/g, ''))}
                className="mt-1 w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-800"
              />
            </label>

            {(() => {
              const nom = parseInt(String(addonKonfirmasiNominal).replace(/\D/g, ''), 10) || 0;
              const selisih = nom - (addonKonfirmasiModal.total || 0);
              if (!nom) return null;
              if (selisih < 0) return <p className="text-[11px] font-semibold text-rose-600">⚠ Kurang {formatRupiah(Math.abs(selisih))} dari tagihan.</p>;
              if (selisih > 0) return <p className="text-[11px] font-semibold text-amber-600">ℹ Lebih {formatRupiah(selisih)} dicatat ke pos Kelebihan Bayar.</p>;
              return <p className="text-[11px] font-semibold text-emerald-600">✓ Nominal sesuai tagihan.</p>;
            })()}

            <label className="block text-xs font-bold text-slate-600">
              Dompet Tujuan
              <select
                value={addonKonfirmasiDompet}
                onChange={(e) => setAddonKonfirmasiDompet(e.target.value)}
                className="mt-1 w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700"
              >
                <option value="">-- Pilih Dompet --</option>
                {dompetList.map((d) => (
                  <option key={d.id} value={d.id}>{d.nama}</option>
                ))}
              </select>
            </label>

            <div className="flex gap-2.5 pt-1">
              <button type="button" onClick={() => setAddonKonfirmasiModal(null)} className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer">
                Batal
              </button>
              <button
                type="button"
                onClick={submitAddonKonfirmasi}
                disabled={actionLoading === addonKonfirmasiModal.id}
                className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-sm disabled:opacity-50 cursor-pointer"
              >
                {actionLoading === addonKonfirmasiModal.id ? 'Memproses...' : 'Konfirmasi Lunas'}
              </button>
            </div>
          </div>
        </div>
      )}

      {addonTolakModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-rose-100 space-y-4">
            <div>
              <h3 className="text-base font-black text-slate-900">Tolak Bukti Tambahan Sewa</h3>
              <p className="text-xs text-slate-500 mt-0.5">Peserta dapat mengunggah ulang bukti transfer setelah ditolak.</p>
            </div>
            <label className="block text-xs font-bold text-slate-600">
              Alasan Penolakan
              <input
                type="text"
                placeholder="Misal: Nominal tidak sesuai atau gambar buram"
                value={addonTolakAlasan}
                onChange={(e) => setAddonTolakAlasan(e.target.value)}
                className="mt-1 w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800"
              />
            </label>
            <div className="flex gap-2.5">
              <button type="button" onClick={() => setAddonTolakModal(null)} className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer">
                Batal
              </button>
              <button
                type="button"
                onClick={submitAddonTolak}
                disabled={actionLoading === addonTolakModal.id}
                className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold shadow-sm disabled:opacity-50 cursor-pointer"
              >
                {actionLoading === addonTolakModal.id ? 'Memproses...' : 'Tolak'}
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed top-6 inset-x-0 z-50 flex justify-center px-4 pointer-events-none">
          <div
            className={`pointer-events-auto w-full max-w-sm rounded-2xl border shadow-xl shadow-slate-900/10 p-4 flex items-start gap-3 backdrop-blur-sm ${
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
            <div className="flex-1 min-w-0">
              <p className={`text-sm font-black ${toast.type === 'success' ? 'text-emerald-900' : 'text-rose-900'}`}>
                {toast.type === 'success' ? 'Berhasil' : 'Gagal'}
              </p>
              <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{toast.message}</p>
            </div>
          </div>
        </div>
      )}
    </>
  );

  // =========================================================================
  // VIEW: DETAIL GRUP (list anggota + add-on + bukti transfer + tindakan)
  // =========================================================================
  if (detailId) {
    const baseGrup = grup.find((g) => g.id === detailId) || null;
    const groupAddonOrders = addonOrders.filter((o) => o.grup_id === detailId);
    const selectedGrup = baseGrup
      ? {
          ...baseGrup,
          addon_orders: baseGrup.addon_orders && baseGrup.addon_orders.length >= groupAddonOrders.length
            ? baseGrup.addon_orders
            : groupAddonOrders,
        }
      : null;

    return (
      <DetailGrupView
        detailId={detailId}
        selectedGrup={selectedGrup}
        loading={loading}
        actionLoading={actionLoading}
        onBack={() => setSearchParams({})}
        onKonfirmasi={handleKonfirmasi}
        onHapus={(g) => setHapusModal(g)}
        onBatalLunas={handleBatalLunas}
        onKirimWa={handleKirimWa}
        onOpenCreateAddon={openCreateAddonModal}
        onAddonKonfirmasi={openAddonKonfirmasi}
        onAddonTolak={(ord) => {
          setAddonTolakAlasan('');
          setAddonTolakModal(ord);
        }}
        onAddonBatalLunas={handleAddonBatalLunas}
        onAddonWaLink={handleAddonWaLink}
        onAddonHapus={handleAddonHapus}
        onRefreshDetail={async (id) => {
          const d = await fetchGrupDetail(id);
          if (d) {
            setGrup((prev) => prev.map((x) => (x.id === id ? d : x)));
          }
        }}
        renderModals={renderModals}
      />
    );
  }

  // =========================================================================
  // VIEW: DAFTAR GRUP
  // =========================================================================
  const filtered = grup.filter((g) => {
    const matchFilter = filter === 'semua' || g.status === filter;
    const q = search.toLowerCase();
    const matchSearch =
      search === '' ||
      g.pic_nama.toLowerCase().includes(q) ||
      g.pic_whatsapp.includes(q) ||
      g.id.toLowerCase().includes(q) ||
      (g.pic_email || '').toLowerCase().includes(q);
    return matchFilter && matchSearch;
  });

  const pendingAddonCount = addonOrders.filter((o) => o.status === 'menunggu_verifikasi').length;
  const filteredAddons = addonOrders.filter((o) => {
    const matchFilter = filter === 'semua' || o.status === filter;
    const q = search.toLowerCase();
    const matchSearch =
      search === '' ||
      (o.pic_nama || '').toLowerCase().includes(q) ||
      (o.pic_whatsapp || '').includes(q) ||
      o.id.toLowerCase().includes(q) ||
      o.grup_id.toLowerCase().includes(q);
    return matchFilter && matchSearch;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight">Verifikasi Pendaftaran Family Camp</h1>
          <p className="text-sm text-slate-500">
            Tinjau pendaftaran per grup/keluarga, verifikasi bukti transfer, dan terbitkan tiket QR.
          </p>
        </div>
      </div>

      {/* TAB: Pendaftaran Grup vs Tambahan Sewa */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('grup')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
            activeTab === 'grup' ? 'bg-[#06305d] text-white shadow-xs' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          Pendaftaran Grup ({grup.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('addon')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer inline-flex items-center gap-2 ${
            activeTab === 'addon' ? 'bg-[#06305d] text-white shadow-xs' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <span>Tambahan Sewa ({addonOrders.length})</span>
          {pendingAddonCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black">{pendingAddonCount}</span>
          )}
        </button>
      </div>

      {/* SEARCH & FILTER BAR */}
      <div className="bg-white rounded-2xl p-3 sm:p-4 border border-slate-200/90 shadow-xs space-y-2">
        <div className="flex items-center gap-2 sm:gap-3">
          {/* Search (dibuat lebih besar / full width di mobile) */}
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
              placeholder="Cari nama PIC, WhatsApp, ID grup..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#06305d]/20 focus:border-[#06305d] transition"
            />
          </div>

          {/* Tombol toggle filter (opsional, hanya mobile) */}
          <button
            type="button"
            onClick={() => setShowFilter(true)}
            className={`sm:hidden shrink-0 inline-flex items-center justify-center w-10 h-10 rounded-xl border transition active:scale-95 cursor-pointer ${
              filter !== 'semua'
                ? 'bg-[#06305d] text-white border-[#06305d]'
                : 'bg-slate-50 text-slate-600 border-slate-200'
            }`}
            title="Filter status"
            aria-label="Filter status"
            aria-expanded={showFilter}
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
            </svg>
          </button>

          {/* Filter desktop (sejajar dengan search pada layar sm ke atas) */}
          <div className="shrink-0 relative hidden sm:block">
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="appearance-none pl-8 pr-8 py-2.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#06305d]/20 transition"
              title="Filter Status"
            >
              <option value="semua">Semua Status ({grup.length})</option>
              <option value="menunggu_pembayaran">Menunggu Pembayaran ({grup.filter((g) => g.status === 'menunggu_pembayaran').length})</option>
              <option value="menunggu_verifikasi">Menunggu Verifikasi ({grup.filter((g) => g.status === 'menunggu_verifikasi').length})</option>
              <option value="lunas">Lunas ({grup.filter((g) => g.status === 'lunas').length})</option>
              <option value="ditolak">Ditolak ({grup.filter((g) => g.status === 'ditolak').length})</option>
            </select>
            <svg
              className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
            </svg>
            <svg
              className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
            </svg>
          </div>
        </div>
      </div>

      {/* Modal Popup Filter Mobile */}
      {showFilter && (
        <div
          className="sm:hidden fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
          onClick={() => setShowFilter(false)}
        >
          <div
            className="bg-white rounded-3xl w-full max-w-sm p-5 shadow-2xl border border-slate-200 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-sm font-black text-slate-900">Filter Status</h3>
              <button
                type="button"
                onClick={() => setShowFilter(false)}
                className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-bold flex items-center justify-center cursor-pointer"
                aria-label="Tutup filter"
              >
                ✕
              </button>
            </div>
            <div className="space-y-1.5">
              {[
                { val: 'semua', label: 'Semua Status', count: grup.length },
                { val: 'menunggu_pembayaran', label: 'Menunggu Pembayaran', count: grup.filter((g) => g.status === 'menunggu_pembayaran').length },
                { val: 'menunggu_verifikasi', label: 'Menunggu Verifikasi', count: grup.filter((g) => g.status === 'menunggu_verifikasi').length },
                { val: 'lunas', label: 'Lunas', count: grup.filter((g) => g.status === 'lunas').length },
                { val: 'ditolak', label: 'Ditolak', count: grup.filter((g) => g.status === 'ditolak').length },
              ].map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  onClick={() => {
                    setFilter(opt.val);
                    setShowFilter(false);
                  }}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                    filter === opt.val
                      ? 'bg-[#06305d] text-white'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-700'
                  }`}
                >
                  <span>{opt.label}</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono ${
                      filter === opt.val ? 'bg-white/20 text-white' : 'bg-slate-200/80 text-slate-600'
                    }`}
                  >
                    {opt.count}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {activeTab === 'addon' ? (
          filteredAddons.length === 0 ? (
            <div className="text-center py-16 text-slate-400 space-y-1">
              <p className="text-2xl">⛺</p>
              <p className="text-sm font-semibold text-slate-700">Belum ada tagihan tambahan sewa</p>
              <p className="text-xs">Buka detail grup yang sudah lunas untuk menambahkan sewa tenda/perlengkapan.</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredAddons.map((ord) => (
                <div
                  key={ord.id}
                  onClick={() => setSearchParams({ id: ord.grup_id })}
                  className="p-4 hover:bg-slate-50 transition cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-slate-900 text-sm">{ord.pic_nama || ord.grup_id}</span>
                      <span className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold ${statusBadge(ord.status)}`}>
                        {statusLabel(ord.status)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">
                      {ord.items.map((it) => `${it.nama_item} x${it.qty}`).join(', ')}
                    </p>
                    <p className="text-[11px] text-slate-400 font-mono">
                      {ord.id} • {formatTanggal(ord.created_at)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                    <span className="font-black text-slate-800 text-sm font-mono mr-2">{formatRupiah(ord.total)}</span>
                    {ord.status === 'menunggu_verifikasi' && (
                      <button
                        type="button"
                        onClick={() => openAddonKonfirmasi(ord)}
                        className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold cursor-pointer"
                      >
                        ACC
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setSearchParams({ id: ord.grup_id })}
                      className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
                    >
                      Detail
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : loading ? (
          <div className="text-center py-16 text-slate-400 space-y-2">
            <div className="inline-block animate-spin rounded-full h-7 w-7 border-3 border-[#06305d] border-t-transparent"></div>
            <p className="text-xs font-medium">Memuat data grup...</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16 text-slate-400 space-y-1">
            <p className="text-2xl">🏕️</p>
            <p className="text-sm font-semibold text-slate-700">Tidak ada pendaftaran grup ditemukan</p>
            <p className="text-xs">Coba sesuaikan kata kunci pencarian atau filter status.</p>
          </div>
        ) : (
          <>
            {/* MOBILE */}
            <div className="md:hidden divide-y divide-slate-100">
              {filtered.map((g) => (
                <div
                  key={g.id}
                  onClick={() => setSearchParams({ id: g.id })}
                  className="p-3.5 sm:p-4 hover:bg-slate-50 active:bg-slate-100 transition cursor-pointer group"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <h3 className="font-bold text-slate-900 text-sm truncate group-hover:text-[#06305d] transition">
                        {g.pic_nama}
                      </h3>
                      <p className="text-xs text-slate-500 truncate">
                        {g.tipe === 'keluarga' ? 'Keluarga' : 'Non-Keluarga'} • {g.jumlah_anggota} anggota
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold ${statusBadge(g.status)}`}>
                        {statusLabel(g.status)}
                      </span>
                      <span className="text-xs font-bold text-slate-800 font-mono">
                        {formatRupiah(g.grand_total)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>

{/* DESKTOP */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    <th className="px-5 py-3.5">PIC</th>
                    <th className="px-5 py-3.5">Tipe</th>
                    <th className="px-5 py-3.5">Anggota</th>
                    <th className="px-5 py-3.5">Grand Total</th>
                    <th className="px-5 py-3.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filtered.map((g) => (
                    <tr
                      key={g.id}
                      onClick={() => setSearchParams({ id: g.id })}
                      className="hover:bg-slate-50/70 transition cursor-pointer group"
                    >
                      <td className="px-5 py-3.5">
                        <div className="font-semibold text-slate-900 group-hover:text-[#06305d] transition">{g.pic_nama}</div>
                        <div className="text-[11px] font-normal text-slate-400">{g.pic_whatsapp}</div>
                      </td>
                      <td className="px-5 py-3.5 text-slate-600">
                        {g.tipe === 'keluarga' ? 'Keluarga' : 'Non-Keluarga'}
                      </td>
                      <td className="px-5 py-3.5 text-slate-600">{g.jumlah_anggota} orang</td>
                      <td className="px-5 py-3.5 font-bold text-slate-800">{formatRupiah(g.grand_total)}</td>
                      <td className="px-5 py-3.5">
                        <span className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold ${statusBadge(g.status)}`}>
                          {statusLabel(g.status)}
                        </span>
                      </td>
                    </tr>
))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {renderModals()}
    </div>
  );
}

// =========================================================================
// KOMPONEN: Detail Grup
// =========================================================================
function DetailGrupView(props: {
  detailId: string;
  selectedGrup: Grup | null;
  loading: boolean;
  actionLoading: string | null;
  onBack: () => void;
  onKonfirmasi: (g: Grup) => void;
  onHapus: (g: Grup) => void;
  onBatalLunas: (g: Grup) => void;
  onKirimWa: (g: Grup, jenis: 'undangan' | 'pengingat' | 'lunas') => void;
  onOpenCreateAddon: (g: Grup) => void;
  onAddonKonfirmasi: (ord: AddonOrder) => void;
  onAddonTolak: (ord: AddonOrder) => void;
  onAddonBatalLunas: (ord: AddonOrder) => void;
  onAddonWaLink: (ord: AddonOrder, jenis: 'tagihan' | 'lunas') => void;
  onAddonHapus: (ord: AddonOrder) => void;
  onRefreshDetail: (id: string) => void;
  renderModals: () => JSX.Element;
}) {
  const {
    detailId,
    selectedGrup,
    loading,
    actionLoading,
    onBack,
    onKonfirmasi,
    onHapus,
    onBatalLunas,
    onKirimWa,
    onOpenCreateAddon,
    onAddonKonfirmasi,
    onAddonTolak,
    onAddonBatalLunas,
    onAddonWaLink,
    onAddonHapus,
    onRefreshDetail,
    renderModals,
  } = props;

  useEffect(() => {
    if (detailId) onRefreshDetail(detailId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detailId]);

  if (loading && !selectedGrup) {
    return (
      <div className="py-24 text-center text-slate-400 space-y-3">
        <div className="inline-block animate-spin rounded-full h-8 w-8 border-3 border-[#06305d] border-t-transparent"></div>
        <p className="text-xs font-semibold text-slate-600">Memuat detail grup...</p>
      </div>
    );
  }

  if (!selectedGrup) {
    return (
      <div className="bg-white rounded-3xl p-8 border border-slate-200 text-center space-y-4 max-w-lg mx-auto my-12 shadow-sm">
        <div className="w-14 h-14 bg-rose-50 text-rose-600 rounded-2xl flex items-center justify-center text-2xl mx-auto">⚠️</div>
        <h2 className="text-lg font-black text-slate-900">Data Grup Tidak Ditemukan</h2>
        <p className="text-xs text-slate-500">
          Grup dengan ID <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded text-slate-700">{detailId}</code> tidak
          ditemukan atau telah dihapus.
        </p>
        <div>
          <button
            type="button"
            onClick={onBack}
            className="px-4 py-2.5 bg-[#06305d] hover:bg-[#0a4583] text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer inline-flex items-center gap-1.5"
          >
            <span>←</span>
            <span>Kembali ke Verifikasi</span>
          </button>
        </div>
      </div>
    );
  }

  const g = selectedGrup;

  return (
    <div className="space-y-5 animate-in fade-in duration-150">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 px-3.5 py-2 bg-white hover:bg-slate-50 active:scale-95 text-slate-700 border border-slate-200/90 rounded-xl text-xs font-bold transition shadow-xs cursor-pointer"
        >
          <svg className="w-4 h-4 text-slate-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.4" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
          </svg>
          <span>Kembali ke Verifikasi</span>
        </button>

        <button
          type="button"
          disabled={actionLoading === g.id}
          onClick={() => onHapus(g)}
          className="px-3.5 py-2 bg-rose-50 hover:bg-rose-100 active:scale-95 text-rose-700 border border-rose-200 rounded-xl text-xs font-bold transition disabled:opacity-50 cursor-pointer flex items-center justify-center gap-1.5 shadow-xs shrink-0"
        >
          <svg className="w-4 h-4 text-rose-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
            />
          </svg>
          <span>Hapus Data</span>
        </button>
      </div>

      {/* HEADER */}
      <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-5 border border-slate-200/90 shadow-xs">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-lg sm:text-2xl font-black text-slate-900 tracking-tight truncate min-w-0">
            {g.pic_nama}
          </h1>
          <span className={`shrink-0 inline-block px-2.5 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold uppercase ${statusBadge(g.status)}`}>
            {statusLabel(g.status)}
          </span>
        </div>
        <p className="text-xs text-slate-400 font-mono mt-1">
          ID: {g.id} • {g.tipe === 'keluarga' ? 'Keluarga' : 'Non-Keluarga'} • Terdaftar: {formatTanggal(g.created_at)}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* KIRI: Info grup + anggota + addon */}
        <div className="lg:col-span-7 space-y-4">
          {/* Info PIC & Biaya */}
          <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-slate-200/90 shadow-xs space-y-4">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#06305d]"></span>
                <span>Informasi Penanggung Jawab & Rincian Biaya</span>
              </h2>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:gap-6 items-start text-xs">
              {/* Sisi Kiri: Informasi Penanggung Jawab */}
              <div className="pr-3 sm:pr-6 border-r border-slate-200 space-y-3 min-w-0">
                <div>
                  <span className="text-slate-400 font-semibold block text-[11px]">Nama PIC</span>
                  <p className="font-bold text-slate-900 text-xs sm:text-sm mt-0.5 break-words">{g.pic_nama}</p>
                </div>
                <div>
                  <span className="text-slate-400 font-semibold block text-[11px]">Nomor WhatsApp</span>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                    <p className="font-mono font-bold text-slate-800 text-xs sm:text-sm break-all">{g.pic_whatsapp}</p>
                    <a
                      href={`https://wa.me/${g.pic_whatsapp.replace(/\D/g, '')}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[10px] text-emerald-600 hover:text-emerald-700 font-bold hover:underline shrink-0"
                    >
                      Chat WA ↗
                    </a>
                  </div>
                </div>
                <div>
                  <span className="text-slate-400 font-semibold block text-[11px]">Email</span>
                  <p className="font-semibold text-slate-700 text-xs mt-0.5 truncate">{g.pic_email || '-'}</p>
                </div>
                <div>
                  <span className="text-slate-400 font-semibold block text-[11px]">Total Anggota</span>
                  <p className="font-bold text-slate-800 mt-0.5">{g.jumlah_anggota} orang</p>
                </div>
              </div>

              {/* Sisi Kanan: Rincian Biaya */}
              <div className="space-y-3 min-w-0">
                <div>
                  <span className="text-slate-400 font-semibold block text-[11px]">Biaya Wajib</span>
                  <p className="font-bold text-slate-800 mt-0.5">{formatRupiah(g.biaya_wajib)}</p>
                </div>
                <div>
                  <span className="text-slate-400 font-semibold block text-[11px]">Biaya Add-on</span>
                  <p className="font-bold text-slate-800 mt-0.5">{formatRupiah(g.biaya_addon)}</p>
                </div>
                <div>
                  <span className="text-slate-400 font-semibold block text-[11px]">Kode Unik</span>
                  <p className="font-bold text-slate-800 mt-0.5">{g.kode_unik}</p>
                </div>
                <div>
                  <span className="text-slate-400 font-semibold block text-[11px]">Grand Total</span>
                  <p className="font-black text-[#06305d] text-sm mt-0.5">{formatRupiah(g.grand_total)}</p>
                </div>
              </div>
            </div>

            {g.status === 'ditolak' && g.alasan_tolak && (
              <div className="bg-rose-50/90 border border-rose-200 p-3.5 rounded-2xl mt-2">
                <div className="flex items-center gap-1.5 text-rose-800 font-bold text-xs mb-0.5">
                  <span>⚠️</span>
                  <span>Alasan Penolakan:</span>
                </div>
                <p className="text-xs text-rose-700 leading-relaxed font-medium">{g.alasan_tolak}</p>
              </div>
            )}
          </div>

          {/* Daftar Anggota */}
          <div className="bg-white rounded-2xl sm:rounded-3xl p-5 sm:p-6 border border-slate-200/90 shadow-xs space-y-4">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-600"></span>
                <span>Daftar Anggota ({g.anggota.length})</span>
              </h2>
            </div>

            <div className="space-y-2.5">
              {g.anggota.map((a, idx) => (
                <div key={a.id} className="flex items-start justify-between gap-3 p-3 bg-slate-50 rounded-xl border border-slate-100">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-slate-900 text-sm">{a.nama}</span>
                      <span className="inline-block px-2 py-0.5 rounded-full bg-[#06305d]/10 text-[#06305d] text-[10px] font-bold">{a.peran}</span>
                      {a.is_gratis === 1 && (
                        <span className="inline-block px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">GRATIS (1-5 th)</span>
                      )}
                      {a.status_hadir === 'hadir' && (
                        <span className="inline-block px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 text-[10px] font-bold">✓ Hadir</span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {a.jenis_kelamin} • {a.usia != null ? `${a.usia} th` : '-'}
                      {a.ukuran_kaos ? ` • Kaos ${a.ukuran_kaos}` : ''}
                    </p>
                    {a.catatan_medis?.trim() ? (
                      <p className="text-[11px] text-rose-700 font-medium mt-1 bg-rose-50 border border-rose-200/80 rounded-lg px-2 py-0.5 inline-block">
                        Riwayat Medis: {a.catatan_medis}
                      </p>
                    ) : (
                      <p className="text-[11px] text-slate-400 mt-0.5">Riwayat Medis: -</p>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-[10px] text-slate-400 font-mono">#{idx + 1}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* KANAN: Bukti transfer + Add-on */}
        <div className="lg:col-span-5 space-y-4">
          {/* Bukti transfer */}
          <div className="bg-white rounded-2xl sm:rounded-3xl p-5 sm:p-6 border border-slate-200/90 shadow-xs space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-sm font-black text-slate-900">Bukti Transfer</h2>
                <p className="text-[11px] text-slate-400 mt-0.5">Verifikasi kesesuaian nominal transfer</p>
              </div>
              {g.bukti_url && (
                <a
                  href={`${API_URL}${g.bukti_url}`}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 bg-slate-50 hover:bg-slate-100 text-[#06305d] border border-slate-200 rounded-lg text-[11px] font-bold transition inline-flex items-center gap-1 shadow-2xs"
                >
                  <span>Buka Penuh</span>
                  <span>↗</span>
                </a>
              )}
            </div>

            {g.bukti_url ? (
              <div className="bg-slate-900 rounded-2xl overflow-hidden border border-slate-800 flex items-center justify-center p-2 min-h-[200px] max-h-[360px]">
                <img
                  src={`${API_URL}${g.bukti_url}`}
                  alt="Bukti Transfer"
                  className="max-h-[330px] max-w-full rounded-xl object-contain"
                  onError={(e) => {
                    (e.target as HTMLElement).style.display = 'none';
                    const parent = (e.target as HTMLElement).parentElement;
                    if (parent) {
                      parent.innerHTML = '<p class="text-xs text-slate-400 p-8 text-center">Gambar bukti transfer tidak dapat dimuat.</p>';
                    }
                  }}
                />
              </div>
            ) : (
              <p className="text-xs text-slate-400 italic bg-slate-50 p-3 rounded-xl text-center">
                Peserta belum mengunggah bukti transfer.
              </p>
            )}
          </div>

          {/* Add-on */}
          <div className="bg-white rounded-2xl sm:rounded-3xl p-5 sm:p-6 border border-slate-200/90 shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                <span>Item Add-on ({g.addons?.length || 0})</span>
              </h2>
              <button
                type="button"
                onClick={() => onOpenCreateAddon(g)}
                className="px-3 py-1.5 bg-[#06305d] hover:bg-[#0a4583] text-white rounded-xl text-[11px] font-bold transition cursor-pointer shrink-0"
              >
                + Tambah Sewa
              </button>
            </div>

            {g.addons && g.addons.length > 0 ? (
              <div className="space-y-2">
                {g.addons.map((add) => (
                  <div key={add.id} className="flex items-center justify-between gap-2 p-3 bg-slate-50 rounded-xl border border-slate-100 text-xs">
                    <div>
                      <p className="font-bold text-slate-800">{add.nama_item}</p>
                      <p className="text-slate-500">{add.qty} × {formatRupiah(add.harga_satuan)}</p>
                    </div>
                    <span className="font-black text-slate-800">{formatRupiah(add.subtotal)}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400 italic bg-slate-50 p-3 rounded-xl text-center">
                Tidak ada item add-on awal.
              </p>
            )}

            {g.addon_orders && g.addon_orders.length > 0 && (
              <div className="pt-3 border-t border-slate-100 space-y-2.5">
                <h3 className="text-xs font-black text-slate-800 uppercase tracking-wider">
                  Tagihan Tambahan Sewa ({g.addon_orders.length})
                </h3>
                {g.addon_orders.map((ord) => (
                  <div key={ord.id} className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold text-slate-500">{ord.id}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${statusBadge(ord.status)}`}>
                        {statusLabel(ord.status)}
                      </span>
                    </div>
                    <div className="space-y-1">
                      {ord.items.map((it) => (
                        <div key={it.id} className="flex justify-between text-slate-700">
                          <span>{it.nama_item} x{it.qty}</span>
                          <span className="font-bold">{formatRupiah(it.subtotal)}</span>
                        </div>
                      ))}
                    </div>
                    {ord.catatan && <p className="text-[11px] text-slate-500 italic">Catatan: {ord.catatan}</p>}
                    <div className="flex items-center justify-between pt-1 border-t border-slate-200/70">
                      <span className="font-bold text-slate-600">Total Tambahan</span>
                      <span className="font-black text-slate-900">{formatRupiah(ord.total)}</span>
                    </div>
                    {ord.bukti_url && (
                      <a
                        href={`${API_URL}${ord.bukti_url}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-[#06305d] hover:underline"
                      >
                        Lihat Bukti Transfer ↗
                      </a>
                    )}
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {ord.status !== 'lunas' && (
                        <button
                          type="button"
                          onClick={() => onAddonWaLink(ord, 'tagihan')}
                          className="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-[11px] font-bold cursor-pointer"
                        >
                          Kirim Link WA
                        </button>
                      )}
                      {ord.status === 'menunggu_verifikasi' && (
                        <>
                          <button
                            type="button"
                            disabled={actionLoading === ord.id}
                            onClick={() => onAddonKonfirmasi(ord)}
                            className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-bold cursor-pointer disabled:opacity-50"
                          >
                            ACC Lunas
                          </button>
                          <button
                            type="button"
                            disabled={actionLoading === ord.id}
                            onClick={() => onAddonTolak(ord)}
                            className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg text-[11px] font-bold cursor-pointer disabled:opacity-50"
                          >
                            Tolak
                          </button>
                        </>
                      )}
                      {ord.status === 'lunas' && (
                        <>
                          <button
                            type="button"
                            onClick={() => onAddonWaLink(ord, 'lunas')}
                            className="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-[11px] font-bold cursor-pointer"
                          >
                            Kirim WA Lunas
                          </button>
                          <button
                            type="button"
                            disabled={actionLoading === ord.id}
                            onClick={() => onAddonBatalLunas(ord)}
                            className="px-2.5 py-1.5 bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 rounded-lg text-[11px] font-bold cursor-pointer disabled:opacity-50"
                          >
                            Batalkan Lunas
                          </button>
                        </>
                      )}
                      {ord.status !== 'lunas' && (
                        <button
                          type="button"
                          disabled={actionLoading === ord.id}
                          onClick={() => onAddonHapus(ord)}
                          className="px-2.5 py-1.5 bg-white hover:bg-rose-50 text-rose-600 border border-slate-200 rounded-lg text-[11px] font-bold cursor-pointer disabled:opacity-50"
                        >
                          Hapus
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Tindakan */}
      <div className="bg-white rounded-2xl sm:rounded-3xl p-5 sm:p-6 border border-slate-200/90 shadow-xs space-y-4">
        <div className="border-b border-slate-100 pb-3">
          <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-600"></span>
            <span>Tindakan Verifikasi Panitia</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            {g.status === 'menunggu_pembayaran'
              ? 'Peserta belum mengunggah bukti transfer. Kirim pengingat tagihan ke WhatsApp PIC.'
              : g.status === 'menunggu_verifikasi'
              ? 'Tinjau bukti transfer lalu input nominal & pos pemasukan untuk konfirmasi lunas, terbitkan QR, dan kirim kode akses ke WA PIC.'
              : g.status === 'lunas'
              ? 'Pembayaran telah dikonfirmasi lunas. Anda dapat membatalkan status lunas jika diperlukan.'
              : 'Pendaftaran ini berstatus ditolak.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {g.status === 'menunggu_pembayaran' && (
            <button
              type="button"
              onClick={() => onKirimWa(g, 'pengingat')}
              className="w-full sm:w-auto px-5 py-3 bg-amber-50 hover:bg-amber-100 active:scale-98 text-amber-800 border border-amber-200 rounded-xl text-xs font-bold transition shadow-2xs cursor-pointer flex items-center justify-center gap-2"
            >
              <span>🔔</span>
              <span>Pengingat Tagihan</span>
            </button>
          )}

          {g.status === 'menunggu_verifikasi' && (
            <button
              type="button"
              disabled={actionLoading === g.id}
              onClick={() => onKonfirmasi(g)}
              className="w-full sm:w-auto flex-1 min-w-[160px] px-5 py-3 bg-emerald-600 hover:bg-emerald-700 active:scale-98 text-white rounded-xl text-xs font-bold transition shadow-xs disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
              </svg>
              <span>{actionLoading === g.id ? 'Memproses...' : 'Konfirmasi Lunas & Terbitkan QR'}</span>
            </button>
          )}

          {g.status === 'lunas' && (
            <div className="w-full bg-emerald-50/90 border border-emerald-200 p-3.5 rounded-2xl text-xs">
              <span className="text-emerald-900 font-bold flex items-center gap-1.5">
                <span>✅</span>
                <span>Pembayaran telah dikonfirmasi LUNAS. QR tiket seluruh anggota telah diterbitkan.</span>
              </span>
              {g.confirmed_at && (
                <p className="text-emerald-700 mt-0.5">
                  Dikonfirmasi oleh {g.confirmed_by || 'Panitia'} pada {formatTanggal(g.confirmed_at)}
                </p>
              )}
              {g.nominal_dibayar != null && (
                <p className="text-emerald-800 mt-0.5">
                  Nominal diterima: <strong>{formatRupiah(g.nominal_dibayar)}</strong>
                  {g.selisih_bayar !== 0 && (
                    <span className={g.selisih_bayar < 0 ? 'text-rose-700' : 'text-amber-700'}>
                      {' '}• {g.selisih_bayar < 0 ? `Kurang ${formatRupiah(Math.abs(g.selisih_bayar))}` : `Lebih ${formatRupiah(g.selisih_bayar)}`}
                    </span>
                  )}
                </p>
              )}
              <button
                type="button"
                disabled={actionLoading === g.id}
                onClick={() => onBatalLunas(g)}
                className="mt-2.5 px-3.5 py-2 bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 rounded-xl text-[11px] font-bold transition disabled:opacity-50 cursor-pointer"
              >
                {actionLoading === g.id ? 'Memproses...' : 'Batalkan Lunas'}
              </button>
            </div>
          )}
        </div>
      </div>

      {renderModals()}
    </div>
  );
}
