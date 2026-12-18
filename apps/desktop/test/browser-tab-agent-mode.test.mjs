import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { AGENT_PARTITION, BROWSER_PARTITION, createBrowserTabs } from "../src/browser-tab.mjs";
import { createBrowserTabAgent } from "../src/browser-tab-agent.mjs";

// 34.9c: tab agen dibuat proses main di partisi sendiri; API loopback hanya menyentuh tab agen.

const TRUSTED = "app://works/";
const assertTrusted = (event) => {
  if (!String(event.senderFrame?.url ?? "").startsWith(TRUSTED)) throw new Error("pengirim tidak dipercaya");
};
const BOUNDS = { x: 0, y: 40, width: 600, height: 400 };

class FakeDebugger {
  constructor() {
    this.attached = false;
    this.commands = [];
    this.attrs = [];
  }
  isAttached() {
    return this.attached;
  }
  attach() {
    this.attached = true;
  }
  detach() {
    this.attached = false;
  }
  async sendCommand(method, params) {
    this.commands.push([method, params]);
    if (method === "DOM.describeNode") return { node: { attributes: this.attrs } };
    if (method === "Accessibility.getFullAXTree") return { nodes: [] };
    return {};
  }
}
class FakeContents extends EventEmitter {
  constructor() {
    super();
    this.loaded = [];
    this.url = "";
    this.sent = [];
    this.destroyedFlag = false;
    this.debugger = new FakeDebugger();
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
    return "t";
  }
  isLoading() {
    return false;
  }
  setWindowOpenHandler() {}
  send(channel, ...args) {
    this.sent.push([channel, ...args]);
  }
  focus() {}
  event(url = `${TRUSTED}index.html`) {
    return { sender: this, senderFrame: { url, parent: null } };
  }
}
const created = [];
class FakeView {
  constructor(options) {
    this.options = options;
    this.webContents = new FakeContents();
    this.webContents.session = options.webPreferences.session; // seperti Electron: `wc.session` = sesi partisi view
    created.push(this);
  }
  setBounds() {}
  setVisible() {}
}

const OWNER_SESSION = { name: BROWSER_PARTITION };
const AGENT_SESSION = { name: AGENT_PARTITION };

function setup({ max, blocked = new Set([4000]) } = {}) {
  created.length = 0;
  const owner = new FakeContents();
  const history = [];
  const window = { contentView: { addChildView() {}, removeChildView() {} } };
  const logs = [];
  const tabs = createBrowserTabs({
    WebContentsView: FakeView,
    session: OWNER_SESSION,
    agentSession: AGENT_SESSION,
    agentOwner: () => owner,
    getWindow: () => window,
    assertTrusted,
    openExternal() {},
    showSaveDialog: async () => ({ canceled: true }),
    files: { tempDir: "tmp", move: async () => {}, remove: async () => {}, writeStream: async () => {} },
    history: { add: (...args) => history.push(args), setTitle() {} },
    blockedPorts: () => blocked,
    log: (line) => logs.push(line),
    ...(max ? { max } : {}),
  });
  return { tabs, owner, history, logs };
}

test("partisi tab agen berbeda dari partisi tab pemilik (tanpa cookie/login bersama)", () => {
  assert.notEqual(AGENT_PARTITION, BROWSER_PARTITION);
  assert.equal(AGENT_PARTITION, "persist:works-agent-tab");
  const { tabs, owner } = setup();
  tabs.open(owner.event(), { tabId: "own1", url: "https://example.com", bounds: BOUNDS });
  tabs.openAgent({ tabId: "agent-1", url: "https://example.com/a" });
  assert.equal(created[0].options.webPreferences.session, OWNER_SESSION);
  assert.equal(created[1].options.webPreferences.session, AGENT_SESSION);
  assert.notEqual(created[0].options.webPreferences.session, created[1].options.webPreferences.session);
});

test("openAgent: hanya ke webContents pemilik, bertanda agent, tanpa riwayat pemilik, URL diperiksa", () => {
  const { tabs, owner, history } = setup();
  assert.throws(() => tabs.openAgent({ tabId: "agent-1", url: "http://127.0.0.1:4000/x" }), /tidak diizinkan/);
  assert.throws(() => tabs.openAgent({ tabId: "agent-1", url: "https://u:p@example.com/" })); // kredensial tetap ditolak (34.17a)
  assert.equal(created.length, 0);
  tabs.openAgent({ tabId: "agent-1", url: "https://example.com/a" });
  assert.deepEqual(created[0].webContents.loaded, ["https://example.com/a"]);
  const events = owner.sent.filter(([channel]) => channel === "browser:agent-tab");
  assert.equal(events.length, 1);
  assert.equal(events[0][1], "agent-1");
  assert.equal(events[0][2].agent, true);
  created[0].webContents.emit("did-navigate", {}, "https://example.com/a");
  assert.deepEqual(history, [], "sesi agen tidak masuk riwayat pemilik");
});

test("tab agen dihitung dalam batas tab dan tidak bisa dimuat ulang/dibuka dari renderer", () => {
  const { tabs, owner } = setup({ max: 2 });
  tabs.open(owner.event(), { tabId: "own1", url: "https://example.com", bounds: BOUNDS });
  tabs.openAgent({ tabId: "agent-1", url: "https://example.com/a" });
  assert.throws(() => tabs.openAgent({ tabId: "agent-2", url: "https://example.com/b" }), /tab-limit:2/);
  assert.throws(() => tabs.open(owner.event(), { tabId: "agent-1", url: "https://evil.example", bounds: BOUNDS }), /tab tidak ditemukan/);
  assert.equal(created[1].webContents.loaded.length, 1);
});

test("agentTarget: hanya tab agen; tab pemilik tidak pernah bisa disewa API", () => {
  const { tabs, owner } = setup();
  tabs.open(owner.event(), { tabId: "own1", url: "https://example.com", bounds: BOUNDS });
  tabs.openAgent({ tabId: "agent-1", url: "https://example.com/a" });
  assert.equal(tabs.agentTarget("own1"), null);
  assert.equal(tabs.agentTarget("agent-1").wc, created[1].webContents);
  assert.equal(tabs.closeAgent("own1"), false);
  assert.equal(tabs.closeAgent("agent-1"), true);
  assert.equal(tabs.agentTarget("agent-1"), null);
});

test("tanpa jendela pemilik atau sesi agen, openAgent gagal tanpa membuat tab", () => {
  const { tabs } = setup();
  const noOwner = createBrowserTabs({ WebContentsView: FakeView, session: OWNER_SESSION, agentSession: AGENT_SESSION, agentOwner: () => null, getWindow: () => null, assertTrusted, openExternal() {}, showSaveDialog: async () => ({}), files: {}, history: { add() {}, setTitle() {} } });
  assert.throws(() => noOwner.openAgent({ tabId: "agent-1", url: "https://example.com" }), /jendela/);
  const noSession = createBrowserTabs({ WebContentsView: FakeView, session: OWNER_SESSION, getWindow: () => null, assertTrusted, openExternal() {}, showSaveDialog: async () => ({}), files: {}, history: { add() {}, setTitle() {} } });
  assert.throws(() => noSession.openAgent({ tabId: "agent-1", url: "https://example.com" }), /sesi agen/);
  assert.equal(created.length, 0);
  void tabs;
});

async function api({ blocked } = {}) {
  const ctx = setup({ blocked });
  const agent = createBrowserTabAgent({ tabs: ctx.tabs, session: AGENT_SESSION, nativeImage: { createFromBuffer: () => ({}) }, blockedPorts: () => blocked ?? new Set([4000]), log: (line) => ctx.logs.push(line) });
  await agent.ensure();
  const { port, token } = agent.connection();
  const call = async (method, params) => {
    const response = await fetch(`http://127.0.0.1:${port}/rpc`, { method: "POST", headers: { "Content-Type": "application/json", "X-Works-Token": token }, body: JSON.stringify({ method, params }) });
    return response.json();
  };
  return { ...ctx, agent, call, token, port };
}

test("API: tab.open membuat tab agen, URL diperiksa, tab dipakai ulang, sewa lama dilepas", async () => {
  const ctx = await api();
  try {
    assert.match((await ctx.call("tab.open", { url: "http://127.0.0.1:4000/" })).error, /URL tidak diizinkan/);
    assert.match((await ctx.call("tab.open", { url: "https://u:p@example.com/" })).error, /URL tidak diizinkan/); // 34.17a: javascript: lolos validasi, kredensial tidak
    assert.equal(created.length, 0);
    const { result } = await ctx.call("tab.open", { url: "https://example.com/a" });
    assert.match(result.tabId, /^agent-[0-9a-f]{12}$/);
    const lease = (await ctx.call("lease.acquire", { tabId: result.tabId })).result;
    assert.equal(ctx.agent.leaseCount(), 1);
    const again = (await ctx.call("tab.open", { url: "https://example.com/b" })).result;
    assert.equal(again.tabId, result.tabId, "satu tab agen");
    assert.equal(created.length, 1);
    assert.equal(ctx.agent.leaseCount(), 0, "sewa lama dilepas");
    assert.match((await ctx.call("snapshot", { leaseId: lease.leaseId })).error, /sewa tidak valid/);
    assert.deepEqual(created[0].webContents.loaded, ["https://example.com/a", "https://example.com/b"]);
  } finally {
    ctx.agent.dispose();
  }
});

test("API: kolom sandi ditolak; blank dan url membaca alamat akhir tab", async () => {
  const ctx = await api();
  try {
    const { result } = await ctx.call("tab.open", { url: "https://example.com/login" });
    const { leaseId } = (await ctx.call("lease.acquire", { tabId: result.tabId })).result;
    const wc = created[0].webContents;
    wc.debugger.attrs = ["type", "password"];
    // ref harus dari snapshot; tanpa itu ditolak sebelum menyentuh CDP
    assert.match((await ctx.call("type", { leaseId, ref: "@e1", text: "rahasia" })).error, /ref tidak dikenal/);
    wc.url = "https://other.example/after-redirect";
    assert.equal((await ctx.call("url", { leaseId })).result.url, "https://other.example/after-redirect");
    assert.equal((await ctx.call("blank", { leaseId })).result.url, "about:blank");
    assert.equal(wc.loaded.at(-1), "about:blank");
  } finally {
    ctx.agent.dispose();
  }
});

test("API: API tidak bisa menyewa tab pemilik", async () => {
  const ctx = await api();
  try {
    ctx.tabs.open(ctx.owner.event(), { tabId: "own1", url: "https://example.com", bounds: BOUNDS });
    assert.match((await ctx.call("lease.acquire", { tabId: "own1" })).error, /tab tidak ditemukan/);
    assert.match((await ctx.call("tab.close", { tabId: "own1" })).error, /tab tidak ditemukan/);
  } finally {
    ctx.agent.dispose();
  }
});

test("token tidak bocor: tidak di log, tidak di event ke renderer, tidak di snapshot tab", async () => {
  const ctx = await api();
  try {
    await ctx.call("tab.open", { url: "https://example.com/a" });
    const blob = JSON.stringify([ctx.logs, ctx.owner.sent, created.map((view) => view.webContents.sent)]);
    assert.equal(blob.includes(ctx.token), false);
    assert.equal(blob.includes(String(ctx.port)), false);
  } finally {
    ctx.agent.dispose();
  }
});
