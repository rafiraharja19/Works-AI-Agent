// Cache favicon per domain (sesi tab). Gambar sendiri di-cache browser via HTTP; modul ini mengingat
// domain mana yang GAGAL agar fallback langsung dipakai tanpa meminta ulang, dan memberi tahu
// pelanggan (komposer contentEditable) saat status sebuah domain berubah.

export type FaviconStatus = "loading" | "ok" | "error";

const statuses = new Map<string, FaviconStatus>();
const listeners = new Set<() => void>();

const FAVICON_SIZE = 32;

/** Aplikasi desktop tidak meminta favicon ke luar (CSP memblokir gambar web dan permintaan itu membocorkan domain); tampil inisial domain. */
export function faviconsAvailable(): boolean {
  return typeof window === "undefined" || !window.works?.desktop;
}

/** Huruf pertama domain (tanpa "www.") untuk lencana pengganti favicon. */
export function domainInitial(domain: string): string {
  return (domain.replace(/^www\./i, "")[0] ?? "?").toUpperCase();
}

/** Sumber favicon (layanan Google s2, keputusan user 2026-10-05). */
export function faviconUrl(domain: string): string {
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=${FAVICON_SIZE}`;
}

/**
 * Google s2 tidak pernah memicu `onerror`: domain tanpa favicon tetap dijawab dengan globe default
 * berukuran 16px (diuji 2026-10-05), sedangkan favicon asli dikirim sesuai `sz`. Gambar yang lebih
 * kecil dari ukuran yang diminta dianggap "tidak ada favicon" sehingga ikon link fallback dipakai.
 */
export function recordFaviconLoad(domain: string, image: HTMLImageElement) {
  if (image.naturalWidth < FAVICON_SIZE) markFaviconFailed(domain);
  else markFaviconLoaded(domain);
}

export function faviconStatus(domain: string): FaviconStatus | undefined {
  return statuses.get(domain);
}

function setStatus(domain: string, status: FaviconStatus) {
  if (statuses.get(domain) === status) return;
  statuses.set(domain, status);
  listeners.forEach((listener) => listener());
}

export function markFaviconLoaded(domain: string) {
  setStatus(domain, "ok");
}

export function markFaviconFailed(domain: string) {
  setStatus(domain, "error");
}

/** Muat favicon di latar (sekali per domain) supaya status diketahui sebelum dirender. */
export function ensureFavicon(domain: string) {
  if (statuses.has(domain) || typeof Image === "undefined") return;
  if (!faviconsAvailable()) return markFaviconFailed(domain);
  statuses.set(domain, "loading");
  const image = new Image();
  image.onload = () => recordFaviconLoad(domain, image);
  image.onerror = () => markFaviconFailed(domain);
  image.src = faviconUrl(domain);
}

export function subscribeFavicons(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
