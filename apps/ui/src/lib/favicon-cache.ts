// Cache favicon per domain (sesi tab). Gambar sendiri di-cache browser via HTTP; modul ini mengingat
// domain mana yang GAGAL agar fallback langsung dipakai tanpa meminta ulang, dan memberi tahu
// pelanggan (komposer contentEditable) saat status sebuah domain berubah.
import { apiFetch } from "@/lib/api";

export type FaviconStatus = "loading" | "ok" | "error";

const statuses = new Map<string, FaviconStatus>();
const listeners = new Set<() => void>();

const FAVICON_SIZE = 32;

/** Works tidak meminta favicon ke layanan luar (membocorkan domain yang dibaca); selalu tampil inisial domain. */
export function faviconsAvailable(): boolean {
  return false;
}

/** Huruf pertama domain (tanpa "www.") untuk lencana pengganti favicon. */
export function domainInitial(domain: string): string {
  return (domain.replace(/^www\./i, "")[0] ?? "?").toUpperCase();
}

/** Jalur favicon di backend lokal (11.2w): backend yang meminta ke situs sumber, bukan layanan pihak ketiga. */
export function faviconUrl(domain: string): string {
  return `${LOCAL_FAVICON}${encodeURIComponent(domain)}`;
}

const LOCAL_FAVICON = "/api/favicon?domain=";
const localBlobs = new Map<string, Promise<string | null>>();

/**
 * Favicon dari backend lokal sebagai blob URL (img-src hanya mengizinkan 'self'/blob:, dan `<img>` tidak membawa token sesi).
 * Hanya jalur `/api/favicon?domain=`; nilai lain (mis. URL luar dari data lama) -> null. Gagal -> null (lencana huruf). Di-cache per jalur.
 */
export function loadLocalFavicon(path: string): Promise<string | null> {
  if (!path.startsWith(LOCAL_FAVICON)) return Promise.resolve(null);
  let found = localBlobs.get(path);
  if (!found) {
    found = apiFetch(path)
      .then((response) => response.blob())
      .then((blob) => URL.createObjectURL(blob))
      .catch(() => null);
    localBlobs.set(path, found);
  }
  return found;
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
