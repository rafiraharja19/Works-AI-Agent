/**
 * Pembaruan aplikasi (Fase 12, D10). Sumber pembaruan adalah folder HTTPS berisi `latest.yml` dan installer (format electron-updater, penyedia
 * "generic"). Sumber bawaan = domain pemilik (`DEFAULT_FEED_URL`); dapat diganti lewat `WORKS_UPDATE_FEED` (lingkungan) atau `updateFeedUrl` di
 * `desktop-settings.json`, dan dimatikan dengan nilai `off`. Renderer TIDAK boleh mengubahnya (lihat applySettingsPatch): sumber pembaruan yang bisa diganti dari halaman
 * sama dengan jalan masuk menjalankan kode sembarang. Tanpa tanda tangan kode, keaslian hanya bersandar pada HTTPS ke sumber itu.
 * Tidak pernah mengunduh atau memasang diam-diam: selalu bertanya dulu.
 */

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

/** Sumber bawaan (milik pemilik, Cloudflare R2 lewat domain sendiri). `off` di WORKS_UPDATE_FEED atau updateFeedUrl mematikan pembaruan. */
export const DEFAULT_FEED_URL = "https://updates.test48957390457093.sbs/";
const isOff = (value) => typeof value === "string" && value.trim().toLowerCase() === "off";

/** @returns {string | null} URL sumber yang sah (berakhir "/"), atau null bila kosong/tidak aman. */
export function validateFeedUrl(raw) {
  if (typeof raw !== "string" || !raw.trim()) return null;
  let url;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.username || url.password || url.search || url.hash) return null; // tanpa kredensial/parameter di URL
  const secure = url.protocol === "https:";
  const local = url.protocol === "http:" && LOOPBACK.has(url.hostname);
  if (!secure && !local) return null; // http hanya untuk uji lokal
  return url.href.endsWith("/") ? url.href : `${url.href}/`;
}

/** Urutan: lingkungan, berkas pengaturan, lalu sumber bawaan. Nilai "off" (di mana pun lebih dulu) mematikan; nilai tidak aman dilewati. */
export function resolveFeedUrl({ env = {}, settings = {} } = {}) {
  if (isOff(env.WORKS_UPDATE_FEED)) return null;
  const fromEnv = validateFeedUrl(env.WORKS_UPDATE_FEED);
  if (fromEnv) return fromEnv;
  if (isOff(settings.updateFeedUrl)) return null;
  return validateFeedUrl(settings.updateFeedUrl) ?? DEFAULT_FEED_URL;
}

export const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

/** Perbandingan versi numerik "a.b.c" (awalan/akhiran prarilis diabaikan). */
export function isNewer(candidate, current) {
  const parts = (value) => String(value).split("-")[0].split(".").map((piece) => Number.parseInt(piece, 10) || 0);
  const a = parts(candidate);
  const b = parts(current);
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  return false;
}

/**
 * @param {{
 *   updater: { autoDownload: boolean, autoInstallOnAppQuit: boolean, allowDowngrade: boolean, setFeedURL: (o: object) => void,
 *              checkForUpdates: () => Promise<{ updateInfo?: { version: string } } | null>, downloadUpdate: () => Promise<unknown> },
 *   feedUrl: string | null,
 *   currentVersion: string,
 *   ask: (o: { message: string, detail: string, buttons: string[] }) => Promise<number>,
 *   inform: (o: { message: string, detail: string }) => Promise<void>,
 *   requestQuit: (options?: { install?: boolean }) => Promise<unknown>,
 *   onStatus?: (status: { phase: "idle" | "checking" | "downloading" | "ready" | "installing", percent?: number, transferred?: number, total?: number, version?: string }) => void,
 *   log?: (line: string) => void,
 * }} options
 */
export function createUpdateController({ updater, feedUrl, currentVersion, ask, inform, requestQuit, onStatus = () => {}, log = () => {} }) {
  let busy = false;
  let status = { phase: "idle" };
  let pendingVersion;
  const setStatus = (next) => {
    status = next;
    onStatus(next);
  };
  if (feedUrl) {
    updater.autoDownload = false; // selalu bertanya dulu
    updater.autoInstallOnAppQuit = false;
    updater.allowDowngrade = false;
    updater.setFeedURL({ provider: "generic", url: feedUrl });
    updater.on?.("download-progress", (progress) =>
      setStatus({ phase: "downloading", percent: Math.round(progress?.percent ?? 0), transferred: progress?.transferred, total: progress?.total, version: pendingVersion }),
    );
  }

  /** @param {{ manual?: boolean }} [options] */
  async function check({ manual = false } = {}) {
    if (!feedUrl) {
      if (manual) await inform({ message: "Updates are not set up", detail: "This copy of Works has no update source. Install new versions from the installer you were given." });
      return "unconfigured";
    }
    // Sudah diunduh (menunggu dipasang): pemeriksaan berkala tidak boleh menanyakan unduhan lagi atau menimpa status "ready".
    if (busy || status.phase === "ready" || status.phase === "installing") return "busy";
    busy = true;
    setStatus({ phase: "checking" });
    try {
      const result = await updater.checkForUpdates();
      const version = result?.updateInfo?.version;
      const current = !version || !isNewer(version, currentVersion);
      setStatus(current ? { phase: "idle", upToDate: true } : { phase: "idle" }); // dialog di bawah menunggu jawaban: jangan tampil "Checking…"
      if (current) {
        if (manual) await inform({ message: "Works is up to date", detail: `You have version ${currentVersion}.` });
        return "current";
      }
      const choice = await ask({ message: `Works ${version} is available`, detail: `You have ${currentVersion}. Download the update now? Your data stays where it is.`, buttons: ["Download", "Later"] });
      if (choice !== 0) return "declined";
      // Harus true SEBELUM unduhan selesai: electron-updater memasang penangan "pasang saat keluar" tepat saat unduhan selesai dan
      // hanya bila bendera ini sudah true (menyetel setelahnya = installer tidak pernah jalan; ini bug 1.1.0/1.1.1).
      updater.autoInstallOnAppQuit = true;
      pendingVersion = version;
      setStatus({ phase: "downloading", percent: 0, version });
      try {
        await updater.downloadUpdate();
      } catch (error) {
        updater.autoInstallOnAppQuit = false;
        setStatus({ phase: "idle" });
        throw error;
      }
      setStatus({ phase: "ready", version });
      const restart = await ask({ message: `Works ${version} is ready`, detail: "Restart now to install it? Running tasks are checked before Works closes.", buttons: ["Restart and install", "Install when I quit"] });
      if (restart === 0) await installReady();
      return "downloaded";
    } catch (error) {
      if (status.phase === "checking") setStatus({ phase: "idle" });
      log(`update check failed: ${error?.message ?? error}`);
      if (manual) await inform({ message: "Could not check for updates", detail: String(error?.message ?? error).slice(0, 300) });
      return "error";
    } finally {
      busy = false;
    }
  }

  /** Dipanggil setelah backend berhenti pada "Restart and install": pasang senyap lalu jalankan lagi Works (tanpa menunggu hook keluar). */
  function installNow() {
    updater.quitAndInstall(true, true);
  }

  /** "Restart and install" (dialog atau tombol di Settings): hanya bila unduhan selesai; batal di pemeriksaan tugas = kembali "ready". */
  async function installReady() {
    if (status.phase !== "ready") return false;
    const ready = status;
    setStatus({ phase: "installing", version: ready.version });
    if ((await requestQuit({ install: true })) === false) {
      setStatus(ready);
      return false;
    }
    return true;
  }

  return { check, installNow, installReady, getStatus: () => status, enabled: Boolean(feedUrl) };
}
