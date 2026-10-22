const KEY = "works.setup.skipped";

/** Pengguna memilih "Skip for now" di wizard: jangan paksa wizard lagi saat membuka aplikasi (banner di chat tetap mengingatkan). */
export function isSetupSkipped(): boolean {
  try {
    return window.localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function setSetupSkipped(value: boolean): void {
  try {
    if (value) window.localStorage.setItem(KEY, "1");
    else window.localStorage.removeItem(KEY);
  } catch {
    // penyimpanan tidak tersedia: abaikan
  }
}
