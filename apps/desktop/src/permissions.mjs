/**
 * Izin Chromium yang boleh diberikan ke halaman tepercaya (`app://works` dan, saat dev, server UI). Origin lain selalu ditolak.
 * `local-fonts`: hanya nama font terpasang (queryLocalFonts) untuk pemilih Code font; tanpa jalur berkas dan tanpa akses tulis.
 */
export const ALLOWED_PERMISSIONS = new Set(["media", "notifications", "clipboard-sanitized-write", "fullscreen", "local-fonts"]);

export const permissionAllowed = (permission, url, isTrustedUrl) => ALLOWED_PERMISSIONS.has(permission) && isTrustedUrl(url);
