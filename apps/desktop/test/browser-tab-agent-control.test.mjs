import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { AGENT_PARTITION, BROWSER_PARTITION, createBrowserTabs } from "../src/browser-tab.mjs";
import { createBrowserTabAgent, PAUSED_ERROR } from "../src/browser-tab-agent.mjs";

// 34.9d: banner kendali + ambil alih. Jeda hanya dari input tepercaya pemilik; input CDP milik agen tidak menjeda.

const TRUSTED = "app://works/";
const assertTrusted = (event) => {
  if (!String(event.senderFrame?.url ?? "").startsWith(TRUSTED)) throw new Error("pengirim tidak dipercaya");
};
class FakeDebugger {
  constructor(wc) {
    this.wc = wc;
    this.attached = false;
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
  async sendCommand(method) {
    if (method === "Accessibility.getFullAXTree") return { nodes: [{ role: { value: "button" }, name: { value: "Go" }, backendDOMNodeId: 7 }] };
    if (method === "DOM.getBoxModel") return { model: { content: [0, 0, 10, 0, 10, 10, 0, 10] } };
    // Seperti Chromium: event CDP bisa ikut terlihat oleh pengamat input webContents; harus tetap tidak menjeda.
    if (method === "Input.dispatchMouseEvent") this.wc.emit("input-event", {}, { type: "mouseDown" });
    if (method === "Input.insertText") this.wc.emit("input-event", {}, { type: "char" });
    return {};
  }
}
class FakeContents extends EventEmitter {
  constructor() {
    super();
    this.sent = [];
    this.url = "";
    this.destroyedFlag = false;
    this.debugger = new FakeDebugger(this);
    this.navigationHistory = { canGoBack: () => false, canGoForward: () => false, goBack() {}, goForward() {} };
  }
  isDestroyed() {
    return this.destroyedFlag;
  }
  loadURL(url) {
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
    this.webContents = new FakeContents();
    this.webContents.session = options.webPreferences.session;
    created.push(this);
  }
  setBounds() {}
  setVisible() {}
}
const AGENT_SESSION = { name: AGENT_PARTITION };

async function setup() {
  created.length = 0;
  const owner = new FakeContents();
  const other = new FakeContents();
  const tabs = createBrowserTabs({
    WebContentsView: FakeView,
    session: { name: BROWSER_PARTITION },
    agentSession: AGENT_SESSION,
    agentOwner: () => owner,
    getWindow: () => ({ contentView: { addChildView() {}, removeChildView() {} } }),
    assertTrusted,
    openExternal() {},
    showSaveDialog: async () => ({ canceled: true }),
    files: {},
    history: { add() {}, setTitle() {} },
  });
  const agent = createBrowserTabAgent({ tabs, session: AGENT_SESSION, nativeImage: { createFromBuffer: () => ({}) } });
  await agent.ensure();
  const { port, token } = agent.connection();
  const call = async (method, params) => (await fetch(`http://127.0.0.1:${port}/rpc`, { method: "POST", headers: { "Content-Type": "application/json", "X-Works-Token": token }, body: JSON.stringify({ method, params }) })).json();
  const opened = await call("tab.open", { url: "https://example.com/a" });
  if (!opened.result) throw new Error(JSON.stringify(opened));
  const { tabId } = opened.result;
  const { result: { leaseId } } = await call("lease.acquire", { tabId });
  const wc = created[0].webContents;
  const states = () => owner.sent.filter(([channel]) => channel === "browser:agent-control").map(([, , state]) => state);
  return { tabs, agent, call, tabId, leaseId, wc, owner, other, states };
}

test("sewa aktif mengirim status running ke jendela pemilik saja", async () => {
  const ctx = await setup();
  try {
    assert.deepEqual(ctx.states(), ["running"]);
    assert.deepEqual(ctx.other.sent, []);
    assert.deepEqual(created[0].webContents.sent, [], "tidak ke webContents halaman");
  } finally {
    ctx.agent.dispose();
  }
});

test("klik/ketik tepercaya pemilik menjeda; panggilan berikutnya ditolak 'dijeda pemilik' sampai Continue", async () => {
  const ctx = await setup();
  try {
    ctx.wc.emit("input-event", {}, { type: "mouseMove" });
    ctx.wc.emit("input-event", {}, { type: "mouseWheel" });
    assert.deepEqual(ctx.states(), ["running"], "gerak dan gulir tidak menjeda");
    ctx.wc.emit("input-event", {}, { type: "keyDown" });
    assert.deepEqual(ctx.states(), ["running", "paused"]);
    assert.equal((await ctx.call("snapshot", { leaseId: ctx.leaseId })).error, PAUSED_ERROR);
    assert.equal((await ctx.call("url", { leaseId: ctx.leaseId })).error, PAUSED_ERROR);
    assert.equal(ctx.agent.resume("tidak-ada"), false);
    assert.equal(ctx.agent.resume(ctx.tabId), true);
    assert.deepEqual(ctx.states(), ["running", "paused", "running"]);
    assert.ok((await ctx.call("snapshot", { leaseId: ctx.leaseId })).result);
  } finally {
    ctx.agent.dispose();
  }
});

test("input sintetis CDP milik agen (klik dan ketik) tidak menjeda", async () => {
  const ctx = await setup();
  try {
    await ctx.call("snapshot", { leaseId: ctx.leaseId });
    assert.ok((await ctx.call("click", { leaseId: ctx.leaseId, ref: "@e1" })).result);
    assert.ok((await ctx.call("type", { leaseId: ctx.leaseId, ref: "@e1", text: "halo" })).result);
    assert.deepEqual(ctx.states(), ["running"]);
    assert.ok((await ctx.call("snapshot", { leaseId: ctx.leaseId })).result);
  } finally {
    ctx.agent.dispose();
  }
});

test("Stop melepas sewa (debugger lepas, listener input dicabut, status idle) dan panggilan berikutnya ditolak", async () => {
  const ctx = await setup();
  try {
    assert.equal(ctx.wc.listenerCount("input-event"), 1);
    assert.equal(ctx.agent.stop(ctx.tabId), true);
    assert.equal(ctx.agent.leaseCount(), 0);
    assert.equal(ctx.wc.listenerCount("input-event"), 0);
    assert.equal(ctx.wc.debugger.isAttached(), false);
    assert.deepEqual(ctx.states(), ["running", "idle"]);
    assert.equal((await ctx.call("snapshot", { leaseId: ctx.leaseId })).error, "sewa tidak valid");
    assert.equal(ctx.agent.stop(ctx.tabId), false);
  } finally {
    ctx.agent.dispose();
  }
});

test("lease.release tetap jalan saat dijeda", async () => {
  const ctx = await setup();
  try {
    ctx.wc.emit("input-event", {}, { type: "mouseDown" });
    assert.deepEqual((await ctx.call("lease.release", { leaseId: ctx.leaseId })).result, { released: true });
    assert.equal(ctx.agent.leaseCount(), 0);
  } finally {
    ctx.agent.dispose();
  }
});

test("IPC agentStop/agentResume: hanya jendela pemilik tab agen; tab pemilik ditolak", async () => {
  const ctx = await setup();
  try {
    const foreign = ctx.other.event();
    assert.throws(() => ctx.tabs.agentStop(foreign, { tabId: ctx.tabId }), /tab tidak ditemukan/);
    assert.throws(() => ctx.tabs.agentStop(ctx.owner.event("https://evil.example/"), { tabId: ctx.tabId }), /tidak dipercaya/);
    ctx.wc.emit("input-event", {}, { type: "mouseDown" });
    assert.deepEqual(ctx.tabs.agentResume(ctx.owner.event(), { tabId: ctx.tabId }), { resumed: true });
    assert.deepEqual(ctx.tabs.agentStop(ctx.owner.event(), { tabId: ctx.tabId }), { stopped: true });
    assert.equal(ctx.agent.leaseCount(), 0);
  } finally {
    ctx.agent.dispose();
  }
});
