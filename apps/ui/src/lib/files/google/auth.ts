import { FileSourceError } from "../types";
import { DRIVE_SCOPE, googleConfig, isDriveConfigured } from "./config";
import { loadGis, type GoogleTokenResponse } from "./loader";

/** Token hanya di memori modul (tidak pernah ke localStorage/sessionStorage/server). */
let current: { token: string; expiresAt: number } | null = null;
let client: { requestAccessToken(options?: { prompt?: string }): void } | null = null;
let pending: {
  promise: Promise<string>;
  resolve(token: string): void;
  reject(error: FileSourceError): void;
} | null = null;

/** Sisakan margin agar token tidak kedaluwarsa di tengah unduhan. */
const EXPIRY_MARGIN_MS = 60_000;

/** Dibaca lewat fungsi: TS mempersempit variabel modul secara keliru setelah `await`. */
const inFlight = () => pending;

export function hasValidToken(now: number = Date.now()): boolean {
  return Boolean(current && current.expiresAt - EXPIRY_MARGIN_MS > now);
}

export function clearToken(): void {
  current = null;
}

function mapGisError(type: string): FileSourceError {
  if (type === "popup_closed") return new FileSourceError("cancelled");
  if (type === "popup_failed_to_open") return new FileSourceError("auth", "popup diblokir");
  return new FileSourceError("auth", type);
}

function ensureClient() {
  if (client) return client;
  const { clientId } = googleConfig();
  const oauth2 = window.google?.accounts.oauth2;
  if (!oauth2) throw new FileSourceError("unavailable");
  client = oauth2.initTokenClient({
    client_id: clientId,
    scope: DRIVE_SCOPE,
    callback: (response: GoogleTokenResponse) => {
      const request = pending;
      pending = null;
      if (!request) return;
      if (response.error || !response.access_token) {
        request.reject(
          new FileSourceError(response.error === "access_denied" ? "denied" : "auth", response.error),
        );
        return;
      }
      current = {
        token: response.access_token,
        expiresAt: Date.now() + Number(response.expires_in ?? 3600) * 1000,
      };
      request.resolve(response.access_token);
    },
    error_callback: (error) => {
      const request = pending;
      pending = null;
      request?.reject(mapGisError(error.type));
    },
  });
  return client;
}

/**
 * Token akses Drive (`drive.file`). Dipakai ulang selama masih berlaku; kedaluwarsa => minta lagi.
 *
 * - `interactive: true` boleh membuka popup consent dan HARUS dipanggil dari rantai klik pengguna
 *   (popup blocker). Panggil `preloadGoogle()` lebih awal agar skrip GIS sudah termuat saat klik.
 * - `interactive: false` hanya mencoba diam-diam (`prompt: "none"`); gagal => `FileSourceError("auth")`.
 */
export async function getAccessToken({ interactive }: { interactive: boolean }): Promise<string> {
  if (hasValidToken() && current) return current.token;
  if (!isDriveConfigured()) throw new FileSourceError("unavailable");
  if (inFlight()) return inFlight()!.promise;

  await loadGis();
  if (hasValidToken() && current) return current.token; // diselesaikan permintaan lain saat memuat
  if (inFlight()) return inFlight()!.promise;

  const tokenClient = ensureClient();
  let resolve!: (token: string) => void;
  let reject!: (error: FileSourceError) => void;
  const promise = new Promise<string>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  pending = { promise, resolve, reject };
  try {
    tokenClient.requestAccessToken({ prompt: interactive ? "" : "none" });
  } catch (error) {
    pending = null; // jangan biarkan permintaan menggantung bila popup gagal dibuka
    throw new FileSourceError("auth", String(error));
  }
  return promise;
}

/** Putuskan koneksi: cabut token di Google dan hapus dari memori. */
export function revokeToken(): void {
  const token = current?.token;
  current = null;
  if (token) window.google?.accounts.oauth2.revoke(token, () => undefined);
}
