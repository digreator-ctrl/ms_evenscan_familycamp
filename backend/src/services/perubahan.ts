export type JenisPerubahan = 'tambah_peserta' | 'ubah_sewa' | 'edit_peserta_paket';

export const LABEL_JENIS_PERUBAHAN: Record<JenisPerubahan, string> = {
  tambah_peserta: 'Tambah Peserta',
  ubah_sewa: 'Tambah atau Edit Paket Sewa',
  edit_peserta_paket: 'Tambah atau Edit Peserta',
};

/**
 * Link perubahan hanya boleh mengubah paket sewa (Paket A/B/C),
 * yaitu addon_items berkategori 'paket'. Item 'satuan' (tenda, matras,
 * lampu tenda, dll.) tidak ditampilkan dan tidak dapat diajukan lewat
 * link ini; kepemilikan satuan yang sudah lunas tetap dipertahankan.
 */
export function isPaketSewa(item: any): boolean {
  return item?.kategori === 'paket';
}

export function parseJsonSafe<T = any>(raw: unknown, fallback: T): T {
  if (!raw) return fallback;
  if (typeof raw !== 'string') return raw as T;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function kapasitasPaket(item: any): number | null {
  if (!item || item.kategori !== 'paket') return null;
  const sumber = `${item.fasilitas || ''} ${item.deskripsi || ''} ${item.nama || ''}`;
  const kapasitasEksplisit = sumber.match(/(?:kapasitas|untuk|muat)\s*(\d+)\s*(?:orang|peserta)?/i);
  if (kapasitasEksplisit) return parseInt(kapasitasEksplisit[1], 10);

  // Pola katalog existing: Paket A/B/C dibedakan jumlah matras/sleeping bag.
  const fasilitas = String(item.fasilitas || '');
  const angka: number[] = [];
  for (const seg of fasilitas.split('|')) {
    const m = seg.trim().match(/^(\d+)\s+(.+)$/);
    if (!m) continue;
    if (/matras|sleeping\s*bag|kasur|bantal/i.test(m[2])) angka.push(parseInt(m[1], 10));
  }
  return angka.length ? Math.max(...angka) : null;
}

export async function getKatalogSewa(db: D1Database) {
  const res = await db
    .prepare(
      `SELECT id, nama, deskripsi, harga, stok, kategori, fasilitas, aktif, urutan
       FROM addon_items
       WHERE aktif = 1
       ORDER BY CASE WHEN kategori = 'paket' THEN 0 ELSE 1 END, urutan ASC, nama ASC`
    )
    .all<any>();
  return (res.results || []).map((item) => ({ ...item, kapasitas: kapasitasPaket(item) }));
}

/**
 * Barang sewa yang sudah sah/lunas untuk satu grup.
 * Sumbernya pendaftaran awal + order tambah sewa lunas + baris penyesuaian
 * perubahan yang sudah disetujui. Order menunggu tidak dihitung sebagai hak sewa.
 */
export async function getSewaLunasGrup(db: D1Database, grupId: string) {
  const [awalRes, orderRes] = await Promise.all([
    db
      .prepare(
        `SELECT addon_id, nama_item, qty, harga_satuan, subtotal
         FROM pendaftaran_addons WHERE grup_id = ?`
      )
      .bind(grupId)
      .all<any>(),
    db
      .prepare(
        `SELECT oi.addon_id, oi.nama_item, oi.qty, oi.harga_satuan, oi.subtotal
         FROM addon_order_items oi
         JOIN addon_orders o ON o.id = oi.order_id
         WHERE o.grup_id = ? AND o.status = 'lunas'`
      )
      .bind(grupId)
      .all<any>(),
  ]);

  const map = new Map<string, any>();
  for (const row of [...(awalRes.results || []), ...(orderRes.results || [])]) {
    const existing = map.get(row.addon_id) || {
      addon_id: row.addon_id,
      nama_item: String(row.nama_item || '').replace(/^Penyesuaian perubahan:\s*/, ''),
      qty: 0,
      subtotal: 0,
    };
    existing.qty += Number(row.qty || 0);
    existing.subtotal += Number(row.subtotal || 0);
    if (row.nama_item && !String(row.nama_item).startsWith('Penyesuaian')) existing.nama_item = row.nama_item;
    map.set(row.addon_id, existing);
  }

  return Array.from(map.values())
    .filter((item) => Number(item.qty || 0) !== 0 || Number(item.subtotal || 0) !== 0)
    .map((item) => ({
      ...item,
      harga_satuan: item.qty ? Math.round(Number(item.subtotal || 0) / Number(item.qty)) : 0,
    }))
    .sort((a, b) => String(a.nama_item).localeCompare(String(b.nama_item)));
}

export async function validasiStokSewa(
  db: D1Database,
  grupId: string,
  finalItems: Array<{ addon_id: string; qty: number }>,
  katalog: any[]
) {
  const katalogMap = new Map(katalog.map((item) => [item.id, item]));
  const [awalRes, orderRes, current] = await Promise.all([
    db.prepare(`SELECT addon_id, COALESCE(SUM(qty), 0) AS qty FROM pendaftaran_addons GROUP BY addon_id`).all<any>(),
    db
      .prepare(
        `SELECT oi.addon_id, COALESCE(SUM(oi.qty), 0) AS qty
         FROM addon_order_items oi
         JOIN addon_orders o ON o.id = oi.order_id
         WHERE o.status = 'lunas'
         GROUP BY oi.addon_id`
      )
      .all<any>(),
    getSewaLunasGrup(db, grupId),
  ]);

  const terpakai = new Map<string, number>();
  for (const row of [...(awalRes.results || []), ...(orderRes.results || [])]) {
    terpakai.set(row.addon_id, (terpakai.get(row.addon_id) || 0) + Number(row.qty || 0));
  }
  for (const item of current) {
    terpakai.set(item.addon_id, (terpakai.get(item.addon_id) || 0) - Number(item.qty || 0));
  }

  for (const finalItem of finalItems) {
    const item = katalogMap.get(finalItem.addon_id);
    if (!item) return `Barang sewa ${finalItem.addon_id} tidak ditemukan atau sudah nonaktif.`;
    const stok = item.stok === null || item.stok === undefined ? null : Number(item.stok);
    if (stok === null || !Number.isFinite(stok)) continue;
    const totalSetelah = (terpakai.get(finalItem.addon_id) || 0) + Number(finalItem.qty || 0);
    if (totalSetelah > stok) {
      const sisaUntukGrup = Math.max(stok - (terpakai.get(finalItem.addon_id) || 0), 0);
      return `Stok ${item.nama} tidak cukup. Maksimal untuk grup ini ${sisaUntukGrup}, sedangkan pengajuan ${finalItem.qty}.`;
    }
  }
  return null;
}

export function hitungDeltaSewa(current: any[], finalDesired: Map<string, number>, katalog: any[]) {
  const katalogMap = new Map(katalog.map((item) => [item.id, item]));
  const currentMap = new Map(current.map((item) => [item.addon_id, item]));
  const addonIds = new Set([...currentMap.keys(), ...finalDesired.keys()]);
  const adjustments: any[] = [];
  const finalItems: any[] = [];
  const ringkasan: string[] = [];
  let delta = 0;

  for (const addonId of addonIds) {
    const item = katalogMap.get(addonId);
    const sebelum = currentMap.get(addonId);
    const qtySebelum = Number(sebelum?.qty || 0);
    const qtySesudah = Number(finalDesired.get(addonId) ?? qtySebelum);
    const nama = item?.nama || sebelum?.nama_item || addonId;
    const perubahanQty = qtySesudah - qtySebelum;
    let subtotalPerubahan = 0;

    if (perubahanQty > 0) {
      const harga = Number(item?.harga || 0);
      subtotalPerubahan = perubahanQty * harga;
      adjustments.push({
        addon_id: addonId,
        nama_item: nama,
        qty: perubahanQty,
        harga_satuan: harga,
        subtotal: subtotalPerubahan,
      });
      ringkasan.push(`${nama}: ${qtySebelum} → ${qtySesudah} (+${perubahanQty})`);
    } else if (perubahanQty < 0) {
      const hargaRefund = qtySebelum
        ? Math.round(Number(sebelum?.subtotal || 0) / qtySebelum)
        : Number(item?.harga || 0);
      subtotalPerubahan = perubahanQty * hargaRefund;
      adjustments.push({
        addon_id: addonId,
        nama_item: nama,
        qty: perubahanQty,
        harga_satuan: hargaRefund,
        subtotal: subtotalPerubahan,
      });
      ringkasan.push(`${nama}: ${qtySebelum} → ${qtySesudah} (${perubahanQty})`);
    }

    delta += subtotalPerubahan;
    if (qtySesudah > 0) {
      const subtotalSesudah = Number(sebelum?.subtotal || 0) + subtotalPerubahan;
      finalItems.push({
        addon_id: addonId,
        nama_item: nama,
        kategori: item?.kategori || null,
        fasilitas: item?.fasilitas || null,
        kapasitas: item?.kapasitas ?? kapasitasPaket(item),
        qty: qtySesudah,
        harga_satuan: qtySesudah ? Math.round(subtotalSesudah / qtySesudah) : Number(item?.harga || 0),
        subtotal: subtotalSesudah,
      });
    }
  }

  finalItems.sort((a, b) => String(a.nama_item).localeCompare(String(b.nama_item)));
  return { delta, adjustments, finalItems, ringkasan };
}

export async function snapshotGrup(db: D1Database, grup: any) {
  const [anggotaRes, sewa] = await Promise.all([
    db
      .prepare(
        `SELECT id, nomor_peserta, nama, jenis_kelamin, peran, usia, is_gratis, makan_dicover, qr_token
         FROM anggota WHERE grup_id = ? ORDER BY created_at ASC`
      )
      .bind(grup.id)
      .all<any>(),
    getSewaLunasGrup(db, grup.id),
  ]);
  return {
    grup: {
      id: grup.id,
      nomor_grup: grup.nomor_grup,
      tipe: grup.tipe,
      status: grup.status,
      jumlah_anggota: Number(grup.jumlah_anggota || 0),
      biaya_wajib: Number(grup.biaya_wajib || 0),
      biaya_addon: Number(grup.biaya_addon || 0),
      grand_total: Number(grup.grand_total || 0),
      nominal_dibayar: grup.nominal_dibayar === null || grup.nominal_dibayar === undefined
        ? Number(grup.grand_total || 0)
        : Number(grup.nominal_dibayar || 0),
    },
    anggota: (anggotaRes.results || []).map((a: any) => ({ ...a, punya_qr: !!a.qr_token, qr_token: undefined })),
    sewa,
  };
}

/**
 * Detail sewa untuk halaman admin: qty net saat ini (getSewaLunasGrup)
 * dilengkapi asal-usulnya agar tambahan/perubahan via link dapat diberi
 * label di dalam section Paket yang Disewa (tidak dipisah daftarnya).
 * Hanya pengajuan perubahan berstatus lunas (disetujui admin) yang
 * dihitung; pengajuan menunggu tidak mengubah label/qty.
 */
export async function getSewaDetailGrup(db: D1Database, grupId: string) {
  const [sewa, awalRes, orderRes, reqRes] = await Promise.all([
    getSewaLunasGrup(db, grupId),
    db
      .prepare(`SELECT * FROM pendaftaran_addons WHERE grup_id = ?`)
      .bind(grupId)
      .all<any>(),
    db
      .prepare(
        `SELECT oi.addon_id, SUM(oi.qty) AS qty,
                MAX(COALESCE(o.confirmed_at, o.paid_at, o.created_at)) AS terakhir_at
         FROM addon_order_items oi
         JOIN addon_orders o ON o.id = oi.order_id
         WHERE o.grup_id = ? AND o.status = 'lunas'
         GROUP BY oi.addon_id`
      )
      .bind(grupId)
      .all<any>(),
    db
      .prepare(
        `SELECT id, snapshot_after, confirmed_at FROM perubahan_requests
         WHERE grup_id = ? AND status = 'lunas' ORDER BY confirmed_at ASC`
      )
      .bind(grupId)
      .all<any>(),
  ]);

  // Qty pendaftaran awal = baris pendaftaran_addons yang bukan penyesuaian
  // perubahan (baris penyesuaian bernama "Penyesuaian perubahan: ..." atau
  // ber-sumber 'perubahan_link' untuk data baru).
  const qtyAwal = new Map<string, number>();
  for (const row of awalRes.results || []) {
    const isPenyesuaian =
      row.sumber === 'perubahan_link' || String(row.nama_item || '').startsWith('Penyesuaian perubahan:');
    if (!isPenyesuaian) qtyAwal.set(row.addon_id, (qtyAwal.get(row.addon_id) || 0) + Number(row.qty || 0));
  }
  // Order tagihan tambahan sewa lunas = tambahan yang masuk lewat link
  // tambah-sewa lama (bukan pendaftaran pertama), jadi ikut diberi label
  // Tambahan via Link sama seperti penyesuaian link perubahan.
  const qtyOrder = new Map<string, number>();
  const orderTerakhirAt = new Map<string, string | null>();
  for (const row of orderRes.results || []) {
    qtyOrder.set(row.addon_id, Number(row.qty || 0));
    orderTerakhirAt.set(row.addon_id, row.terakhir_at || null);
  }

  // Penyesuaian via link dari snapshot pengajuan yang sudah disetujui.
  const link = new Map<string, { net: number; positif: number; negatif: number; terakhirAt: string | null }>();
  for (const req of reqRes.results || []) {
    const after = parseJsonSafe<any>(req.snapshot_after, null);
    for (const adj of after?.penyesuaian_sewa || []) {
      const cur = link.get(adj.addon_id) || { net: 0, positif: 0, negatif: 0, terakhirAt: null };
      const q = Number(adj.qty || 0);
      cur.net += q;
      if (q > 0) cur.positif += q;
      if (q < 0) cur.negatif += q;
      if (req.confirmed_at) cur.terakhirAt = req.confirmed_at;
      link.set(adj.addon_id, cur);
    }
  }

  return sewa.map((item: any) => {
    const awal = qtyAwal.get(item.addon_id) || 0;
    const order = qtyOrder.get(item.addon_id) || 0;
    const l = link.get(item.addon_id);
    const net = l?.net || 0;
    let asalJenis: 'awal' | 'tambahan_link' | 'diubah_link' = 'awal';
    let asalLabel: string | null = null;
    const tambahanViaLink = order + Math.max(net, 0);
    const adaPerubahanLink = order > 0 || !!(l && (l.positif > 0 || l.negatif < 0));
    if (adaPerubahanLink) {
      if (net < 0 && tambahanViaLink === 0) {
        asalJenis = 'diubah_link';
        asalLabel = 'Diubah via Link';
      } else if (awal === 0 && tambahanViaLink >= Number(item.qty || 0)) {
        asalJenis = 'tambahan_link';
        asalLabel = 'Tambahan via Link';
      } else if (tambahanViaLink > 0) {
        asalJenis = 'tambahan_link';
        asalLabel = `+${tambahanViaLink} Tambahan via Link`;
      } else {
        asalJenis = 'diubah_link';
        asalLabel = 'Diubah via Link';
      }
    }
    const asalAt = [l?.terakhirAt || null, orderTerakhirAt.get(item.addon_id) || null]
      .filter(Boolean)
      .sort()
      .pop() || null;
    return {
      ...item,
      qty_awal: awal,
      qty_tambahan_order: order,
      qty_tambahan_link: net,
      qty_tambahan_via_link: tambahanViaLink,
      qty_tambahan_link_positif: l?.positif || 0,
      qty_pengurangan_link: l?.negatif || 0,
      asal_jenis: asalJenis,
      asal_label: asalLabel,
      asal_at: asalLabel ? asalAt : null,
    };
  });
}

/**
 * Lengkapi baris anggota dengan asal-usulnya untuk label di Daftar Anggota:
 * tambahan via link (kolom sumber / perubahan_items pengajuan lunas) dan
 * diubah via link (kolom diubah_* / snapshot pengajuan lunas). Pengajuan
 * menunggu tidak memberi label.
 */
export async function enrichAnggotaProvenance(db: D1Database, grupId: string, anggotaRows: any[]) {
  const [itemsRes, reqRes] = await Promise.all([
    db
      .prepare(
        `SELECT pi.anggota_id, r.confirmed_at
         FROM perubahan_items pi
         JOIN perubahan_requests r ON r.id = pi.request_id
         WHERE r.grup_id = ? AND r.status = 'lunas' AND pi.anggota_id IS NOT NULL
         ORDER BY r.confirmed_at ASC`
      )
      .bind(grupId)
      .all<any>(),
    db
      .prepare(
        `SELECT id, snapshot_after, confirmed_at FROM perubahan_requests
         WHERE grup_id = ? AND status = 'lunas' ORDER BY confirmed_at ASC`
      )
      .bind(grupId)
      .all<any>(),
  ]);

  const tambahanAt = new Map<string, string | null>();
  for (const row of itemsRes.results || []) tambahanAt.set(row.anggota_id, row.confirmed_at || null);

  const diubahAt = new Map<string, string | null>();
  for (const req of reqRes.results || []) {
    const after = parseJsonSafe<any>(req.snapshot_after, null);
    for (const change of after?.perubahan_anggota || []) {
      if (change.anggota_id) diubahAt.set(change.anggota_id, req.confirmed_at || null);
    }
    for (const change of after?.perubahan_nama || []) {
      if (change.anggota_id) diubahAt.set(change.anggota_id, req.confirmed_at || null);
    }
  }

  return (anggotaRows || []).map((a: any) => {
    const isTambahan = a.sumber === 'tambahan_link' || tambahanAt.has(a.id);
    const asalAt = a.sumber_at || tambahanAt.get(a.id) || null;
    const isDiubah = !!a.diubah_via_link_at || diubahAt.has(a.id);
    const diubahPada = a.diubah_via_link_at || diubahAt.get(a.id) || null;
    return {
      ...a,
      asal_jenis: isTambahan ? 'tambahan_link' : 'awal',
      asal_label: isTambahan ? 'Tambahan via Link' : null,
      asal_at: isTambahan ? asalAt : null,
      diubah_via_link: isDiubah,
      diubah_label: isDiubah ? 'Diubah via Link' : null,
      diubah_at: isDiubah ? diubahPada : null,
    };
  });
}
