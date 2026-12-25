import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';

import { API_URL } from '../utils/api';

interface Anggota {
  id: string;
  nama: string;
  jenis_kelamin: string;
  peran: string;
  usia: number | null;
  catatan_medis: string | null;
  is_gratis: number;
  asal_jenis?: 'awal' | 'tambahan_link';
  asal_label?: string | null;
  asal_at?: string | null;
  diubah_via_link?: boolean;
  diubah_label?: string | null;
  diubah_at?: string | null;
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

interface SewaSaatIni {
  addon_id: string;
  nama_item: string;
  qty: number;
  harga_satuan: number;
  subtotal: number;
  qty_awal?: number;
  qty_tambahan_order?: number;
  qty_tambahan_link?: number;
  qty_tambahan_via_link?: number;
  asal_jenis?: 'awal' | 'tambahan_link' | 'diubah_link';
  asal_label?: string | null;
  asal_at?: string | null;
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

interface PerubahanItem {
  id: string;
  request_id: string;
  anggota_id: string | null;
  nama: string;
  jenis_kelamin: string;
  peran: string;
  usia: number;
  catatan_medis: string | null;
  is_gratis: number;
  makan_dicover: number;
  biaya: number;
}

interface PerubahanRequest {
  id: string;
  grup_id: string;
  request_token: string;
  jenis: 'tambah_peserta' | 'ubah_sewa' | 'edit_peserta_paket';
  jenis_label?: string;
  status: 'menunggu_pengisian' | 'menunggu_verifikasi' | 'lunas' | 'ditolak' | 'kedaluwarsa' | 'dibatalkan';
  total: number;
  delta_total: number;
  refund_status: 'tidak_ada' | 'menunggu_keputusan_admin' | 'selesai' | 'saldo_kredit';
  refund_nominal: number;
  refund_metode?: string | null;
  refund_catatan?: string | null;
  refund_bukti_url?: string | null;
  refund_processed_at?: string | null;
  refund_processed_by?: string | null;
  snapshot_before?: any;
  snapshot_after?: any;
  submitted_by?: string | null;
  bukti_url: string | null;
  nominal_dibayar: number | null;
  selisih_bayar: number;
  alasan_tolak: string | null;
  catatan: string | null;
  created_by: string | null;
  created_at: string;
  expires_at: string;
  submitted_at: string | null;
  paid_at: string | null;
  confirmed_at: string | null;
  confirmed_by: string | null;
  expired?: boolean;
  items: PerubahanItem[];
  pic_nama?: string;
}

interface RiwayatPerubahanRow {
  sumber: 'perubahan_link' | 'tagihan_tambahan_sewa';
  id: string;
  waktu: string | null;
  jenis_label: string;
  rincian: string[];
  delta_total: number;
  total: number;
  kekurangan?: number;
  status: string;
  status_label: string;
  refund_nominal: number;
  refund_status: string;
  bukti_id: string | null;
  bukti_url: string | null;
  catatan: string | null;
  alasan_tolak: string | null;
  confirmed_at: string | null;
  confirmed_by: string | null;
  submitted_by: string | null;
  request: PerubahanRequest | null;
  order: AddonOrder | null;
}

interface BuktiTransferItem {
  id: string;
  jenis: 'pendaftaran_awal' | 'tambah_sewa' | 'tambah_peserta' | 'ubah_sewa' | 'edit_peserta_paket' | 'refund_perubahan';
  label: string;
  bukti_url: string | null;
  status: string;
  total: number;
  delta_total?: number;
  refund_nominal?: number;
  refund_status?: string;
  nominal_dibayar: number | null;
  waktu: string | null;
  confirmed_at: string | null;
  confirmed_by: string | null;
  alasan_tolak: string | null;
  rincian?: string;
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
  perubahan_requests?: PerubahanRequest[];
  riwayat_perubahan?: RiwayatPerubahanRow[];
  bukti_transfer?: BuktiTransferItem[];
  sewa_saat_ini?: SewaSaatIni[];
  kavling?: string[];
  non_kavling?: boolean;
}

interface DompetOpt {
  id: string;
  nama: string;
  jenis: string;
}

function labelKavling(g: Grup): { teks: string; cls: string } {
  if (g.non_kavling) return { teks: 'Non-Kavling (Tenda Sendiri)', cls: 'bg-amber-50 text-amber-700 border border-amber-200' };
  if (g.kavling && g.kavling.length > 0) return { teks: 'Kavling ' + g.kavling.join(', '), cls: 'bg-emerald-600 text-white' };
  return { teks: 'Kavling menyusul', cls: 'bg-slate-100 text-slate-500' };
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

function formatTanggalSingkat(isoString?: string | null): string {
  if (!isoString) return '';
  try {
    const s = String(isoString).trim();
    const hasTz = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(s);
    const d = new Date(hasTz ? s : s.replace(' ', 'T') + 'Z');
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' });
  } catch {
    return '';
  }
}

function statusBadge(status: string) {
  const styles: Record<string, string> = {
    draft: 'bg-slate-100 text-slate-700 border border-slate-200',
    menunggu_pembayaran: 'bg-amber-100 text-amber-800 border border-amber-200',
    menunggu_verifikasi: 'bg-sky-100 text-sky-800 border border-sky-200',
    lunas: 'bg-emerald-100 text-emerald-800 border border-emerald-200',
    ditolak: 'bg-rose-100 text-rose-800 border border-rose-200',
    menunggu_pengisian: 'bg-violet-100 text-violet-800 border border-violet-200',
    kedaluwarsa: 'bg-slate-200 text-slate-700 border border-slate-300',
    dibatalkan: 'bg-slate-100 text-slate-500 border border-slate-200',
    menunggu_keputusan_admin: 'bg-amber-100 text-amber-800 border border-amber-200',
    selesai: 'bg-emerald-100 text-emerald-800 border border-emerald-200',
    saldo_kredit: 'bg-sky-100 text-sky-800 border border-sky-200',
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
    menunggu_pengisian: 'Menunggu Diisi Peserta',
    kedaluwarsa: 'Kedaluwarsa',
    dibatalkan: 'Dibatalkan',
    menunggu_keputusan_admin: 'Refund Menunggu Keputusan Admin',
    selesai: 'Refund Selesai',
    saldo_kredit: 'Saldo Kredit',
  };
  return map[status] || status;
}

function labelRefundRow(status: string): string {
  return status === 'ditolak' ? 'Calon refund dibatalkan' : status === 'lunas' ? 'Refund/saldo' : 'Calon refund bila disetujui';
}

export function Verifikasi() {
  const [searchParams, setSearchParams] = useSearchParams();
  const detailId = searchParams.get('id');

  const [grup, setGrup] = useState<Grup[]>([]);
  const [addonOrders, setAddonOrders] = useState<AddonOrder[]>([]);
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
  const [createPerubahanModal, setCreatePerubahanModal] = useState<Grup | null>(null);
  const [perubahanCatatan, setPerubahanCatatan] = useState('');
  const [perubahanLinkModal, setPerubahanLinkModal] = useState<{ link: string; waUrl: string; expiresAt: string; nama: string } | null>(null);
  const [tambahKonfirmasiModal, setTambahKonfirmasiModal] = useState<PerubahanRequest | null>(null);
  const [tambahKonfirmasiNominal, setTambahKonfirmasiNominal] = useState('');
  const [tambahKonfirmasiDompet, setTambahKonfirmasiDompet] = useState('');
  const [tambahTolakModal, setTambahTolakModal] = useState<PerubahanRequest | null>(null);
  const [tambahTolakAlasan, setTambahTolakAlasan] = useState('');
  const [refundModal, setRefundModal] = useState<PerubahanRequest | null>(null);
  const [refundMetode, setRefundMetode] = useState<'transfer' | 'tunai' | 'saldo_kredit'>('transfer');
  const [refundNominal, setRefundNominal] = useState('');
  const [refundDompet, setRefundDompet] = useState('');
  const [refundCatatan, setRefundCatatan] = useState('');
  const [refundBukti, setRefundBukti] = useState<File | null>(null);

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
            return old ? { ...g, addons: old.addons, addon_orders: old.addon_orders, perubahan_requests: old.perubahan_requests, riwayat_perubahan: old.riwayat_perubahan, bukti_transfer: old.bukti_transfer, sewa_saat_ini: old.sewa_saat_ini } : g;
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

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    }
  };

  const openCreatePerubahanModal = (g: Grup) => {
    if (g.status !== 'lunas') {
      setToast({ type: 'error', message: 'Link perubahan hanya untuk pendaftaran yang sudah lunas.' });
      return;
    }
    setPerubahanCatatan('');
    setCreatePerubahanModal(g);
  };

  const submitCreatePerubahan = async () => {
    if (!createPerubahanModal) return;
    setActionLoading(createPerubahanModal.id);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/admin/grup/${createPerubahanModal.id}/perubahan-requests`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ catatan: perubahanCatatan.trim() || undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const nama = createPerubahanModal.pic_nama;
        const gId = createPerubahanModal.id;
        setCreatePerubahanModal(null);
        await refreshDetailIfOpen(gId);
        setPerubahanLinkModal({
          link: data.link_perubahan || data.link_tambah_peserta,
          waUrl: data.wa_url,
          expiresAt: data.expires_at,
          nama,
        });
      } else {
        setToast({ type: 'error', message: data.error || 'Gagal membuat link perubahan.' });
      }
    } catch {
      setToast({ type: 'error', message: 'Terjadi kesalahan saat membuat link perubahan.' });
    } finally {
      setActionLoading(null);
    }
  };

  const handlePerubahanLink = async (request: PerubahanRequest, mode: 'copy' | 'wa') => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/admin/perubahan-requests/${request.id}/wa-link?jenis=link`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setToast({ type: 'error', message: data.error || 'Link perubahan sudah tidak aktif.' });
        await refreshDetailIfOpen(request.grup_id);
        return;
      }
      if (mode === 'wa') {
        window.open(data.wa_url, '_blank');
      } else {
        const ok = await copyText(data.link_perubahan || data.link_tambah_peserta);
        setToast({
          type: ok ? 'success' : 'error',
          message: ok ? 'Link perubahan tersalin.' : 'Gagal menyalin link. Buka Kirim Link WA untuk melihat link.',
        });
      }
    } catch {
      setToast({ type: 'error', message: 'Gagal mengambil link perubahan.' });
    }
  };

  const openTambahKonfirmasi = async (request: PerubahanRequest) => {
    setTambahKonfirmasiNominal(String(request.total || 0));
    setTambahKonfirmasiModal(request);
    const dList = await fetchDompet();
    const defDompet = dList.find((d) => d.jenis === 'rekening') || dList[0];
    setTambahKonfirmasiDompet(defDompet?.id || '');
  };

  const submitTambahKonfirmasi = async () => {
    if (!tambahKonfirmasiModal) return;
    const nominal = parseInt(String(tambahKonfirmasiNominal).replace(/\D/g, ''), 10);
    if (isNaN(nominal) || nominal < 0 || (tambahKonfirmasiModal.total > 0 && nominal <= 0) || (tambahKonfirmasiModal.total === 0 && nominal !== 0)) {
      setToast({ type: 'error', message: 'Nominal diterima tidak valid.' });
      return;
    }
    setActionLoading(tambahKonfirmasiModal.id);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/admin/perubahan-requests/${tambahKonfirmasiModal.id}/konfirmasi`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nominal_dibayar: nominal,
          dompet_id: tambahKonfirmasiDompet || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const gId = tambahKonfirmasiModal.grup_id;
        const nama = tambahKonfirmasiModal.pic_nama || 'Peserta';
        setTambahKonfirmasiModal(null);
        await refreshDetailIfOpen(gId);
        await fetchGrup(true);
        if (data.wa_url) {
          setWaModal({
            waUrl: data.wa_url,
            nama,
            title: 'Perubahan Disetujui!',
            subtitle: `Perubahan pendaftaran ${nama} sudah diterapkan. Kirim konfirmasi ke WhatsApp peserta?`,
          });
        } else {
          setToast({ type: 'success', message: 'Perubahan disetujui dan diterapkan.' });
        }
      } else {
        setToast({ type: 'error', message: data.error || 'Gagal mengonfirmasi perubahan.' });
      }
    } catch {
      setToast({ type: 'error', message: 'Terjadi kesalahan saat konfirmasi perubahan.' });
    } finally {
      setActionLoading(null);
    }
  };

  const submitTambahTolak = async () => {
    if (!tambahTolakModal) return;
    setActionLoading(tambahTolakModal.id);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/admin/perubahan-requests/${tambahTolakModal.id}/tolak`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ alasan_tolak: tambahTolakAlasan.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const gId = tambahTolakModal.grup_id;
        setTambahTolakModal(null);
        setTambahTolakAlasan('');
        await refreshDetailIfOpen(gId);
        setToast({ type: 'success', message: 'Pengajuan perubahan ditolak.' });
      } else {
        setToast({ type: 'error', message: data.error || 'Gagal menolak perubahan.' });
      }
    } catch {
      setToast({ type: 'error', message: 'Terjadi kesalahan saat menolak perubahan.' });
    } finally {
      setActionLoading(null);
    }
  };

  const handleTambahHapus = async (request: PerubahanRequest) => {
    setActionLoading(request.id);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/admin/perubahan-requests/${request.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        await refreshDetailIfOpen(request.grup_id);
        setToast({ type: 'success', message: 'Pengajuan perubahan berhasil dihapus.' });
      } else {
        setToast({ type: 'error', message: data.error || 'Gagal menghapus perubahan.' });
      }
    } catch {
      setToast({ type: 'error', message: 'Terjadi kesalahan saat menghapus perubahan.' });
    } finally {
      setActionLoading(null);
    }
  };

  const openRefundModal = async (request: PerubahanRequest) => {
    setRefundMetode('transfer');
    setRefundNominal(String(request.refund_nominal || 0));
    setRefundCatatan('');
    setRefundBukti(null);
    setRefundModal(request);
    const dList = await fetchDompet();
    const defDompet = dList.find((d) => d.jenis === 'rekening') || dList[0];
    setRefundDompet(defDompet?.id || '');
  };

  const submitRefund = async () => {
    if (!refundModal) return;
    const nominal = parseInt(String(refundNominal).replace(/\D/g, ''), 10);
    if (isNaN(nominal) || nominal <= 0 || nominal > Number(refundModal.refund_nominal || 0)) {
      setToast({ type: 'error', message: 'Nominal refund/saldo kredit tidak valid.' });
      return;
    }
    setActionLoading(refundModal.id);
    try {
      const token = localStorage.getItem('token');
      const form = new FormData();
      form.append('metode', refundMetode);
      form.append('nominal', String(nominal));
      if (refundMetode !== 'saldo_kredit' && refundDompet) form.append('dompet_id', refundDompet);
      if (refundCatatan.trim()) form.append('catatan', refundCatatan.trim());
      if (refundBukti) form.append('bukti', refundBukti);
      const res = await fetch(`${API_URL}/api/admin/perubahan-requests/${refundModal.id}/refund`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const gId = refundModal.grup_id;
        setRefundModal(null);
        await refreshDetailIfOpen(gId);
        await fetchGrup(true);
        setToast({ type: 'success', message: data.message || 'Refund/saldo kredit berhasil dicatat.' });
      } else {
        setToast({ type: 'error', message: data.error || 'Gagal memproses refund/saldo kredit.' });
      }
    } catch {
      setToast({ type: 'error', message: 'Terjadi kesalahan saat memproses refund/saldo kredit.' });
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

      {createPerubahanModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div>
              <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-violet-700">Satu Link · Tiga Pilihan</span>
              <h3 className="text-base font-black text-slate-900">Buat Link Perubahan</h3>
              <p className="text-xs text-slate-500 leading-relaxed mt-1">
                PIC: <strong className="text-slate-800">{createPerubahanModal.pic_nama}</strong>. Satu link berisi dua pilihan: tambah atau edit peserta, dan tambah atau edit paket sewa (Paket A/B/C). Peserta memilih satu, membayar bila ada kekurangan, dan mengunggah bukti. Data utama baru berubah setelah admin menyetujui. Link berlaku <strong>12 jam</strong>.
              </p>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Catatan untuk admin (opsional)</label>
              <input
                value={perubahanCatatan}
                onChange={(e) => setPerubahanCatatan(e.target.value)}
                placeholder="Contoh: ganti Paket A ke Paket B / tambah anak"
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs bg-white outline-none focus:ring-2 focus:ring-[#06305d]/20 focus:border-[#06305d]"
              />
            </div>
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-800 leading-relaxed">
              Link lama yang belum diisi untuk grup ini akan dibatalkan agar hanya ada satu link aktif.
            </div>
            <div className="flex gap-2.5">
              <button type="button" onClick={() => setCreatePerubahanModal(null)} className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer">
                Batal
              </button>
              <button
                type="button"
                onClick={submitCreatePerubahan}
                disabled={actionLoading === createPerubahanModal.id}
                className="flex-1 py-2.5 bg-violet-700 hover:bg-violet-800 disabled:opacity-50 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                {actionLoading === createPerubahanModal.id ? 'Membuat...' : 'Buat Link 12 Jam'}
              </button>
            </div>
          </div>
        </div>
      )}

      {perubahanLinkModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-violet-100 space-y-4">
            <div className="text-center space-y-1">
              <span className="inline-block px-2.5 py-0.5 rounded-full bg-violet-100 text-violet-700 text-[10px] font-bold uppercase tracking-wider">
                Link Aktif 12 Jam
              </span>
              <h3 className="text-base font-black text-slate-900">Link Perubahan Dibuat</h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                Kirim link ini ke <strong className="text-slate-800">{perubahanLinkModal.nama}</strong>. Berlaku sampai {formatTanggal(perubahanLinkModal.expiresAt)} WIB.
              </p>
            </div>
            <input
              readOnly
              value={perubahanLinkModal.link}
              onFocus={(e) => e.currentTarget.select()}
              className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-[11px] font-mono bg-slate-50 text-slate-700"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={async () => {
                  const ok = await copyText(perubahanLinkModal.link);
                  setToast({ type: ok ? 'success' : 'error', message: ok ? 'Link perubahan tersalin.' : 'Gagal menyalin link.' });
                }}
                className="py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
              >
                Salin Link
              </button>
              <button
                type="button"
                onClick={() => window.open(perubahanLinkModal.waUrl, '_blank')}
                className="py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                Kirim via WhatsApp
              </button>
            </div>
            <button type="button" onClick={() => setPerubahanLinkModal(null)} className="w-full py-2.5 bg-[#06305d] hover:bg-[#0a4583] text-white rounded-xl text-xs font-bold cursor-pointer">
              Selesai
            </button>
          </div>
        </div>
      )}

      {tambahKonfirmasiModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div>
              <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-emerald-700">Verifikasi Perubahan</span>
              <h3 className="text-base font-black text-slate-900">Setujui {tambahKonfirmasiModal.jenis_label || 'Perubahan'}</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {(tambahKonfirmasiModal.snapshot_after?.ringkasan || tambahKonfirmasiModal.items.map((item) => `${item.nama} (${item.peran}, ${item.usia} th)`)).join('; ')}
              </p>
            </div>
            <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 text-xs space-y-2">
              <div className="flex justify-between"><span className="text-slate-500">Selisih Perubahan</span><span className="font-bold text-slate-800">{tambahKonfirmasiModal.delta_total < 0 ? `- ${formatRupiah(Math.abs(tambahKonfirmasiModal.delta_total))}` : formatRupiah(tambahKonfirmasiModal.delta_total || 0)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Kekurangan Dibayar Peserta</span><span className="font-bold text-slate-800">{formatRupiah(tambahKonfirmasiModal.total)}</span></div>
              {tambahKonfirmasiModal.refund_nominal > 0 && (
                <div className="flex justify-between text-amber-700"><span>Kewajiban Refund / Saldo Kredit</span><span className="font-bold">{formatRupiah(tambahKonfirmasiModal.refund_nominal)}</span></div>
              )}
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Nominal Pembayaran (Sesuai Bukti Transfer)</label>
              <input
                value={tambahKonfirmasiNominal}
                disabled={tambahKonfirmasiModal.total === 0}
                onChange={(e) => setTambahKonfirmasiNominal(e.target.value.replace(/\D/g, ''))}
                inputMode="numeric"
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-bold bg-white outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
              />
              {(() => {
                const nom = parseInt(String(tambahKonfirmasiNominal).replace(/\D/g, ''), 10) || 0;
                const selisih = nom - (tambahKonfirmasiModal.total || 0);
                if (selisih === 0) return <p className="text-[11px] text-emerald-700 font-semibold mt-1.5">Nominal sesuai tagihan.</p>;
                return (
                  <p className={`text-[11px] font-semibold mt-1.5 ${selisih < 0 ? 'text-rose-700' : 'text-amber-700'}`}>
                    {selisih < 0 ? `Kurang ${formatRupiah(Math.abs(selisih))} dari tagihan.` : `Lebih ${formatRupiah(selisih)}; kelebihan dicatat ke pos Kelebihan Bayar.`}
                  </p>
                );
              })()}
            </div>
            {tambahKonfirmasiModal.total > 0 && (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Dompet Tujuan</label>
                <select
                  value={tambahKonfirmasiDompet}
                  onChange={(e) => setTambahKonfirmasiDompet(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs font-semibold bg-white outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                >
                  <option value="">Pilih dompet</option>
                  {dompetList.map((d) => (
                    <option key={d.id} value={d.id}>{d.nama} ({d.jenis})</option>
                  ))}
                </select>
              </div>
            )}
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Setelah disetujui, snapshot sesudah diterapkan ke data utama: peserta/QR, barang sewa/paket, total grup, dan kas diperbarui. Selisih negatif menjadi kewajiban refund/saldo kredit menunggu keputusan admin.
            </p>
            <div className="flex gap-2.5">
              <button type="button" onClick={() => setTambahKonfirmasiModal(null)} className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer">
                Batal
              </button>
              <button
                type="button"
                onClick={submitTambahKonfirmasi}
                disabled={actionLoading === tambahKonfirmasiModal.id}
                className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                {actionLoading === tambahKonfirmasiModal.id ? 'Memproses...' : 'Setujui & Terapkan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {tambahTolakModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div>
              <h3 className="text-base font-black text-slate-900">Tolak Pengajuan Perubahan</h3>
              <p className="text-xs text-slate-500 mt-0.5">Bila karena bukti, peserta dapat unggah ulang selama link belum kedaluwarsa. Bila isi perubahan ditolak, buat link baru untuk revisi.</p>
            </div>
            <textarea
              value={tambahTolakAlasan}
              onChange={(e) => setTambahTolakAlasan(e.target.value)}
              placeholder="Alasan penolakan, contoh: nominal tidak sesuai / bukti tidak terbaca"
              rows={3}
              className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs bg-white outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
            />
            <div className="flex gap-2.5">
              <button type="button" onClick={() => setTambahTolakModal(null)} className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer">
                Batal
              </button>
              <button
                type="button"
                onClick={submitTambahTolak}
                disabled={actionLoading === tambahTolakModal.id}
                className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                {actionLoading === tambahTolakModal.id ? 'Memproses...' : 'Tolak'}
              </button>
            </div>
          </div>
        </div>
      )}

      {refundModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[92vh] overflow-y-auto">
            <div>
              <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-amber-700">Keputusan Admin</span>
              <h3 className="text-base font-black text-slate-900">Refund / Saldo Kredit</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {refundModal.jenis_label || 'Perubahan'} menghasilkan selisih menguntungkan peserta sebesar {formatRupiah(refundModal.refund_nominal || 0)}.
                Kebijakan final ditentukan admin di sini.
              </p>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Metode</label>
              <select
                value={refundMetode}
                onChange={(e) => setRefundMetode(e.target.value as 'transfer' | 'tunai' | 'saldo_kredit')}
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs font-semibold bg-white"
              >
                <option value="transfer">Refund transfer</option>
                <option value="tunai">Refund tunai</option>
                <option value="saldo_kredit">Saldo kredit peserta</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Nominal</label>
              <input
                value={refundNominal}
                onChange={(e) => setRefundNominal(e.target.value.replace(/\D/g, ''))}
                inputMode="numeric"
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-bold bg-white"
              />
            </div>
            {refundMetode !== 'saldo_kredit' && (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Dompet Sumber Refund</label>
                <select
                  value={refundDompet}
                  onChange={(e) => setRefundDompet(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs font-semibold bg-white"
                >
                  <option value="">Pilih dompet</option>
                  {dompetList.map((d) => (
                    <option key={d.id} value={d.id}>{d.nama} ({d.jenis})</option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Catatan (opsional)</label>
              <input
                value={refundCatatan}
                onChange={(e) => setRefundCatatan(e.target.value)}
                placeholder="Contoh: ditransfer ke rekening PIC"
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Bukti refund (opsional, masuk chat bukti)</label>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => setRefundBukti(e.target.files?.[0] || null)}
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs bg-white"
              />
            </div>
            <div className="flex gap-2.5">
              <button type="button" onClick={() => setRefundModal(null)} className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer">
                Batal
              </button>
              <button
                type="button"
                onClick={submitRefund}
                disabled={actionLoading === refundModal.id}
                className="flex-1 py-2.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                {actionLoading === refundModal.id ? 'Memproses...' : 'Catat Keputusan'}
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
        onOpenCreatePerubahan={openCreatePerubahanModal}
        onPerubahanLink={handlePerubahanLink}
        onTambahKonfirmasi={openTambahKonfirmasi}
        onTambahTolak={(request) => {
          setTambahTolakAlasan('');
          setTambahTolakModal(request);
        }}
        onTambahHapus={handleTambahHapus}
        onRefund={openRefundModal}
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
        {loading ? (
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
                      <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${labelKavling(g).cls}`}>
                        {labelKavling(g).teks}
                      </span>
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
                    <th className="px-5 py-3.5">Kavling</th>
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
                      <td className="px-5 py-3.5">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${labelKavling(g).cls}`}>
                          {labelKavling(g).teks}
                        </span>
                      </td>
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
  onOpenCreatePerubahan: (g: Grup) => void;
  onPerubahanLink: (request: PerubahanRequest, mode: 'copy' | 'wa') => void;
  onTambahKonfirmasi: (request: PerubahanRequest) => void;
  onTambahTolak: (request: PerubahanRequest) => void;
  onTambahHapus: (request: PerubahanRequest) => void;
  onRefund: (request: PerubahanRequest) => void;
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
    onAddonKonfirmasi,
    onAddonTolak,
    onAddonBatalLunas,
    onAddonWaLink,
    onAddonHapus,
    onOpenCreatePerubahan,
    onPerubahanLink,
    onTambahKonfirmasi,
    onTambahTolak,
    onTambahHapus,
    onRefund,
    onRefreshDetail,
    renderModals,
  } = props;

  const [kavlingGrup, setKavlingGrup] = useState<string[]>([]);
  const [semuaKavling, setSemuaKavling] = useState<{ kode: string; paket: string; grup_id: string | null; nomor_grup: string | null; pic_nama: string | null }[]>([]);
  const [pindahKavling, setPindahKavling] = useState<string | null>(null);
  const [kavlingTujuan, setKavlingTujuan] = useState<string>('');
  const [cariKavling, setCariKavling] = useState<string>('');

  const muatKavling = async () => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/absensi/kavling/grup/${detailId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const json = await res.json();
      setKavlingGrup(json.kavling || []);
      setSemuaKavling(json.semua || []);
    } catch (err) {
      console.error('Gagal memuat kavling:', err);
    }
  };

  useEffect(() => {
    muatKavling();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detailId]);

  const simpanPindahKavling = async () => {
    if (!pindahKavling || !kavlingTujuan) return;
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/absensi/kavling/tukar`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ kode_a: pindahKavling, kode_b: kavlingTujuan }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setPindahKavling(null);
      setKavlingTujuan('');
      await muatKavling();
    } catch (err) {
      console.error('Gagal memindah kavling:', err);
      alert('Gagal memindah kavling. Pastikan sesi login masih valid.');
    }
  };

  const [riwayatTerbuka, setRiwayatTerbuka] = useState<string | null>(null);
  const [menuRiwayat, setMenuRiwayat] = useState<string | null>(null);

  useEffect(() => {
    if (!detailId) return;
    onRefreshDetail(detailId);
    // Detail harus ikut segar berkala: pengajuan perubahan yang baru masuk
    // (mis. menunggu_verifikasi) harus langsung muncul sebagai baris ACC
    // tanpa admin me-refresh halaman manual.
    const interval = setInterval(() => onRefreshDetail(detailId), 5000);
    const handleFocus = () => onRefreshDetail(detailId);
    window.addEventListener('focus', handleFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
    };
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
  const totalDibayar = Number(g.nominal_dibayar || 0);
  const sisaBayar = Number(g.grand_total || 0) - totalDibayar;
  // Hanya refund dari pengajuan yang sudah disetujui/diterapkan (lunas)
  // yang menjadi kewajiban di biaya. Pengajuan menunggu = calon refund
  // (tampil di riwayat), pengajuan ditolak = calon refund dibatalkan.
  const refundMenunggu = (g.perubahan_requests || [])
    .filter((r) => r.status === 'lunas' && r.refund_status === 'menunggu_keputusan_admin')
    .reduce((sum, r) => sum + Number(r.refund_nominal || 0), 0);
  const sewaSaatIni: SewaSaatIni[] = g.sewa_saat_ini && g.sewa_saat_ini.length > 0
    ? g.sewa_saat_ini
    : (g.addons || []).map((a) => ({ addon_id: a.addon_id, nama_item: a.nama_item, qty: a.qty, harga_satuan: a.harga_satuan, subtotal: a.subtotal }));
  // Riwayat gabungan dari backend: pengajuan link perubahan + tagihan
  // tambahan sewa lama (juga via link). Fallback lokal bila data detail
  // belum termuat dari API.
  const riwayatPerubahan: RiwayatPerubahanRow[] = g.riwayat_perubahan && g.riwayat_perubahan.length > 0
    ? g.riwayat_perubahan
    : [
        ...(g.perubahan_requests || [])
          .filter((r) => r.submitted_at)
          .map((r): RiwayatPerubahanRow => ({
            sumber: 'perubahan_link',
            id: r.id,
            waktu: r.submitted_at,
            jenis_label: r.jenis_label || 'Perubahan Pendaftaran',
            rincian: r.snapshot_after?.ringkasan?.length
              ? r.snapshot_after.ringkasan
              : (r.items || []).map((it) => `${it.nama} (${it.peran}, ${it.usia} th)`),
            delta_total: Number(r.delta_total || 0),
            total: Number(r.total || 0),
            kekurangan: r.status === 'menunggu_verifikasi' ? Number(r.total || 0) : 0,
            status: r.status,
            status_label: r.status === 'lunas' ? 'Disetujui' : r.status === 'menunggu_verifikasi' ? 'Menunggu' : statusLabel(r.status),
            refund_nominal: Number(r.refund_nominal || 0),
            refund_status: r.refund_status || 'tidak_ada',
            bukti_id: `perubahan-${r.id}`,
            bukti_url: r.bukti_url && r.bukti_url !== 'null' ? r.bukti_url : null,
            catatan: r.catatan || null,
            alasan_tolak: r.alasan_tolak || null,
            confirmed_at: r.confirmed_at || null,
            confirmed_by: r.confirmed_by || null,
            submitted_by: r.submitted_by || 'Peserta',
            request: r,
            order: null,
          })),
        ...(g.addon_orders || []).map((ord): RiwayatPerubahanRow => ({
          sumber: 'tagihan_tambahan_sewa',
          id: ord.id,
          waktu: ord.paid_at || ord.created_at,
          jenis_label: 'Tambah Sewa via Link — Tagihan Tambahan Sewa',
          rincian: (ord.items || []).map((it) => `${it.nama_item} x${it.qty} — ${formatRupiah(it.subtotal)}`),
          delta_total: Number(ord.total || 0),
          total: Number(ord.total || 0),
          kekurangan: ord.status === 'lunas' || ord.status === 'ditolak' ? 0 : Math.max(Number(ord.total || 0) - Number((ord as any).nominal_dibayar || 0), 0),
          status: ord.status,
          status_label: statusLabel(ord.status),
          refund_nominal: 0,
          refund_status: 'tidak_ada',
          bukti_id: ord.bukti_url && ord.bukti_url !== 'null' ? `addon-${ord.id}` : null,
          bukti_url: ord.bukti_url && ord.bukti_url !== 'null' ? ord.bukti_url : null,
          catatan: ord.catatan || null,
          alasan_tolak: ord.alasan_tolak || null,
          confirmed_at: ord.confirmed_at || null,
          confirmed_by: ord.confirmed_by || null,
          submitted_by: ord.created_by || 'Admin',
          request: null,
          order: ord,
        })),
      ].sort((a, b) => String(b.waktu || '').localeCompare(String(a.waktu || '')));
  const pendingRiwayatCount = riwayatPerubahan.filter(
    (r) => r.status === 'menunggu_verifikasi' || r.status === 'menunggu_pembayaran'
  ).length;
  const linkBelumDiajukan = (g.perubahan_requests || []).filter((r) => !r.submitted_at);
  const scrollKeBukti = (row: RiwayatPerubahanRow) => {
    const el = row.bukti_id ? document.getElementById(`bukti-${row.bukti_id}`) : null;
    if (!el) {
      if (row.bukti_url) window.open(`${API_URL}${row.bukti_url}`, '_blank', 'noreferrer');
      return;
    }
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.add('ring-2', 'ring-violet-500', 'bg-violet-50');
    window.setTimeout(() => el.classList.remove('ring-2', 'ring-violet-500', 'bg-violet-50'), 2600);
  };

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

          {/* Info PIC & Biaya */}
          <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-slate-200/90 shadow-xs space-y-4">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="text-[13px] sm:text-sm font-black text-slate-900 flex items-center gap-2 whitespace-nowrap min-w-0">
                <span className="w-2 h-2 rounded-full bg-[#06305d] shrink-0"></span>
                <span className="truncate">Penanggung Jawab & Biaya</span>
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6 items-start text-xs">
              {/* Sisi Kiri: Informasi Penanggung Jawab */}
              <div className="sm:pr-6 sm:border-r border-slate-200 space-y-3 min-w-0">
                <div>
                  <span className="text-slate-400 font-semibold block text-[11px]">Nama PIC</span>
                  <p className="font-bold text-slate-900 text-xs sm:text-sm mt-0.5 break-words">{g.pic_nama}</p>
                </div>
                <div>
                  <span className="text-slate-400 font-semibold block text-[11px]">Nomor WhatsApp</span>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                    <p className="font-mono font-bold text-slate-800 text-xs sm:text-sm break-all">{g.pic_whatsapp}</p>
                    <a href={`https://wa.me/${g.pic_whatsapp.replace(/\D/g, '')}`} target="_blank" rel="noreferrer" className="text-[10px] text-emerald-600 hover:text-emerald-700 font-bold hover:underline shrink-0">Chat WA</a>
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
              {/* Sisi Kanan: Rincian Biaya (daftar teks tunggal) */}
              <div className="min-w-0 border-t border-slate-100 pt-3 sm:border-t-0 sm:pt-0">
                <div className="flex items-baseline justify-between gap-3 py-1"><span className="text-slate-500 font-semibold whitespace-nowrap">Biaya Wajib</span><span className="font-bold text-slate-800 whitespace-nowrap text-right tabular-nums">{formatRupiah(g.biaya_wajib)}</span></div>
                <div className="flex items-baseline justify-between gap-3 py-1"><span className="text-slate-500 font-semibold whitespace-nowrap">Biaya Add-on</span><span className="font-bold text-slate-800 whitespace-nowrap text-right tabular-nums">{formatRupiah(g.biaya_addon)}</span></div>
                <div className="flex items-baseline justify-between gap-3 py-1"><span className="text-slate-500 font-semibold whitespace-nowrap">Kode Unik</span><span className="font-bold text-slate-800 whitespace-nowrap text-right tabular-nums">{g.kode_unik}</span></div>
                <div className="border-t border-slate-200 my-2"></div>
                <div className="flex items-baseline justify-between gap-3 py-1"><span className="text-slate-900 font-black whitespace-nowrap">Grand Total</span><span className="font-black text-[#06305d] text-sm whitespace-nowrap text-right tabular-nums">{formatRupiah(g.grand_total)}</span></div>
                <div className="flex items-baseline justify-between gap-3 py-1"><span className="text-slate-500 font-semibold whitespace-nowrap">Sudah Dibayar</span><span className="font-bold text-emerald-700 whitespace-nowrap text-right tabular-nums">{formatRupiah(totalDibayar)}</span></div>
                <div className="flex items-baseline justify-between gap-3 py-1"><span className="text-slate-500 font-semibold whitespace-nowrap">{sisaBayar > 0 ? 'Kurang Bayar' : sisaBayar < 0 ? 'Lebih Bayar' : 'Sisa Bayar'}</span><span className={`font-bold whitespace-nowrap text-right tabular-nums ${sisaBayar > 0 ? 'text-rose-700' : sisaBayar < 0 ? 'text-amber-700' : 'text-emerald-700'}`}>{formatRupiah(Math.abs(sisaBayar))}</span></div>
                {refundMenunggu > 0 && (<div className="flex items-baseline justify-between gap-3 py-1"><span className="text-amber-700 font-semibold">Refund menunggu keputusan</span><span className="font-bold text-amber-700 whitespace-nowrap text-right tabular-nums">{formatRupiah(refundMenunggu)}</span></div>)}
                <div className="flex items-center justify-between gap-3 py-1"><span className="text-slate-500 font-semibold whitespace-nowrap">Status Pembayaran</span><span className={`shrink-0 inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase whitespace-nowrap ${statusBadge(g.status)}`}>{statusLabel(g.status)}</span></div>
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
      <div className="border-t border-slate-100 pt-4 space-y-3">
        <div className="border-b border-slate-100 pb-3">
          <h2 className="text-[13px] sm:text-sm font-black text-slate-900 flex items-center gap-2 whitespace-nowrap min-w-0">
            <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0"></span>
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
          </div>

          {/* Daftar Anggota */}
          <div className="bg-white rounded-2xl sm:rounded-3xl p-5 sm:p-6 border border-slate-200/90 shadow-xs space-y-4">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="text-[13px] sm:text-sm font-black text-slate-900 flex items-center gap-2 whitespace-nowrap min-w-0">
                <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0"></span>
                <span className="truncate">Daftar Anggota ({g.anggota.length})</span>
              </h2>
              {g.anggota.some((a) => a.asal_label || a.diubah_label) && (
                <p className="text-[11px] text-slate-400 mt-1 flex flex-wrap gap-x-3 gap-y-1">
                  <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-emerald-100 border border-emerald-300"></span>Tambahan via Link</span>
                  <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-amber-100 border border-amber-300"></span>Diubah via Link</span>
                  <span>Tanpa label = pendaftaran awal</span>
                </p>
              )}
            </div>

            <div className="space-y-2.5">
              {g.anggota.map((a, idx) => (
                <div key={a.id} className={`flex items-start justify-between gap-3 p-3 rounded-xl border ${a.asal_label ? 'bg-emerald-50 border-emerald-200' : a.diubah_label ? 'bg-amber-50 border-amber-200' : 'bg-slate-50 border-slate-100'}`}>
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
                      {a.asal_label && (
                        <span className="inline-block px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold">
                          {a.asal_label}{a.asal_at ? ` • ${formatTanggalSingkat(a.asal_at)}` : ''}
                        </span>
                      )}
                      {a.diubah_label && (
                        <span className="inline-block px-2 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-bold">
                          {a.diubah_label}{a.diubah_at ? ` • ${formatTanggalSingkat(a.diubah_at)}` : ''}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {a.jenis_kelamin} • {a.usia != null ? `${a.usia} th` : '-'}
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

          {/* Add-on */}
          <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-slate-200/90 shadow-xs space-y-3">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="text-[13px] sm:text-sm font-black text-slate-900 flex items-center gap-2 whitespace-nowrap min-w-0">
                <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0"></span>
                <span className="truncate">Paket yang Disewa ({sewaSaatIni.length})</span>
              </h2>
              {sewaSaatIni.some((add) => add.asal_label) && (
                <p className="text-[11px] text-slate-400 mt-1 flex flex-wrap gap-x-3 gap-y-1">
                  <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-emerald-100 border border-emerald-300"></span>Tambahan via Link</span>
                  <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-amber-100 border border-amber-300"></span>Diubah via Link</span>
                  <span>Tanpa label = pendaftaran awal</span>
                </p>
              )}
            </div>

            {sewaSaatIni.length > 0 ? (
              <div className="space-y-2">
                {sewaSaatIni.map((add) => (
                  <div key={add.addon_id} className={`flex items-center justify-between gap-2 p-3 rounded-xl border text-xs ${add.asal_jenis === 'tambahan_link' ? 'bg-emerald-50 border-emerald-200' : add.asal_jenis === 'diubah_link' ? 'bg-amber-50 border-amber-200' : 'bg-slate-50 border-slate-100'}`}>
                    <div className="min-w-0">
                      <p className="font-bold text-slate-800 flex items-center gap-2 flex-wrap">
                        <span>{add.nama_item}</span>
                        {add.asal_label && (
                          <span className={`inline-block px-2 py-0.5 rounded-full text-white text-[10px] font-bold ${add.asal_jenis === 'tambahan_link' ? 'bg-emerald-600' : 'bg-amber-500'}`}>
                            {add.asal_label}{add.asal_at ? ` • ${formatTanggalSingkat(add.asal_at)}` : ''}
                          </span>
                        )}
                      </p>
                      <p className="text-slate-500">{add.qty} × {formatRupiah(add.harga_satuan)}</p>
                      {add.asal_label && (
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Pendaftaran awal: {Number(add.qty_awal || 0)}
                          {Number(add.qty_tambahan_order || 0) > 0 ? ` • Tambahan via Link (tagihan tambahan sewa): +${add.qty_tambahan_order}` : ''}
                          {Number(add.qty_tambahan_link || 0) !== 0 ? ` • Perubahan via Link: ${Number(add.qty_tambahan_link) > 0 ? '+' : ''}${add.qty_tambahan_link}` : ''}
                          {` • Sekarang: ${add.qty}`}
                        </p>
                      )}
                    </div>
                    <span className="font-black text-slate-800 shrink-0">{formatRupiah(add.subtotal)}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400 italic bg-slate-50 p-3 rounded-xl text-center">
                Tidak ada paket/barang sewa yang sedang disewa.
              </p>
            )}

            {/* Kavling tenda: hanya panitia yang bisa memindah, dari halaman detail ini */}
            <div className="border-t border-slate-100 pt-3">
              <p className="text-[11px] font-black text-slate-500 uppercase tracking-wider mb-2">Kavling Tenda</p>
              {kavlingGrup.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {kavlingGrup.map((kode) => (
                    <span key={kode} className="inline-flex items-center gap-2 rounded-full bg-emerald-600 pl-3 pr-1 py-1 text-[11px] font-black text-white">
                      {kode}
                      <button
                        type="button"
                        onClick={() => { setPindahKavling(kode); setKavlingTujuan(''); setCariKavling(''); }}
                        className="rounded-full bg-white/20 hover:bg-white/30 px-2 py-0.5 text-[10px] font-bold cursor-pointer"
                      >
                        Pindah
                      </button>
                    </span>
                  ))}
                </div>
              ) : sewaSaatIni.length > 0 ? (
                <p className="text-xs text-slate-400 italic">Kavling menyusul setelah lunas.</p>
              ) : (
                <span className="inline-block rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-700">
                  Non-Kavling (Tenda Sendiri)
                </span>
              )}
            </div>

          </div>

          {/* Riwayat perubahan via link 12 jam */}
          <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-slate-200/90 shadow-xs space-y-3">
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="min-w-0 flex-1">
                <h2 className="text-[13px] sm:text-sm font-black text-slate-900 flex items-center gap-2 whitespace-nowrap min-w-0">
                  <span className="w-2 h-2 rounded-full bg-violet-700 shrink-0"></span>
                  <span className="truncate min-w-0">Riwayat Perubahan ({riwayatPerubahan.length})</span>
                  {pendingRiwayatCount > 0 && (
                    <span
                      className="shrink-0 inline-flex items-center justify-center whitespace-nowrap leading-none h-5 min-w-5 px-1 sm:px-2 rounded-full bg-rose-600 text-white text-[10px] font-black animate-pulse"
                      title={`${pendingRiwayatCount} menunggu ACC`}
                      aria-label={`${pendingRiwayatCount} menunggu ACC`}
                    >
                      {pendingRiwayatCount}<span className="hidden sm:inline">&nbsp;menunggu ACC</span>
                    </span>
                  )}
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5">Pengajuan link perubahan 12 jam dan tagihan tambahan sewa via link sebelumnya</p>
              </div>
              <button
                type="button"
                onClick={() => onOpenCreatePerubahan(g)}
                disabled={g.status !== 'lunas'}
                title={g.status !== 'lunas' ? 'Hanya untuk pendaftaran yang sudah lunas' : 'Buat Link Perubahan — satu link 12 jam: tambah/edit peserta atau tambah/edit paket sewa'}
                aria-label="Buat Link Perubahan"
                className="px-2.5 sm:px-3 py-1.5 bg-violet-700 hover:bg-violet-800 disabled:bg-slate-200 disabled:text-slate-400 text-white rounded-xl text-[11px] font-bold transition cursor-pointer disabled:cursor-not-allowed shrink-0 whitespace-nowrap"
              >
                <span className="sm:hidden">+ Link</span>
                <span className="hidden sm:inline">Buat Link Perubahan</span>
              </button>
            </div>

            {linkBelumDiajukan.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-[11px] font-black text-slate-500 uppercase tracking-wider">Link Belum Diajukan ({linkBelumDiajukan.length})</h3>
                {linkBelumDiajukan.map((request) => {
                  const expired = request.expired || new Date(request.expires_at).getTime() <= Date.now();
                  const displayStatus = request.status === 'menunggu_pengisian' && expired ? 'kedaluwarsa' : request.status;
                  return (
                    <div key={request.id} className="flex flex-wrap items-center gap-2 p-3 bg-violet-50/60 rounded-xl border border-violet-200/80 text-xs">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${statusBadge(displayStatus)}`}>{statusLabel(displayStatus)}</span>
                      <span className="text-slate-500">Dibuat {request.created_by || 'Admin'} • {formatTanggal(request.created_at)} • Berlaku sampai {formatTanggal(request.expires_at)} WIB</span>
                      <span className="flex gap-1.5 ml-auto">
                        {request.status === 'menunggu_pengisian' && !expired && (
                          <>
                            <button type="button" onClick={() => onPerubahanLink(request, 'copy')} className="px-2.5 py-1.5 bg-white hover:bg-violet-100 text-violet-800 border border-violet-200 rounded-lg text-[11px] font-bold cursor-pointer">Salin Link</button>
                            <button type="button" onClick={() => onPerubahanLink(request, 'wa')} className="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-[11px] font-bold cursor-pointer">Kirim Link WA</button>
                          </>
                        )}
                        {request.status !== 'lunas' && (
                          <button type="button" disabled={actionLoading === request.id} onClick={() => onTambahHapus(request)} className="px-2.5 py-1.5 bg-white hover:bg-rose-50 text-rose-600 border border-slate-200 rounded-lg text-[11px] font-bold cursor-pointer disabled:opacity-50">Hapus</button>
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            {riwayatPerubahan.length > 0 ? (
              <div className="space-y-2.5">
                {riwayatPerubahan.map((row) => {
                  const request = row.request;
                  const ord = row.order;
                  const rowKey = `${row.sumber}-${row.id}`;
                  const isPending = row.status === 'menunggu_verifikasi' || row.status === 'menunggu_pembayaran';
                  const terbuka = riwayatTerbuka === rowKey;
                  const menuTerbuka = menuRiwayat === rowKey;
                  const tutupMenu = () => setMenuRiwayat(null);
                  const itemMenu = 'w-full text-left px-3 py-2 rounded-lg text-xs font-bold cursor-pointer disabled:opacity-50';
                  return (
                    <article
                      key={rowKey}
                      className={`rounded-2xl border p-3.5 sm:p-4 space-y-2.5 ${isPending ? 'bg-amber-50 border-amber-300' : 'bg-white border-slate-200'}`}
                    >
                      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${statusBadge(row.status)}`}>{row.status_label}</span>
                            {isPending && (
                              <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-black">Perlu ACC</span>
                            )}
                            <span className="font-black text-violet-800 text-sm break-words">{row.jenis_label}</span>
                          </div>
                          <p className="text-[11px] text-slate-400 mt-1">
                            {row.waktu ? formatTanggal(row.waktu) : '-'} • oleh {row.submitted_by || 'Peserta'}
                          </p>
                          {row.rincian.length > 0 && (
                            <p className="text-xs text-slate-700 mt-1.5 break-words">
                              {row.rincian[0]}
                              {row.rincian.length > 1 && <span className="text-slate-400"> • +{row.rincian.length - 1} rincian lain</span>}
                            </p>
                          )}
                        </div>
                        <div className="text-left sm:text-right shrink-0">
                          <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">Selisih Biaya</span>
                          <span className="block text-base font-black text-slate-900">
                            {row.delta_total < 0 ? `- ${formatRupiah(Math.abs(row.delta_total))}` : row.delta_total > 0 ? `+ ${formatRupiah(row.delta_total)}` : formatRupiah(0)}
                          </span>
                          {row.refund_nominal > 0 ? (
                            <span className="block text-[11px] font-bold text-amber-700">
                              {labelRefundRow(row.status)} {formatRupiah(row.refund_nominal)}
                            </span>
                          ) : (
                            <span className={`block text-[11px] ${Number(row.kekurangan || 0) > 0 ? "font-bold text-rose-700" : "text-slate-400"}`}>Kekurangan {formatRupiah(row.kekurangan || 0)}</span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {request && row.status === 'menunggu_verifikasi' && (
                          <button type="button" disabled={actionLoading === request.id} onClick={() => onTambahKonfirmasi(request)} className="flex-1 sm:flex-none px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black cursor-pointer disabled:opacity-50">
                            Setujui & Terapkan
                          </button>
                        )}
                        {ord && row.status === 'menunggu_verifikasi' && (
                          <button type="button" disabled={actionLoading === ord.id} onClick={() => onAddonKonfirmasi(ord)} className="flex-1 sm:flex-none px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black cursor-pointer disabled:opacity-50">
                            ACC Lunas
                          </button>
                        )}
                        {ord && row.status === 'menunggu_pembayaran' && (
                          <button type="button" onClick={() => onAddonWaLink(ord, 'tagihan')} className="flex-1 sm:flex-none px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black cursor-pointer">
                            Kirim Link WA
                          </button>
                        )}
                        {request && row.status === 'lunas' && row.refund_status === 'menunggu_keputusan_admin' && (
                          <button type="button" disabled={actionLoading === request.id} onClick={() => onRefund(request)} className="flex-1 sm:flex-none px-4 py-2.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-black cursor-pointer disabled:opacity-50">
                            Proses Refund / Saldo
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setRiwayatTerbuka(terbuka ? null : rowKey)}
                          className="px-3 py-2.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold cursor-pointer"
                          aria-expanded={terbuka}
                        >
                          {terbuka ? 'Tutup Rincian' : 'Lihat Rincian'}
                        </button>
                        <div className="relative ml-auto">
                          <button
                            type="button"
                            onClick={() => setMenuRiwayat(menuTerbuka ? null : rowKey)}
                            className="px-3 py-2.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold cursor-pointer"
                            aria-haspopup="menu"
                            aria-expanded={menuTerbuka}
                          >
                            Lainnya ▾
                          </button>
                          {menuTerbuka && (
                            <div role="menu" className="absolute right-0 bottom-full mb-1.5 z-30 w-56 max-w-[80vw] bg-white border border-slate-200 rounded-2xl shadow-xl shadow-slate-900/10 p-1.5 space-y-0.5">
                              {(row.bukti_id || row.bukti_url) && (
                                <button type="button" onClick={() => { tutupMenu(); scrollKeBukti(row); }} className={`${itemMenu} text-violet-800 hover:bg-violet-50`}>Lihat Bukti</button>
                              )}
                              {request && row.status === 'menunggu_verifikasi' && (
                                <button type="button" disabled={actionLoading === request.id} onClick={() => { tutupMenu(); onTambahTolak(request); }} className={`${itemMenu} text-rose-700 hover:bg-rose-50`}>Tolak Pengajuan</button>
                              )}
                              {ord && row.status === 'menunggu_verifikasi' && (
                                <button type="button" disabled={actionLoading === ord.id} onClick={() => { tutupMenu(); onAddonTolak(ord); }} className={`${itemMenu} text-rose-700 hover:bg-rose-50`}>Tolak Tagihan</button>
                              )}
                              {ord && row.status === 'menunggu_verifikasi' && (
                                <button type="button" onClick={() => { tutupMenu(); onAddonWaLink(ord, 'tagihan'); }} className={`${itemMenu} text-emerald-800 hover:bg-emerald-50`}>Kirim Link WA</button>
                              )}
                              {ord && row.status === 'lunas' && (
                                <>
                                  <button type="button" onClick={() => { tutupMenu(); onAddonWaLink(ord, 'lunas'); }} className={`${itemMenu} text-emerald-800 hover:bg-emerald-50`}>Kirim WA Lunas</button>
                                  <button type="button" disabled={actionLoading === ord.id} onClick={() => { tutupMenu(); onAddonBatalLunas(ord); }} className={`${itemMenu} text-rose-700 hover:bg-rose-50`}>Batalkan Lunas</button>
                                </>
                              )}
                              {request && row.status !== 'lunas' && (
                                <button type="button" disabled={actionLoading === request.id} onClick={() => { tutupMenu(); onTambahHapus(request); }} className={`${itemMenu} text-rose-600 hover:bg-rose-50`}>Hapus Riwayat</button>
                              )}
                              {ord && row.status !== 'lunas' && (
                                <button type="button" disabled={actionLoading === ord.id} onClick={() => { tutupMenu(); onAddonHapus(ord); }} className={`${itemMenu} text-rose-600 hover:bg-rose-50`}>Hapus Tagihan</button>
                              )}
                              {!row.bukti_id && !row.bukti_url && row.status === 'lunas' && !ord && (
                                <p className="px-3 py-2 text-[11px] text-slate-400 italic">Tidak ada aksi lain.</p>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {terbuka && (
                        <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 space-y-1.5 text-xs text-slate-700">
                          {row.rincian.length > 0 ? (
                            <ul className="space-y-0.5 list-disc pl-4 break-words">
                              {row.rincian.map((r, idx) => <li key={idx}>{r}</li>)}
                            </ul>
                          ) : (
                            <p className="italic text-slate-400">Tidak ada rincian.</p>
                          )}
                          <p className="text-[11px] text-slate-500">
                            Kekurangan: {formatRupiah(row.kekurangan || 0)}
                            {row.refund_nominal > 0 && <> • {labelRefundRow(row.status)}: {formatRupiah(row.refund_nominal)} • {row.status === 'lunas' ? statusLabel(row.refund_status) : ''}</>}
                          </p>
                          {row.confirmed_at && (
                            <p className="text-[11px] text-emerald-700">{row.status === 'ditolak' ? 'Ditolak oleh' : 'Disetujui'} {row.confirmed_by || 'Admin'} • {formatTanggal(row.confirmed_at)}</p>
                          )}
                          {row.catatan && <p className="text-[11px] text-slate-500 italic">Catatan: {row.catatan}</p>}
                          {row.status === 'ditolak' && row.alasan_tolak && (
                            <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-100 rounded-lg px-2 py-1.5">Ditolak: {row.alasan_tolak}</p>
                          )}
                          <p className="text-[10px] text-slate-400 font-mono break-all">{row.id}</p>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-slate-400 italic bg-slate-50 p-3 rounded-xl text-center">
                Belum ada riwayat perubahan via link. Gunakan tombol Buat Link Perubahan untuk membuat satu link 12 jam berisi dua pilihan: tambah/edit peserta dan tambah/edit paket sewa.
              </p>
            )}
          </div>

          {/* Chat khusus bukti transfer: awal + sewa + semua perubahan + refund */}
          <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-slate-200/90 shadow-xs space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-[13px] sm:text-sm font-black text-slate-900 whitespace-nowrap truncate">Bukti Transfer</h2>
                <p className="text-[11px] text-slate-400 mt-0.5">Pendaftaran awal, tambah sewa, semua perubahan, dan refund terkumpul di sini</p>
              </div>
              <span className="shrink-0 px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-[10px] font-black whitespace-nowrap">
                {g.bukti_transfer?.length || 0} bukti
              </span>
            </div>

            {g.bukti_transfer && g.bukti_transfer.length > 0 ? (
              <div className="space-y-3 max-h-[560px] overflow-y-auto pr-1">
                {g.bukti_transfer.map((bukti) => (
                  <div key={bukti.id} id={`bukti-${bukti.id}`} className="flex gap-2.5 scroll-mt-24 rounded-2xl p-1 transition">
                    <div
                      className={`w-8 h-8 rounded-full shrink-0 flex items-center justify-center text-[10px] font-black text-white ${
                        bukti.jenis === 'pendaftaran_awal'
                          ? 'bg-[#06305d]'
                          : bukti.jenis === 'tambah_sewa'
                            ? 'bg-amber-500'
                            : 'bg-violet-700'
                      }`}
                    >
                      {bukti.jenis === 'pendaftaran_awal' ? 'AW' : bukti.jenis === 'tambah_sewa' || bukti.jenis === 'ubah_sewa' ? 'SW' : bukti.jenis === 'refund_perubahan' ? 'RF' : bukti.jenis === 'edit_peserta_paket' ? 'ED' : 'TP'}
                    </div>
                    <div className="flex-1 min-w-0 bg-slate-50 border border-slate-200/80 rounded-2xl rounded-tl-md p-3 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-black text-slate-900">{bukti.label}</p>
                          <p className="text-[10px] text-slate-400 mt-0.5">{bukti.waktu ? formatTanggal(bukti.waktu) : '-'}</p>
                        </div>
                        <span className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold ${statusBadge(bukti.status)}`}>
                          {statusLabel(bukti.status)}
                        </span>
                      </div>
                      {bukti.rincian && <p className="text-[11px] text-slate-600 leading-relaxed">{bukti.rincian}</p>}
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px]">
                        <span className="text-slate-500">{bukti.jenis === 'refund_perubahan' ? 'Refund' : 'Tagihan'} <strong className="text-slate-800">{formatRupiah(bukti.total || 0)}</strong></span>
                        {bukti.delta_total != null && bukti.delta_total !== 0 && (
                          <span className="text-slate-500">Selisih <strong className="text-slate-800">{bukti.delta_total < 0 ? `- ${formatRupiah(Math.abs(bukti.delta_total))}` : formatRupiah(bukti.delta_total)}</strong></span>
                        )}
                        {bukti.refund_nominal != null && bukti.refund_nominal > 0 && bukti.jenis !== 'refund_perubahan' && (
                          <span className="text-amber-700">Refund/saldo <strong>{formatRupiah(bukti.refund_nominal)}</strong></span>
                        )}
                        {bukti.nominal_dibayar != null && (
                          <span className="text-slate-500">Diterima <strong className="text-emerald-700">{formatRupiah(bukti.nominal_dibayar)}</strong></span>
                        )}
                      </div>
                      {bukti.bukti_url ? (
                        <a href={`${API_URL}${bukti.bukti_url}`} target="_blank" rel="noreferrer" className="block">
                          <img
                            src={`${API_URL}${bukti.bukti_url}`}
                            alt={`Bukti ${bukti.label}`}
                            className="max-h-44 w-full rounded-xl border border-slate-200 bg-slate-900 object-contain"
                            onError={(e) => {
                              (e.target as HTMLElement).style.display = 'none';
                            }}
                          />
                          <span className="inline-block mt-1.5 text-[11px] font-bold text-[#06305d] hover:underline">Buka bukti penuh ↗</span>
                        </a>
                      ) : (
                        <p className="text-[11px] text-slate-500 italic">{bukti.jenis === 'refund_perubahan' ? 'Tidak ada file bukti refund yang diunggah.' : 'Tidak ada bukti transfer karena tidak ada kekurangan bayar.'}</p>
                      )}
                      {bukti.status === 'ditolak' && bukti.alasan_tolak && (
                        <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-100 rounded-lg px-2 py-1.5">
                          Ditolak: {bukti.alasan_tolak}
                        </p>
                      )}
                      {bukti.confirmed_at && (
                        <p className="text-[10px] text-emerald-700">
                          Dikonfirmasi {bukti.confirmed_by || 'Panitia'} • {formatTanggal(bukti.confirmed_at)}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400 italic bg-slate-50 p-3 rounded-xl text-center">
                Belum ada bukti transfer yang diunggah.
              </p>
            )}
          </div>

      {pindahKavling && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" onClick={() => setPindahKavling(null)}>
          <div className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-sm font-black text-slate-900">Pindah Kavling {pindahKavling}</h3>
            <p className="mt-1 text-xs text-slate-500">Hanya panitia yang bisa memindah kavling. Pilih kavling tujuan, pemiliknya akan bertukar tempat.</p>
            <input
              type="text"
              value={cariKavling}
              onChange={(e) => setCariKavling(e.target.value)}
              placeholder="Cari nomor kavling, kode grup, atau nama..."
              className="mt-3 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-700 placeholder-slate-400 focus:outline-none focus:border-[#06305d]"
            />
            <div className="mt-2 max-h-56 overflow-y-auto space-y-1">
              {semuaKavling
                .filter((k) => k.kode !== pindahKavling && k.paket === semuaKavling.find((x) => x.kode === pindahKavling)?.paket)
                .filter((k) => {
                  const kata = cariKavling.trim().toLowerCase();
                  if (!kata) return true;
                  return (
                    k.kode.toLowerCase().includes(kata) ||
                    (k.nomor_grup || '').toLowerCase().includes(kata) ||
                    (k.pic_nama || '').toLowerCase().includes(kata)
                  );
                })
                .map((k) => (
                  <button
                    key={k.kode}
                    type="button"
                    onClick={() => setKavlingTujuan(k.kode)}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer text-left ${
                      kavlingTujuan === k.kode
                        ? 'border-[#06305d] bg-[#06305d] text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span className="font-black">{k.kode}</span>
                    <span className="truncate text-[11px] opacity-80">
                      {k.grup_id ? `${k.nomor_grup || ''} - ${k.pic_nama || ''}` : 'Kosong'}
                    </span>
                  </button>
                ))}
              {semuaKavling.filter((k) => k.kode !== pindahKavling && k.paket === semuaKavling.find((x) => x.kode === pindahKavling)?.paket).length === 0 && (
                <p className="text-xs text-slate-400 italic text-center py-3">Belum ada kavling lain sesama paket.</p>
              )}
            </div>
            <div className="mt-4 flex gap-2">
              <button type="button" onClick={() => setPindahKavling(null)} className="flex-1 rounded-xl bg-slate-100 py-2.5 text-xs font-bold text-slate-700 cursor-pointer">
                Batal
              </button>
              <button type="button" onClick={simpanPindahKavling} disabled={!kavlingTujuan} className="flex-1 rounded-xl bg-[#06305d] py-2.5 text-xs font-bold text-white cursor-pointer disabled:opacity-50">
                Pindah
              </button>
            </div>
          </div>
        </div>
      )}

      {renderModals()}
    </div>
  );
}
