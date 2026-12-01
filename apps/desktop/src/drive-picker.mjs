// Rute URL Picker Google Drive (25d.5, ADR §10 D-1 b1). Bagian murni terpisah supaya bisa diuji tanpa Electron.
// Modal tertanam 25d.5b digantikan kembali oleh browser sistem (2026-12-01, keputusan pemilik Opsi A):
// iframe docs.google.com/picker mensyaratkan cookie sesi Google aktif dan Google memblokir sign-in di browser tertanam Electron.

/** Halaman Picker yang dilayani backend di loopback (25d.5): satu-satunya URL http yang diizinkan keluar ke browser sistem. */
export const isDrivePickerUrl = (url) => /^http:\/\/127\.0\.0\.1:\d{2,5}\/picker\?n=[\w-]+$/.test(url);

/**
 * URL yang diteruskan `setWindowOpenHandler` ke browser sistem (`shell.openExternal`):
 * halaman Picker loopback (ADR §10 D-1 b1) dan tautan `https://` luar.
 */
export const shouldOpenExternally = (url) => isDrivePickerUrl(url) || /^https:\/\//i.test(url);
