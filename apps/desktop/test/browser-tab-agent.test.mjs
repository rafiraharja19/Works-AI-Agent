import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createBrowserTabAgent, summarizeAxTree } from "../src/browser-tab-agent.mjs";

const SESSION = { name: "browser" };

class FakeDebugger {
  constructor() {
    this.attached = false;
    this.commands = [];
    this.attachCount = 0;
  }
  isAttached() {
    return this.attached;
  }
  attach() {
    this.attached = true;
    this.attachCount++;
  }
  detach() {
    this.attached = false;
  }
  async sendCommand(method, params) {
    this.commands.push([method, params]);
    if (method === "Accessibility.getFullAXTree")
      return { nodes: [{ role: { value: "button" }, name: { value: "Go" }, backendDOMNodeId: 7 }, { role: { value: "textbox" }, name: { value: "q" }, backendDOMNodeId: 9 }] };
    if (method === "Page.captureScreenshot") return { data: Buffer.from("png").toString("base64") };
    if (method === "DOM.getBoxModel") return { model: { content: [0, 0, 10, 0, 10, 10, 0, 10] } };
    if (method === "DOM.describeNode") return { node: { attributes: params.backendNodeId === 9 ? ["type", "password"] : ["type", "text"] } };
    return {};
  }
}
class FakeWc extends EventEmitter {
  constructor(session = SESSION) {
    super();
    this.session = session;
    this.debugger = new FakeDebugger();
    this.url = "https://example.com/";
    this.loaded = [];
  }
  isDestroyed() {
    return false;
  }
  getURL() {
    return this.url;
  }
  getTitle() {
    return "title";
  }
  loadURL(url) {
    this.loaded.push(url);
    this.url = url;
    return Promise.resolve();
  }
  async capturePage() {
    return { getSize: () => ({ width: 100, height: 50 }), resize() { return this; }, toPNG: () => Buffer.from("png") };
  }
}

const images = [];
const fakeImage = () => ({ getSize: () => ({ width: 100, height: 50 }), resize() { return this; }, toPNG: () => Buffer.from("png") });
async function setup({ blocked = new Set([4000]), processes, stopProcess } = {}) {
  const wcs = new Map([["tab1", new FakeWc()]]);
  const listeners = new Set();
  const tabs = {
    agentTarget: (id) => (wcs.has(id) ? { wc: wcs.get(id), appearance: "system" } : null),
    onTabClosed: (l) => (listeners.add(l), () => listeners.delete(l)),
  };
  const logs = [];
  const agent = createBrowserTabAgent({ tabs, session: SESSION, nativeImage: { createFromBuffer: (buf) => images.pop?.() ?? fakeImage(buf.length) }, blockedPorts: () => blocked, log: (l) => logs.push(l), processes, stopProcess });
  await agent.ensure();
  const { port, token } = agent.connection();
  const call = async (method, params, { headers = {}, useToken = true, host } = {}) => {
    const response = await fetch(`http://127.0.0.1:${port}/rpc`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(useToken ? { "X-Works-Token": token } : {}), ...(host ? { Host: host } : {}), ...headers },
      body: JSON.stringify({ method, params }),
    });
    return response.status === 200 ? response.json() : { status: response.status };
  };
  return { agent, wcs, listeners, logs, call, port, token };
}

test("token salah atau hilang ditolak (403)", async () => {
  const { agent, call, token } = await setup();
  try {
    assert.deepEqual(await call("lease.acquire", { tabId: "tab1" }, { useToken: false }), { status: 403 });
    assert.deepEqual(await call("lease.acquire", { tabId: "tab1" }, { headers: { "X-Works-Token": "x".repeat(token.length) } }), { status: 403 });
    assert.deepEqual(await call("lease.acquire", { tabId: "tab1" }, { headers: { "X-Works-Token": "" } }), { status: 403 });
    assert.equal(agent.leaseCount(), 0);
  } finally {
    agent.dispose();
  }
});

test("Origin, Host asing, dan jalur lain ditolak", async () => {
  const { agent, call, port, token } = await setup();
  try {
    assert.deepEqual(await call("lease.acquire", { tabId: "tab1" }, { headers: { Origin: "https://evil.example" } }), { status: 403 });
    assert.equal((await fetch(`http://127.0.0.1:${port}/other`, { method: "POST", headers: { "Content-Type": "application/json", "X-Works-Token": token }, body: "{}" })).status, 403);
    assert.equal((await fetch(`http://127.0.0.1:${port}/rpc`, { headers: { "X-Works-Token": token } })).status, 403);
  } finally {
    agent.dispose();
  }
});

test("hanya mendengar di loopback", async () => {
  const { agent } = await setup();
  try {
    // port terikat ke 127.0.0.1: alamat non-loopback tidak menyambung
    const { networkInterfaces } = await import("node:os");
    const external = Object.values(networkInterfaces()).flat().find((i) => i && !i.internal && i.family === "IPv4");
    if (external) await assert.rejects(fetch(`http://${external.address}:${agent.port}/rpc`, { method: "POST", signal: AbortSignal.timeout(1500) }));
    assert.ok(agent.port > 0);
  } finally {
    agent.dispose();
  }
});

test("id tab tak dikenal, tab non-partisi, dan id berbahaya ditolak", async () => {
  const { agent, call, wcs } = await setup();
  try {
    for (const tabId of ["nope", "main", "../x", "", 5, null]) assert.match((await call("lease.acquire", { tabId })).error, /id tab tidak valid|tab tidak ditemukan/);
    wcs.set("works", new FakeWc({ name: "works-main-session" })); // simulasi invarian rusak: wc dari sesi lain
    assert.equal((await call("lease.acquire", { tabId: "works" })).error, "tab tidak ditemukan");
    assert.equal(wcs.get("works").debugger.attachCount, 0);
  } finally {
    agent.dispose();
  }
});

test("sewa: satu pemegang per tab, attach saat sewa, detach saat dilepas", async () => {
  const { agent, call, wcs } = await setup();
  try {
    const dbg = wcs.get("tab1").debugger;
    assert.equal(dbg.attached, false);
    const { leaseId } = (await call("lease.acquire", { tabId: "tab1" })).result;
    assert.equal(dbg.attached, true);
    assert.equal((await call("lease.acquire", { tabId: "tab1" })).error, "tab sedang disewa");
    assert.deepEqual((await call("lease.release", { leaseId })).result, { released: true });
    assert.equal(dbg.attached, false);
    assert.equal(agent.leaseCount(), 0);
    assert.equal((await call("snapshot", { leaseId })).error, "sewa tidak valid");
  } finally {
    agent.dispose();
  }
});

test("sewa dilepas saat tab ditutup dan saat aplikasi keluar", async () => {
  const { agent, call, wcs, listeners } = await setup();
  const dbg = wcs.get("tab1").debugger;
  const { leaseId } = (await call("lease.acquire", { tabId: "tab1" })).result;
  for (const l of listeners) l("tab1");
  assert.equal(dbg.attached, false);
  assert.equal(agent.leaseCount(), 0);
  assert.equal((await call("snapshot", { leaseId })).error, "sewa tidak valid");
  await call("lease.acquire", { tabId: "tab1" });
  assert.equal(dbg.attached, true);
  agent.dispose();
  assert.equal(dbg.attached, false);
  assert.equal(agent.leaseCount(), 0);
});

test("operasi tanpa sewa ditolak; snapshot memberi ref; click dan type memakai ref", async () => {
  const { agent, call, wcs } = await setup();
  try {
    assert.equal((await call("snapshot", {})).error, "sewa tidak valid");
    const { leaseId } = (await call("lease.acquire", { tabId: "tab1" })).result;
    assert.equal((await call("click", { leaseId, ref: "@e1" })).error, "ref tidak dikenal; ambil snapshot baru");
    const snap = (await call("snapshot", { leaseId })).result;
    assert.equal(snap.untrusted, true);
    assert.match(snap.snapshot, /@e1 button "Go"/);
    assert.equal((await call("click", { leaseId, ref: "@e1" })).result.clicked, "@e1");
    const types = wcs.get("tab1").debugger.commands.filter(([m]) => m === "Input.dispatchMouseEvent").map(([, p]) => p.type);
    assert.deepEqual(types, ["mouseMoved", "mousePressed", "mouseReleased"]);
    assert.equal((await call("click", { leaseId, ref: "e1; drop" })).error, "ref tidak valid");
    // ketik ke kolom sandi (ref @e2) ditolak; kolom biasa tidak ada di fixture ini
    assert.equal((await call("type", { leaseId, ref: "@e2", text: "rahasia" })).error, "kolom sandi ditolak");
    assert.equal(wcs.get("tab1").debugger.commands.some(([m]) => m === "Input.insertText"), false);
    assert.equal((await call("type", { leaseId, ref: "@e1", text: "x".repeat(2001) })).error, "teks tidak valid");
  } finally {
    agent.dispose();
  }
});

test("navigate: skema terlarang, kredensial, dan port Works ditolak; URL sah dimuat", async () => {
  const { agent, call, wcs } = await setup();
  try {
    const { leaseId } = (await call("lease.acquire", { tabId: "tab1" })).result;
    for (const url of ["https://u:p@example.com/", "http://127.0.0.1:4000/", "https://example.com:4000/", "bukan url", "", 5])
      assert.equal((await call("navigate", { leaseId, url })).error, "URL tidak diizinkan", String(url));
    assert.equal(wcs.get("tab1").loaded.length, 0);
    assert.equal((await call("navigate", { leaseId, url: "https://example.org/x" })).result.url, "https://example.org/x");
    // 34.17a: skema apa pun lolos validasi (termasuk file:)
    assert.equal((await call("navigate", { leaseId, url: "file:///C:/Windows/win.ini" })).error, undefined);
  } finally {
    agent.dispose();
  }
});

test("screenshot dibatasi ukuran PNG (sama dengan 34.9)", async () => {
  const { agent, call, wcs } = await setup();
  try {
    const { leaseId } = (await call("lease.acquire", { tabId: "tab1" })).result;
    const shot = (await call("screenshot", { leaseId })).result;
    assert.match(shot.dataUrl, /^data:image\/png;base64,/);
    assert.equal(shot.untrusted, true);
    images.push({ getSize: () => ({ width: 1000, height: 1000 }), resize() { return this; }, toPNG: () => Buffer.alloc(5 * 1024 * 1024) });
    assert.equal((await call("screenshot", { leaseId })).error, "screenshot terlalu besar");
  } finally {
    agent.dispose();
  }
});

test("log tidak memuat token, port, atau URL; galat CDP tidak diteruskan", async () => {
  const { agent, call, wcs, logs, token, port } = await setup();
  try {
    const { leaseId } = (await call("lease.acquire", { tabId: "tab1" })).result;
    wcs.get("tab1").debugger.sendCommand = async () => {
      throw new Error("Target closed C:\\secret\\path");
    };
    assert.equal((await call("snapshot", { leaseId })).error, "perintah gagal");
    await call("navigate", { leaseId, url: "https://example.org/rahasia?q=1" });
    const all = logs.join("\n");
    assert.ok(!all.includes(token) && !all.includes(String(port)) && !all.includes("rahasia"));
  } finally {
    agent.dispose();
  }
});

test("tidak ada port debugging: modul agen dan main.mjs tidak membuka --remote-debugging-port di aplikasi terpasang", () => {
  assert.ok(!/remote-debugging|inspector|--inspect/.test(readFileSync(new URL("../src/browser-tab-agent.mjs", import.meta.url), "utf8")));
  const main = readFileSync(new URL("../src/main.mjs", import.meta.url), "utf8");
  const lines = main.split("\n").filter((l) => l.includes("remote-debugging-port"));
  assert.equal(lines.length, 1);
  assert.match(lines[0], /!app\.isPackaged && process\.env\.WORKS_DEBUG_PORT/);
  assert.ok(!/\bdebugger-address|remote-allow-origins|--inspect/.test(main));
});

test("summarizeAxTree: ref hanya untuk elemen interaktif, node diabaikan dilewati, dibatasi", () => {
  const nodes = [
    { ignored: true, role: { value: "button" }, name: { value: "x" }, backendDOMNodeId: 1 },
    { role: { value: "heading" }, name: { value: "Judul" } },
    { role: { value: "link" }, name: { value: "A\n  b" }, backendDOMNodeId: 2 },
    { role: { value: "generic" }, name: { value: "noise" } },
    { role: { value: "button" }, name: { value: "tanpa node" } },
  ];
  const { text, refs } = summarizeAxTree(nodes);
  assert.equal(text, 'heading "Judul"\n@e1 link "A b"');
  assert.deepEqual([...refs], [["@e1", 2]]);
  assert.equal(summarizeAxTree(Array(10).fill(nodes[2]), { maxNodes: 3 }).truncated, true);
});

test("36.10a: processes memberi PID dari hook proses main, tanpa dicatat di log", async () => {
  const data = { windows: [{ pid: 1, startedAt: 2 }], tabs: [], terminals: [] };
  const { agent, call, logs } = await setup({ processes: () => data });
  try {
    assert.deepEqual(await call("processes"), { result: data });
    assert.deepEqual(await call("processes", {}, { useToken: false }), { status: 403 });
    assert.deepEqual(logs.filter((line) => line.includes("processes")), []);
  } finally {
    agent.dispose();
  }
});

test("36.10b: process.stop hanya menerima tab/terminal dengan id teks dan token", async () => {
  const asked = [];
  const { agent, call } = await setup({ stopProcess: (kind, id) => (asked.push([kind, id]), id === "ada") });
  try {
    assert.deepEqual(await call("process.stop", { kind: "tab", id: "ada" }), { result: { stopped: true } });
    assert.deepEqual(await call("process.stop", { kind: "terminal", id: "hilang" }), { result: { stopped: false } });
    for (const params of [{ kind: "window", id: "ada" }, { kind: "tab", id: 5 }, {}]) assert.ok((await call("process.stop", params)).error);
    assert.deepEqual(await call("process.stop", { kind: "tab", id: "ada" }, { useToken: false }), { status: 403 });
    assert.equal(asked.length, 2);
  } finally {
    agent.dispose();
  }
});
