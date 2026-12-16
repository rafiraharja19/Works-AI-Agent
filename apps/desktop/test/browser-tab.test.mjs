import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import {
  BROWSER_PARTITION,
  MAX_HISTORY,
  configureBrowserSession,
  createBrowserTabs,
  isAppShortcut,
  isAllowedTopLevelUrl,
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
  const window = { contentView: { addChildView: (v) => added.push(v), removeChildView: (v) => removed.push(v) } };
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
  return { tabs, added, removed, logs, owner: new FakeContents() };
}

test("parseBrowserUrl hanya menerima http/https tanpa kredensial", () => {
  assert.equal(parseBrowserUrl("https://example.com/a?b=1"), "https://example.com/a?b=1");
  for (const bad of ["file:///C:/x", "javascript:alert(1)", "data:text/html,hi", "chrome://settings", "devtools://devtools/x", "app://works/", "about:blank", "ftp://a.b", "https://u:p@example.com", "", "not a url", `https://a.com/${"x".repeat(2100)}`, 5]) {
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
  assert.equal(shouldBlockRequest("file:///C:/x", ports), true);
  assert.equal(shouldBlockRequest("app://works/index.html", ports), true);
  assert.equal(shouldBlockRequest("ftp://a.b/x", ports), true);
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
  for (const url of ["file:///C:/x", "javascript:alert(1)", "data:text/html,x", "chrome://gpu", "devtools://x"]) {
    assert.throws(() => tabs.open(owner.event(), { tabId: "t2", url, bounds: BOUNDS }));
    assert.throws(() => tabs.navigate(owner.event(), { tabId: "t1", url }));
  }
  assert.equal(tabs.count(), 1);
  assert.deepEqual(created[0].webContents.loaded, ["https://example.com/"]);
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

test("navigasi/redirect ke skema terlarang dicegah; popup jadi tab Works; tanpa BrowserWindow", () => {
  const { tabs, owner } = setup();
  tabs.open(owner.event(), { tabId: "t1", url: "https://example.com", bounds: BOUNDS });
  const wc = created[0].webContents;
  for (const name of ["will-navigate", "will-redirect"]) {
    for (const url of ["file:///C:/x", "javascript:alert(1)", "data:text/html,x", "chrome://gpu", "devtools://x"]) {
      let prevented = false;
      wc.emit(name, { preventDefault: () => (prevented = true) }, url);
      assert.equal(prevented, true, `${name} ${url}`);
    }
    let prevented = false;
    wc.emit(name, { preventDefault: () => (prevented = true) }, "https://ok.example/");
    assert.equal(prevented, false);
  }
  assert.equal(tabs.state(owner.event(), { tabId: "t1" }).error, "blocked-scheme");
  assert.deepEqual(wc.openHandler({ url: "https://pop.example/x" }), { action: "deny" });
  assert.deepEqual(wc.openHandler({ url: "file:///C:/x" }), { action: "deny" });
  const popups = owner.sent.filter(([channel]) => channel === "browser:popup");
  assert.deepEqual(popups, [["browser:popup", "t1", "https://pop.example/x"]]);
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
  for (let i = 0; i < MAX_HISTORY + 20; i++) {
    wc.url = `https://example.com/${i}`;
    wc.emit("did-navigate");
  }
  assert.equal(tabs.history().length, MAX_HISTORY);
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
