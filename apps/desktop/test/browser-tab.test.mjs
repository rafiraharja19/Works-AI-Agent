import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import {
  BROWSER_PARTITION,
  altArrowDirection,
  appCommandDirection,
  configureBrowserSession,
  createBrowserTabs,
  isAppShortcut,
  isDevToolsShortcut,
  isAllowedTopLevelUrl,
  isExternalScheme,
  parseBrowserUrl,
  safeHost,
  sanitizeDownloadName,
  shouldBlockRequest,
  validateBounds,
  zoneIdentifierContent,
} from "../src/browser-tab.mjs";

const TRUSTED = "app://works/";
const assertTrusted = (event) => {
  if (!String(event.senderFrame?.url ?? "").startsWith(TRUSTED)) throw new Error("pengirim tidak dipercaya");
};
const BOUNDS = { x: 0, y: 40, width: 600, height: 400 };

class FakeContents extends EventEmitter {
  constructor() {
    super();
    this.destroyedFlag = false;
    this.loaded = [];
    this.url = "";
    this.sent = [];
    this.inputs = [];
    this.navigationHistory = { canGoBack: () => false, canGoForward: () => false, goBack() {}, goForward() {} };
  }
  isDestroyed() {
    return this.destroyedFlag;
  }
  close() {
    this.destroyedFlag = true;
  }
  loadURL(url) {
    this.loaded.push(url);
    this.url = url;
    return Promise.resolve();
  }
  getURL() {
    return this.url;
  }
  getTitle() {
    return "t".repeat(500);
  }
  isLoading() {
    return false;
  }
  setWindowOpenHandler(handler) {
    this.openHandler = handler;
  }
  send(channel, ...args) {
    this.sent.push([channel, ...args]);
  }
  focus() {}
  sendInputEvent(event) {
    this.inputs.push(event);
  }
  event(url = `${TRUSTED}index.html`, parent = null) {
    return { sender: this, senderFrame: { url, parent } };
  }
}

const created = [];
class FakeView {
  constructor(options) {
    this.options = options;
    this.webContents = new FakeContents();
    this.visible = true;
    created.push(this);
  }
  setBounds(bounds) {
    this.bounds = bounds;
  }
  setVisible(visible) {
    this.visible = visible;
  }
}

function setup(overrides = {}) {
  created.length = 0;
  const added = [];
  const removed = [];
  const logs = [];
  const window = Object.assign(new EventEmitter(), { contentView: { addChildView: (v) => added.push(v), removeChildView: (v) => removed.push(v) } });
  const tabs = createBrowserTabs({
    WebContentsView: FakeView,
    session: { name: "fake" },
    getWindow: () => window,
    assertTrusted,
    openExternal() {},
    showSaveDialog: async () => ({ canceled: true }),
    files: { tempDir: "tmp", move: async () => {}, remove: async () => {}, writeStream: async () => {} },
    log: (line) => logs.push(line),
    ...overrides,
  });
  return { tabs, added, removed, logs, window, owner: new FakeContents() };
}

test("parseBrowserUrl menerima skema apa pun (34.17a) tanpa kredensial", () => {
  assert.equal(parseBrowserUrl("https://example.com/a?b=1"), "https://example.com/a?b=1");
  for (const ok of ["file:///C:/x", "javascript:alert(1)", "data:text/html,hi", "chrome://settings", "about:blank", "ftp://a.b", "mailto:a@b.c", "ms-settings:network"]) {
    assert.equal(isAllowedTopLevelUrl(ok), true, ok);
    assert.ok(parseBrowserUrl(ok));
  }
  assert.equal(isExternalScheme("mailto:a@b.c"), true);
  assert.equal(isExternalScheme("ms-settings:network"), true);
  assert.equal(isExternalScheme("tel:123"), true);
  for (const rendered of ["file:///C:/", "data:text/html,x", "view-source:https://a.b", "chrome://gpu", "javascript:1", "https://a.b", "ftp://a.b"]) assert.equal(isExternalScheme(rendered), false, rendered);
  for (const bad of ["https://u:p@example.com", "ftp://u:p@a.b", "https://", "", "not a url", `https://a.com/${"x".repeat(2100)}`, 5]) {
    assert.throws(() => parseBrowserUrl(bad), undefined, String(bad).slice(0, 30));
    assert.equal(isAllowedTopLevelUrl(bad), false);
  }
});

test("safeHost hanya mengembalikan nama host", () => {
  assert.equal(safeHost("https://a.example.com:8443/secret?q=1#x"), "a.example.com");
  assert.equal(safeHost("bukan url"), "-");
});

test("shouldBlockRequest memblok port Works untuk host apa pun dan skema berbahaya", () => {
  const ports = new Set([5555, 6666]);
  assert.equal(shouldBlockRequest("http://127.0.0.1:5555/api", ports), true);
  assert.equal(shouldBlockRequest("http://localhost:6666/", ports), true);
  assert.equal(shouldBlockRequest("ws://127.0.0.1:5555/ws", ports), true);
  assert.equal(shouldBlockRequest("http://rebind.example.com:5555/", ports), true);
  assert.equal(shouldBlockRequest("https://example.com/", ports), false);
  assert.equal(shouldBlockRequest("http://127.0.0.1:9999/", ports), false);
  assert.equal(shouldBlockRequest("file:///C:/x", ports), false); // 34.17a
  assert.equal(shouldBlockRequest("ftp://a.b/x", ports), false);
  assert.equal(shouldBlockRequest("data:text/plain,x", ports), false);
  assert.equal(shouldBlockRequest("%%%", ports), true);
});

test("sanitizeDownloadName", () => {
  assert.equal(sanitizeDownloadName("..\\..\\Windows\\evil.txt"), "evil.txt");
  assert.equal(sanitizeDownloadName("a<b>c:d|e?f*.txt"), "a_b_c_d_e_f_.txt");
  assert.equal(sanitizeDownloadName("CON"), "_CON");
  assert.equal(sanitizeDownloadName("nul.txt"), "_nul.txt");
  assert.equal(sanitizeDownloadName("invoice.pdf.exe"), "invoice_pdf.exe");
  assert.equal(sanitizeDownloadName("name.txt. . "), "name.txt");
  assert.equal(sanitizeDownloadName(""), "download");
  assert.equal(sanitizeDownloadName("..."), "download");
  assert.equal(sanitizeDownloadName("a\u202Egpj.exe"), "a_gpj.exe");
  assert.ok(sanitizeDownloadName(`${"x".repeat(400)}.pdf`).length <= 120);
});

test("zoneIdentifierContent: ZoneId=3, hanya http(s), tanpa kredensial", () => {
  const text = zoneIdentifierContent({ hostUrl: "https://u:p@dl.example.com/f.zip", referrerUrl: "https://example.com/page" });
  assert.match(text, /^\[ZoneTransfer\]\r\nZoneId=3\r\n/);
  assert.ok(text.includes("ReferrerUrl=https://example.com/page"));
  assert.ok(text.includes("HostUrl=https://dl.example.com/f.zip"));
  assert.ok(!text.includes("u:p"));
  const bad = zoneIdentifierContent({ hostUrl: "file:///C:/x", referrerUrl: "javascript:1" });
  assert.ok(!bad.includes("Url="));
});

test("isAppShortcut meneruskan pintasan Works saja", () => {
  const key = (k, extra = {}) => ({ type: "keyDown", key: k, control: true, ...extra });
  for (const k of ["w", "\\", "b", "n", "k", ",", "1", "Tab"]) assert.equal(isAppShortcut(key(k)), true, k);
  assert.equal(isAppShortcut(key("a", { shift: true })), true);
  assert.equal(isAppShortcut(key("c")), false);
  assert.equal(isAppShortcut(key("w", { alt: true })), false);
  assert.equal(isAppShortcut({ type: "keyDown", key: "w" }), false);
  assert.equal(isAppShortcut({ type: "keyUp", key: "w", control: true }), false);
});

test("validateBounds", () => {
  assert.deepEqual(validateBounds({ x: 1.4, y: 2.6, width: 10, height: 20 }), { x: 1, y: 3, width: 10, height: 20 });
  assert.throws(() => validateBounds({ x: NaN, y: 0, width: 1, height: 1 }));
  assert.throws(() => validateBounds({ x: 0, y: 0, width: 99999, height: 1 }));
  assert.throws(() => validateBounds(null));
  // 36.0d: CSS px dari renderer dikali faktor zoom UI baru dibulatkan ke DIP.
  assert.deepEqual(validateBounds({ x: 1.4, y: 100, width: 10.2, height: 20 }, 1.2 ** 5), { x: 3, y: 249, width: 25, height: 50 });
});

test("configureBrowserSession menolak semua izin dan memblok permintaan terlarang", () => {
  const calls = {};
  const handlers = {};
  const ses = {
    setPermissionRequestHandler: (fn) => (calls.request = fn),
    setPermissionCheckHandler: (fn) => (calls.check = fn),
    setDevicePermissionHandler: (fn) => (calls.device = fn),
    setDisplayMediaRequestHandler: (fn) => (calls.media = fn),
    webRequest: { onBeforeRequest: (fn) => (calls.before = fn) },
    on: (name, fn) => (handlers[name] = fn),
  };
  const downloads = [];
  configureBrowserSession(ses, { blockedPorts: () => new Set([5555]), onDownload: (...a) => downloads.push(a) });
  for (const permission of ["media", "geolocation", "notifications", "clipboard-read", "midi", "hid"]) {
    let granted = "unset";
    calls.request({}, permission, (v) => (granted = v));
    assert.equal(granted, false, permission);
    assert.equal(calls.check({}, permission), false);
  }
  assert.equal(calls.device(), false);
  let media = "unset";
  calls.media({}, (v) => (media = v));
  assert.deepEqual(media, {});
  let decision;
  calls.before({ url: "http://127.0.0.1:5555/x" }, (d) => (decision = d));
  assert.deepEqual(decision, { cancel: true });
  calls.before({ url: "https://example.com/" }, (d) => (decision = d));
  assert.deepEqual(decision, { cancel: false });
  handlers["will-download"]({}, "item", "wc");
  assert.deepEqual(downloads, [["item", "wc"]]);
  assert.equal(BROWSER_PARTITION, "persist:works-browser");
});

test("open: webPreferences terisolasi, tanpa preload, hanya URL aman", () => {
  const { tabs, added, owner } = setup();
  const snap = tabs.open(owner.event(), { tabId: "t1", url: "https://example.com", bounds: BOUNDS });
  assert.equal(created.length, 1);
  const prefs = created[0].options.webPreferences;
  assert.equal(prefs.sandbox, true);
  assert.equal(prefs.contextIsolation, true);
  assert.equal(prefs.nodeIntegration, false);
  assert.equal(prefs.webviewTag, false);
  assert.equal(prefs.preload, undefined);
  assert.deepEqual(prefs.session, { name: "fake" });
  assert.equal(added.length, 1);
  assert.equal(snap.title.length, 200);
  for (const url of ["https://u:p@example.com", "ftp://u:p@a.b"]) {
    assert.throws(() => tabs.open(owner.event(), { tabId: "t2", url, bounds: BOUNDS }));
    assert.throws(() => tabs.navigate(owner.event(), { tabId: "t1", url }));
  }
  assert.equal(tabs.count(), 1);
  tabs.navigate(owner.event(), { tabId: "t1", url: "file:///C:/" });
  assert.deepEqual(created[0].webContents.loaded, ["https://example.com/", "file:///C:/"]);
});

test("IPC hanya dari frame utama jendela Works yang memiliki tab", () => {
  const { tabs, owner } = setup();
  const other = new FakeContents();
  const request = { tabId: "t1", url: "https://example.com", bounds: BOUNDS };
  assert.throws(() => tabs.open(owner.event("https://evil.example/"), request), /dipercaya/);
  assert.throws(() => tabs.open(owner.event(`${TRUSTED}x`, { url: "parent" }), request), /frame utama/);
  tabs.open(owner.event(), request);
  for (const method of ["navigate", "back", "forward", "reload", "stop", "setBounds", "setVisible", "state"]) {
    assert.throws(() => tabs[method](other.event(), { ...request, visible: true }), /tab tidak ditemukan/, method);
    assert.throws(() => tabs[method](owner.event("https://evil.example/"), { ...request, visible: true }), /dipercaya/, method);
  }
  assert.throws(() => tabs.open(other.event(), request), /tab tidak ditemukan/);
  assert.throws(() => tabs.close(other.event(), { tabId: "t1" }), /tab tidak ditemukan/);
  assert.equal(tabs.count(), 1);
  assert.throws(() => tabs.state(owner.event(), { tabId: "../x" }), /id tab/);
  assert.throws(() => tabs.state(owner.event(), null), /permintaan/);
  assert.throws(() => tabs.setVisible(owner.event(), { tabId: "t1", visible: "yes" }), /boolean/);
});

test("batas 8 tab, close menghancurkan WebContents", () => {
  const { tabs, removed, owner } = setup();
  for (let i = 0; i < 8; i++) tabs.open(owner.event(), { tabId: `t${i}`, url: "https://example.com", bounds: BOUNDS });
  assert.throws(() => tabs.open(owner.event(), { tabId: "t8", url: "https://example.com", bounds: BOUNDS }), /tab-limit:8/);
  tabs.close(owner.event(), { tabId: "t0" });
  assert.equal(tabs.count(), 7);
  assert.equal(created[0].webContents.isDestroyed(), true);
  assert.equal(removed.length, 1);
  tabs.open(owner.event(), { tabId: "t8", url: "https://example.com", bounds: BOUNDS });
  assert.equal(tabs.count(), 8);
  tabs.dispose();
  assert.equal(tabs.count(), 0);
  assert.ok(created.every((v) => v.webContents.isDestroyed()));
});

test("pemilik hancur atau UI Works navigasi: semua view ikut hancur", () => {
  const { tabs, owner } = setup();
  tabs.open(owner.event(), { tabId: "a", url: "https://example.com", bounds: BOUNDS });
  tabs.open(owner.event(), { tabId: "b", url: "https://example.org", bounds: BOUNDS });
  owner.emit("did-start-navigation", {}, "app://works/x", true, false);
  assert.equal(tabs.count(), 2, "navigasi dalam-halaman tidak menghancurkan");
  owner.emit("did-start-navigation", {}, "app://works/x", false, false);
  assert.equal(tabs.count(), 2, "bukan frame utama");
  owner.emit("did-start-navigation", {}, "app://works/x", false, true);
  assert.equal(tabs.count(), 0);
  tabs.open(owner.event(), { tabId: "c", url: "https://example.com", bounds: BOUNDS });
  owner.emit("destroyed");
  assert.equal(tabs.count(), 0);
});

test("navigasi/redirect: skema renderable lolos, kredensial dicegah; protokol eksternal lewat dialog; popup jadi tab Works; tanpa BrowserWindow", async () => {
  const confirmed = [];
  const opened = [];
  let answer = false;
  const { tabs, owner } = setup({ confirmExternal: async (url) => (confirmed.push(url), answer), openExternal: (url) => opened.push(url) });
  tabs.open(owner.event(), { tabId: "t1", url: "https://example.com", bounds: BOUNDS });
  const wc = created[0].webContents;
  for (const name of ["will-navigate", "will-redirect"]) {
    for (const url of ["file:///C:/x", "javascript:alert(1)", "data:text/html,x", "chrome://gpu"]) {
      let prevented = false;
      wc.emit(name, { preventDefault: () => (prevented = true) }, url);
      assert.equal(prevented, false, `${name} ${url}`);
    }
    let blocked = false;
    wc.emit(name, { preventDefault: () => (blocked = true) }, "https://u:p@example.com/");
    assert.equal(blocked, true);
    let prevented = false;
    wc.emit(name, { preventDefault: () => (prevented = true) }, "https://ok.example/");
    assert.equal(prevented, false);
  }
  assert.equal(tabs.state(owner.event(), { tabId: "t1" }).error, "blocked-scheme");
  assert.deepEqual(wc.openHandler({ url: "https://pop.example/x" }), { action: "deny" });
  assert.deepEqual(wc.openHandler({ url: "file:///C:/x" }), { action: "deny" });
  const popups = owner.sent.filter(([channel]) => channel === "browser:popup");
  assert.deepEqual(popups, [["browser:popup", "t1", "https://pop.example/x"], ["browser:popup", "t1", "file:///C:/x"]]);
  // protokol aplikasi eksternal: dicegah di tab; dibuka hanya bila dialog disetujui
  let ext = false;
  wc.emit("will-navigate", { preventDefault: () => (ext = true) }, "mailto:a@b.c");
  assert.equal(ext, true);
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(confirmed, ["mailto:a@b.c"]);
  assert.deepEqual(opened, []);
  answer = true;
  tabs.navigate(owner.event(), { tabId: "t1", url: "ms-settings:network" });
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(opened, ["ms-settings:network"]);
  assert.equal(wc.loaded.includes("ms-settings:network"), false);
  const frame = { preventDefault() { this.p = true; }, isMainFrame: false, url: "mailto:x@y.z" };
  wc.emit("will-frame-navigate", frame);
  assert.equal(frame.p, true);
  let attach = false;
  wc.emit("will-attach-webview", { preventDefault: () => (attach = true) });
  assert.equal(attach, true);
});

test("pintasan aplikasi dari view diteruskan ke jendela Works; tombol biasa tidak", () => {
  const { tabs, owner } = setup();
  tabs.open(owner.event(), { tabId: "t1", url: "https://example.com", bounds: BOUNDS });
  const wc = created[0].webContents;
  let prevented = false;
  wc.emit("before-input-event", { preventDefault: () => (prevented = true) }, { type: "keyDown", key: "w", control: true });
  assert.equal(prevented, true);
  assert.deepEqual(owner.inputs.map((e) => e.type), ["keyDown", "keyUp"]);
  prevented = false;
  wc.emit("before-input-event", { preventDefault: () => (prevented = true) }, { type: "keyDown", key: "c", control: true });
  assert.equal(prevented, false);
});

test("mouse 4/5 (app-command) dan Alt+←/→ dari view menjadi browser:nav ke jendela Works", () => {
  const { tabs, owner, window } = setup();
  tabs.open(owner.event(), { tabId: "t1", url: "https://example.com", bounds: BOUNDS });
  tabs.open(owner.event(), { tabId: "t2", url: "https://example.org", bounds: BOUNDS });
  assert.equal(window.listenerCount("app-command"), 1); // satu pendengar per jendela, bukan per tab
  window.emit("app-command", {}, "browser-backward");
  window.emit("app-command", {}, "browser-forward");
  window.emit("app-command", {}, "media-play"); // perintah lain diabaikan
  assert.deepEqual(owner.sent.filter(([c]) => c === "browser:nav"), [["browser:nav", null, "back"], ["browser:nav", null, "forward"]]);
  owner.sent.length = 0;
  let prevented = false;
  const wc = created[0].webContents;
  wc.emit("before-input-event", { preventDefault: () => (prevented = true) }, { type: "keyDown", key: "ArrowLeft", alt: true });
  wc.emit("before-input-event", { preventDefault() {} }, { type: "keyDown", key: "ArrowRight", alt: true });
  assert.equal(prevented, true);
  assert.deepEqual(owner.sent.filter(([c]) => c === "browser:nav"), [["browser:nav", "t1", "back"], ["browser:nav", "t1", "forward"]]);
  assert.equal(altArrowDirection({ type: "keyDown", key: "ArrowLeft", alt: true, control: true }), null);
  assert.equal(altArrowDirection({ type: "keyDown", key: "ArrowLeft" }), null);
  assert.equal(appCommandDirection("browser-backward"), "back");
});

test("state hanya ke pemilik; log hanya id tab + host; riwayat maks 500 di memori", () => {
  const { tabs, owner, logs } = setup();
  const other = new FakeContents();
  tabs.open(owner.event(), { tabId: "t1", url: "https://example.com/secret/path?token=abc", bounds: BOUNDS });
  const wc = created[0].webContents;
  wc.url = "https://example.com/secret/path?token=abc";
  wc.emit("did-navigate");
  assert.ok(owner.sent.some(([channel, id]) => channel === "browser:state" && id === "t1"));
  assert.equal(other.sent.length, 0);
  assert.deepEqual(logs, ["browser tab t1 host=example.com"]);
  for (const line of logs) assert.ok(!/secret|token|abc|tttt/.test(line));
});

test("setBounds/setVisible diterapkan ke view", () => {
  const { tabs, owner } = setup();
  tabs.open(owner.event(), { tabId: "t1", url: "https://example.com", bounds: BOUNDS });
  tabs.setBounds(owner.event(), { tabId: "t1", bounds: { x: 5, y: 6, width: 7, height: 8 } });
  assert.deepEqual(created[0].bounds, { x: 5, y: 6, width: 7, height: 8 });
  tabs.setVisible(owner.event(), { tabId: "t1", visible: false });
  assert.equal(created[0].visible, false);
});

function fakeItem({ state = "completed", filename = "CON.exe" } = {}) {
  const item = new EventEmitter();
  item.saved = null;
  item.cancelled = false;
  item.setSavePath = (p) => (item.saved = p);
  item.getURLChain = () => ["https://cdn.example.com/f.bin"];
  item.getURL = () => "https://cdn.example.com/f.bin";
  item.getFilename = () => filename;
  item.cancel = () => {
    item.cancelled = true;
    item.emit("done", {}, "cancelled");
  };
  item.finish = () => item.emit("done", {}, state);
  return item;
}

test("unduhan: dialog simpan dengan nama aman, MotW ditulis, tidak dibuka otomatis", async () => {
  const dialogs = [];
  const moves = [];
  const streams = [];
  const { tabs, owner } = setup({
    showSaveDialog: async (options) => (dialogs.push(options), { canceled: false, filePath: "C:\\Users\\x\\Downloads\\CON.exe" }),
    files: { tempDir: "tmp", move: async (...a) => moves.push(a), remove: async () => {}, writeStream: async (...a) => streams.push(a) },
  });
  tabs.open(owner.event(), { tabId: "t1", url: "https://example.com/page", bounds: BOUNDS });
  const item = fakeItem();
  const pending = tabs.handleDownload(item, created[0].webContents);
  await new Promise((r) => setImmediate(r));
  item.finish();
  await pending;
  assert.equal(dialogs.length, 1);
  assert.equal(dialogs[0].defaultPath, "_CON.exe");
  assert.match(item.saved, /^tmp\/.+\.part$/);
  assert.equal(moves.length, 1);
  assert.equal(streams[0][0], "C:\\Users\\x\\Downloads\\CON.exe:Zone.Identifier");
  assert.match(streams[0][1], /ZoneId=3/);
  assert.match(streams[0][1], /HostUrl=https:\/\/cdn\.example\.com\/f\.bin/);
  assert.ok(owner.sent.some(([channel]) => channel === "browser:download"));
});

test("unduhan dibatalkan di dialog: tidak ada berkas, sementara dihapus", async () => {
  const removed = [];
  const moves = [];
  const { tabs, owner } = setup({
    showSaveDialog: async () => ({ canceled: true }),
    files: { tempDir: "tmp", move: async (...a) => moves.push(a), remove: async (p) => removed.push(p), writeStream: async () => {} },
  });
  tabs.open(owner.event(), { tabId: "t1", url: "https://example.com", bounds: BOUNDS });
  const item = fakeItem();
  await tabs.handleDownload(item, created[0].webContents);
  assert.equal(item.cancelled, true);
  assert.equal(moves.length, 0);
  assert.equal(removed.length, 1);
});

// --- 34.7 -------------------------------------------------------------------------------------------------------------------------------

import { mkdir, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MAX_HISTORY, createHistoryStore, historyUrl } from "../src/browser-history.mjs";

const fakeStore = () => {
  const calls = [];
  return { calls, add: async (...a) => calls.push(["add", ...a]), setTitle: async (...a) => calls.push(["setTitle", ...a]), list: async (q) => (calls.push(["list", q]), []), remove: async (id) => calls.push(["remove", id]), clear: async () => calls.push(["clear"]) };
};
const openOne = (overrides) => {
  const ctx = setup(overrides);
  ctx.tabs.open(ctx.owner.event(), { tabId: "t1", url: "https://example.com", bounds: BOUNDS });
  ctx.wc = created[0].webContents;
  return ctx;
};

test("historyUrl membuang query, fragment, kredensial; hanya http/https", () => {
  assert.equal(historyUrl("https://u:p@example.com/a/b?token=abc#frag"), "https://example.com/a/b");
  assert.equal(historyUrl("javascript:alert(1)"), null);
  assert.equal(historyUrl("file:///C:/x"), null);
  assert.equal(historyUrl("bukan url"), null);
});

test("riwayat: maks MAX_HISTORY (2.000), atomik, berkas rusak -> kosong, hapus satu/semua, query dibuang", async () => {
  const dir = await mkdtemp(join(tmpdir(), "works-hist-"));
  const file = join(dir, "browser", "history.json");
  let t = 1;
  const store = createHistoryStore({ file, now: () => t++ });
  await mkdir(join(dir, "browser"), { recursive: true }); // benih langsung ke berkas: 2.000 tulis atomik berurutan terlalu lambat untuk tes
  await writeFile(file, JSON.stringify(Array.from({ length: MAX_HISTORY }, (_, i) => ({ id: `s${i}`, url: `https://example.com/${i}?secret=1#x`, title: `Judul ${i}`, at: i }))));
  t = MAX_HISTORY + 1;
  for (let i = MAX_HISTORY; i < MAX_HISTORY + 20; i++) await store.add(`https://example.com/${i}?secret=1#x`, `Judul ${i}`);
  const all = await store.list();
  assert.equal(all.length, MAX_HISTORY);
  assert.equal(all[0].url, `https://example.com/${MAX_HISTORY + 19}`); // terbaru dulu
  const raw = await readFile(file, "utf8");
  assert.ok(!raw.includes("secret") && !raw.includes("#x"));
  assert.deepEqual((await readdir(join(dir, "browser"))).filter((n) => n.endsWith(".tmp")), []); // tulis atomik: tidak ada sisa sementara
  assert.equal((await store.list(`judul ${MAX_HISTORY + 19}`)).length, 1);
  await store.remove(all[0].id);
  assert.equal((await store.list()).length, MAX_HISTORY - 1);
  // kunjungan beruntun ke URL yang sama digabung
  await store.add(`https://example.com/${MAX_HISTORY + 19}?x=2`, "baru");
  await store.add(`https://example.com/${MAX_HISTORY + 19}?x=3`, "baru");
  assert.equal((await store.list()).filter((e) => e.url.endsWith(`/${MAX_HISTORY + 19}`)).length, 1);
  // dimuat ulang dari disk
  await store.flush();
  assert.equal((await createHistoryStore({ file }).list()).length, (await store.list()).length);
  await store.clear();
  assert.equal((await store.list()).length, 0);
  // berkas rusak -> mulai kosong, tidak melempar
  await writeFile(file, "{rusak");
  const broken = createHistoryStore({ file });
  assert.deepEqual(await broken.list(), []);
  await broken.add("https://a.example/", "x");
  assert.equal((await broken.list()).length, 1);
});

test("riwayat: galat tulis tidak melempar", async () => {
  const store = createHistoryStore({ file: join(tmpdir(), "x", "h.json"), fs: { mkdir: async () => { throw new Error("EPERM"); }, readFile: async () => { throw new Error("ENOENT"); }, rename: async () => {}, rm: async () => {}, writeFile: async () => {} } });
  await store.add("https://a.example/", "t");
  assert.equal((await store.list()).length, 1);
});

test("did-navigate mencatat riwayat lewat store; log tetap hanya host", () => {
  const history = fakeStore();
  const { wc, logs } = openOne({ history });
  wc.url = "https://example.com/p?token=abc";
  wc.emit("did-navigate");
  wc.emit("page-title-updated");
  assert.deepEqual(history.calls.map((c) => c[0]), ["add", "setTitle"]);
  assert.deepEqual(logs, ["browser tab t1 host=example.com"]);
  assert.ok(!logs.join().includes("token"));
});

test("IPC history/clearData hanya dari jendela Works terpercaya dan frame utama", async () => {
  const history = fakeStore();
  const cleared = [];
  const session = { clearStorageData: async (o) => cleared.push(["storage", o]), clearCache: async () => cleared.push(["cache"]) };
  const { tabs, owner } = setup({ history, session });
  const evil = owner.event("https://evil.example/");
  const sub = owner.event(`${TRUSTED}index.html`, {});
  for (const e of [evil, sub]) {
    await assert.rejects(tabs.history(e, { action: "list" }));
    await assert.rejects(tabs.clearData(e, { history: true }));
  }
  await tabs.history(owner.event(), { action: "remove", id: "abc" });
  await tabs.history(owner.event(), { action: "clear" });
  await assert.rejects(tabs.history(owner.event(), { action: "x" }));
  assert.deepEqual(history.calls, [["remove", "abc"], ["clear"]]);
});

test("clearData hanya menyentuh sesi partisi browser + berkas riwayat", async () => {
  const history = fakeStore();
  const calls = [];
  const browser = { clearStorageData: async (o) => calls.push(["browser.storage", o.storages]), clearCache: async () => calls.push(["browser.cache"]) };
  const { tabs, owner } = setup({ history, session: browser });
  await assert.rejects(tabs.clearData(owner.event(), {}));
  await assert.rejects(tabs.clearData(owner.event(), { history: false, cookies: false, cache: false }));
  await assert.rejects(tabs.clearData(owner.event(), { cookies: "ya" }));
  assert.deepEqual(await tabs.clearData(owner.event(), { cookies: true }), { history: false, cookies: true, cache: false, bookmarks: false });
  assert.deepEqual(calls.map((c) => c[0]), ["browser.storage"]);
  assert.ok(calls[0][1].includes("cookies") && !calls[0][1].includes("cache"));
  await tabs.clearData(owner.event(), { history: true, cache: true });
  assert.deepEqual(history.calls, [["clear"]]);
  assert.deepEqual(calls.map((c) => c[0]), ["browser.storage", "browser.cache"]);
});

test("G-1 clearData: cookie/cache juga ke partisi agen (tab agen ditutup dulu) dan bookmark impor lewat fungsi hapus", async () => {
  const calls = [];
  const mk = (n) => ({ clearStorageData: async () => calls.push([`${n}.storage`]), clearCache: async () => calls.push([`${n}.cache`]) });
  const { tabs, owner } = setup({ session: mk("owner"), agentSession: mk("agent"), agentOwner: () => owner, clearBookmarks: async () => calls.push(["bookmarks"]) });
  tabs.openAgent({ tabId: "agent-1", url: "https://example.com/a" });
  assert.equal(tabs.count(), 1);
  assert.deepEqual(await tabs.clearData(owner.event(), { cookies: true, cache: true, bookmarks: true }), { history: false, cookies: true, cache: true, bookmarks: true });
  assert.equal(tabs.count(), 0);
  assert.deepEqual(calls.map((c) => c[0]), ["owner.storage", "agent.storage", "owner.cache", "agent.cache", "bookmarks"]);
  await assert.rejects(tabs.clearData(owner.event(), { bookmarks: "ya" }));
});

test("find/zoom/viewport/hardReload/devtools/openExternal: pemilik tab, batas, validasi", async () => {
  const opened = [];
  const { tabs, owner, wc } = openOne({ openExternal: (u) => opened.push(u) });
  const log = [];
  wc.findInPage = (text, o) => log.push(["find", text, o.forward, o.findNext]);
  wc.stopFindInPage = (a) => log.push(["stopFind", a]);
  wc.setZoomFactor = (f) => log.push(["zoom", f]);
  wc.reloadIgnoringCache = () => log.push(["hard"]);
  wc.isDevToolsOpened = () => false;
  wc.openDevTools = (o) => log.push(["devtools", o]);
  wc.enableDeviceEmulation = (o) => log.push(["emu", o]);
  wc.disableDeviceEmulation = () => log.push(["emu-off"]);
  const ev = owner.event();
  tabs.find(ev, { tabId: "t1", text: "halo", forward: false });
  assert.throws(() => tabs.find(ev, { tabId: "t1", text: "" }));
  assert.throws(() => tabs.find(ev, { tabId: "t1", text: "x".repeat(201) }));
  tabs.stopFind(ev, { tabId: "t1" });
  assert.equal(tabs.zoom(ev, { tabId: "t1", factor: 99 }), 5);
  assert.equal(tabs.zoom(ev, { tabId: "t1", factor: 0.01 }), 0.25);
  assert.equal(tabs.zoom(ev, { tabId: "t1", factor: 1 }), 1);
  assert.throws(() => tabs.zoom(ev, { tabId: "t1", factor: "1" }));
  tabs.viewport(ev, { tabId: "t1", preset: "mobile" });
  assert.equal(log.find((l) => l[0] === "emu")[1].viewSize.width, 390);
  assert.throws(() => tabs.viewport(ev, { tabId: "t1", preset: "__proto__" }));
  tabs.viewport(ev, { tabId: "t1", preset: "responsive" });
  assert.ok(log.some((l) => l[0] === "emu-off"));
  tabs.hardReload(ev, { tabId: "t1" });
  tabs.devtools(ev, { tabId: "t1" });
  assert.deepEqual(log.find((l) => l[0] === "devtools")[1], { mode: "detach", activate: true });
  wc.url = "https://example.com/halaman";
  tabs.openExternal(ev, { tabId: "t1" });
  wc.url = "file:///C:/rahasia";
  assert.throws(() => tabs.openExternal(ev, { tabId: "t1" })); // file: tidak dibuka di browser sistem
  assert.deepEqual(opened, ["https://example.com/halaman"]);
  // pengirim lain / tidak tepercaya ditolak
  for (const name of ["find", "stopFind", "zoom", "viewport", "hardReload", "devtools", "openExternal"]) {
    const other = new FakeContents();
    assert.throws(() => tabs[name](other.event(), { tabId: "t1", text: "a", factor: 1, preset: "tablet" }), /tab tidak ditemukan/, name);
    assert.throws(() => tabs[name](owner.event("https://evil.example/"), { tabId: "t1", text: "a", factor: 1, preset: "tablet" }), /tidak dipercaya/, name);
  }
});

test("found-in-page dikirim ke pemilik; DevTools aktif tapi hanya via IPC terpercaya", () => {
  const { owner, wc } = openOne();
  wc.emit("found-in-page", {}, { finalUpdate: true, activeMatchOrdinal: 2, matches: 5 });
  wc.emit("found-in-page", {}, { finalUpdate: false, activeMatchOrdinal: 1, matches: 1 });
  assert.deepEqual(owner.sent.filter(([c]) => c === "browser:find"), [["browser:find", "t1", { active: 2, matches: 5 }]]);
  assert.equal(created[0].options.webPreferences.devTools, true);
  assert.equal(created[0].options.webPreferences.preload, undefined);
});

test("appearance: satu perintah emulasi tetap, daftar tertutup; system melepas debugger", async () => {
  const { tabs, owner, wc } = openOne();
  const sent = [];
  let attached = false;
  wc.debugger = { isAttached: () => attached, attach: () => (attached = true), detach: () => (attached = false), sendCommand: async (m, p) => sent.push([m, p]) };
  await tabs.appearance(owner.event(), { tabId: "t1", mode: "dark" });
  assert.deepEqual(sent, [["Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }] }]]);
  await assert.rejects(async () => tabs.appearance(owner.event(), { tabId: "t1", mode: "sepia" }));
  await tabs.appearance(owner.event(), { tabId: "t1", mode: "system" });
  assert.equal(attached, false);
});

test("pintasan 34.7: Ctrl+F/H/Shift+R diteruskan ke Works; F12 dan Ctrl+Shift+I dicegat; F12 palsu dari halaman tidak ada", () => {
  const key = (k, o = {}) => ({ type: "keyDown", key: k, control: true, ...o });
  assert.equal(isAppShortcut(key("f")), true);
  assert.equal(isAppShortcut(key("h")), true);
  assert.equal(isAppShortcut(key("r", { shift: true })), true);
  assert.equal(isAppShortcut(key("r")), false);
  assert.equal(isDevToolsShortcut({ type: "keyDown", key: "F12" }), true);
  assert.equal(isDevToolsShortcut(key("I", { shift: true })), true);
  assert.equal(isDevToolsShortcut(key("f")), false);
  const { wc } = openOne();
  const log = [];
  wc.isDevToolsOpened = () => false;
  wc.openDevTools = (o) => log.push(o);
  let prevented = 0;
  wc.emit("before-input-event", { preventDefault: () => prevented++ }, { type: "keyDown", key: "F12" });
  wc.emit("before-input-event", { preventDefault: () => prevented++ }, key("I", { shift: true }));
  assert.equal(prevented, 2);
  assert.equal(log.length, 1); // Ctrl+Shift+I dicegat tanpa membuka
});

test("check (34.8): URL tak valid, port Works, batas tab; tolak jendela tak tepercaya; tidak membuat tab", () => {
  const { tabs, owner } = setup({ blockedPorts: () => new Set([4321]) });
  const ev = owner.event();
  assert.deepEqual(tabs.check(ev, { url: "https://example.com/a?q=1" }), { ok: true });
  for (const bad of ["https://u:p@example.com", "", 5]) assert.deepEqual(tabs.check(ev, { url: bad }), { ok: false, reason: "invalid" });
  assert.deepEqual(tabs.check(ev, { url: "http://example.com:4321/" }), { ok: false, reason: "blocked" });
  assert.throws(() => tabs.check(owner.event("https://evil.example/"), { url: "https://example.com" }));
  for (let i = 0; i < 8; i++) tabs.open(ev, { tabId: `t${i}`, url: "https://example.com", bounds: BOUNDS });
  assert.deepEqual(tabs.check(ev, { url: "https://example.com" }), { ok: false, reason: "limit" });
  assert.equal(tabs.count(), 8);
});

// --- 34.9 Grab element & Draw ---------------------------------------------------------------------------------------------------

import { encodePng, GRAB_SCRIPT, GRAB_WORLD_ID, MAX_ATTACHMENT_BYTES, MAX_GRAB_HTML, sanitizeGrabResult } from "../src/browser-grab.mjs";

const fakeImage = (width, bytes) => ({ getSize: () => ({ width, height: 10 }), resize: ({ width: w }) => fakeImage(w, Math.floor(bytes * (w / width) ** 2)), toPNG: () => Buffer.alloc(bytes) });
const grabbed = { selector: "div#a > button.b", width: 80.4, height: 30, rect: { x: 10, y: 20, width: 80, height: 30 }, html: "<button>x</button>", truncated: false };

function grabSetup({ result = grabbed, capture = () => fakeImage(100, 1000) } = {}) {
  const ctx = setup();
  ctx.tabs.open(ctx.owner.event(), { tabId: "t1", url: "https://example.com/p?q=1", bounds: BOUNDS });
  const wc = created[0].webContents;
  wc.worlds = [];
  wc.executeJavaScriptInIsolatedWorld = (id, scripts) => (wc.worlds.push([id, scripts[0].code]), result instanceof Error ? Promise.reject(result) : Promise.resolve(result));
  wc.capturePage = async (rect) => ((wc.captured = rect), capture());
  return { ...ctx, wc };
}
const grabMessages = (owner) => owner.sent.filter(([channel]) => channel === "browser:grab");

test("grabStart: skrip hanya di dunia terisolasi; hasil bertanda untrusted, URL dari view, tanpa rect mentah", async () => {
  const { tabs, owner, wc } = grabSetup();
  tabs.grabStart(owner.event(), { tabId: "t1" });
  await new Promise((r) => setImmediate(r));
  assert.equal(wc.worlds[0][0], GRAB_WORLD_ID);
  assert.equal(wc.worlds[0][1], GRAB_SCRIPT);
  assert.deepEqual(wc.captured, { x: 10, y: 20, width: 80, height: 30 });
  const [[, id, payload]] = grabMessages(owner);
  assert.equal(id, "t1");
  assert.equal(payload.untrusted, true);
  assert.equal(payload.source, "web");
  assert.equal(payload.kind, "grab");
  assert.equal(payload.url, "https://example.com/p?q=1");
  assert.equal(payload.selector, "div#a > button.b");
  assert.equal(payload.width, 80);
  assert.match(payload.screenshot, /^data:image\/png;base64,/);
  assert.equal("rect" in payload, false);
});

test("grabStart: pengirim tidak tepercaya, frame anak, dan bukan pemilik ditolak; tanpa halaman web ditolak", async () => {
  const { tabs, owner, wc } = grabSetup();
  assert.throws(() => tabs.grabStart(owner.event("https://evil.example/"), { tabId: "t1" }));
  assert.throws(() => tabs.grabStart(owner.event(`${TRUSTED}x`, {}), { tabId: "t1" }));
  assert.throws(() => tabs.grabStart(new FakeContents().event(), { tabId: "t1" }));
  assert.throws(() => tabs.grabStart(owner.event(), { tabId: "../x" }));
  wc.url = "file:///C:/x";
  assert.throws(() => tabs.grabStart(owner.event(), { tabId: "t1" }));
  assert.equal(wc.worlds.length, 0);
  await assert.rejects(() => tabs.capture(owner.event("https://evil.example/"), { tabId: "t1" }));
  await assert.rejects(() => tabs.capture(owner.event(), { tabId: "t1" }), /tidak ada halaman web/);
});

test("grabStart: dibatalkan (null/galat skrip/bentuk salah) = cancelled, tanpa data", async () => {
  for (const result of [null, new Error("navigasi"), { selector: 5 }]) {
    const { tabs, owner } = grabSetup({ result });
    tabs.grabStart(owner.event(), { tabId: "t1" });
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(grabMessages(owner), [["browser:grab", "t1", { cancelled: true }]]);
  }
});

test("grabStart: galat screenshot tidak menggagalkan lampiran; viewport emulasi tanpa screenshot elemen", async () => {
  const { tabs, owner } = grabSetup({ capture: () => { throw new Error("gagal"); } });
  tabs.grabStart(owner.event(), { tabId: "t1" });
  await new Promise((r) => setImmediate(r));
  assert.equal(grabMessages(owner)[0][2].screenshot, null);
  const emu = grabSetup();
  emu.wc.enableDeviceEmulation = () => {};
  await emu.tabs.viewport(emu.owner.event(), { tabId: "t1", preset: "mobile" });
  emu.tabs.grabStart(emu.owner.event(), { tabId: "t1" });
  await new Promise((r) => setImmediate(r));
  assert.equal(emu.wc.captured, undefined);
  assert.equal(grabMessages(emu.owner)[0][2].screenshot, null);
});

test("grabStart baru membatalkan hasil lama (tidak ada hasil ganda)", async () => {
  const { tabs, owner, wc } = grabSetup();
  let first;
  wc.executeJavaScriptInIsolatedWorld = (id, scripts) => (first ??= new Promise((r) => setTimeout(() => r(grabbed), 5)));
  tabs.grabStart(owner.event(), { tabId: "t1" });
  wc.executeJavaScriptInIsolatedWorld = () => Promise.resolve(null);
  tabs.grabStart(owner.event(), { tabId: "t1" });
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(grabMessages(owner).map((m) => m[2]), [{ cancelled: true }]);
});

test("grabCancel menjalankan satu skrip tetap di dunia terisolasi", () => {
  const { tabs, owner, wc } = grabSetup();
  tabs.grabCancel(owner.event(), { tabId: "t1" });
  assert.deepEqual(wc.worlds, [[GRAB_WORLD_ID, "globalThis.__worksGrab?.cancel?.()"]]);
});

test("capture: PNG dalam batas ukuran, bertanda untrusted, URL dari view", async () => {
  const { tabs, owner, wc } = grabSetup();
  wc.capturePage = async () => fakeImage(4000, 100);
  const out = await tabs.capture(owner.event(), { tabId: "t1" });
  assert.equal(out.untrusted, true);
  assert.equal(out.kind, "draw");
  assert.equal(out.url, "https://example.com/p?q=1");
  assert.equal(out.width, 1920);
  wc.capturePage = async () => fakeImage(1920, MAX_ATTACHMENT_BYTES * 100);
  await assert.rejects(tabs.capture(owner.event(), { tabId: "t1" }), /terlalu besar/);
});

test("freeze: data URL PNG untuk pane; null bila bukan halaman web; hanya pemilik", async () => {
  const { tabs, owner, wc } = grabSetup();
  wc.capturePage = async () => fakeImage(800, 100);
  const shot = await tabs.freeze(owner.event(), { tabId: "t1" });
  assert.match(shot, /^data:image\/png;base64,/);
  wc.url = "file:///C:/a.html";
  assert.match(await tabs.freeze(owner.event(), { tabId: "t1" }), /^data:image\/png/);
  wc.url = "about:blank";
  assert.equal(await tabs.freeze(owner.event(), { tabId: "t1" }), null);
  await assert.rejects(async () => tabs.freeze(owner.event("https://evil.example/"), { tabId: "t1" }), /dipercaya/);
});

test("sanitizeGrabResult: potong HTML 20.000, tolak bentuk salah, buang kunci asing", () => {
  const big = sanitizeGrabResult({ ...grabbed, html: "x".repeat(MAX_GRAB_HTML + 50), extra: "<script>", selector: "s".repeat(999) });
  assert.equal(big.html.length, MAX_GRAB_HTML);
  assert.equal(big.truncated, true);
  assert.equal(big.selector.length, 300);
  assert.equal("extra" in big, false);
  for (const bad of [null, "x", [], { selector: "a" }, { html: "a" }]) assert.equal(sanitizeGrabResult(bad), null);
  assert.equal(sanitizeGrabResult({ ...grabbed, width: Infinity }).width, 0);
});

test("encodePng: perkecil bertahap sampai muat, null bila tetap terlalu besar", () => {
  assert.ok(encodePng(fakeImage(1000, 3000), { maxBytes: 2000 }).dataUrl);
  assert.equal(encodePng(fakeImage(1000, 3000), { maxBytes: 1 }), null);
  assert.equal(encodePng(fakeImage(0, 0)), null);
});

test("skrip injeksi: tanpa jaringan, nilai input dibuang, hanya event tepercaya", () => {
  assert.doesNotMatch(GRAB_SCRIPT, /\b(fetch|XMLHttpRequest|WebSocket|sendBeacon|new Image|ipcRenderer|require)\b/);
  assert.match(GRAB_SCRIPT, /removeAttribute\("value"\)/);
  assert.match(GRAB_SCRIPT, /input\[type=password\]/);
  assert.match(GRAB_SCRIPT, /isTrusted/);
  assert.match(GRAB_SCRIPT, /mode: "closed"/);
});

test("Ctrl+Shift+C diteruskan ke jendela Works (Grab), bukan DevTools; F12 tetap DevTools", () => {
  assert.equal(isAppShortcut({ type: "keyDown", key: "c", control: true, shift: true }), true);
  assert.equal(isDevToolsShortcut({ type: "keyDown", key: "c", control: true, shift: true }), false);
  const { tabs, owner } = setup();
  tabs.open(owner.event(), { tabId: "t1", url: "https://example.com", bounds: BOUNDS });
  let prevented = false;
  created[0].webContents.emit("before-input-event", { preventDefault: () => (prevented = true) }, { type: "keyDown", key: "C", control: true, shift: true });
  assert.equal(prevented, true);
  assert.deepEqual(owner.inputs[0].modifiers, ["control", "shift"]);
});

test("protokol aplikasi eksternal (34.17a): dialog konfirmasi dulu, lalu openExternal; skema renderable dimuat di tab", async () => {
  const opened = [];
  const asked = [];
  let answer = false;
  const { tabs, owner } = setup({ openExternal: (u) => opened.push(u), confirmExternal: async (u) => (asked.push(u), answer) });
  tabs.open(owner.event(), { tabId: "t1", url: "https://example.com", bounds: BOUNDS });
  const wc = created[0].webContents;
  assert.equal(isExternalScheme("mailto:a@b.c"), true);
  assert.equal(isExternalScheme("ms-settings:network"), true);
  for (const u of ["file:///C:/", "data:text/html,x", "view-source:https://a.b", "ftp://a.b", "chrome://gpu", "javascript:1", "https://a.b"]) assert.equal(isExternalScheme(u), false, u);
  // navigasi renderer ke file: dimuat; ke mailto: tidak dimuat dan menunggu dialog
  tabs.navigate(owner.event(), { tabId: "t1", url: "file:///C:/" });
  assert.equal(wc.loaded.at(-1), "file:///C:/");
  tabs.navigate(owner.event(), { tabId: "t1", url: "mailto:a@b.c" });
  assert.equal(wc.loaded.includes("mailto:a@b.c"), false);
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(asked, ["mailto:a@b.c"]);
  assert.deepEqual(opened, []); // ditolak
  answer = true;
  let prevented = false;
  wc.emit("will-navigate", { preventDefault: () => (prevented = true) }, "ms-settings:network");
  await new Promise((r) => setImmediate(r));
  assert.equal(prevented, true);
  assert.deepEqual(opened, ["ms-settings:network"]);
  wc.openHandler({ url: "tel:123" });
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(opened, ["ms-settings:network", "tel:123"]);
  // file: dari tautan tab: diteruskan ke UI (tab Works), bukan aplikasi eksternal
  wc.openHandler({ url: "file:///C:/x" });
  assert.ok(owner.sent.some(([c, , u]) => c === "browser:popup" && u === "file:///C:/x"));
  // subframe tidak boleh memicu aplikasi eksternal
  let framePrevented = false;
  wc.emit("will-frame-navigate", { isMainFrame: false, url: "mailto:x@y.z", preventDefault: () => (framePrevented = true) });
  assert.equal(framePrevented, true);
  // tanpa dep confirmExternal: tolak
  const bare = setup({ openExternal: (u) => opened.push(u) });
  bare.tabs.open(bare.owner.event(), { tabId: "b1", url: "mailto:a@b.c", bounds: BOUNDS });
  await new Promise((r) => setImmediate(r));
  assert.equal(opened.includes("mailto:a@b.c"), false);
});

test("36.10b: processList membuang PID <= 0 dan menandai tab sibuk (agen, memuat, bersuara)", () => {
  const { tabs, owner } = setup();
  let pid = 0;
  FakeContents.prototype.getOSProcessId = () => pid;
  try {
    tabs.open(owner.event(), { tabId: "t1", url: "https://example.com/", bounds: BOUNDS });
    assert.deepEqual(tabs.processList(), []); // renderer mati: PID 0
    pid = 7;
    const wc = created[0].webContents;
    wc.isLoading = () => false;
    assert.equal(tabs.processList()[0].busy, false);
    wc.isCurrentlyAudible = () => true;
    assert.equal(tabs.processList()[0].busy, true);
    wc.isCurrentlyAudible = () => false;
    wc.isLoading = () => true;
    assert.equal(tabs.processList()[0].busy, true);
  } finally {
    delete FakeContents.prototype.getOSProcessId;
  }
});

test("36.10b: stopProcess mematikan renderer tab yang hidup; id asing atau PID <= 0 ditolak", () => {
  const killed = [];
  let dead = false;
  const { tabs, owner } = setup({ killProcess: (target) => { if (dead) throw new Error("ESRCH"); killed.push(target); } });
  let pid = 9;
  FakeContents.prototype.getOSProcessId = () => pid;
  try {
    tabs.open(owner.event(), { tabId: "t1", url: "https://example.com/", bounds: BOUNDS });
    assert.equal(tabs.stopProcess("asing"), false);
    assert.equal(tabs.stopProcess("t1"), true);
    assert.deepEqual(killed, [9]);
    pid = 0;
    assert.equal(tabs.stopProcess("t1"), false); // PID 0 di Windows = seluruh grup proses
    assert.deepEqual(killed, [9]);
    pid = 9;
    dead = true;
    assert.equal(tabs.stopProcess("t1"), false); // sudah mati sendiri
  } finally {
    delete FakeContents.prototype.getOSProcessId;
  }
});

test("36.10a: processList memberi id tab dan PID renderer-nya", () => {
  const { tabs, owner } = setup();
  assert.deepEqual(tabs.processList(), []);
  FakeContents.prototype.getOSProcessId = () => 4321;
  try {
    tabs.open(owner.event(), { tabId: "t1", url: "https://example.com/", bounds: BOUNDS });
    assert.deepEqual(tabs.processList(), [{ id: "t1", pid: 4321, busy: false }]);
  } finally {
    delete FakeContents.prototype.getOSProcessId;
  }
});
