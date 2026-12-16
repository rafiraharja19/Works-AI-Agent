/**
 * Masukan bilah alamat tab browser (34.6). Tanpa mesin pencari: teks yang bukan alamat web ditolak dengan galat jelas.
 * Proses utama tetap memvalidasi ulang (skema http/https saja); ini hanya untuk pesan yang ramah.
 */
export const ADDRESS_ERRORS = {
  scheme: "Only http and https addresses can be opened.",
  notUrl: "That doesn't look like a web address. Try example.com.",
  tooLong: "That address is too long.",
} as const;

const HOST_LIKE = /^(localhost|\d{1,3}(?:\.\d{1,3}){3}|\[[0-9a-f:]+\]|(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63})(?::\d{1,5})?(?:[/?#].*)?$/i;
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;

export type AddressResult = { ok: true; url: string } | { ok: false; error: string };

export function normalizeAddress(raw: string): AddressResult {
  const text = raw.trim();
  if (!text) return { ok: false, error: ADDRESS_ERRORS.notUrl };
  if (text.length > 2048) return { ok: false, error: ADDRESS_ERRORS.tooLong };
  if (/\s/.test(text)) return { ok: false, error: ADDRESS_ERRORS.notUrl };
  const candidate = HOST_LIKE.test(text) ? `https://${text}` : text;
  if (!HOST_LIKE.test(text) && SCHEME.test(text) && !/^https?:\/\//i.test(text)) return { ok: false, error: ADDRESS_ERRORS.scheme };
  if (!/^https?:\/\//i.test(candidate)) return { ok: false, error: ADDRESS_ERRORS.notUrl };
  try {
    const url = new URL(candidate);
    if (url.username || url.password || !url.hostname) return { ok: false, error: ADDRESS_ERRORS.notUrl };
    return { ok: true, url: url.href };
  } catch {
    return { ok: false, error: ADDRESS_ERRORS.notUrl };
  }
}

/** Pesan galat utama dari kode proses utama. */
export function describeBrowserError(code: string | null | undefined): string | null {
  switch (code) {
    case "blocked-scheme":
      return "That link uses an address type Works does not open (only http and https).";
    case "blocked":
      return "Works blocked this request. Addresses used by Works itself are not reachable from a browser tab.";
    case "load-failed":
      return "This page could not be loaded. Check the address and your connection.";
    case "crashed":
      return "This page stopped working. Reload to try again.";
    default:
      return null;
  }
}

export const TAB_LIMIT_MESSAGE = "Browser tab limit reached (8 tabs). Close a browser tab and try again.";

export function describeOpenFailure(cause: unknown): string {
  const message = cause instanceof Error ? cause.message : String(cause);
  if (/tab-limit/.test(message)) return TAB_LIMIT_MESSAGE;
  if (/skema|URL/i.test(message)) return ADDRESS_ERRORS.scheme;
  return "Could not open the page.";
}
