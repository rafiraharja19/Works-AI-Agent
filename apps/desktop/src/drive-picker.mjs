// Jendela modal Picker Google Drive (25d.5b, ADR §10 D-1). Bagian murni (URL dan kebijakan navigasi) terpisah supaya bisa diuji tanpa Electron.

/** Halaman Picker yang dilayani backend di loopback (25d.5): satu-satunya URL http yang dibuka di jendela Picker. */
export const isDrivePickerUrl = (url) => /^http:\/\/127\.0\.0\.1:\d{2,5}\/picker\?n=[\w-]+$/.test(url);

// Domain Google yang dibutuhkan Picker (iframe dan skrip). accounts.google.com sengaja dikecualikan: login Google tetap di browser sistem.
const GOOGLE_HOST = /^(?:[a-z0-9-]+\.)*(?:google\.com|gstatic\.com|googleapis\.com)$/;
const BLOCKED_HOSTS = new Set(["accounts.google.com"]);

/** Navigasi (jendela atau iframe) yang boleh di jendela Picker. `origin` = "http://127.0.0.1:<port>" milik Picker. */
export function isPickerNavigationAllowed(url, origin) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.origin === origin) return parsed.protocol === "http:" && ["/picker", "/picker.js", "/result", "/session"].includes(parsed.pathname);
  return parsed.protocol === "https:" && !parsed.username && !parsed.password && GOOGLE_HOST.test(parsed.hostname) && !BLOCKED_HOSTS.has(parsed.hostname);
}

/** Alamat beserta nonce sesi dari URL Picker yang lolos `isDrivePickerUrl`. */
export function pickerSessionOf(url) {
  const parsed = new URL(url);
  return { origin: parsed.origin, nonce: parsed.searchParams.get("n") ?? "" };
}

/**
 * Buka Picker sebagai jendela modal anak. Jendela ditutup saat halaman Picker selesai mengirim hasil (`/result`) atau saat pengguna menutupnya;
 * penutupan oleh pengguna membatalkan sesi di backend agar poll berhenti. Satu jendela sekaligus.
 */
export function createDrivePickerWindows({ BrowserWindow, session, shell, fetchImpl = fetch, iconPath, backgroundColor }) {
  let current = null;

  function open(parent, url) {
    if (!isDrivePickerUrl(url)) return null;
    if (current && !current.isDestroyed()) {
      current.focus();
      return current;
    }
    const { origin, nonce } = pickerSessionOf(url);
    // Sesi sendiri di memori: tanpa cookie atau izin dari sesi utama, dan izin apa pun ditolak.
    const picker = session.fromPartition("works-drive-picker");
    picker.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    picker.setPermissionCheckHandler(() => false);
    const window = new BrowserWindow({
      parent,
      modal: true,
      width: 920,
      height: 640,
      minWidth: 560,
      minHeight: 420,
      show: false,
      title: "Google Drive",
      icon: iconPath,
      backgroundColor: backgroundColor(),
      autoHideMenuBar: true,
      minimizable: false,
      maximizable: false,
      webPreferences: { partition: "works-drive-picker", nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true },
    });
    window.removeMenu();
    current = window;
    let finished = false;
    const wc = window.webContents;
    wc.setWindowOpenHandler(({ url: target }) => {
      if (/^https:\/\//i.test(target)) void shell.openExternal(target); // tautan luar dibuka di browser sistem
      return { action: "deny" };
    });
    const guard = (event, target) => {
      if (!isPickerNavigationAllowed(target, origin)) event.preventDefault();
    };
    wc.on("will-navigate", guard);
    wc.on("will-frame-navigate", guard);
    wc.on("will-redirect", guard);
    // Halaman Picker melapor hasil lewat POST /result; sesudah itu jendela tidak berguna lagi.
    const filter = { urls: [`${origin}/result`] };
    picker.webRequest.onCompleted(filter, () => {
      finished = true;
      setTimeout(() => !window.isDestroyed() && window.close(), 400);
    });
    window.once("ready-to-show", () => window.show());
    window.on("closed", () => {
      picker.webRequest.onCompleted(null);
      if (current === window) current = null;
      if (!finished) void cancelSession(origin, nonce);
    });
    void window.loadURL(url);
    return window;
  }

  /** Pengguna menutup jendela sebelum memilih: batalkan sesi (alamat dan nonce sama dengan halaman Picker) agar poll berhenti. */
  async function cancelSession(origin, nonce) {
    try {
      await fetchImpl(`${origin}/result`, { method: "POST", headers: { "Content-Type": "application/json", Origin: origin, "X-Picker-Nonce": nonce }, body: JSON.stringify({ action: "cancel" }) });
    } catch {
      /* sesi sudah berakhir atau pendengar sudah mati: tidak ada yang perlu dibatalkan */
    }
  }

  return { open, cancelSession, close: () => current && !current.isDestroyed() && current.close() };
}
