import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { descendants } from "./cdp.mjs";
import { BackendProcess, BlockedError, RotatingLog, backendEnv, generateToken, findFreePort, resolveAgentDir, resolvePython } from "../src/backend.mjs";
import { allowUnload, confirmUnsaved, quitDialogOptions, restartDecision, runningTasks, unsavedDialogOptions } from "../src/lifecycle.mjs";
import { DEFAULT_SETTINGS, DEFAULT_STATE, NOTIFY_EVENTS, applySettingsPatch, loadSettings, loadState, normalizeSettings, saveSettings, saveState, startupStatus } from "../src/settings.mjs";
import { DIM_ALPHA, LOGO_W_PATH, SPLASH_FADE_MS, THEME_COLORS, THEME_CHOICES, nativeThemeSource, TOOLBAR_HEIGHT, normalizeThemeChoice, resolveTheme, splashHtml, titleBarOverlay, windowBackground, windowChrome, ZOOM_MAX, ZOOM_MIN, normalizeZoomLevel, zoomFactor } from "../src/theme.mjs";
import { SPELLCHECK_LANGUAGES, contextMenuTemplate } from "../src/context-menu.mjs";
import { DEFAULT_WINDOW, MIN_WINDOW, normalizeWindowState, resolveWindowBounds, windowChanged } from "../src/window-state.mjs";
import { APP_COMMANDS, MENU_COMMANDS, appMenuTemplate, toAccelerator } from "../src/app-menu.mjs";
import { trayMenuTemplate } from "../src/tray-menu.mjs";
import { inboxCountFrom, runningCountFrom, trayTooltip, waitingCountFrom } from "../src/waiting-count.mjs";
import { DEFAULT_FEED_URL, createUpdateController, isNewer, resolveFeedUrl, validateFeedUrl } from "../src/updates.mjs";
import { FILE_FILTERS, TERMINAL_ARGS, openFolder, openTerminal, pickFile, pickFolder, validatePath } from "../src/path-ipc.mjs";
import { SPLASH_CSP, buildCsp } from "../src/csp.mjs";
import { normalizeNotifyRequest, notificationText, isQuietNow, parseSse, shouldShowNotification, watchNotifications } from "../src/notifications.mjs";
import { createSideChatWindows, validateTabId } from "../src/side-chat-window.mjs";
import { permissionAllowed } from "../src/permissions.mjs";
import { mimeFor, resolveStaticPath, responseHeaders } from "../src/static-files.mjs";
import { createSystemFontsProvider, resolveFontCommand, sanitizeFontFamilies, validateListSystemFontsArgs } from "../src/system-fonts.mjs";

const ORIGIN = "http://127.0.0.1:51234";
const tokens = (csp, name) => (csp.split("; ").find((directive) => directive.startsWith(`${name} `)) ?? "").split(" ").slice(1);

test("CSP: aplikasi tidak boleh eval/skrip inline, hanya bicara ke diri sendiri dan backend lokal", () => {
  const csp = buildCsp({ backendOrigin: ORIGIN });
  assert.match(csp, /default-src 'none'/);
  assert.deepEqual(tokens(csp, "script-src"), ["'self'", "'wasm-unsafe-eval'"]); // tanpa unsafe-eval dan unsafe-inline
  assert.ok(!tokens(csp, "script-src").includes("'unsafe-inline'"));
  assert.match(csp, new RegExp(`connect-src 'self' ${ORIGIN};`));
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /form-action 'none'/);
});

test("CSP: gambar web diblokir kecuali diizinkan pengguna", () => {
  assert.doesNotMatch(buildCsp({ backendOrigin: ORIGIN }), /img-src[^;]*https:/);
  assert.match(buildCsp({ backendOrigin: ORIGIN, allowRemoteImages: true }), /img-src[^;]*https:/);
});

test("CSP: tidak ada izin CDN Pyodide dan tidak ada unsafe-eval di dokumen mana pun (E-3, 34.11)", () => {
  for (const options of [{}, { allowRemoteImages: true }]) {
    const csp = buildCsp({ backendOrigin: ORIGIN, ...options });
    assert.doesNotMatch(csp, /jsdelivr|pyodide/i);
    assert.ok(!tokens(csp, "script-src").includes("'unsafe-eval'"));
  }
});

test("CSP: skrip inline hanya untuk dokumen webapp-frame (origin opak): tanpa jaringan, tanpa gambar web, tanpa navigasi/bingkai", () => {
  const frame = buildCsp({ backendOrigin: ORIGIN, allowRemoteImages: true, webappFrame: true });
  assert.deepEqual(tokens(frame, "script-src"), ["'unsafe-inline'"]);
  assert.deepEqual(tokens(frame, "connect-src"), ["'none'"]);
  assert.deepEqual(tokens(frame, "img-src"), ["data:", "blob:"]);
  assert.deepEqual(tokens(frame, "form-action"), ["'none'"]);
  assert.deepEqual(tokens(frame, "frame-ancestors"), ["'self'"]);
  assert.doesNotMatch(frame, new RegExp(ORIGIN));
  const main = buildCsp({ backendOrigin: ORIGIN, allowRemoteImages: true });
  assert.ok(!tokens(main, "script-src").includes("'unsafe-inline'")); // CSP dokumen utama tidak berubah
  assert.deepEqual(tokens(main, "frame-ancestors"), ["'none'"]);
});

test("CSP: menolak backend selain loopback", () => {
  for (const bad of ["https://example.com", "http://evil.test:80", "http://127.0.0.1", "http://127.0.0.1.evil.com:5000"]) {
    assert.throws(() => buildCsp({ backendOrigin: bad }), /loopback/);
  }
});

test("berkas statis: path aman tetap di dalam akar", () => {
  const root = join(tmpdir(), "works-ui");
  assert.equal(resolveStaticPath(root, "/"), join(root, "index.html"));
  assert.equal(resolveStaticPath(root, "/assets/app.js"), join(root, "assets", "app.js"));
  for (const evil of ["/../secret", "/..%2Fsecret", "/%2e%2e/secret", "/assets/..\\..\\secret", "/a%00b", "/%E0%A4%A"]) {
    assert.equal(resolveStaticPath(root, evil), null, evil);
  }
});

test("berkas statis: MIME dan header (CSP hanya untuk HTML, tanpa ACAO)", () => {
  assert.equal(mimeFor("x/pyodide.asm.wasm"), "application/wasm");
  assert.equal(mimeFor("a.MJS"), "text/javascript; charset=utf-8");
  assert.equal(mimeFor("a.unknown"), "application/octet-stream");
  const html = responseHeaders("/index.html", "text/html; charset=utf-8", "default-src 'none'");
  assert.equal(html["Content-Security-Policy"], "default-src 'none'");
  assert.equal(html["Access-Control-Allow-Origin"], undefined);
  const wasm = responseHeaders("/assets/x.wasm", "application/wasm", "x");
  assert.equal(wasm["Access-Control-Allow-Origin"], undefined);
  assert.equal(wasm["Content-Security-Policy"], undefined);
  assert.equal(wasm["X-Content-Type-Options"], "nosniff");
});

test("pengaturan 9.12: 10 jenis notifikasi, bawaan mockup, kunci baru, quietHours, settings.json lama", () => {
  assert.equal(NOTIFY_EVENTS.length, 10);
  assert.deepEqual(DEFAULT_SETTINGS.notifyEvents, { completed: true, failed: true, needs_approval: true, missed: true, response_done: true, needs_answer: true, background_done: true, reminder: true, inbox: false, update: true });
  assert.deepEqual([DEFAULT_SETTINGS.notifyOnlyUnfocused, DEFAULT_SETTINGS.notifySound], [true, false]);
  assert.equal("notifyTelegram" in DEFAULT_SETTINGS, false, "saklar Telegram pindah ke backend (14b.21k)");
  assert.deepEqual(DEFAULT_SETTINGS.quietHours, { enabled: false, from: "22:00", to: "07:00" });
  // berkas lama (4 jenis, tanpa kunci baru) tetap terbaca; jenis baru memakai bawaan
  const old = normalizeSettings({ autostart: true, notifications: false, notifyEvents: { completed: false, failed: true, needs_approval: true, missed: false } });
  assert.equal(old.autostart, true);
  assert.equal(old.notifyEvents.completed, false);
  assert.equal(old.notifyEvents.update, true);
  assert.deepEqual(old.quietHours, DEFAULT_SETTINGS.quietHours);
  // quietHours: valid diterima; from/to tidak valid atau tidak lengkap jatuh ke bawaan; kunci asing dibuang
  assert.deepEqual(normalizeSettings({ quietHours: { enabled: true, from: "23:30", to: "06:15", x: 1 } }).quietHours, { enabled: true, from: "23:30", to: "06:15" });
  for (const bad of [{ enabled: true }, { enabled: true, from: "24:00", to: "07:00" }, { from: "22:00", to: "7:00" }, { enabled: "ya", from: 1, to: 2 }, "x", [], null]) {
    const q = normalizeSettings({ quietHours: bad }).quietHours;
    assert.deepEqual({ from: q.from, to: q.to }, { from: "22:00", to: "07:00" }, JSON.stringify(bad));
    assert.equal(q.enabled, Boolean(bad && typeof bad === "object" && bad.enabled === true));
  }
  const patched = applySettingsPatch(DEFAULT_SETTINGS, { notifySound: true, notifyOnlyUnfocused: false, notifyEvents: { reminder: false, update: false }, quietHours: { enabled: true, from: "21:00" } });
  assert.deepEqual([patched.notifySound, patched.notifyOnlyUnfocused, patched.notifyEvents.reminder], [true, false, false]);
  assert.deepEqual(patched.quietHours, { enabled: true, from: "21:00", to: "07:00" });
  assert.equal(DEFAULT_SETTINGS.quietHours.enabled, false);
  for (const bad of [{ notifyEvents: { nope: true } }, { notifyEvents: { inbox: "ya" } }, { quietHours: { from: "25:00" } }, { quietHours: { enabled: 1 } }, { quietHours: { extra: true } }, { quietHours: [] }, { quietHours: null }, { notifySound: "ya" }, { notifyTelegram: false }]) {
    assert.throws(() => applySettingsPatch(DEFAULT_SETTINGS, bad), /tidak valid/, JSON.stringify(bad));
  }
});

test("pengaturan: bawaan, normalisasi, simpan atomik, dan patch hanya untuk kunci boolean yang dikenal", () => {
  const dir = mkdtempSync(join(tmpdir(), "works-settings-"));
  const path = join(dir, "sub", "desktop-settings.json");
  assert.deepEqual(loadSettings(path), DEFAULT_SETTINGS); // belum ada
  writeFileSync(join(dir, "rusak.json"), "{bukan json");
  assert.deepEqual(loadSettings(join(dir, "rusak.json")), DEFAULT_SETTINGS);
  const normalized = normalizeSettings({ autostart: "ya", keepRunningOnClose: false, notifyEvents: { missed: true, intruder: true, failed: "x" }, intruder: true });
  assert.equal(normalized.autostart, false);
  assert.equal(normalized.keepRunningOnClose, false);
  assert.deepEqual(normalized.notifyEvents, { ...DEFAULT_SETTINGS.notifyEvents, missed: true });
  assert.equal(normalized.intruder, undefined);
  saveSettings(path, { ...DEFAULT_SETTINGS, autostart: true });
  assert.equal(JSON.parse(readFileSync(path, "utf8")).autostart, true);
  assert.equal(loadSettings(path).autostart, true);
  const patched = applySettingsPatch(DEFAULT_SETTINGS, { startInTray: false, notifyEvents: { missed: true } });
  assert.equal(patched.startInTray, false);
  assert.equal(patched.notifyEvents.missed, true);
  assert.equal(DEFAULT_SETTINGS.notifyEvents.missed, true); // bawaan tidak ikut berubah
  assert.equal(patched.notifyEvents.completed, true);
  for (const bad of [{ autostart: "true" }, { __proto__x: true }, { unknown: true }, { notifyEvents: { nope: true } }, { notifyEvents: { failed: 1 } }, null, []]) {
    assert.throws(() => applySettingsPatch(DEFAULT_SETTINGS, bad), /tidak valid/, JSON.stringify(bad));
  }
});

test("state: id notifikasi terakhir dan petunjuk tray tersimpan terpisah dari pengaturan", () => {
  const dir = mkdtempSync(join(tmpdir(), "works-state-"));
  const path = join(dir, "desktop-state.json");
  assert.deepEqual(loadState(path), DEFAULT_STATE);
  saveState(path, { lastNotifiedId: 9, trayHintShown: true, intruder: 1 });
  assert.deepEqual(loadState(path), { lastNotifiedId: 9, trayHintShown: true, theme: "system", window: null, uiZoom: 0 });
  assert.deepEqual(loadState(join(dir, "none.json")), DEFAULT_STATE);
});

test("startup: status dibaca dari OS, bukan dari saklar", () => {
  assert.equal(startupStatus({ openAtLogin: true }, false), "unavailable"); // build pengembangan
  assert.equal(startupStatus({ openAtLogin: false }, true), "off");
  assert.equal(startupStatus({ openAtLogin: true, executableWillLaunchAtLogin: true }, true), "on");
  assert.equal(startupStatus({ openAtLogin: true, executableWillLaunchAtLogin: false }, true), "blocked"); // dimatikan di Task Manager
});

test("tray: Open Works / Close Window / Quit; Close Window hanya aktif saat jendela terlihat", () => {
  const calls = [];
  const handlers = { onOpen: () => calls.push("open"), onClose: () => calls.push("close"), onQuit: () => calls.push("quit") };
  const visible = trayMenuTemplate({ windowVisible: true, ...handlers });
  const hidden = trayMenuTemplate({ windowVisible: false, ...handlers });
  const items = (template) => template.filter((item) => item.type !== "separator");
  assert.deepEqual(items(visible).map((item) => item.label), ["Works: idle", "Open Works", "Close Window", "Quit"]);
  const close = (template) => template.find((item) => item.label === "Close Window");
  assert.equal(close(visible).enabled, true);
  assert.equal(close(hidden).enabled, false);
  for (const item of items(visible).filter((entry) => entry.enabled !== false)) item.click();
  assert.deepEqual(calls, ["open", "close", "quit"]);
});

test("siklus hidup: dialog Quit menghitung tugas berjalan; restart dibatasi 3 kali per menit", () => {
  const tasks = [{ id: "a", status: "running" }, { id: "b", status: "completed" }, { id: 3, status: "running" }, null];
  assert.deepEqual(runningTasks(tasks).map((task) => task.id), ["a"]);
  assert.deepEqual(runningTasks(undefined), []);
  const one = quitDialogOptions(1);
  assert.match(one.message, /^1 task is running/);
  assert.match(quitDialogOptions(2).message, /^2 tasks are running/);
  assert.deepEqual(one.buttons, ["Stop tasks and quit", "Cancel"]);
  assert.equal(one.cancelId, 1);
  const unsaved = unsavedDialogOptions(1);
  assert.match(unsaved.message, /^1 file has unsaved changes/);
  assert.match(unsavedDialogOptions(2).message, /^2 files have unsaved changes/);
  assert.deepEqual([unsaved.defaultId, unsaved.cancelId, unsaved.buttons[1]], [1, 1, "Cancel"]);
  let history = [];
  for (const now of [0, 1000, 2000]) {
    const decision = restartDecision(history, now);
    assert.equal(decision.allowed, true);
    history = decision.history;
  }
  assert.equal(restartDecision(history, 3000).allowed, false);
  assert.equal(restartDecision(history, 61_000).allowed, true); // jendela 60 detik bergeser
});

test("backend: token acak berbeda, port bebas loopback, lingkungan tidak bisa dibajak", async () => {
  assert.notEqual(generateToken(), generateToken());
  assert.ok(generateToken().length >= 40);
  const port = await findFreePort();
  assert.ok(Number.isInteger(port) && port > 1023);
  const env = backendEnv({ WORKS_API_TOKEN: "bocor", WORKS_DISABLE_LOCAL_ACCESS: "1", ELECTRON_RUN_AS_NODE: "1", UVICORN_RELOAD: "1", PATH: "p" }, { port, token: "benar" });
  assert.equal(env.WORKS_API_TOKEN, "benar");
  assert.equal(env.PORT, String(port));
  assert.equal(env.WORKS_DISABLE_LOCAL_ACCESS, undefined);
  assert.equal(env.ELECTRON_RUN_AS_NODE, undefined);
  assert.equal(env.UVICORN_RELOAD, undefined);
  assert.equal(env.PATH, "p");
  assert.equal(backendEnv({}, { port, token: "t", parentPid: 4242 }).WORKS_PARENT_PID, "4242"); // watchdog backend
});

test("backend: urutan pencarian Python dan kode agent", () => {
  const present = new Set(["C:/custom/python.exe", "C:/res/python/python.exe", "C:/repo/services/agent/.venv/Scripts/python.exe"].map((p) => p.replaceAll("/", "\\")));
  const exists = (p) => present.has(p.replaceAll("/", "\\")) || present.has(p);
  const base = { repoRoot: "C:/repo", resourcesPath: "C:/res", exists };
  if (process.platform === "win32") {
    assert.equal(resolvePython({ ...base, env: { WORKS_PYTHON: "C:/custom/python.exe" }, packaged: true }), "C:/custom/python.exe");
    assert.match(resolvePython({ ...base, env: {}, packaged: true }).replaceAll("\\", "/"), /C:\/res\/python\/python\.exe/);
    assert.match(resolvePython({ ...base, env: {}, packaged: false }).replaceAll("\\", "/"), /repo\/services\/agent\/\.venv\/Scripts\/python\.exe/);
  }
  assert.throws(() => resolvePython({ ...base, env: {}, packaged: false, exists: () => false }), /tidak ditemukan/);
  assert.throws(() => resolveAgentDir({ repoRoot: "C:/repo", packaged: false, exists: () => false }), /tidak ditemukan/);
});

test("notifikasi: parser SSE membaca id, mengabaikan keepalive dan frame korup, menahan sisa", () => {
  const { events, rest } = parseSse(': keepalive\n\nid: 5\ndata: {"id": 5, "title": "Selesai"}\n\ndata: {rusak}\n\nid: 6\ndata: {"id": 6');
  assert.deepEqual(events, [{ id: 5, data: { id: 5, title: "Selesai" } }]);
  assert.equal(rest, 'id: 6\ndata: {"id": 6');
});

test("notifikasi: teks aman untuk OS (tanpa karakter kontrol, dipotong)", () => {
  assert.equal(notificationText("a\u0000b\u001bc\nd", 50), "a b c\nd");
  assert.equal(notificationText(null, 10), "");
  assert.equal(notificationText("x".repeat(500), 20).length, 20);
});

test("desktop:notify: argumen dibatasi daftar putih (kunci, kategori, rute)", () => {
  const ok = normalizeNotifyRequest({ title: "T ", body: "b".repeat(999), category: "needs_answer", route: "#/chat?c=abc-123" });
  assert.equal(ok.title, "T");
  assert.equal(ok.body.length, 300);
  assert.equal(ok.route, "#/chat?c=abc-123");
  assert.equal(normalizeNotifyRequest({ title: "a", body: "b", category: "response_done" }).route, "#/chat");
  for (const bad of [
    null, "x", [], {},
    { title: "a", body: "b", category: "completed" }, // kategori job hanya dari stream backend
    { title: "a", body: "b", category: "nope" },
    { title: "a", body: "b", category: "response_done", extra: 1 },
    { title: 1, body: "b", category: "response_done" },
    { title: "a", body: "b", category: "response_done", route: "https://evil.example" },
    { title: "a", body: "b", category: "response_done", route: "#/chat?c=a&x=javascript:1" },
    { title: "a", body: "b", category: "response_done", route: "#/settings" },
    { title: "a", body: "b", category: "response_done", route: 5 },
    { title: "a", body: "b", category: "response_done", route: "#/tasks?tab=notifications" }, // alamat tab lama
  ]) assert.equal(normalizeNotifyRequest(bad), null, JSON.stringify(bad));
  for (const route of ["#/inbox", "#/settings?section=notifications"]) {
    assert.equal(normalizeNotifyRequest({ title: "a", body: "b", category: "needs_approval", route }).route, route);
  }
});

test("desktop:notify: aturan tampil (global, kategori, jendela fokus)", () => {
  const base = normalizeSettings({});
  assert.equal(shouldShowNotification(base, "response_done", false), true);
  assert.equal(shouldShowNotification(base, "response_done", true), false); // fokus + notifyOnlyUnfocused
  assert.equal(shouldShowNotification({ ...base, notifyOnlyUnfocused: false }, "response_done", true), true);
  assert.equal(shouldShowNotification({ ...base, notifications: false }, "response_done", false), false);
  assert.equal(shouldShowNotification({ ...base, notifyEvents: { ...base.notifyEvents, needs_answer: false } }, "needs_answer", false), false);
});

test("notifikasi: watcher mengirim notifikasi baru, mengikuti id terakhir, dan menyambung ulang setelah terputus", async () => {
  const controller = new AbortController();
  const seen = [];
  const urls = [];
  let call = 0;
  const encoder = new TextEncoder();
  const fakeFetch = async (url, init) => {
    urls.push(url);
    assert.equal(init.headers.Authorization, "Bearer tok");
    call += 1;
    if (call === 1) {
      const body = new ReadableStream({ start(c) { c.enqueue(encoder.encode('id: 3\ndata: {"id": 3, "title": "Satu"}\n\n')); c.close(); } });
      return new Response(body, { status: 200 });
    }
    if (call === 2) return new Response("x", { status: 500 });
    const body = new ReadableStream({ start(c) { c.enqueue(encoder.encode('id: 4\ndata: {"id": 4, "title": "Dua"}\n\n')); c.close(); } });
    return new Response(body, { status: 200 });
  };
  const done = watchNotifications({
    origin: ORIGIN,
    token: "tok",
    after: 2,
    signal: controller.signal,
    fetchImpl: fakeFetch,
    retryMs: 5,
    onNotification: (n) => {
      seen.push(n.title);
      if (seen.length === 2) controller.abort();
    },
  });
  await done;
  assert.deepEqual(seen, ["Satu", "Dua"]);
  assert.equal(urls[0], `${ORIGIN}/api/notifications/stream?after=2`);
  assert.equal(urls[2], `${ORIGIN}/api/notifications/stream?after=3`); // lanjut dari id terakhir, bukan dari awal
});

test("keep-awake: laptop dijaga bangun hanya selama jalan masuk jarak jauh benar-benar menyala", async () => {
  const { needsKeepAwake } = await import("../src/keep-awake.mjs");
  assert.equal(needsKeepAwake({ enabled: true, listener: { running: true } }, { enabled: false, running: false }), true);
  assert.equal(needsKeepAwake({ enabled: false, listener: { running: false } }, { enabled: true, running: true }), true);
  assert.equal(needsKeepAwake({ enabled: true, listener: { running: false } }, { enabled: true, running: false }), false); // menyala di pengaturan tetapi belum terhubung
  assert.equal(needsKeepAwake(null, undefined), false);
  assert.equal(needsKeepAwake(null, undefined, true), true); // pilihan manual "Keep computer awake" (14b.5g)
});

test("waitHealthy: backend yang terkunci (database lebih baru) gagal cepat dengan pesan jelas, bukan menunggu timeout", async () => {
  const backend = new BackendProcess({ python: "x", agentDir: "x", port: 1, token: "t", env: {}, logPath: join(tmpdir(), "x.log") });
  const blocked = async () => ({ ok: true, json: async () => ({ status: "blocked", code: "db_newer" }) });
  await assert.rejects(backend.waitHealthy(5000, blocked), (error) => error instanceof BlockedError && /newer version of Works/.test(error.message));
  const healthy = async () => ({ ok: true, json: async () => ({ status: "healthy" }) });
  await backend.waitHealthy(5000, healthy);
});

test("waitHealthy: database rusak (db_corrupt) gagal cepat dan membawa daftar backup untuk dialog pemulihan", async () => {
  const backend = new BackendProcess({ python: "x", agentDir: "x", port: 1, token: "t", env: {}, logPath: join(tmpdir(), "x.log") });
  const corrupt = async () => ({ ok: true, json: async () => ({ status: "blocked", code: "db_corrupt", backups: ["works-20261028-015135-pre-migrate-v51.db"] }) });
  await assert.rejects(backend.waitHealthy(5000, corrupt), (error) => error instanceof BlockedError && error.code === "db_corrupt" && /damaged/.test(error.message) && error.backups[0].startsWith("works-2026"));
});

test("waitHealthy: pembaruan data gagal menampilkan teks backend dan lokasi log; backend mati memberi teks Inggris", async () => {
  const logPath = join(tmpdir(), "x.log");
  const backend = new BackendProcess({ python: "x", agentDir: "x", port: 1, token: "t", env: {}, logPath });
  for (const code of ["db_disk_full", "db_update_failed"]) {
    const failed = async () => ({ ok: true, json: async () => ({ status: "blocked", code, message: "Your data is unchanged." }) });
    await assert.rejects(backend.waitHealthy(5000, failed), (error) => error instanceof BlockedError && error.code === code && error.message.startsWith("Your data is unchanged.") && error.message.includes(logPath));
  }
  backend.exitInfo = { code: 3 };
  await assert.rejects(backend.waitHealthy(5000), (error) => error.message === `Works stopped while starting (exit code 3). Quit Works and open it again. Details are in the log file: ${logPath}`);
});

test("RotatingLog: lewat batas ukuran saat berjalan memindahkan ke .1 dan terus menulis tanpa kehilangan baris baru", async () => {
  const dir = mkdtempSync(join(tmpdir(), "works-log-"));
  const path = join(dir, "backend.log");
  const log = new RotatingLog(path, 100);
  for (let i = 0; i < 12; i += 1) log.write(`baris-${String(i).padStart(2, "0")}-${"x".repeat(20)}
`);
  await new Promise((resolve) => log.end(resolve));
  const current = readFileSync(path, "utf8");
  const previous = readFileSync(`${path}.1`, "utf8");
  assert.ok(current.length <= 100 + 40, "berkas aktif tidak melewati batas jauh");
  assert.match(current, /baris-11/);
  assert.match(previous, /baris-/);
  assert.ok(!existsSync(`${path}.2`), "hanya satu salinan lama");
});

// --- pembaruan (D10) ---------------------------------------------------------------------------------------------------------------

test("sumber pembaruan: hanya HTTPS (http hanya loopback), tanpa kredensial/parameter, bawaan = domain pemilik, dan bisa dimatikan", () => {
  assert.equal(validateFeedUrl("https://updates.example.com/works"), "https://updates.example.com/works/");
  assert.equal(validateFeedUrl("http://127.0.0.1:8099/feed/"), "http://127.0.0.1:8099/feed/");
  for (const bad of ["", "  ", "http://updates.example.com/", "ftp://x/", "https://user:pw@x.com/", "https://x.com/?token=1", "file:///C:/x/", "bukan url", 42, null, undefined]) {
    assert.equal(validateFeedUrl(bad), null, String(bad));
  }
  assert.equal(DEFAULT_SETTINGS.updateFeedUrl, "");
  assert.match(DEFAULT_FEED_URL, /^https:\/\/updates\.test48957390457093\.sbs\/$/);
  assert.equal(resolveFeedUrl({ env: {}, settings: {} }), DEFAULT_FEED_URL);
  assert.equal(resolveFeedUrl({ env: { WORKS_UPDATE_FEED: "off" }, settings: { updateFeedUrl: "https://b.example/y/" } }), null); // off di lingkungan mematikan
  assert.equal(resolveFeedUrl({ env: {}, settings: { updateFeedUrl: "OFF" } }), null);
  assert.equal(resolveFeedUrl({ env: { WORKS_UPDATE_FEED: "ftp://x/" }, settings: {} }), DEFAULT_FEED_URL); // nilai tidak aman dilewati, bukan mematikan
  assert.equal(normalizeSettings({ updateFeedUrl: "off" }).updateFeedUrl, "off");
  assert.equal(resolveFeedUrl({ env: { WORKS_UPDATE_FEED: "https://a.example/x" }, settings: { updateFeedUrl: "https://b.example/y/" } }), "https://a.example/x/"); // lingkungan menang
  assert.equal(resolveFeedUrl({ env: { WORKS_UPDATE_FEED: "http://evil.example/" }, settings: { updateFeedUrl: "https://b.example/y/" } }), "https://b.example/y/"); // yang tidak aman dilewati
});

test("sumber pembaruan tidak bisa diubah dari renderer, dan berkas yang rusak dinormalkan", () => {
  assert.throws(() => applySettingsPatch(DEFAULT_SETTINGS, { updateFeedUrl: "https://evil.example/" }), /tidak valid/);
  assert.equal(normalizeSettings({ updateFeedUrl: "http://evil.example/" }).updateFeedUrl, "");
  assert.equal(normalizeSettings({ updateFeedUrl: "https://ok.example/w" }).updateFeedUrl, "https://ok.example/w/");
  const kept = applySettingsPatch(normalizeSettings({ updateFeedUrl: "https://ok.example/w" }), { autostart: true });
  assert.equal(kept.updateFeedUrl, "https://ok.example/w/"); // perubahan lain tidak menghapusnya
});

test("isNewer membandingkan versi numerik", () => {
  assert.ok(isNewer("1.0.1", "1.0.0"));
  assert.ok(isNewer("1.10.0", "1.9.9"));
  assert.ok(isNewer("2.0", "1.9.9"));
  assert.ok(!isNewer("1.0.0", "1.0.0"));
  assert.ok(!isNewer("0.9.9", "1.0.0"));
});

function fakeUpdater({ version = "1.1.0", fail = false, failDownload = false } = {}) {
  const calls = [];
  const handlers = {};
  const updater = {
    calls,
    handlers,
    quitHandlerAdded: false,
    autoDownload: true,
    autoInstallOnAppQuit: true,
    allowDowngrade: true,
    setFeedURL: (options) => calls.push(["feed", options]),
    on: (name, handler) => void (handlers[name] = handler),
    checkForUpdates: async () => {
      calls.push(["check"]);
      if (fail) throw new Error("jaringan putus");
      return version ? { updateInfo: { version } } : null;
    },
    downloadUpdate: async () => {
      calls.push(["download"]);
      if (failDownload) throw new Error("unduhan putus");
      // Meniru electron-updater: penangan "pasang saat keluar" hanya dipasang bila bendera sudah true SAAT unduhan selesai.
      updater.quitHandlerAdded = updater.autoInstallOnAppQuit;
    },
    quitAndInstall: (...args) => calls.push(["quitAndInstall", ...args]),
  };
  return updater;
}

function controller({ updater, feedUrl = "https://u.example/w/", answers = [0, 0] } = {}) {
  const asked = [];
  const informed = [];
  const quits = [];
  const statuses = [];
  const queue = [...answers];
  const api = createUpdateController({
    updater,
    feedUrl,
    currentVersion: "1.0.0",
    ask: async (options) => (asked.push(options), queue.shift() ?? 1),
    inform: async (options) => void informed.push(options),
    requestQuit: async (options) => void quits.push(options ?? {}),
    onStatus: (status) => statuses.push(status),
  });
  return { api, asked, informed, quits, statuses };
}

test("pembaruan: tanpa sumber tidak melakukan apa pun diam-diam, dan memberi tahu bila diminta manual", async () => {
  const updater = fakeUpdater();
  const { api, informed } = controller({ updater, feedUrl: null });
  assert.equal(api.enabled, false);
  assert.equal(await api.check(), "unconfigured");
  assert.equal(informed.length, 0);
  assert.equal(await api.check({ manual: true }), "unconfigured");
  assert.match(informed[0].message, /not set up/);
  assert.deepEqual(updater.calls, []); // tidak menghubungi siapa pun
});

test("pembaruan: sumber dipasang aman (tanpa unduh otomatis) dan versi sama tidak mengganggu", async () => {
  const updater = fakeUpdater({ version: "1.0.0" });
  const { api, asked, informed } = controller({ updater });
  assert.deepEqual(updater.calls[0], ["feed", { provider: "generic", url: "https://u.example/w/" }]);
  assert.equal(updater.autoDownload, false);
  assert.equal(updater.autoInstallOnAppQuit, false);
  assert.equal(updater.allowDowngrade, false);
  assert.equal(await api.check(), "current");
  assert.equal(asked.length, 0);
  assert.equal(informed.length, 0); // pemeriksaan otomatis diam bila sudah terbaru
  assert.equal(await api.check({ manual: true }), "current");
  assert.match(informed[0].message, /up to date/);
});

test("pembaruan: selalu bertanya dulu; menolak berarti tidak mengunduh", async () => {
  const updater = fakeUpdater();
  const { api, asked } = controller({ updater, answers: [1] });
  assert.equal(await api.check(), "declined");
  assert.match(asked[0].message, /1\.1\.0 is available/);
  assert.ok(!updater.calls.some(([name]) => name === "download"));
});

test("pembaruan: unduh lalu mulai ulang lewat requestQuit (yang memeriksa tugas berjalan)", async () => {
  const updater = fakeUpdater();
  const { api, quits } = controller({ updater, answers: [0, 0] });
  assert.equal(await api.check(), "downloaded");
  assert.ok(updater.calls.some(([name]) => name === "download"));
  assert.equal(updater.quitHandlerAdded, true, "bendera pasang-saat-keluar harus true SEBELUM unduhan selesai, atau installer tidak pernah jalan");
  assert.deepEqual(quits, [{ install: true }]);
});

test("pembaruan: installNow memasang senyap dan menjalankan Works lagi", () => {
  const updater = fakeUpdater();
  const { api } = controller({ updater });
  api.installNow();
  assert.deepEqual(updater.calls.at(-1), ["quitAndInstall", true, true]);
});

test("pembaruan: kemajuan unduhan diteruskan, dan unduhan gagal mengembalikan bendera serta menutup status", async () => {
  const updater = fakeUpdater();
  const { api, statuses } = controller({ updater, answers: [0, 1] });
  const pending = api.check();
  await new Promise((resolveWait) => setTimeout(resolveWait, 0));
  updater.handlers["download-progress"]({ percent: 41.6 });
  assert.equal(await pending, "downloaded");
  assert.ok(statuses.some((status) => status.phase === "downloading" && status.percent === 42));
  assert.ok(statuses.some((status) => status.phase === "ready"));
  const broken = fakeUpdater({ failDownload: true });
  const second = controller({ updater: broken, answers: [0] });
  assert.equal(await second.api.check(), "error");
  assert.equal(broken.autoInstallOnAppQuit, false);
  assert.equal(second.statuses.at(-1).phase, "idle");
});

test("pembaruan: pilih 'Install when I quit' tidak menutup aplikasi", async () => {
  const updater = fakeUpdater();
  const { api, quits } = controller({ updater, answers: [0, 1] });
  assert.equal(await api.check(), "downloaded");
  assert.equal(updater.quitHandlerAdded, true);
  assert.equal(quits.length, 0);
});

test("pembaruan: galat jaringan diam saat otomatis, dilaporkan saat manual, dan tidak menumpuk pemeriksaan", async () => {
  const updater = fakeUpdater({ fail: true });
  const { api, informed } = controller({ updater });
  assert.equal(await api.check(), "error");
  assert.equal(informed.length, 0);
  assert.equal(await api.check({ manual: true }), "error");
  assert.match(informed[0].message, /Could not check/);
  let release;
  const slow = fakeUpdater();
  slow.checkForUpdates = () => new Promise((resolve) => (release = () => resolve(null)));
  const second = controller({ updater: slow });
  const first = second.api.check();
  assert.equal(await second.api.check(), "busy");
  release();
  assert.equal(await first, "current");
});

test("menu tray memuat 'Check for Updates…' hanya bila disediakan", () => {
  const labels = (options) => trayMenuTemplate({ windowVisible: true, onOpen() {}, onClose() {}, onQuit() {}, ...options }).map((item) => item.label).filter(Boolean);
  assert.deepEqual(labels({}), ["Works: idle", "Open Works", "Close Window", "Quit"]);
  assert.deepEqual(labels({ onCheckUpdates() {} }), ["Works: idle", "Open Works", "Close Window", "Check for Updates…", "Quit"]);
});

test("tema: pilihan valid, bawaan System, dan resolusi mengikuti OS hanya untuk System", () => {
  assert.deepEqual(THEME_CHOICES, ["system", "light", "dark", "tasku-light"]);
  assert.equal(normalizeThemeChoice("dark"), "dark");
  for (const bad of [undefined, null, "sepia", 3, {}]) assert.equal(normalizeThemeChoice(bad), "system");
  assert.equal(resolveTheme("system", true), "dark");
  assert.equal(resolveTheme("system", false), "light");
  assert.equal(resolveTheme("light", true), "light");
  assert.equal(resolveTheme("dark", false), "dark");
});

test("tema: warna latar jendela sama dengan token UI (dark #0a0a0a, light #ffffff)", () => {
  assert.equal(THEME_COLORS.dark.background, "#0a0a0a");
  assert.equal(THEME_COLORS.light.background, "#ffffff");
  assert.equal(windowBackground("dark", false), "#0a0a0a");
  assert.equal(windowBackground("light", true), "#ffffff");
  assert.equal(windowBackground("system", true), "#0a0a0a");
  assert.equal(windowBackground("system", false), "#ffffff");
});

test("tema: splash memakai warna token dan men-escape pesan", () => {
  const dark = splashHtml("Starting Works…", "detail", "dark");
  assert.ok(dark.startsWith("data:text/html"));
  assert.match(decodeURIComponent(dark), /background:#0a0a0a/);
  assert.match(decodeURIComponent(splashHtml("x", "y", "light")), /background:#ffffff/);
  const hostile = decodeURIComponent(splashHtml("<img src=x onerror=alert(1)>", "<b>&", "dark"));
  assert.ok(!hostile.includes("<img"));
  assert.ok(hostile.includes("&lt;img"));
});

test("splash: logo W sama dengan assets/icon.svg (path, goresan, gradien)", () => {
  const icon = readFileSync(new URL("../assets/icon.svg", import.meta.url), "utf8");
  assert.equal(icon.match(/<path d="([^"]+)"/)[1], LOGO_W_PATH);
  const html = decodeURIComponent(splashHtml("x", "", "light"));
  assert.ok(html.includes(`<path d="${LOGO_W_PATH}"`));
  for (const piece of ['stroke-width="112"', 'rx="230"', 'stop-color="#0a84ff"', 'stop-color="#0066d6"', 'stroke-linecap="round"']) {
    assert.ok(icon.includes(piece) && html.includes(piece), piece);
  }
});

test("splash: animasi 1,2 dtk, reduced motion = denyut, fade keluar 250 ms, galat diam, terang + gelap", () => {
  assert.equal(SPLASH_FADE_MS, 250);
  for (const theme of ["light", "dark", "tasku-light"]) {
    const html = decodeURIComponent(splashHtml("Starting Works…", "d", theme));
    assert.match(html, new RegExp(`background:${THEME_COLORS[theme].background}`));
    assert.match(html, /animation:wspin 1\.2s/);
    assert.match(html, /translateY\(-14px\) rotateY\(180deg\)/);
    assert.match(html, /@media \(prefers-reduced-motion:reduce\)\{\.logo\{animation:wpulse 1\.2s/);
    assert.match(html, /main\{[^}]*transition:opacity 250ms/);
    assert.match(html, /body\.out main\{opacity:0\}/);
  }
  const failed = decodeURIComponent(splashHtml("Works could not start", "e", "dark", true));
  assert.ok(!/\.logo\{[^}]*animation:wspin/.test(failed));
  assert.match(failed, /\.logo\{[^}]*opacity:\.5/);
});

test("splash: CSP lewat meta, tanpa skrip dan jaringan; CSP aplikasi utama tidak memuat style splash", () => {
  const html = decodeURIComponent(splashHtml("x", "y", "dark"));
  assert.ok(html.includes(`<meta http-equiv="Content-Security-Policy" content="${SPLASH_CSP}">`));
  assert.ok(html.indexOf("Content-Security-Policy") < html.indexOf("<style>"));
  assert.ok(!/<script|<img|<link|<iframe|src=/i.test(html));
  assert.match(SPLASH_CSP, /^default-src 'none'; /);
  assert.ok(!/script-src|connect-src/.test(SPLASH_CSP));
  assert.equal(buildCsp({ backendOrigin: ORIGIN }).includes("img-src 'self' data: blob:"), true);
});

test("tema: pilihan tersimpan di desktop-state.json, nilai rusak jatuh ke System", () => {
  const dir = mkdtempSync(join(tmpdir(), "works-theme-"));
  const path = join(dir, "desktop-state.json");
  assert.equal(loadState(path).theme, "system");
  saveState(path, { ...loadState(path), theme: "dark" });
  assert.equal(loadState(path).theme, "dark");
  assert.equal(JSON.parse(readFileSync(path, "utf8")).theme, "dark");
  writeFileSync(path, JSON.stringify({ theme: "sepia", trayHintShown: true }));
  const state = loadState(path);
  assert.equal(state.theme, "system");
  assert.equal(state.trayHintShown, true);
  assert.equal(DEFAULT_STATE.theme, "system");
});

test("jendela: bilah judul bawaan Windows disembunyikan dan tombol jendela asli menempel di toolbar", () => {
  assert.equal(TOOLBAR_HEIGHT, 48); // sama dengan min-h-12 pada AppToolbar di UI
  const dark = windowChrome("win32", "dark");
  assert.equal(dark.titleBarStyle, "hidden");
  assert.deepEqual(dark.titleBarOverlay, { color: "#0a0a0a", symbolColor: "#f0f0f0", height: 48 });
  const light = windowChrome("win32", "light");
  assert.deepEqual(light.titleBarOverlay, { color: "#ffffff", symbolColor: "#0a0a0a", height: 48 });
});

test("jendela: platform lain tetap memakai bilah judul bawaan (Windows saja yang didukung)", () => {
  for (const platform of ["darwin", "linux"]) assert.deepEqual(windowChrome(platform, "dark"), {});
});

test("jendela: warna overlay mengikuti tema dan sama dengan latar toolbar", () => {
  assert.equal(titleBarOverlay("dark").color, THEME_COLORS.dark.background);
  assert.equal(titleBarOverlay("light").color, THEME_COLORS.light.background);
  assert.equal(titleBarOverlay("dark").symbolColor, THEME_COLORS.dark.foreground);
  assert.equal(titleBarOverlay("light").symbolColor, THEME_COLORS.light.foreground);
});

test("jendela: splash tanpa bilah judul tetap bisa digeser (wilayah drag setinggi toolbar)", () => {
  const html = decodeURIComponent(splashHtml("Starting", "x", "dark"));
  assert.match(html, /-webkit-app-region:drag/);
  assert.match(html, /height:48px/);
});

const flattenMenu = (items) => items.flatMap((item) => [item, ...(item.submenu ? flattenMenu(item.submenu) : [])]);

test("menu aplikasi: build terpaket tidak memuat alat pengembang; build dev memuatnya", () => {
  const packaged = flattenMenu(appMenuTemplate({ isPackaged: true, send: () => undefined }));
  const dev = flattenMenu(appMenuTemplate({ isPackaged: false, send: () => undefined }));
  assert.ok(!packaged.some((item) => item.role === "toggleDevTools" || item.role === "forceReload" || item.role === "reload"));
  assert.ok(dev.some((item) => item.role === "toggleDevTools"));
});

test("menu aplikasi: bagian baku; tiap perintah registri bertanda menu muncul dengan akselerator registri dan mengirim perintahnya", () => {
  const sent = [];
  const template = appMenuTemplate({ isPackaged: true, send: (command) => sent.push(command) });
  assert.deepEqual(template.map((item) => item.label), ["File", "Edit", "View", "Go", "Window", "Help"]);
  const items = flattenMenu(template);
  const flagged = APP_COMMANDS.filter((entry) => entry.menu);
  assert.deepEqual([...MENU_COMMANDS], flagged.map((entry) => entry.command));
  assert.ok(flagged.length >= 8);
  for (const entry of flagged) {
    const item = items.find((candidate) => candidate.label === entry.label);
    assert.ok(item, `menu tanpa ${entry.command}`);
    assert.equal(item.accelerator, toAccelerator(entry.combo));
    // Tombol ditangani registry UI; menu hanya menampilkannya, supaya satu penekanan tidak menjalankan perintah dua kali.
    assert.equal(item.registerAccelerator, false);
    item.click();
  }
  assert.deepEqual(sent, flagged.map((entry) => entry.command));
  assert.equal(toAccelerator("mod+\\"), "CommandOrControl+\\");
  assert.equal(toAccelerator("mod+k"), "CommandOrControl+K");
});

test("menu aplikasi: Help memuat Keyboard Shortcuts, separator, lalu About dan Check for Updates bila penangannya ada", () => {
  const help = (options) => appMenuTemplate({ isPackaged: true, send: () => undefined, ...options }).find((item) => item.label === "Help").submenu.map((item) => item.label ?? item.type);
  assert.deepEqual(help({}), ["Keyboard Shortcuts"]);
  assert.deepEqual(help({ onAbout: () => undefined, onCheckUpdates: () => undefined }), ["Keyboard Shortcuts", "separator", "About Works", "Check for Updates…"]);
});

test("menu klik kanan: kolom isian memuat Cut/Copy/Paste/Select All; Cut dan Copy mati tanpa seleksi", () => {
  const actions = { replaceMisspelling: () => undefined, addToDictionary: () => undefined };
  const menu = contextMenuTemplate({ isEditable: true, selectionText: "", editFlags: { canCut: true, canCopy: true, canPaste: true, canSelectAll: true } }, actions);
  assert.deepEqual(menu.filter((item) => item.role).map((item) => item.role), ["cut", "copy", "paste", "selectAll"]);
  assert.equal(menu.find((item) => item.role === "cut").enabled, false);
  assert.equal(menu.find((item) => item.role === "paste").enabled, true);
  const selected = contextMenuTemplate({ isEditable: true, selectionText: "abc" }, actions);
  assert.equal(selected.find((item) => item.role === "copy").enabled, true);
});

test("menu klik kanan: kata salah eja menampilkan saran (maks 5) dan Add to Dictionary di atas", () => {
  const replaced = [];
  const added = [];
  const menu = contextMenuTemplate(
    { isEditable: true, misspelledWord: "helo", dictionarySuggestions: ["hello", "help", "hero", "held", "helm", "heel"] },
    { replaceMisspelling: (word) => replaced.push(word), addToDictionary: (word) => added.push(word) },
  );
  assert.deepEqual(menu.slice(0, 5).map((item) => item.label), ["hello", "help", "hero", "held", "helm"]);
  menu[0].click();
  menu.find((item) => item.label === "Add to Dictionary").click();
  assert.deepEqual(replaced, ["hello"]);
  assert.deepEqual(added, ["helo"]);
  const none = contextMenuTemplate({ isEditable: true, misspelledWord: "zzqx", dictionarySuggestions: [] }, { replaceMisspelling: () => undefined, addToDictionary: () => undefined });
  assert.equal(none[0].label, "No Suggestions");
  assert.equal(none[0].enabled, false);
});

test("menu klik kanan: teks yang dipilih di luar kolom isian hanya Copy dan Select All; tanpa konteks kosong; ejaan en-US + id", () => {
  const actions = { replaceMisspelling: () => undefined, addToDictionary: () => undefined };
  assert.deepEqual(contextMenuTemplate({ isEditable: false, selectionText: "x" }, actions).filter((item) => item.role).map((item) => item.role), ["copy", "selectAll"]);
  assert.deepEqual(contextMenuTemplate({ isEditable: false, selectionText: "" }, actions), []);
  assert.deepEqual([...SPELLCHECK_LANGUAGES], ["en-US", "id"]);
});

const SCREEN = { x: 0, y: 0, width: 1920, height: 1040 };
const SECOND = { x: 1920, y: 0, width: 1280, height: 1000 };

test("jendela: keadaan tersimpan yang rusak jatuh ke bawaan; ukuran minimum 720 x 500", () => {
  assert.equal(normalizeWindowState(null), null);
  assert.equal(normalizeWindowState({ width: "x", height: 1 }), null);
  assert.deepEqual(resolveWindowBounds(undefined, [SCREEN]), { ...DEFAULT_WINDOW, maximized: false });
  assert.deepEqual(resolveWindowBounds({ width: 100, height: 100, x: 10, y: 10 }, [SCREEN]), { width: MIN_WINDOW.width, height: MIN_WINDOW.height, x: 10, y: 10, maximized: false });
});

test("jendela: posisi dan maximize dipulihkan bila masih terlihat di layar yang ada", () => {
  const saved = { x: 2000, y: 100, width: 1000, height: 700, maximized: true };
  assert.deepEqual(resolveWindowBounds(saved, [SCREEN, SECOND]), { ...saved });
});

test("jendela: monitor dicabut atau posisi di luar layar -> posisi dibuang (tengah), ukuran dipangkas ke layar terbesar", () => {
  const saved = { x: 2000, y: 100, width: 3000, height: 2000, maximized: false };
  assert.deepEqual(resolveWindowBounds(saved, [SCREEN]), { width: 1920, height: 1040, maximized: false });
  assert.equal(resolveWindowBounds({ x: -5000, y: 0, width: 800, height: 600 }, [SCREEN]).x, undefined);
  assert.equal(resolveWindowBounds({ x: 0, y: 5000, width: 800, height: 600 }, [SCREEN]).y, undefined);
  assert.equal(resolveWindowBounds({ x: 1900, y: 10, width: 800, height: 600 }, [SCREEN]).x, undefined); // hanya 20 px terlihat
});

test("jendela: disimpan di desktop-state.json lewat normalizeState", () => {
  const dir = mkdtempSync(join(tmpdir(), "works-window-"));
  const path = join(dir, "desktop-state.json");
  saveState(path, { ...DEFAULT_STATE, window: { x: 5, y: 6, width: 900, height: 600, maximized: false } });
  assert.deepEqual(loadState(path).window, { x: 5, y: 6, width: 900, height: 600, maximized: false });
  assert.equal(loadState(join(dir, "none.json")).window, null);
});

test("ikon (14.4-e): .ico memuat 16-256, PNG tray 16 dan 32 ada, dan semuanya PNG sah", () => {
  const assets = join(import.meta.dirname, "..", "assets");
  const ico = readFileSync(join(assets, "icon.ico"));
  assert.equal(ico.readUInt16LE(2), 1);
  const count = ico.readUInt16LE(4);
  const sizes = Array.from({ length: count }, (_, index) => ico[6 + index * 16] || 256);
  assert.deepEqual(sizes, [16, 24, 32, 48, 64, 128, 256]);
  const pngSize = (buffer) => [buffer.readUInt32BE(16), buffer.readUInt32BE(20)];
  for (let index = 0; index < count; index += 1) {
    const entry = 6 + index * 16;
    const image = ico.subarray(ico.readUInt32LE(entry + 12), ico.readUInt32LE(entry + 12) + ico.readUInt32LE(entry + 8));
    assert.deepEqual([...image.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
    assert.deepEqual(pngSize(image), [sizes[index], sizes[index]]);
  }
  assert.deepEqual(pngSize(readFileSync(join(assets, "tray-16.png"))), [16, 16]);
  assert.deepEqual(pngSize(readFileSync(join(assets, "tray-32.png"))), [32, 32]);
  assert.deepEqual(pngSize(readFileSync(join(assets, "icon.png"))), [256, 256]);
});

test("jendela: perubahan kecil akibat pembulatan DPI tidak menulis ulang keadaan (jendela tidak tumbuh tiap restart)", () => {
  const base = { x: 100, y: 50, width: 1000, height: 700, maximized: false };
  assert.equal(windowChanged(null, base), true);
  assert.equal(windowChanged(base, { ...base, width: 1006, height: 707 }), true, "6 px melewati toleransi 4 px");
  assert.equal(windowChanged(base, { ...base, width: 1003, height: 702 }), false);
  assert.equal(windowChanged(base, { ...base }), false);
  assert.equal(windowChanged(base, { ...base, x: 130 }), true);
  assert.equal(windowChanged(base, { ...base, maximized: true }), true);
});

test("menu tray: 'Waiting for You (N)' muncul hanya bila ada yang menunggu dan membuka tab Activity", () => {
  const calls = [];
  const base = { windowVisible: true, onOpen() {}, onClose() {}, onQuit() {}, onOpenActivity: () => calls.push("activity") };
  const labels = (options) => trayMenuTemplate({ ...base, ...options }).map((item) => item.label).filter(Boolean);
  assert.deepEqual(labels({}), ["Works: idle", "Open Works", "Close Window", "Quit"]);
  assert.deepEqual(labels({ waitingCount: 0 }), ["Works: idle", "Open Works", "Close Window", "Quit"]);
  assert.deepEqual(labels({ waitingCount: 3 }), ["Works: 3 waiting", "Open Works", "Waiting for You (3)", "Close Window", "Quit"]);
  assert.deepEqual(labels({ waitingCount: -1 }), ["Works: idle", "Open Works", "Close Window", "Quit"]);
  assert.deepEqual(labels({ waitingCount: 2, onOpenActivity: undefined }), ["Works: 2 waiting", "Open Works", "Close Window", "Quit"]);
  trayMenuTemplate({ ...base, waitingCount: 1 }).find((item) => item.label === "Waiting for You (1)").click();
  assert.deepEqual(calls, ["activity"]);
});

test("menu tray 31.5: baris status, info automations, dan Remote access untuk semua kombinasi", () => {
  const calls = [];
  const base = { windowVisible: true, onOpen() {}, onClose() {}, onQuit() {}, onOpenActivity() {}, onTogglePause() {}, onOpenRemote: () => calls.push("remote") };
  const labels = (options) => trayMenuTemplate({ ...base, ...options }).map((item) => item.label).filter(Boolean);
  const tail = ["Close Window", "Quit"];
  assert.deepEqual(labels({ remoteOn: false }), ["Works: idle", "Open Works", "Pause Automations", "Automations: active", "Remote access: off", ...tail]);
  assert.deepEqual(labels({ runningCount: 2 })[0], "Works: 2 running");
  assert.deepEqual(labels({ waitingCount: 1 })[0], "Works: 1 waiting");
  assert.deepEqual(labels({ runningCount: 2, waitingCount: 1 }).slice(0, 3), ["Works: 2 running · 1 waiting", "Open Works", "Waiting for You (1)"]);
  assert.ok(labels({ paused: true }).includes("Automations: paused"));
  assert.deepEqual(labels({ remoteOn: true }).filter((l) => l.startsWith("Remote")), ["Remote access: on"]);
  for (const unknown of [undefined, null, "yes"]) assert.equal(labels({ remoteOn: unknown }).some((l) => l.startsWith("Remote")), false);
  assert.equal(labels({ onTogglePause: undefined }).some((l) => l.startsWith("Automations") || l === "Pause Automations"), false);
  for (const bad of [-1, 1.5, "3", NaN, null]) assert.equal(labels({ runningCount: bad, waitingCount: bad })[0], "Works: idle");
  const template = (options) => trayMenuTemplate({ ...base, ...options });
  const row = (options, label) => template(options).find((item) => item.label === label);
  // info tidak bisa diklik; Remote hanya bisa diklik bila rute ada
  for (const label of ["Works: idle", "Automations: active"]) assert.deepEqual([row({}, label).enabled, row({}, label).click], [false, undefined]);
  row({ remoteOn: true }, "Remote access: on").click();
  assert.deepEqual(calls, ["remote"]);
  assert.equal(row({ remoteOn: true, onOpenRemote: undefined }, "Remote access: on").enabled, false);
  // tanpa handler opsional: hanya Works status, Open, Close, Quit
  assert.deepEqual(trayMenuTemplate({ windowVisible: true, onOpen() {}, onClose() {}, onQuit() {} }).map((item) => item.label).filter(Boolean), ["Works: idle", "Open Works", "Close Window", "Quit"]);
  // hanya angka dan teks tetap: label tidak pernah memuat data pengguna
  assert.ok(labels({ runningCount: 2, waitingCount: 1, remoteOn: true, paused: true }).every((l) => /^[A-Za-z0-9 :·()…]+$/.test(l)));
});

test("runningCountFrom membaca total dari ?status=running", () => {
  assert.equal(runningCountFrom({ items: [], total: 3 }), 3);
  for (const bad of [undefined, null, {}, { total: "2" }, { total: -1 }, { total: 1.5 }]) assert.equal(runningCountFrom(bad), 0);
});

test("hitungan waiting dari respons backend dan tooltip tray", () => {
  assert.equal(waitingCountFrom({ items: [], waiting_count: 4 }), 4);
  for (const bad of [undefined, null, {}, { waiting_count: "2" }, { waiting_count: -1 }, { waiting_count: 1.5 }]) assert.equal(waitingCountFrom(bad), 0);
  assert.equal(inboxCountFrom({ count: 3, items: [] }), 3);
  for (const bad of [undefined, null, {}, { count: "2" }, { count: 0 }, { count: -1 }]) assert.equal(inboxCountFrom(bad), 0);
  assert.equal(trayTooltip(), "Works");
  assert.equal(trayTooltip({ waitingCount: 2 }), "Works - 2 waiting for you");
  assert.equal(trayTooltip({ remoteOn: true }), "Works (remote access on)");
  assert.equal(trayTooltip({ remoteOn: true, waitingCount: 1 }), "Works (remote access on) - 1 waiting for you");
});

// --- 3.9: IPC jalur ---------------------------------------------------------------------------------------------------------------
test("path-ipc: validatePath menolak non-string, relatif, UNC, NUL, tidak ada, dan berkas untuk folder", () => {
  const dir = mkdtempSync(join(tmpdir(), "works-pipc-"));
  const file = join(dir, "a.txt");
  writeFileSync(file, "x");
  assert.equal(validatePath(dir), dir);
  assert.equal(validatePath(file, "file"), file);
  for (const bad of [undefined, null, 5, {}, [], "", "rel/dir", "..", "\\server\share", "//host/x", "\\?\C:\\", dir + " ", join(dir, "nope"), "x".repeat(5000)]) assert.throws(() => validatePath(bad), undefined, JSON.stringify(bad));
  assert.throws(() => validatePath(file), /bukan folder/);
  assert.throws(() => validatePath(dir, "file"), /bukan berkas/);
});

test("path-ipc: openFolder memvalidasi lalu memanggil shell.openPath dengan jalur itu saja", async () => {
  const dir = mkdtempSync(join(tmpdir(), "works-pipc-"));
  const calls = [];
  const deps = { shell: { openPath: async (p) => (calls.push(p), "") } };
  assert.equal(await openFolder(deps, dir), "");
  assert.deepEqual(calls, [dir]);
  assert.throws(() => openFolder(deps, "relatif"), /absolut/);
  assert.equal(calls.length, 1);
});

test("path-ipc: openFolder/openTerminal tanpa argumen memakai deps.home (proses utama); null, kosong, home tak sah ditolak", async () => {
  const home = mkdtempSync(join(tmpdir(), "works-pipc-home-"));
  const calls = [];
  const deps = { home, platform: "win32", shell: { openPath: async (p) => (calls.push(p), "") }, spawn: (c, a, o) => (calls.push(o.cwd), { pid: 2, on() {}, unref() {} }) };
  assert.equal(await openFolder(deps, undefined), "");
  assert.deepEqual(openTerminal(deps, undefined), { pid: 2 });
  assert.deepEqual(calls, [home, home]);
  for (const bad of [null, "", 5, {}]) {
    assert.throws(() => openFolder(deps, bad), undefined, JSON.stringify(bad));
    assert.throws(() => openTerminal(deps, bad), undefined, JSON.stringify(bad));
  }
  assert.throws(() => openFolder({ ...deps, home: undefined }, undefined), /tidak valid/);
  assert.equal(calls.length, 2);
});

test("path-ipc: openTerminal tidak pernah menaruh jalur di argumen; jalur ' ; $ & spasi lewat cwd/env sebagai data", () => {
  if (process.platform !== "win32") return;
  const base = mkdtempSync(join(tmpdir(), "works-pipc-"));
  for (const name of ["a'b", "a;b", "a$env_x", "a&b", "a b", "a`b", "a(b)"]) {
    const dir = join(base, name);
    mkdirSync(dir);
    let seen;
    const deps = { platform: "win32", spawn: (cmd, args, opts) => ((seen = { cmd, args, opts }), { pid: 1, on() {}, unref() {} }) };
    assert.deepEqual(openTerminal(deps, dir), { pid: 1 });
    assert.equal(seen.cmd, "cmd.exe");
    assert.deepEqual(seen.args, ["/d", "/c", "start", "", "powershell.exe", ...TERMINAL_ARGS]);
    assert.ok(!seen.args.join(" ").includes(name), "jalur tidak boleh ada di argumen");
    assert.equal(seen.opts.cwd, dir);
    assert.equal(seen.opts.env.WORKS_CWD, dir);
    assert.equal(seen.opts.shell, false);
    assert.equal(seen.opts.windowsHide, true); // hanya cmd perantara; jendela PowerShell dibuat `start`
  }
  assert.throws(() => openTerminal({ platform: "win32", spawn: () => assert.fail("tidak boleh spawn") }, "relatif"), /absolut/);
  assert.throws(() => openTerminal({ platform: "linux", spawn: () => assert.fail("tidak boleh spawn") }, base), /Windows/);
});

test("path-ipc: PowerShell nyata menerima jalur berbahaya sebagai data (tanpa perintah lain jalan)", () => {
  if (process.platform !== "win32") return;
  const base = mkdtempSync(join(tmpdir(), "works-pipc-"));
  const marker = join(base, "PWNED");
  for (const name of ["a'; New-Item -ItemType File -Path PWNED; '", "a;New-Item PWNED", "a$(New-Item PWNED)", "a&New-Item PWNED"]) {
    const dir = join(base, name.replace(/[<>:"|?*]/g, "_"));
    mkdirSync(dir, { recursive: true });
    const out = execFileSync("powershell.exe", ["-NoProfile", "-Command", "Set-Location -LiteralPath $env:WORKS_CWD; (Get-Location).Path"], { cwd: dir, env: { ...process.env, WORKS_CWD: dir } }).toString().trim();
    assert.equal(out, dir);
  }
  assert.ok(!existsSync(marker) && !existsSync(join(base, "a'; New-Item -ItemType File -Path PWNED; '", "PWNED")), "tidak ada perintah tambahan yang jalan");
});

test("path-ipc: pickFolder/pickFile memakai opsi tetap, filter hanya kunci dikenal, hasil batal = null", async () => {
  const dir = mkdtempSync(join(tmpdir(), "works-pipc-"));
  const seen = [];
  const dialog = { showOpenDialog: async (_w, opts) => (seen.push(opts), seen.length === 3 ? { canceled: true, filePaths: [] } : { canceled: false, filePaths: ["D:\dipilih"] }) };
  assert.equal(await pickFolder({ dialog }, dir), "D:\dipilih");
  assert.deepEqual(seen[0], { properties: ["openDirectory"], defaultPath: dir });
  assert.equal(await pickFolder({ dialog }, { evil: true }), "D:\dipilih");
  assert.equal(seen[1].defaultPath, undefined);
  assert.equal(await pickFile({ dialog }, "documents"), null);
  assert.deepEqual(seen[2].properties, ["openFile"]);
  assert.deepEqual(seen[2].filters, FILE_FILTERS.documents);
  await assert.rejects(() => pickFile({ dialog }, { name: "x", extensions: ["*"] }), /filter/);
  await assert.rejects(() => pickFile({ dialog }, "__proto__"), /filter/);
  assert.equal(seen.length, 3);
});

test("jam tenang: dalam rentang, melewati tengah malam, di luar rentang, mati, from == to", () => {
  const at = (h, m = 0) => new Date(2026, 10, 12, h, m);
  const day = { enabled: true, from: "09:00", to: "17:00" };
  assert.equal(isQuietNow(day, at(9, 0)), true, "batas awal termasuk");
  assert.equal(isQuietNow(day, at(12)), true);
  assert.equal(isQuietNow(day, at(17, 0)), false, "batas akhir tidak termasuk");
  assert.equal(isQuietNow(day, at(8, 59)), false);
  const night = { enabled: true, from: "22:00", to: "07:00" };
  for (const [h, m] of [[22, 0], [23, 59], [0, 0], [3, 30], [6, 59]]) assert.equal(isQuietNow(night, at(h, m)), true, `${h}:${m}`);
  for (const [h, m] of [[7, 0], [12, 0], [21, 59]]) assert.equal(isQuietNow(night, at(h, m)), false, `${h}:${m}`);
  assert.equal(isQuietNow({ ...night, enabled: false }, at(23)), false);
  assert.equal(isQuietNow({ enabled: true, from: "08:00", to: "08:00" }, at(8)), false);
  assert.equal(isQuietNow(undefined, at(23)), false);
});

test("shouldShowNotification: jam tenang membisukan notifikasi OS, kategori dan fokus tetap berlaku", () => {
  const settings = { ...DEFAULT_SETTINGS, notifyOnlyUnfocused: false, quietHours: { enabled: true, from: "22:00", to: "07:00" } };
  assert.equal(shouldShowNotification(settings, "response_done", false, new Date(2026, 10, 12, 23)), false);
  assert.equal(shouldShowNotification(settings, "response_done", false, new Date(2026, 10, 12, 12)), true);
  assert.equal(shouldShowNotification({ ...settings, quietHours: { ...settings.quietHours, enabled: false } }, "response_done", false, new Date(2026, 10, 12, 23)), true);
  assert.equal(shouldShowNotification(settings, "inbox", false, new Date(2026, 10, 12, 12)), false, "inbox mati bawaan");
});

test("izin: local-fonts hanya untuk origin tepercaya; izin lain tetap ditolak", () => {
  const trusted = (url) => url.startsWith("app://works/");
  assert.equal(permissionAllowed("local-fonts", "app://works/index.html", trusted), true);
  assert.equal(permissionAllowed("local-fonts", "https://example.com/", trusted), false);
  assert.equal(permissionAllowed("local-fonts", "", trusted), false);
  assert.equal(permissionAllowed("geolocation", "app://works/", trusted), false);
  assert.equal(permissionAllowed("fullscreen", "app://works/", trusted), true);
});

test("pembaruan: status melewati checking -> downloading (byte) -> ready -> installing, dan getStatus mengikuti", async () => {
  const updater = fakeUpdater();
  let finish;
  updater.downloadUpdate = () => new Promise((resolveDownload) => (finish = resolveDownload)); // unduhan tertahan agar progres bisa disisipkan
  const { api, statuses, quits } = controller({ updater, answers: [0, 0] });
  assert.deepEqual(api.getStatus(), { phase: "idle" });
  const pending = api.check({ manual: true });
  assert.equal(api.getStatus().phase, "checking");
  await new Promise((resolveWait) => setTimeout(resolveWait, 0));
  updater.handlers["download-progress"]({ percent: 50.2, transferred: 5_242_880, total: 10_485_760 });
  assert.deepEqual(api.getStatus(), { phase: "downloading", percent: 50, transferred: 5_242_880, total: 10_485_760, version: "1.1.0" });
  finish();
  await pending; // dialog "ready" dijawab 0 = Restart and install
  assert.deepEqual(statuses.map((status) => status.phase), ["checking", "idle", "downloading", "downloading", "ready", "installing"]);
  assert.equal(api.getStatus().phase, "installing");
  assert.deepEqual(quits, [{ install: true }]);
  assert.equal(await api.installReady(), false); // sudah installing: tombol Settings tidak memicu dua kali
});

test("pembaruan: installReady ditolak bila belum ready; dibatalkan = kembali ready; periksa gagal/versi sama = kembali idle", async () => {
  const idle = controller({ updater: fakeUpdater({ version: "1.0.0" }) });
  assert.equal(await idle.api.installReady(), false);
  assert.deepEqual(idle.quits, []);
  await idle.api.check();
  assert.deepEqual(idle.api.getStatus(), { phase: "idle", upToDate: true }); // cek terakhir: tidak ada versi baru
  const failed = controller({ updater: fakeUpdater({ fail: true }) });
  assert.equal(await failed.api.check(), "error");
  assert.equal(failed.api.getStatus().phase, "idle");
  const updater = fakeUpdater();
  const cancel = createUpdateController({ updater, feedUrl: "https://u.example/w/", currentVersion: "1.0.0", ask: async () => 0, inform: async () => {}, requestQuit: async () => false });
  await cancel.check(); // Download -> Restart dan install -> requestQuit dibatalkan
  assert.equal(cancel.getStatus().phase, "ready");
  assert.equal(await cancel.installReady(), false);
  assert.equal(cancel.getStatus().phase, "ready");
});

test("pembaruan: sesudah unduhan selesai, pemeriksaan berkala tidak menanyakan lagi dan tidak menimpa status ready", async () => {
  const updater = fakeUpdater();
  const { api, asked } = controller({ updater, answers: [0, 1] }); // Download, lalu "Install when I quit"
  assert.equal(await api.check(), "downloaded");
  assert.equal(api.getStatus().phase, "ready");
  const callsBefore = updater.calls.length;
  assert.equal(await api.check(), "busy"); // pemeriksaan otomatis 6 jam sekali
  assert.equal(await api.check({ manual: true }), "busy");
  assert.equal(asked.length, 2, "tidak ada dialog baru");
  assert.equal(updater.calls.length, callsBefore, "tidak menghubungi feed lagi");
  assert.equal(api.getStatus().phase, "ready");
});

test("jendela: overlay redup = campuran solid dengan hitam beralfa --overlay (terkunci ke styles.css)", () => {
  const css = readFileSync(new URL("../../ui/src/styles.css", import.meta.url), "utf8");
  const alphas = [...css.matchAll(/--overlay:\s*rgba\(0,\s*0,\s*0,\s*([\d.]+)\)/g)].map((m) => Number(m[1]));
  assert.deepEqual(alphas, [DIM_ALPHA.dark, DIM_ALPHA.light, DIM_ALPHA["tasku-light"]]); // urutan blok di berkas: dark, light, tasku-light
  assert.deepEqual(titleBarOverlay("light", true), { color: "#999999", symbolColor: "#060606", height: 48 });
  assert.deepEqual(titleBarOverlay("dark", true), { color: "#030303", symbolColor: "#434343", height: 48 });
  assert.deepEqual(titleBarOverlay("dark", false), titleBarOverlay("dark"));
});

test("tema Tasku light: dikenali, terang untuk nativeTheme, warna jendela krem dan simbol gelap", () => {
  assert.ok(THEME_CHOICES.includes("tasku-light"));
  assert.equal(normalizeThemeChoice("tasku-light"), "tasku-light");
  assert.equal(resolveTheme("tasku-light", true), "tasku-light"); // OS gelap tidak memengaruhi pilihan manual
  assert.equal(nativeThemeSource("tasku-light"), "light");
  assert.equal(nativeThemeSource("dark"), "dark");
  assert.equal(windowBackground("tasku-light", true), "#f3ecdc");
  assert.deepEqual(titleBarOverlay("tasku-light"), { color: "#f3ecdc", symbolColor: "#1a1610", height: 48 });
  assert.match(decodeURIComponent(splashHtml("x", "", "tasku-light")), /background:#f3ecdc/);
});

function fakeWindow() {
  const handlers = {};
  return {
    destroyed: false, minimized: false, onTop: false, closed: 0, focused: 0, shown: 0, sent: [],
    isDestroyed() { return this.destroyed; }, isMinimized() { return this.minimized; }, isVisible: () => true,
    restore() { this.minimized = false; }, focus() { this.focused += 1; }, show() { this.shown += 1; },
    setAlwaysOnTop(value) { this.onTop = value; },
    on(event, handler) { handlers[event] = handler; },
    close() { this.closed += 1; handlers.closed?.(); },
    destroy() { this.destroyed = true; },
    webContents: { send(...args) { this.sent?.push(args); }, sent: [] },
  };
}

test("side chat IPC: id tab hanya [A-Za-z0-9_-]{1,64}; yang lain ditolak", () => {
  for (const ok of ["a", "3f2b8c1e-aaaa-4bbb-8ccc-0123456789ab", "1731600000000-k3j2h1", "A_b-9", "x".repeat(64)]) assert.equal(validateTabId(ok), ok);
  for (const bad of ["", "x".repeat(65), "a/b", "..", "a b", "a;b", "<script>", "a b", "a?b=1", "a#b", null, undefined, 5, {}, ["a"]]) assert.throws(() => validateTabId(bad), /id tab tidak valid/, String(bad));
});

test("side chat IPC: open satu jendela per tab; tutup → jendela utama diberi tahu id tab", () => {
  const main = fakeWindow();
  const made = [];
  const api = createSideChatWindows({ createWindow: (id) => { const w = fakeWindow(); made.push([id, w]); return w; }, getMain: () => main });
  assert.throws(() => api.open("../x"), /id tab tidak valid/);
  assert.equal(made.length, 0);
  api.open("t1");
  api.open("t1"); // kedua: fokus, bukan jendela baru
  assert.equal(made.length, 1);
  assert.equal(made[0][1].focused, 1);
  made[0][1].close();
  assert.deepEqual(main.webContents.sent, [["side-chat:window-closed", "t1"]]);
  api.open("t1"); // setelah ditutup boleh dibuka lagi
  assert.equal(made.length, 2);
});

test("side chat IPC: set-on-top hanya dari jendela side chat; boolean wajib", () => {
  const main = fakeWindow();
  const api = createSideChatWindows({ createWindow: () => fakeWindow(), getMain: () => main });
  api.open("t1");
  assert.throws(() => api.setOnTop(main, true), /bukan jendela side chat/);
  assert.throws(() => api.setOnTop(main, "ya"), /boolean/);
});

test("side chat IPC: set-on-top berlaku untuk jendela side chat milik pengirim", () => {
  const main = fakeWindow();
  let side;
  const api = createSideChatWindows({ createWindow: () => (side = fakeWindow()), getMain: () => main });
  api.open("t9");
  assert.equal(api.setOnTop(side, true), true);
  assert.equal(side.onTop, true);
  assert.throws(() => api.setOnTop(side, 1), /boolean/);
});

test("side chat IPC: jendela utama sudah hancur → tidak ada kiriman", () => {
  const main = fakeWindow();
  let side;
  const api = createSideChatWindows({ createWindow: () => (side = fakeWindow()), getMain: () => main });
  api.open("t1");
  main.destroyed = true;
  side.close();
  assert.deepEqual(main.webContents.sent, []);
});

test("menu tray: butir 'Pause Automations' bercentang mengikuti keadaan dan hanya ada bila ada penangannya (22.6-b)", () => {
  const calls = [];
  const base = { windowVisible: true, onOpen() {}, onClose() {}, onQuit() {} };
  assert.deepEqual(trayMenuTemplate(base).filter((item) => item.type === "checkbox"), []);
  const off = trayMenuTemplate({ ...base, paused: false, onTogglePause: () => calls.push("toggle") });
  const on = trayMenuTemplate({ ...base, paused: true, onTogglePause: () => calls.push("toggle") });
  const pick = (template) => template.find((item) => item.label === "Pause Automations");
  assert.deepEqual([pick(off).type, pick(off).checked, pick(on).checked], ["checkbox", false, true]);
  assert.equal(off.at(-1).label, "Quit");
  pick(on).click();
  assert.deepEqual(calls, ["toggle"]);
});

test("system fonts IPC: argumen dari renderer ditolak eksplisit (28.3)", () => {
  assert.doesNotThrow(() => validateListSystemFontsArgs([]));
  for (const bad of [["C:\\Windows\\Fonts"], [null], [{}], ["Arial"], "raw", null]) {
    assert.throws(() => validateListSystemFontsArgs(bad), /argumen tidak diizinkan/);
  }
});

test("system fonts IPC: sanitizeFontFamilies hanya mengembalikan nama keluarga aman tanpa path atau berkas", () => {
  const cleaned = sanitizeFontFamilies([
    "  Segoe UI  ",
    "arial",
    "Arial", // duplikat case-insensitive
    "C:\\Windows\\Fonts\\arial.ttf",
    "/usr/share/fonts/DejaVu.otf",
    "Consolas.ttf",
    "Fira Code; body { color: red }",
    "Cascadia Code",
    "JetBrains Mono",
    "",
    null,
    42,
    "Bad/Name",
    "Bad\\Name",
    "A".repeat(81),
  ]);
  assert.deepEqual(cleaned, ["arial", "Cascadia Code", "JetBrains Mono", "Segoe UI"]);
});

test("system fonts IPC: createSystemFontsProvider daftar, cache TTL, dan jatuh balik aman ke [] saat gagal", async () => {
  let calls = 0;
  let clock = 1000;
  const list = createSystemFontsProvider({
    platform: "win32",
    env: { SystemRoot: "C:\\Windows" },
    now: () => clock,
    ttlMs: 10_000,
    execFile: async (cmd, args) => {
      calls += 1;
      assert.match(cmd, /powershell\.exe$/i);
      assert.ok(args.includes("-NoProfile"));
      return "Segoe UI\r\nC:\\bad\\font.ttf\r\nConsolas\r\nsegoe ui\r\n";
    },
  });
  const first = await list();
  assert.deepEqual(first, ["Consolas", "Segoe UI"]);
  first.push("Mutated");
  assert.deepEqual(await list(), ["Consolas", "Segoe UI"]); // cache + salinan defensif
  assert.equal(calls, 1);

  clock += 15_000;
  await list();
  assert.equal(calls, 2);

  // Kegagalan eksekusi -> jatuh kembali ke [] tanpa melempar galat dan tidak di-cache
  let failCalls = 0;
  const failing = createSystemFontsProvider({
    platform: "win32",
    execFile: async () => {
      failCalls += 1;
      if (failCalls === 1) throw new Error("boom");
      return "Arial\n";
    },
  });
  assert.deepEqual(await failing(), []);
  assert.deepEqual(await failing(), ["Arial"]);

  // Platform tak didukung -> []
  const unsupported = createSystemFontsProvider({ platform: "freebsd" });
  assert.deepEqual(await unsupported(), []);
  assert.equal(resolveFontCommand("freebsd"), null);
});

test("system fonts IPC: preload dan main.mjs sinkron tanpa meneruskan argumen", () => {
  const preload = readFileSync(join(import.meta.dirname, "..", "src", "preload.cjs"), "utf8");
  const main = readFileSync(join(import.meta.dirname, "..", "src", "main.mjs"), "utf8");
  assert.match(preload, /listSystemFonts:\s*\(\)\s*=>\s*ipcRenderer\.invoke\("desktop:list-system-fonts"\)/);
  assert.match(preload, /approveCard:\s*\(request\)\s*=>\s*ipcRenderer\.invoke\("desktop:approve-card", request\)/);
  assert.match(main, /ipcMain\.handle\("desktop:list-system-fonts",\s*async\s*\(event,\s*\.\.\.args\)/);
  assert.match(main, /validateListSystemFontsArgs\(args\)/);
});

test("bookmarks IPC (34.10): preload dan main.mjs sinkron, tanpa path dari renderer", () => {
  const preload = readFileSync(join(import.meta.dirname, "..", "src", "preload.cjs"), "utf8");
  const main = readFileSync(join(import.meta.dirname, "..", "src", "main.mjs"), "utf8");
  assert.match(preload, /bookmarks: Object\.fromEntries\(\["pick", "commit", "cancel", "list", "remove", "profiles", "pickProfile"\]/);
  assert.match(main, /for \(const name of \["pick", "commit", "cancel", "list", "remove", "profiles", "pickProfile"\]\) ipcMain\.handle\(`bookmarks:\$\{name\}`/);
  assert.doesNotMatch(main, /bookmarks:pick.*filePath/);
  assert.doesNotMatch(main, /bookmarks:pickProfile.*(dir|path)/i);
});

test("cookies IPC (34.14): preload dan main.mjs sinkron, tanpa path/nilai dari renderer, hanya partisi browser", () => {
  const preload = readFileSync(join(import.meta.dirname, "..", "src", "preload.cjs"), "utf8");
  const main = readFileSync(join(import.meta.dirname, "..", "src", "main.mjs"), "utf8");
  assert.match(preload, /cookies: Object\.fromEntries\(\["pick", "commit", "cancel", "status", "remove", "profiles", "pickProfile"\]/);
  assert.match(main, /for \(const name of \["pick", "commit", "cancel", "status", "remove", "profiles", "pickProfile"\]\) ipcMain\.handle\(`cookies:\$\{name\}`/);
  assert.match(main, /getSession: \(\) => session\.fromPartition\(BROWSER_PARTITION\)/);
  assert.doesNotMatch(main, /cookies:pick.*filePath/);
});

test("UI zoom: batas, langkah setengah, nilai rusak di penyimpanan, tinggi tombol jendela", () => {
  assert.deepEqual([-3, -0.5, 0, 0.5, 5].map((level) => Math.round(zoomFactor(level) * 100)), [58, 91, 100, 110, 249]);
  assert.deepEqual([-99, 99, 0.6, -0.4].map(normalizeZoomLevel), [ZOOM_MIN, ZOOM_MAX, 0.5, -0.5]);
  for (const broken of [NaN, Infinity, "2", null, undefined, {}]) assert.equal(normalizeZoomLevel(broken), 0);
  const path = join(mkdtempSync(join(tmpdir(), "works-zoom-")), "desktop-state.json");
  writeFileSync(path, JSON.stringify({ uiZoom: "besar" }));
  assert.equal(loadState(path).uiZoom, 0);
  saveState(path, { ...loadState(path), uiZoom: 2.5 });
  assert.equal(loadState(path).uiZoom, 2.5);
  assert.deepEqual([-3, 0, 5].map((level) => titleBarOverlay("light", false, level).height), [28, 48, 119]);
});

test("menu aplikasi: Ctrl+=/-/0 menjalankan UI zoom, bukan role zoom bawaan", () => {
  const calls = [];
  const items = flattenMenu(appMenuTemplate({ platform: "win32", isDev: false, onCommand: () => {}, onZoom: (direction) => calls.push(direction) }));
  assert.equal(items.some((item) => ["zoomIn", "zoomOut", "resetZoom"].includes(item.role)), false);
  for (const item of items.filter((item) => /Zoom|Actual/i.test(item.label ?? ""))) item.click();
  assert.deepEqual([...new Set(calls)].sort(), [-1, 0, 1]);
});

test("34.19f S1: restart dan Quit memakai pemeriksaan suntingan yang sama", async () => {
  const asked = [];
  const run = (action, unsaved, answer) => confirmUnsaved({ read: () => unsaved, ask: (options) => (asked.push(options), answer), action });
  assert.equal(await run("Restart", 0, 1), true);
  assert.equal(asked.length, 0);
  assert.equal(await run("Restart", 2, 1), false);
  assert.equal(await run("Restart", 2, 0), true);
  assert.equal(asked[0].title, "Restart Works");
  assert.equal(asked[0].message, "2 files have unsaved changes. Restart without saving?");
  assert.deepEqual(asked[0].buttons, ["Restart without saving", "Cancel"]);
  assert.equal(asked[0].cancelId, 1);
  // Backend mati: Save tidak bisa, tetapi Save a copy bisa membuat berkas baru (34.19).
  const dead = "To keep the changes, cancel, choose Save on the file, then Save a copy. Restart Works after that.";
  asked.length = 0;
  await confirmUnsaved({ read: () => 1, ask: (options) => (asked.push(options), 1), action: "Quit", stopped: true });
  allowUnload({ preventDefault() {} }, { approved: false, stopped: true, ask: (options) => (asked.push(options), 1) });
  assert.deepEqual(asked.map((options) => options.detail), [dead, dead]);
  assert.equal(unsavedDialogOptions(1).detail, "To keep the changes, cancel and save the file first.");
  // Halaman macet atau tanpa jendela tidak menahan apa pun.
  const keep = setInterval(() => {}, 1000);
  assert.equal(await confirmUnsaved({ read: () => new Promise(() => {}), ask: () => 1, action: "Quit", timeoutMs: 10 }), true);
  clearInterval(keep);
  assert.equal(await confirmUnsaved({ read: () => Promise.reject(new Error("x")), ask: () => 1, action: "Quit" }), true);
});

test("34.19f S2: muat ulang dengan suntingan bertanya, yang sudah disetujui diloloskan", () => {
  const run = (approved, answer) => {
    const seen = { asked: [], allowed: false };
    allowUnload({ preventDefault: () => (seen.allowed = true) }, { approved, ask: (options) => (seen.asked.push(options), answer) });
    return seen;
  };
  assert.deepEqual(run(true, 1), { asked: [], allowed: true });
  assert.equal(run(false, 1).allowed, false);
  const yes = run(false, 0);
  assert.equal(yes.allowed, true);
  assert.equal(yes.asked[0].message, "There are unsaved file changes. Reload without saving?");
  assert.deepEqual(yes.asked[0].buttons, ["Reload without saving", "Cancel"]);
});

test("descendants: PID induk yang dipakai ulang tidak membuat siklus atau keturunan palsu", () => {
  const p = (ProcessId, ParentProcessId, Born) => ({ ProcessId, ParentProcessId, Born });
  // 10 (app) -> 11 -> 12. Induk asli 10 sudah mati dan PID-nya (12) dipakai ulang oleh cucunya; 13 yatim lama yang induknya dulu ber-PID 11.
  const all = [p(10, 12, 100), p(11, 10, 200), p(12, 11, 300), p(13, 11, 50)];
  assert.deepEqual(descendants(all, 10).map((x) => x.ProcessId), [11, 12]);
});
