import type { GoogleSettingsStatus } from "@/components/settings/google-section";
import { apiJson, isRemoteBrowser } from "@/lib/api";

/**
 * Salinan status Google (`GET /api/google`) untuk keputusan sinkron `available()` sumber/tujuan Drive.
 * Hanya berisi petunjuk non-rahasia (terkonfigurasi/terhubung/folder); token tidak pernah sampai ke renderer.
 */
let status: GoogleSettingsStatus | null = null;
let version = 0;
let fetchedAt = 0;
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();

export function setGoogleStatus(next: GoogleSettingsStatus | null): void {
  status = next;
  fetchedAt = Date.now();
  version += 1;
  listeners.forEach((listener) => listener());
}

export const getGoogleStatus = (): GoogleSettingsStatus | null => status;
export const getGoogleStatusVersion = (): number => version;

export function subscribeGoogleStatus(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function fetchGoogleStatus(): Promise<GoogleSettingsStatus> {
  const next = await apiJson<GoogleSettingsStatus>("/api/google");
  setGoogleStatus(next);
  return next;
}

/** Muat status bila belum ada atau lebih tua dari `maxAgeMs`. Gagal (mis. browser remote) = Drive tidak tersedia, tanpa galat. */
export function ensureGoogleStatus(maxAgeMs = 30_000): void {
  if (inflight || isRemoteBrowser() || (fetchedAt && Date.now() - fetchedAt < maxAgeMs)) return;
  inflight = fetchGoogleStatus()
    .then(() => undefined)
    .catch(() => setGoogleStatus(null))
    .finally(() => {
      inflight = null;
    });
}

/** Kunci Picker, App ID, dan klien OAuth tersimpan: Drive muncul sebagai pilihan (belum masuk = label Connect). */
export const isDriveConfigured = (): boolean => Boolean(status?.drive.configured);
export const isDriveConnected = (): boolean => Boolean(status?.drive.connected);

/** Hanya untuk tes. */
export function resetGoogleStatusForTests(): void {
  status = null;
  version = 0;
  fetchedAt = 0;
  inflight = null;
  listeners.clear();
}
