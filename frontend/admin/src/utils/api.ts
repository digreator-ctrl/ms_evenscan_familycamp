const envUrl = import.meta.env.VITE_API_URL as string | undefined;

/**
 * Alamat API admin.
 * - Produksi: memakai VITE_API_URL dari .env.production (host publik).
 * - Lokal/preview: mengikuti host yang dipakai membuka halaman
 *   (localhost, IP WiFi, atau IP Tailscale) pada port backend 8787,
 *   supaya preview bisa dibuka dari laptop, HP, maupun tablet.
 */
export const API_URL =
  envUrl && !/localhost|127\.0\.0\.1|192\.168\.|100\./.test(envUrl)
    ? envUrl
    : `http://${window.location.hostname}:8787`;
