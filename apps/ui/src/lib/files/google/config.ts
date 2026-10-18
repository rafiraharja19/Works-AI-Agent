/** Scope minimal: hanya file yang dipilih pengguna lewat Picker atau dibuat oleh TasKU. */
export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";

export interface GoogleConfig {
  clientId: string;
  /** Kunci API khusus Drive REST (dipasang sebagai `key=` pada panggilan Drive). */
  driveApiKey: string;
  /** Kunci API khusus Google Picker (`setDeveloperKey`). Dipisah agar pembatasan API-nya sendiri-sendiri. */
  pickerApiKey: string;
  /** Nomor proyek Google Cloud untuk `setAppId` Picker. */
  appId: string;
}

/** Nilai VITE_* bersifat publik (masuk bundle); keamanannya dibatasi origin/referrer di Google Cloud. */
export function googleConfig(): GoogleConfig {
  const read = (name: string) => String(import.meta.env[name] ?? "");
  return {
    clientId: read("VITE_GOOGLE_CLIENT_ID"),
    driveApiKey: read("VITE_GOOGLE_API_KEY_GOOGLEDRIVE"),
    pickerApiKey: read("VITE_GOOGLE_API_KEY_PICKER"),
    appId: read("VITE_GOOGLE_APP_ID"),
  };
}

/** Drive (login token + REST + "Simpan ke Drive"). Tanpa ini UI Drive disembunyikan, tanpa galat. */
export function isDriveConfigured(): boolean {
  const { clientId, driveApiKey } = googleConfig();
  return Boolean(clientId && driveApiKey);
}

/** Memilih file lewat Google Picker: butuh Drive (untuk mengunduh) plus kunci & App ID Picker. */
export function isPickerConfigured(): boolean {
  const { pickerApiKey, appId } = googleConfig();
  return isDriveConfigured() && Boolean(pickerApiKey && appId);
}
