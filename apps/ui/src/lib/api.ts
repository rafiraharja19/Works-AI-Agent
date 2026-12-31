/**
 * Klien API tunggal ke backend lokal Works. Satu-satunya tempat yang tahu alamat dan token sesi.
 *
 * Sumber konfigurasi (urutan): `window.works` (diberikan Electron lewat preload) -> localStorage (mode browser/dev, diisi
 * lewat halaman Status) -> `VITE_WORKS_API_BASE` -> http://127.0.0.1:8000. Token TIDAK pernah ikut build.
 */

export type ConnectionConfig = { apiBase: string; token: string | null };

export type NotifyEvent = "completed" | "failed" | "needs_approval" | "missed" | "response_done" | "needs_answer" | "background_done" | "reminder" | "inbox" | "update";

export type QuietHours = { enabled: boolean; from: string; to: string };

/** Pengaturan aplikasi desktop (lihat apps/desktop/src/settings.mjs). */
export type DesktopSettings = {
  autostart: boolean;
  startInTray: boolean;
  keepRunningOnClose: boolean;
  notifications: boolean;
  notifyEvents: Record<NotifyEvent, boolean>;
  allowRemoteImages: boolean;
  notifyOnlyUnfocused: boolean;
  notifySound: boolean;
  /** Jam tenang (jam lokal "HH:MM"): notifikasi OS dibisukan, item tetap masuk Inbox. */
  quietHours: QuietHours;
  /** Cegah komputer tidur selama Works terbuka (menu ⋯ percakapan). */
  keepAwake: boolean;
};

export type DesktopSettingsPatch = Partial<Omit<DesktopSettings, "notifyEvents" | "quietHours">> & { notifyEvents?: Partial<Record<NotifyEvent, boolean>>; quietHours?: Partial<QuietHours> };

/** `startup` dibaca dari Windows, bukan dari saklar: "blocked" = dimatikan pengguna di Task Manager. */
export type DesktopSettingsView = {
  settings: DesktopSettings;
  startup: "on" | "off" | "blocked" | "unavailable";
  packaged: boolean;
  version: string;
  platform: string;
};

/** Status pembaruan dari proses utama (`updates.mjs`); `transferred`/`total` dalam byte. */
export type UpdateStatus = { upToDate?: boolean; phase: "idle" | "checking" | "downloading" | "ready" | "installing"; version?: string; percent?: number; transferred?: number; total?: number };

/** Jembatan Electron (apps/desktop/src/preload.cjs); tidak ada di browser biasa. */
/** Status agen di terminal (34.5b). */
export type AgentStatus = "idle" | "working" | "waiting" | "done" | "error" | "unknown";
export type AgentStatusSource = "hook" | "osc" | "title";

export type AgentControlState = "running" | "paused" | "idle";
export type BrowserBounds = { x: number; y: number; width: number; height: number };
export type BrowserError = "blocked-scheme" | "blocked" | "load-failed" | "crashed";
export type BrowserState = { url: string; title: string; loading: boolean; canGoBack: boolean; canGoForward: boolean; error: BrowserError | null; visible?: boolean; bounds?: BrowserBounds; zoom?: number; viewport?: BrowserViewport; appearance?: BrowserAppearance; agent?: boolean };
export type BrowserViewport = "responsive" | "desktop" | "tablet" | "mobile";
export type BrowserTabRequest = { tabId: string };
/** Konten web TIDAK TEPERCAYA (34.9): selalu `untrusted: true`; URL diambil proses main dari view. */
export type BrowserCapture = { kind: "draw"; untrusted: true; source: "web"; url: string; dataUrl: string; width: number; height: number };
export type BrowserGrabResult = { cancelled: true } | { cancelled: false; kind: "grab"; untrusted: true; source: "web"; url: string; selector: string; width: number; height: number; html: string; truncated: boolean; screenshot: string | null };
export type BrowserAppearance = "system" | "light" | "dark";
/** Entri aplikasi lokal dari proses main (34.7b). */
export interface LocalApp {
  id: string;
  name: string;
  port: number;
  url: string;
  title: string;
  favicon: string | null;
}
/** Bahasa Run code block (34.11); interpreter dipetakan di proses utama. */
export type RunLanguage = "python" | "javascript" | "powershell" | "bash" | "cmd";
export interface RunPrepared {
  token: string;
  language: RunLanguage;
  interpreter: string;
  fileName: string;
  sha256: string;
  /** Always allow (E-8) sudah dicatat proses utama untuk percakapan + bahasa ini. */
  preapproved: boolean;
}

/** Alasan proses utama menolak (34.18a). `denied` = di luar folder yang diizinkan (bisa dipilih lewat `pick`); `forbidden` = tidak pernah bisa. */
export type FileRefusal = "invalid_path" | "denied" | "forbidden" | "not_found" | "not_file" | "too_large" | "changed" | "unreadable" | "unavailable" | "limit" | "canceled" | "expands_too_much";
export type FileMedia = "png" | "jpeg" | "gif" | "webp" | "avif" | "bmp" | "pdf" | "docx" | "xlsx" | "pptx";
type FileAnswer<T> = Promise<({ ok: true } & T) | { ok: false; code: FileRefusal }>;
/** Alasan tambahan dari simpan aman (34.19c). `changed` = berkas di disk sudah berubah sejak `edit`. */
export type FileWriteRefusal = FileRefusal | "unsupported" | "mismatch" | "read_only" | "locked" | "disk_full" | "backup_failed" | "write_failed" | "exists";
type FileWriteAnswer<T> = Promise<({ ok: true } & T) | { ok: false; code: FileWriteRefusal }>;

export interface DesktopFiles {
  /**
   * `path` = jalur nyata. Berkas biner (byte NUL di 8 KB pertama): `content` = `null`. Ekstensi gambar/PDF/Office tidak pernah
   * memberi teks; `media` + `bytes` ada hanya bila isinya cocok. `.csv` sampai 5 MB juga membawa `bytes`
   * (dan yang ber-BOM UTF-16 dibaca sebagai teks). `granted` = terbaca karena dipilih lewat dialog.
   */
  read(path: string, conversationId?: string | null): FileAnswer<{ path: string; size: number; mtimeMs: number; binary: boolean; content: string | null; media?: FileMedia; bytes?: Uint8Array<ArrayBuffer>; granted?: boolean }>;
  /** Hanya tanda perubahan lewat `onChanged(id)`; baca ulang dengan `read`. Lepas dengan `unwatch` saat tab ditutup atau tersembunyi. */
  watch(path: string, conversationId?: string | null): FileAnswer<{ id: number }>;
  unwatch(id: number): Promise<void>;
  /** Dialog berkas sistem; berkas yang dipilih boleh dibaca walau di luar folder. */
  pick(): FileAnswer<{ path: string }>;
  /** Cabut izin berkas yang dipilih lewat dialog. Tidak pernah menambah izin. */
  revoke(path: string): Promise<void>;
  onChanged(listener: (id: number) => void): () => void;
}

/** Simpan aman (34.19c). Terpisah dari `DesktopFiles` (baca) supaya pemakai dan mock baca tidak ikut berubah. */
export interface DesktopFileWrites {
  /** Izin tulis untuk .docx/.xlsx/.csv (34.19c); di luar folder baca-tulis memunculkan dialog Windows. Semua penulisan memakai `id`, bukan jalur. */
  edit(path: string, conversationId?: string | null): FileWriteAnswer<{ id: string; path: string; hash: string; data: Uint8Array<ArrayBuffer> }>;
  /** `baseHash` = hash isi yang disunting; `overwrite` hanya setelah pengguna setuju menimpa perubahan di disk. */
  save(id: string, data: Uint8Array, baseHash: string, options?: { overwrite?: boolean }): FileWriteAnswer<{ hash: string; unchanged?: boolean }>;
  /** Tujuan dipilih pengguna di dialog simpan Windows. */
  saveCopy(id: string, data: Uint8Array): FileWriteAnswer<{ path: string; hash: string }>;
  versions(id: string): FileWriteAnswer<{ versions: { id: number; size: number; created_at: string }[] }>;
  restore(id: string, versionId: number, baseHash: string): FileWriteAnswer<{ hash: string; unchanged?: boolean; data: Uint8Array<ArrayBuffer> }>;
}

export interface LocalAppsResult {
  supported: boolean;
  enabled: boolean;
  apps: LocalApp[];
  others: { name: string; port: number }[];
}

/** Entri riwayat browser (34.7): URL tanpa query/fragment; berkas milik proses main. */
export type BrowserHistoryEntry = { id: string; url: string; title: string; at: number };
/** Impor bookmark HTML (34.10). Pratinjau hanya memuat nama folder + jumlah; URL/judul baru datang lewat `list` setelah impor. Semua teks tidak tepercaya (render sebagai teks). */
export type BookmarkFolder = { id: string; name: string; parent: string | null };
export type BookmarkPreviewFolder = BookmarkFolder & { count: number };
export type BookmarkPickResult =
  | { status: "cancelled" }
  | { status: "rejected"; reason: "too-large" | "empty" | "unreadable" }
  | { status: "preview"; token: string; fileName: string; size: number; total: number; skipped: number; truncated: boolean; folders: BookmarkPreviewFolder[]; browser?: string; profile?: string };
/** Bookmark langsung dari profil browser (34.14c): id buram + nama tampilan; path absolut tidak pernah sampai ke renderer. */
export type BrowserProfile = { id: string; browser: "chrome" | "edge" | "firefox"; name: string; categories: string[] };
export type BookmarkProfileErrorReason = "os-denied" | "os-unavailable" | "locked" | "too-large" | "unsafe" | "busy" | "unknown-profile" | "unavailable-category" | "unreadable" | "empty" | "failed";
export type BookmarkProfileResult = Exclude<BookmarkPickResult, { status: "rejected" }> | { status: "error"; reason: BookmarkProfileErrorReason };
export type HistoryProfileResult =
  | { status: "cancelled" }
  | { status: "preview"; token: string; browser: string; profile: string; size: number; total: number; skipped: number; truncated: boolean; limit: number; stored: number }
  | { status: "error"; reason: BookmarkProfileErrorReason };
export type BookmarkData = { folders: BookmarkFolder[]; items: { url: string; title: string; folder: string }[] };
/** Impor cookie dari berkas ekspor (34.14). Renderer hanya melihat domain + jumlah; NILAI cookie tidak pernah melewati IPC. */
export type CookiePreviewDomain = { domain: string; count: number };
export type CookiePickResult =
  | { status: "cancelled" }
  | { status: "rejected"; reason: "too-large" | "empty" | "unreadable" | "format" }
  | { status: "preview"; token: string; fileName: string; /** Hanya dari profil Firefox (34.14e). */ browser?: string; profile?: string; size: number; total: number; skipped: number; truncated: boolean; domainsTruncated: boolean; domains: CookiePreviewDomain[] };
/** Hasil memilih profil Firefox (34.14e): pratinjau yang sama dengan berkas, atau galat berkode. */
export type CookieProfileResult = Exclude<CookiePickResult, { status: "rejected" }> | { status: "error"; reason: BookmarkProfileErrorReason };
export type CookieImportResult = { imported: number; skipped: number; failed: number; domains: number };
export type BrowserClearRequest = { history?: boolean; cookies?: boolean; cache?: boolean; bookmarks?: boolean };

export type FolderGrantRequest = { kind: "allowed"; path: string; access: "read" | "readwrite" } | { kind: "work"; path: string; conversationId: string };

export type DesktopBridge = {
  version: string;
  platform: string;
  getSettings(): Promise<DesktopSettingsView>;
  setSettings(patch: DesktopSettingsPatch): Promise<DesktopSettingsView>;
  getTheme(): Promise<"system" | "light" | "dark">;
  setTheme(choice: "system" | "light" | "dark" | "tasku-light"): Promise<"system" | "light" | "dark" | "tasku-light">;
  /** Strip tombol jendela ikut redup selama ada lapisan redup (lihat `useDimLayer`). */
  setTitleBarDim(dim: boolean): Promise<void>;
  /** Zoom UI (36.0d): level -3..5 (faktor 1,2 per level). */
  getZoom?(): Promise<number>;
  setZoom?(level: number): Promise<number>;
  onZoomChanged?(listener: (level: number) => void): () => void;
  /** Daftar nama keluarga font OS dari proses utama (Fase 28.3); tanpa argumen, hanya nama keluarga aman. */
  listSystemFonts?(): Promise<string[]>;
  quit(): Promise<void>;
  /** Notifikasi OS kejadian chat; `true` bila ditampilkan. Argumen divalidasi proses utama (daftar putih kategori dan rute). */
  notify(request: { title: string; body: string; category: "response_done" | "needs_answer" | "needs_approval" | "background_done"; route?: string }): Promise<boolean>;
  testNotification(): Promise<void>;
  /** "data"/"logs" membuka folder aplikasi; jalur absolut membuka folder itu di File Explorer ("" bila berhasil, selain itu teks galat). */
  openFolder(which?: string): Promise<string>;
  /** Buka berkas (daftar putih jenis) dengan aplikasi bawaan; hanya di dalam folder kerja/izin, divalidasi proses utama ("" bila berhasil). */
  openFile(path: string, conversationId?: string | null): Promise<string>;
  /** Terminal PowerShell di folder; tanpa argumen = folder home (jalur tidak pernah masuk string perintah). */
  openTerminal(path?: string): Promise<{ pid: number | null }>;
  /** Baca dan pantau berkas untuk tab pratinjau (34.18a); hanya jendela utama. Tidak ada di perangkat remote. */
  files?: DesktopFiles & DesktopFileWrites;
  /** Buka aplikasi desktop LM Studio dari jalur yang dipin di proses utama (25.8, KL-4); tanpa argumen. */
  openLmStudio?(): Promise<{ ok: boolean; code?: "not_installed" | "open_failed" | "unsupported" }>;
  /** Tambah folder izin / folder kerja sesudah dialog Windows; proses utama yang memanggil backend (bukti tidak pernah ke renderer). */
  grantFolder?(request: FolderGrantRequest): Promise<{ ok: true } | { cancelled: true } | { error: { code: string; message: string } }>;
  /** Dialog Windows untuk kartu akses di luar folder; sesudah `ok` barulah jawaban setuju diterima backend. */
  approveCard?(request: CardApproveRequest): Promise<{ ok: true } | { cancelled: true } | { error: { code: string; message: string } }>;
  /** Dialog pilih folder sistem; `null` bila dibatalkan. Backend (`PUT work-folder`) yang memvalidasi hasilnya. */
  pickFolder(defaultPath?: string): Promise<string | null>;
  /** Dialog pilih berkas sistem dengan filter dari daftar tetap; `null` bila dibatalkan. */
  pickFile(filter?: "all" | "documents" | "images", defaultPath?: string): Promise<string | null>;
  restartBackend(): Promise<void>;
  /** Ekspor PDF (L3.15b): dialog simpan sistem lalu printToPDF di proses utama; `saved: false` bila dibatalkan. */
  exportPdf?(request: { html: string; filename: string }): Promise<{ saved: boolean }>;
  /** Jendela OS side chat (L1.6). Argumen hanya id tab / boolean; proses utama memvalidasi ulang dan menolak pengirim tak tepercaya. */
  openSideChatWindow?(tabId: string): Promise<boolean>;
  /** Hanya dari jendela side chat itu sendiri. */
  setSideChatOnTop?(onTop: boolean): Promise<boolean>;
  /** Jendela utama: jendela OS sebuah tab ditutup → tab kembali ke panel. */
  onSideChatWindowClosed?(listener: (tabId: string) => void): () => void;
  /** Terminal PTY di proses utama (34.4); tidak ada di web-remote. UI-nya di tab terminal (34.5). */
  terminal?: {
    shells(): Promise<{ id: "powershell" | "cmd" | "git-bash" | "wsl"; label: string }[]>;
    /** Agent CLI terpasang (34.5c): hanya id + label dari katalog proses utama; `refresh` memaksa deteksi ulang. */
    agents(refresh?: boolean): Promise<{ id: string; label: string; resume: boolean }[]>;
    /** Tepat satu dari `shell` atau `agent` (id katalog); `resume` hanya untuk agent yang mendukungnya. Tidak ada perintah/argumen bebas. */
    open(request: ({ shell: string; agent?: undefined } | { agent: string; shell?: undefined; resume?: boolean }) & { cwd?: string | null; cols?: number; rows?: number }): Promise<{ id: string; shell: string; cols: number; rows: number }>;
    write(id: string, data: string): Promise<boolean>;
    resize(id: string, cols: number, rows: number): Promise<boolean>;
    /** Jeda/lanjutkan pembacaan PTY (flow control xterm). */
    flow(id: string, paused: boolean): Promise<boolean>;
    kill(id: string): Promise<boolean>;
    /** Run code block (34.11). `runPrepare` tidak menjalankan apa pun; `runStart` hanya setelah Allow di kartu (token sekali pakai); `runDeny` tidak menjalankan apa pun. */
    runPrepare(request: { language: RunLanguage; code: string; conversation: string }): Promise<RunPrepared>;
    runStart(request: { token: string; decision: "allow" | "always" | "preapproved"; cwd?: string | null; cols?: number; rows?: number }): Promise<{ id: string; shell: string; cols: number; rows: number }>;
    runDeny(token: string): Promise<boolean>;
    onData(listener: (id: string, data: string) => void): () => void;
    onExit(listener: (id: string, exitCode: number | null, signal: number | null) => void): () => void;
    /** Status agent per pane (34.5b). Sumber: hook > osc (OSC 7501) > title (glyph judul); `source` null = unknown. Chip UI = 34.5c. */
    onAgentStatus?(listener: (id: string, status: AgentStatus, source: AgentStatusSource | null) => void): () => void;
  };
  /** Aplikasi lokal di halaman tab baru (34.7b; hanya Windows desktop). Renderer hanya mengirim setelan dan id entri dari `list`; judul adalah data tidak tepercaya (render sebagai teks). */
  cookies?: {
    pick(): Promise<CookiePickResult>;
    /** Profil Firefox saja (34.14e). `pickProfile` memicu konfirmasi Windows di main sebelum ada yang dibaca. */
    profiles?(): Promise<BrowserProfile[]>;
    pickProfile?(request: { id: string }): Promise<CookieProfileResult>;
    commit(request: { token: string; domains: string[] }): Promise<CookieImportResult>;
    cancel(): Promise<void>;
    status(): Promise<{ count: number }>;
    remove(): Promise<{ removed: number; failed: number }>;
  };
  /** Riwayat langsung dari profil browser (34.14d). Renderer hanya menerima jumlah; daftar URL tidak pernah keluar dari main. */
  historyImport?: {
    profiles(): Promise<BrowserProfile[]>;
    pickProfile(request: { id: string }): Promise<HistoryProfileResult>;
    commit(request: { token: string }): Promise<{ imported: number; skipped: number }>;
    cancel(): Promise<void>;
    status(): Promise<{ imported: boolean }>;
    remove(): Promise<{ removed: number }>;
  };
  bookmarks?: {
    pick(): Promise<BookmarkPickResult>;
    commit(request: { token: string; folders: string[] }): Promise<{ imported: number; skipped: number }>;
    cancel(): Promise<void>;
    list(): Promise<BookmarkData>;
    remove(): Promise<{ removed: number }>;
    profiles?(): Promise<BrowserProfile[]>;
    pickProfile?(request: { id: string }): Promise<BookmarkProfileResult>;
  };
  localApps?: {
    setEnabled(value: boolean): Promise<boolean>;
    list(): Promise<LocalAppsResult>;
    stop(id: string): Promise<{ ok: true } | { ok: false; cancelled?: boolean; reason?: string }>;
  };
  /** Tab browser `WebContentsView` (34.6); tidak ada di web-remote. Halaman web tidak punya akses ke jembatan ini. Galat dilempar sebagai Error (mis. "tab-limit:8"). */
  browser?: {
    open(request: { tabId: string; url: string; bounds: BrowserBounds }): Promise<BrowserState>;
    navigate(request: { tabId: string; url: string }): Promise<BrowserState>;
    back(request: { tabId: string }): Promise<void>;
    forward(request: { tabId: string }): Promise<void>;
    reload(request: { tabId: string }): Promise<void>;
    stop(request: { tabId: string }): Promise<void>;
    setBounds(request: { tabId: string; bounds: BrowserBounds }): Promise<void>;
    setVisible(request: { tabId: string; visible: boolean }): Promise<void>;
    close(request: { tabId: string }): Promise<void>;
    state(request: { tabId: string }): Promise<BrowserState>;
    onState(listener: (tabId: string, state: BrowserState) => void): () => void;
    // Alat halaman & data (34.7).
    find(request: { tabId: string; text: string; forward?: boolean; findNext?: boolean }): Promise<void>;
    stopFind(request: { tabId: string }): Promise<void>;
    zoom(request: { tabId: string; factor: number }): Promise<number>;
    viewport(request: { tabId: string; preset: BrowserViewport }): Promise<void>;
    appearance(request: { tabId: string; mode: BrowserAppearance }): Promise<void>;
    hardReload(request: { tabId: string }): Promise<void>;
    devtools(request: { tabId: string }): Promise<void>;
    openExternal(request: { tabId: string }): Promise<void>;
    history(request: { action: "list"; query?: string } | { action: "remove"; id: string } | { action: "clear" }): Promise<BrowserHistoryEntry[]>;
    clearData(request: BrowserClearRequest): Promise<Required<BrowserClearRequest>>;
    check(request: { url: string }): Promise<{ ok: true } | { ok: false; reason: "invalid" | "blocked" | "limit" }>;
    /** 34.9 Grab element: mulai sorot (hasil lewat `onGrab`), batalkan, dan screenshot halaman untuk Draw. Hanya jendela Works terpercaya. */
    grabStart(request: BrowserTabRequest): Promise<void>;
    grabCancel(request: BrowserTabRequest): Promise<void>;
    capture(request: BrowserTabRequest): Promise<BrowserCapture>;
    /** 34.17b: cuplikan halaman (data URL PNG) untuk ditampilkan di bawah pop up; null bila tidak ada halaman. Tidak disimpan/dikirim ke backend. */
    freeze(request: BrowserTabRequest): Promise<string | null>;
    onGrab(listener: (tabId: string, result: BrowserGrabResult) => void): () => void;
    onFind(listener: (tabId: string, result: { active: number; matches: number }) => void): () => void;
    /** Halaman memanggil window.open / target=_blank: UI membuka tab browser baru. */
    onPopup(listener: (tabId: string, url: string) => void): () => void;
    /** Back/forward dari mouse 4/5 (`app-command` Windows; tabId null = tab yang sedang tampil) atau Alt+←/→ di dalam view web. */
    onNav?(listener: (tabId: string | null, direction: "back" | "forward") => void): () => void;
    /** 34.9c: proses main membuka tab agen (partisi terpisah); renderer hanya menampilkannya. */
    onAgentTab(listener: (tabId: string, state: BrowserState) => void): () => void;
    /** 34.9d: status kendali tab agen; hanya dari proses main ke jendela pemilik. */
    onAgentControl(listener: (tabId: string, state: AgentControlState) => void): () => void;
    /** 34.9d: Stop di banner (melepas sewa di proses main) dan Continue sesudah jeda. */
    agentStop(request: { tabId: string }): Promise<{ stopped: boolean }>;
    agentResume(request: { tabId: string }): Promise<{ resumed: boolean }>;
    /** Unduhan selesai disimpan (hanya nama berkas aman). */
    onDownload(listener: (info: { name: string }) => void): () => void;
  };
  /** Perintah dari menu aplikasi; mengembalikan fungsi untuk berhenti mendengarkan. */
  onCommand(listener: (command: string) => void): () => void;
  getUpdateStatus(): Promise<UpdateStatus>;
  /** "Restart and install": hanya bila status "ready"; `false` bila tidak ada unduhan siap atau pemilik membatalkan. */
  installUpdate(): Promise<boolean>;
  /** Push status pembaruan; mengembalikan fungsi untuk berhenti mendengarkan. */
  onUpdateStatus(listener: (status: UpdateStatus) => void): () => void;
  checkUpdates(): Promise<"unconfigured" | "current" | "declined" | "downloaded" | "busy" | "error" | "unavailable">;
};

declare global {
  interface Window {
    works?: { apiBase?: string; token?: string; desktop?: DesktopBridge };
    /** Jumlah berkas dengan suntingan belum disimpan; dibaca proses utama sebelum Quit. */
    __worksUnsaved?: () => number;
  }
}

const STORAGE_KEY = "works.connection";
const DEFAULT_BASE = "http://127.0.0.1:8000";

function readStored(): Partial<ConnectionConfig> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Partial<ConnectionConfig>) : {};
  } catch {
    return {};
  }
}

/**
 * UI yang dilayani gerbang remote (Fase 10) lewat HTTPS tailnet: bukan Electron, bukan server dev. Backend ada di origin yang sama
 * dan hanya menerima token perangkat hasil pairing (halaman /pair).
 */
export function isRemoteBrowser(): boolean {
  if (typeof window === "undefined" || window.works?.desktop || import.meta.env.DEV) return false;
  return /^https?:$/.test(window.location.protocol) && !import.meta.env["VITE_WORKS_API_BASE"];
}

export function getConnection(): ConnectionConfig {
  const injected = typeof window !== "undefined" ? window.works : undefined;
  const stored = typeof window !== "undefined" ? readStored() : {};
  const sameOrigin = isRemoteBrowser() ? window.location.origin : undefined;
  const base = injected?.apiBase || stored.apiBase || sameOrigin || import.meta.env["VITE_WORKS_API_BASE"] || DEFAULT_BASE;
  return { apiBase: String(base).replace(/\/+$/, ""), token: injected?.token || stored.token || null };
}

/** Hanya untuk mode browser/dev; di Electron sambungan datang dari preload dan tidak disimpan. */
export function saveConnection(config: ConnectionConfig): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch {
    // penyimpanan tidak tersedia: sambungan berlaku sampai halaman dimuat ulang
  }
  notify();
}

export function clearConnection(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // diabaikan
  }
  notify();
}

export type ApiErrorKind = "offline" | "unauthorized" | "unavailable" | "http";

export class ApiError extends Error {
  constructor(
    readonly kind: ApiErrorKind,
    message: string,
    readonly status?: number,
    readonly code?: string,
    /** 422: kolom → pesan (`loc` tanpa `body`/`query`/`path`); `""` bila galat tingkat badan. */
    readonly fields?: Record<string, string>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const listeners = new Set<() => void>();

/** Dipanggil saat sambungan berubah atau backend menjawab 401; UI memakainya untuk menampilkan status. */
export function subscribeConnection(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notify(): void {
  listeners.forEach((listener) => listener());
}

export function authHeaders(): Record<string, string> {
  const { token } = getConnection();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export function apiUrl(path: string): string {
  return `${getConnection().apiBase}${path.startsWith("/") ? path : `/${path}`}`;
}

/** `detail[]` FastAPI (422) → kolom → pesan pertama per kolom. */
export function fieldsFromDetail(items: unknown): Record<string, string> | undefined {
  if (!Array.isArray(items)) return undefined;
  const fields: Record<string, string> = {};
  for (const item of items as { loc?: unknown; msg?: unknown }[]) {
    const loc = Array.isArray(item?.loc) ? item.loc.filter((part) => !["body", "query", "path"].includes(String(part))).join(".") : "";
    if (typeof item?.msg === "string" && !(loc in fields)) fields[loc] = item.msg;
  }
  return Object.keys(fields).length ? fields : undefined;
}

async function errorFrom(response: Response): Promise<ApiError> {
  let code: string | undefined;
  let fields: Record<string, string> | undefined;
  let message = `Request failed (${response.status})`;
  try {
    const body = (await response.clone().json()) as { detail?: unknown };
    const detail = body.detail;
    if (typeof detail === "string") message = detail;
    else if (Array.isArray(detail)) {
      code = "validation_error";
      fields = fieldsFromDetail(detail);
    } else if (detail && typeof detail === "object") {
      const record = detail as { code?: string; message?: string; errors?: unknown };
      code = record.code;
      fields = fieldsFromDetail(record.errors);
      message = record.message ?? code ?? message;
    }
  } catch {
    // badan bukan JSON
  }
  if (response.status === 401) {
    notify();
    return new ApiError("unauthorized", message, response.status, code, fields);
  }
  if (response.status === 503) return new ApiError("unavailable", message, response.status, code, fields); // backend hidup tetapi menolak (mis. data dibuat versi lebih baru)
  return new ApiError("http", message, response.status, code, fields);
}

// Gerbang remote mengunci sumber setelah 10 token salah/kosong per menit, lalu menolak token sah juga (termasuk yang baru dipasangkan).
// Karena itu browser remote tidak mengirim apa pun tanpa token, dan token yang belum terbukti diperiksa dulu lewat satu permintaan murah.
const REPROBE_AFTER_MS = 30_000; // tab yang diam (token bisa sudah dicabut) membuktikan token lagi
const PROBE_PATH = "/api/conversations/latest"; // GET berizin, satu query baca; bukan permintaan pemanggil, jadi yang lambat tidak menahan yang lain
const PROBE_TIMEOUT_MS = 10_000;
let accepted = { token: "", at: 0 };
let probe: { token: string; done: Promise<void> } | null = null;

/** 401 (ditolak), 429 (sumber terkunci), dan 5xx (remote mati atau tunnel putus) tidak membuktikan token. */
function noteStatus(token: string, status: number): void {
  if (status < 500 && status !== 401 && status !== 429) accepted = { token, at: Date.now() };
}

/** Token dicabut/kedaluwarsa: buang, kecuali sudah diganti pairing baru selagi permintaan berjalan. */
function dropIfRejected(failure: ApiError, token: string): void {
  if (failure.code === "device_token_required" && getConnection().token === token) clearConnection();
}

const tokenRequired = () => new ApiError("unauthorized", "device_token_required", 401, "device_token_required");
const offline = () => new ApiError("offline", "Cannot reach the Works backend.");

async function probeToken(token: string): Promise<void> {
  // Bukan AbortSignal.timeout: belum ada di Safari lama pada HP.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  try {
    const response = await fetch(apiUrl(PROBE_PATH), { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal });
    noteStatus(token, response.status);
    if (!response.ok) dropIfRejected(await errorFrom(response), token);
  } catch {
    throw offline();
  } finally {
    clearTimeout(timer);
  }
}

/** Menunggu percobaan bersama; pemanggil yang dibatalkan berhenti menunggu tanpa menggagalkan yang lain. */
function unlessAborted(wait: Promise<void>, signal?: AbortSignal | null): Promise<void> {
  if (!signal) return wait;
  return new Promise((resolve, reject) => {
    const abort = () => reject(new DOMException("The operation was aborted.", "AbortError"));
    signal.addEventListener("abort", abort, { once: true });
    void wait.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
    if (signal.aborted) abort();
  });
}

async function remoteGate(signal?: AbortSignal | null): Promise<void> {
  const { token } = getConnection();
  if (!token) throw tokenRequired();
  if (accepted.token === token && Date.now() - accepted.at < REPROBE_AFTER_MS) return;
  if (probe?.token !== token) {
    const current = {
      token,
      done: probeToken(token).finally(() => {
        if (probe === current) probe = null;
      }),
    };
    probe = current;
  }
  await unlessAborted(probe.done, signal); // gagal jaringan: semua penunggu gagal bersama
  if (!getConnection().token) throw tokenRequired();
}

/** fetch ke backend dengan token sesi. Melempar `ApiError` (offline / unauthorized / http); tidak pernah mengembalikan respons gagal. */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const remote = isRemoteBrowser() && path.startsWith("/api/"); // /health publik: tidak memeriksa token
  if (remote) await remoteGate(init.signal);
  const { token } = getConnection();
  const headers = new Headers(init.headers);
  for (const [name, value] of Object.entries(authHeaders())) if (!headers.has(name)) headers.set(name, value);
  let response: Response;
  try {
    response = await fetch(apiUrl(path), { ...init, headers });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw offline();
  }
  if (remote && token) noteStatus(token, response.status);
  if (!response.ok) {
    const failure = await errorFrom(response);
    if (remote && token) dropIfRejected(failure, token);
    throw failure;
  }
  return response;
}

export async function apiJson<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  const headers = new Headers(rest.headers);
  if (json !== undefined) headers.set("Content-Type", "application/json");
  const response = await apiFetch(path, { ...rest, headers, body: json !== undefined ? JSON.stringify(json) : rest.body });
  return (await response.json()) as T;
}

/** Menambah folder izin atau folder kerja. Desktop: lewat jembatan (dialog Windows + bukti); tanpa jembatan langsung ke API dan backend yang memutuskan. `false` = dibatalkan di dialog. */
export async function grantFolder(request: FolderGrantRequest): Promise<boolean> {
  const bridge = window.works?.desktop?.grantFolder;
  if (!bridge) {
    if (request.kind === "allowed") await apiJson("/api/permissions/folders", { method: "POST", json: { path: request.path, access: request.access } });
    else await apiJson(`/api/conversations/${encodeURIComponent(request.conversationId)}/work-folder`, { method: "PUT", json: { path: request.path } });
    return true;
  }
  const result = await bridge(request);
  if ("error" in result) throw new ApiError("http", result.error.message, undefined, result.error.code);
  return !("cancelled" in result);
}

export type CardApproveRequest = { pendingId: string; scope: "once" | "session" };

/** Persetujuan kartu akses di luar folder hanya ada di aplikasi desktop; perangkat lain hanya bisa menolak. */
export const canApproveCards = (): boolean => Boolean(window.works?.desktop?.approveCard);

/** Dialog komputer sebelum jawaban setuju dikirim. `false` = dibatalkan. */
export async function approveCard(request: CardApproveRequest): Promise<boolean> {
  const bridge = window.works?.desktop?.approveCard;
  if (!bridge) throw new ApiError("http", "Approve this on your computer.", undefined, "desktop_confirmation_required");
  const result = await bridge(request);
  if ("error" in result) throw new ApiError("http", result.error.message, undefined, result.error.code);
  return !("cancelled" in result);
}

/** Tombol globe di toolbar chat (3.8): memunculkan jendela browser Works. Galat 409 `browser_disabled`/`browser_personal_mode` tidak menyalakan apa pun. */
export const showBrowser = () => apiJson<{ started: boolean; mode: string }>("/api/browser/show", { method: "POST" });
