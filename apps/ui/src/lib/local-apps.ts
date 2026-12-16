export const LOCAL_APPS_STORAGE_KEY = "works.localApps";

/** Setelan "Show local apps on the new tab page": bawaan aktif; hanya "off" yang mematikan. Preferensi UI non-rahasia (pola "Open links in"). */
export function getLocalAppsEnabled(): boolean {
  try {
    return window.localStorage.getItem(LOCAL_APPS_STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

/** Simpan dan beri tahu proses main (mati = tap PTY dikosongkan dan tidak ada pemindaian). */
export function setLocalAppsEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(LOCAL_APPS_STORAGE_KEY, enabled ? "on" : "off");
  } catch {
    // penyimpanan diblokir: berlaku untuk sesi ini saja
  }
  void window.works?.desktop?.localApps?.setEnabled(enabled).catch(() => undefined);
}

/** Selang pemindaian saat halaman terlihat; naik dua kali lipat saat gagal (maks 60 dtk), kembali normal saat sukses. */
export const LOCAL_APPS_INTERVAL_MS = 5000;
export const LOCAL_APPS_MAX_INTERVAL_MS = 60_000;
export const nextLocalAppsInterval = (current: number, failed: boolean) => (failed ? Math.min(current * 2, LOCAL_APPS_MAX_INTERVAL_MS) : LOCAL_APPS_INTERVAL_MS);

/** Saat aplikasi mulai: setelan tersimpan diteruskan ke main (main bertahan setelah reload renderer; bawaan main = aktif). */
export function syncLocalAppsSetting(): void {
  void window.works?.desktop?.localApps?.setEnabled(getLocalAppsEnabled()).catch(() => undefined);
}
