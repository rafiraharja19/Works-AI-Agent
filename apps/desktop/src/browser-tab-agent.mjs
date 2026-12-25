// Debugger tab browser + API loopback bertoken (Fase 34.9b, keputusan BT-1 di docs/design/rencana-computer-use-tab-agen.md).
// Proses main memegang `webContents.debugger` tab browser (partisi `persist:works-browser`) lewat SEWA: satu pemegang per tab, attach saat sewa,
// detach saat sewa dilepas / tab ditutup / aplikasi keluar. API JSON kecil di 127.0.0.1 (port acak, token acak per peluncuran, dibanding waktu-konstan)
// hanya bisa menyasar tab yang dikelola `createBrowserTabs`; jendela Works, side chat, dan webview lain tidak ada di peta itu. Port debugging Chromium
// TIDAK dibuka. Token/alamat tidak pernah dicatat, dikirim ke renderer, atau masuk env PTY. Semua isi hasil berasal dari halaman web (`untrusted: true`).
// Pola sewa/kanal debugger terinspirasi stablyai/orca (MIT, Lovecast Inc.: src/main/browser/cdp/debugger/electron-debugger-lease.ts); ditulis ulang untuk Works.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { encodePng } from "./browser-grab.mjs";
import { parseBrowserUrl, shouldBlockRequest } from "./browser-tab.mjs";

export const MAX_BODY_BYTES = 64 * 1024;
export const MAX_TYPE_LENGTH = 2000;
export const MAX_SNAPSHOT_NODES = 400;
export const MAX_NAME_LENGTH = 120;
export const LEASE_IDLE_MS = 10 * 60 * 1000; // sewa menganggur selama ini boleh diambil pemegang baru (klien yang mati)

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const SETTLE_MS = 3000;
/** Tunggu muat selesai (maks `SETTLE_MS`): URL yang dilaporkan setelah klik/navigasi harus URL akhir, bukan sebelum pengalihan. */
const settle = async (wc) => {
  const end = Date.now() + SETTLE_MS;
  while (wc.isLoading?.() && Date.now() < end) await sleep(50);
};

/** 34.9d: jenis input tepercaya yang dianggap "pemilik mengambil alih" (gulir/gerak kursor tidak). */
const TAKEOVER_INPUT = new Set(["mouseDown", "keyDown", "rawKeyDown", "char", "touchStart"]);
export const PAUSED_ERROR = "dijeda pemilik";
const AGENT_INPUT_GRACE_MS = 80;

const TAB_ID = /^[A-Za-z0-9_-]{1,80}$/;
const LEASE_ID = /^[0-9a-f]{32}$/;
const REF = /^@e[1-9][0-9]{0,4}$/;
const INTERACTIVE = new Set(["link", "button", "textbox", "searchbox", "combobox", "checkbox", "radio", "menuitem", "tab", "switch", "slider", "option", "spinbutton", "listbox"]);
const TEXTUAL = new Set(["heading", "StaticText", "image", "paragraph", "ListMarker"]);

class RpcError extends Error {}
const fail = (message) => {
  throw new RpcError(message);
};

/** Daftar baris pohon aksesibilitas ringkas + peta ref -> backendDOMNodeId. Murni (diuji tanpa Electron). */
export function summarizeAxTree(nodes, { maxNodes = MAX_SNAPSHOT_NODES } = {}) {
  const lines = [];
  const refs = new Map();
  let truncated = false;
  for (const node of Array.isArray(nodes) ? nodes : []) {
    if (!node || node.ignored) continue;
    const role = String(node.role?.value ?? "");
    const name = String(node.name?.value ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_NAME_LENGTH);
    const interactive = INTERACTIVE.has(role) && Number.isInteger(node.backendDOMNodeId);
    if (!interactive && !(TEXTUAL.has(role) && name)) continue;
    if (lines.length >= maxNodes) {
      truncated = true;
      break;
    }
    if (interactive) {
      const ref = `@e${refs.size + 1}`;
      refs.set(ref, node.backendDOMNodeId);
      lines.push(`${ref} ${role} ${JSON.stringify(name)}`);
    } else lines.push(`${role} ${JSON.stringify(name)}`);
  }
  return { text: lines.join("\n"), refs, truncated };
}

/**
 * @param {object} deps
 * @param {{ agentTarget(tabId: string): ({ wc: any, appearance: string } | null), onTabClosed(listener: (tabId: string) => void): () => void, openAgent?(request: { tabId: string, url: string }): string, closeAgent?(tabId: string): boolean }} deps.tabs
 * @param {any} deps.session  sesi partisi browser: sasaran dengan sesi lain ditolak (pagar kedua)
 * @param {{ createFromBuffer(buffer: Buffer): any }} deps.nativeImage  Electron `nativeImage` (decode PNG dari CDP ke batas ukuran yang sama dengan 34.9)
 * @param {() => Set<number>} deps.blockedPorts
 */
export function createBrowserTabAgent({ tabs, session, nativeImage, blockedPorts = () => new Set(), log = () => {}, now = Date.now, processes = () => ({}), stopProcess = () => false }) {
  const token = randomBytes(24).toString("hex"); // 192 bit
  const tokenDigest = createHash("sha256").update(token).digest();
  const leases = new Map(); // leaseId -> { tabId, wc, weAttached, refs, last, onNav }
  const byTab = new Map(); // tabId -> leaseId
  let agentTabId = null; // satu tab agen sekaligus (34.9c)
  let server = null;
  let starting = null;
  let port = 0;
  const unsubscribe = tabs.onTabClosed((tabId) => release(byTab.get(tabId)));
  // 34.9d: status kendali hanya di proses main; renderer pemilik menerima event, tidak pernah menentukan jeda.
  const control = (tabId, state) => {
    try {
      tabs.sendAgentControl?.(tabId, state);
    } catch {
      /* jendela pemilik sudah hancur */
    }
  };

  const tokenOk = (value) => typeof value === "string" && timingSafeEqual(createHash("sha256").update(value).digest(), tokenDigest);

  function release(leaseId) {
    const lease = leases.get(leaseId);
    if (!lease) return false;
    leases.delete(leaseId);
    if (byTab.get(lease.tabId) === leaseId) byTab.delete(lease.tabId);
    try {
      lease.wc.removeListener("did-start-navigation", lease.onNav);
      lease.wc.removeListener("input-event", lease.onInput);
      const dbg = lease.wc.debugger;
      if (dbg.isAttached()) dbg.sendCommand("Emulation.setFocusEmulationEnabled", { enabled: false }).catch(() => undefined);
      // Emulasi tampilan (34.7) memakai debugger yang sama: jangan dilepas selama mode bukan "system".
      const target = tabs.agentTarget(lease.tabId);
      if (lease.weAttached && dbg.isAttached() && (!target || target.appearance === "system")) dbg.detach();
    } catch {
      /* webContents sudah hancur */
    }
    control(lease.tabId, "idle");
    log(`agent-tab lease released tab=${lease.tabId}`);
    return true;
  }

  const target = (tabId) => {
    if (typeof tabId !== "string" || !TAB_ID.test(tabId)) fail("id tab tidak valid");
    const found = tabs.agentTarget(tabId);
    // Pagar kedua: hanya webContents di partisi browser. Peta `tabs` sudah hanya berisi view tab browser; ini menolak bila invariannya rusak.
    if (!found || found.wc.isDestroyed() || found.wc.session !== session) fail("tab tidak ditemukan");
    return found;
  };

  const held = (leaseId) => {
    const lease = typeof leaseId === "string" && LEASE_ID.test(leaseId) ? leases.get(leaseId) : undefined;
    if (!lease || lease.wc.isDestroyed()) fail("sewa tidak valid");
    if (lease.paused) fail(PAUSED_ERROR);
    lease.last = now();
    return lease;
  };

  // Debugger bisa dilepas pihak lain (mode tampilan "system"): pasang ulang sebelum tiap perintah.
  const send = async (lease, method, params) => {
    const dbg = lease.wc.debugger;
    if (!dbg.isAttached()) {
      dbg.attach("1.3");
      lease.weAttached = true;
    }
    return dbg.sendCommand(method, params);
  };

  /** Input CDP milik agen sendiri tidak boleh memicu jeda: tandai selama dikirim (+ jeda singkat untuk event yang terlambat tiba). */
  const asAgent = async (lease, work) => {
    lease.agentInput += 1;
    try {
      return await work();
    } finally {
      lease.quietUntil = now() + AGENT_INPUT_GRACE_MS;
      lease.agentInput -= 1;
    }
  };

  const pause = (lease) => {
    if (lease.paused) return;
    lease.paused = true;
    control(lease.tabId, "paused");
    log(`agent-tab paused by owner tab=${lease.tabId}`);
  };

  const resolveRef = (lease, ref) => {
    if (typeof ref !== "string" || !REF.test(ref)) fail("ref tidak valid");
    const backendNodeId = lease.refs.get(ref);
    if (backendNodeId === undefined) fail("ref tidak dikenal; ambil snapshot baru");
    return backendNodeId;
  };

  const checkedUrl = (url) => {
    let href;
    try {
      href = parseBrowserUrl(url);
    } catch {
      fail("URL tidak diizinkan");
    }
    if (shouldBlockRequest(href, blockedPorts())) fail("URL tidak diizinkan");
    return href;
  };

  const methods = {
    // 36.10a: PID jendela, tab, dan terminal untuk panel resource. Hanya angka PID, id, dan waktu mulai; diminta backend saat panel dibaca.
    processes: async () => processes(),
    // 36.10b: Stop dari panel resource (backend yang memeriksa baris dan konfirmasi). Hanya tab dan terminal.
    "process.stop": async ({ kind, id }) => {
      if ((kind !== "tab" && kind !== "terminal") || typeof id !== "string") fail("argumen tidak valid");
      return { stopped: stopProcess(kind, id) === true };
    },
    // 34.9c: tab agen dibuat proses main (partisi `persist:works-agent-tab`); backend hanya meminta. Satu tab: dipakai ulang dan sewa lamanya dilepas.
    "tab.open": async ({ url }) => {
      const href = checkedUrl(url);
      if (agentTabId && tabs.agentTarget(agentTabId)) {
        release(byTab.get(agentTabId));
        void tabs.agentTarget(agentTabId).wc.loadURL(href).catch(() => undefined);
        return { tabId: agentTabId };
      }
      const tabId = `agent-${randomBytes(6).toString("hex")}`;
      try {
        tabs.openAgent({ tabId, url: href });
      } catch (error) {
        fail(String(error?.message).startsWith("tab-limit") ? "batas tab tercapai" : "tab tidak bisa dibuka");
      }
      agentTabId = tabId;
      return { tabId };
    },
    "tab.close": async ({ tabId }) => {
      target(tabId); // memastikan tab agen yang hidup
      release(byTab.get(tabId));
      if (agentTabId === tabId) agentTabId = null;
      return { closed: tabs.closeAgent(tabId) };
    },
    "lease.acquire": async ({ tabId }) => {
      const { wc } = target(tabId);
      const existing = leases.get(byTab.get(tabId));
      if (existing && now() - existing.last < LEASE_IDLE_MS) fail("tab sedang disewa");
      if (existing) release(byTab.get(tabId));
      const dbg = wc.debugger;
      let weAttached = false;
      if (!dbg.isAttached()) {
        dbg.attach("1.3");
        weAttached = true;
      }
      await send({ wc }, "Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => undefined); // halaman dianggap fokus walau jendela terhalang
      const leaseId = randomBytes(16).toString("hex");
      const lease = { tabId, wc, weAttached, refs: new Map(), last: now(), onNav: null, onInput: null, paused: false, agentInput: 0, quietUntil: 0 };
      lease.onInput = (_event, input) => {
        if (lease.agentInput > 0 || now() < lease.quietUntil) return;
        if (TAKEOVER_INPUT.has(input?.type)) pause(lease);
      };
      wc.on("input-event", lease.onInput);
      lease.onNav = (_event, _url, inPlace, isMainFrame) => {
        if (isMainFrame && !inPlace) lease.refs = new Map(); // node lama tidak berlaku setelah navigasi
      };
      wc.on("did-start-navigation", lease.onNav);
      leases.set(leaseId, lease);
      byTab.set(tabId, leaseId);
      control(tabId, "running");
      log(`agent-tab lease acquired tab=${tabId}`);
      return { leaseId };
    },
    "lease.release": async ({ leaseId }) => ({ released: typeof leaseId === "string" && LEASE_ID.test(leaseId) && release(leaseId) }), // juga saat dijeda

    snapshot: async ({ leaseId }) => {
      const lease = held(leaseId);
      await settle(lease.wc);
      await send(lease, "Accessibility.enable");
      const { nodes } = await send(lease, "Accessibility.getFullAXTree");
      const tree = summarizeAxTree(nodes);
      lease.refs = tree.refs;
      return { untrusted: true, url: lease.wc.getURL(), title: String(lease.wc.getTitle() ?? "").slice(0, MAX_NAME_LENGTH), snapshot: tree.text, truncated: tree.truncated };
    },

    navigate: async ({ leaseId, url }) => {
      const lease = held(leaseId);
      const href = checkedUrl(url);
      lease.refs = new Map();
      await lease.wc.loadURL(href).catch(() => undefined); // galat muat dilaporkan lewat did-fail-load tab
      return { untrusted: true, url: lease.wc.getURL() };
    },

    back: async ({ leaseId }) => {
      const lease = held(leaseId);
      const history = lease.wc.navigationHistory;
      if (history?.canGoBack()) history.goBack();
      lease.refs = new Map();
      await sleep(150);
      await settle(lease.wc);
      return { untrusted: true, url: lease.wc.getURL() };
    },

    blank: async ({ leaseId }) => {
      const lease = held(leaseId);
      lease.refs = new Map();
      await lease.wc.loadURL("about:blank").catch(() => undefined);
      return { url: lease.wc.getURL() };
    },

    url: async ({ leaseId }) => {
      const lease = held(leaseId);
      await sleep(150); // pengalihan yang dipicu klik baru mulai sesudah aksi
      await settle(lease.wc);
      return { untrusted: true, url: lease.wc.getURL(), title: String(lease.wc.getTitle() ?? "").slice(0, MAX_NAME_LENGTH) };
    },

    click: async ({ leaseId, ref }) => {
      const lease = held(leaseId);
      const backendNodeId = resolveRef(lease, ref);
      await send(lease, "DOM.scrollIntoViewIfNeeded", { backendNodeId }).catch(() => undefined);
      const { model } = await send(lease, "DOM.getBoxModel", { backendNodeId }).catch(() => fail("elemen tidak bisa diklik"));
      const q = model?.content;
      if (!Array.isArray(q) || q.length < 8) fail("elemen tidak bisa diklik");
      const x = (q[0] + q[2] + q[4] + q[6]) / 4;
      const y = (q[1] + q[3] + q[5] + q[7]) / 4;
      await asAgent(lease, async () => {
        for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) {
          await send(lease, "Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" ? "none" : "left", clickCount: type === "mouseMoved" ? 0 : 1 });
        }
      });
      return { clicked: ref };
    },

    type: async ({ leaseId, ref, text }) => {
      const lease = held(leaseId);
      if (typeof text !== "string" || text.length === 0 || text.length > MAX_TYPE_LENGTH) fail("teks tidak valid");
      const backendNodeId = resolveRef(lease, ref);
      // Kolom sandi hanya lewat vault (`vault_fill`); backend menolak lebih dulu, di sini ditolak sebagai pagar kedua.
      const { node } = await send(lease, "DOM.describeNode", { backendNodeId }).catch(() => fail("elemen tidak ditemukan"));
      const attrs = node?.attributes ?? [];
      for (let i = 0; i + 1 < attrs.length; i += 2) if (attrs[i] === "type" && String(attrs[i + 1]).toLowerCase() === "password") fail("kolom sandi ditolak");
      await send(lease, "DOM.focus", { backendNodeId }).catch(() => fail("elemen tidak bisa difokus"));
      await asAgent(lease, () => send(lease, "Input.insertText", { text }));
      return { typed: text.length };
    },

    screenshot: async ({ leaseId }) => {
      const lease = held(leaseId);
      await settle(lease.wc);
      // CDP (bukan `capturePage`): tetap jalan saat jendela Works tertutup/terhalang (halaman `hidden`). Batas ukuran sama dengan 34.9.
      const { data } = await send(lease, "Page.captureScreenshot", { format: "png" });
      const image = encodePng(nativeImage.createFromBuffer(Buffer.from(String(data), "base64")));
      if (!image) fail("screenshot terlalu besar");
      return { untrusted: true, url: lease.wc.getURL(), ...image };
    },
  };

  const reject = (req, res) => {
    req.resume();
    res.writeHead(403, { "Content-Length": "0", Connection: "close" });
    res.end();
  };
  const reply = (res, body) => {
    const data = JSON.stringify(body);
    res.writeHead(200, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data), Connection: "close" });
    res.end(data);
  };

  const handle = (req, res) => {
    // Metode, jalur, Host (anti DNS rebinding), tanpa Origin (bukan dari halaman web), tipe isi, token. Semua penolakan sama: 403 kosong.
    if (req.method !== "POST" || req.url !== "/rpc") return reject(req, res);
    if (req.headers.host !== `127.0.0.1:${port}` || req.headers.origin !== undefined) return reject(req, res);
    if (!/^application\/json\s*(;|$)/i.test(String(req.headers["content-type"] ?? ""))) return reject(req, res);
    if (!tokenOk(req.headers["x-works-token"])) return reject(req, res);
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) req.destroy();
      else chunks.push(chunk);
    });
    req.on("end", async () => {
      if (size > MAX_BODY_BYTES) return;
      let body;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch {
        return reply(res, { error: "JSON tidak valid" });
      }
      const method = typeof body?.method === "string" && Object.hasOwn(methods, body.method) ? body.method : null;
      const params = body?.params && typeof body.params === "object" && !Array.isArray(body.params) ? body.params : {};
      if (!method) return reply(res, { error: "metode tidak dikenal" });
      try {
        if (method !== "processes") log(`agent-tab op=${method}`); // dibaca tiap 2 detik selama panel terbuka
        reply(res, { result: await methods[method](params) });
      } catch (error) {
        reply(res, { error: error instanceof RpcError ? error.message : "perintah gagal" }); // galat CDP/Electron tidak diteruskan apa adanya
      }
    });
  };

  // 34.9d: Stop/Continue dari pemilik (lewat IPC `browser:agentStop`/`agentResume`, sudah diperiksa pemiliknya di browser-tab.mjs).
  const controller = {
    /** Stop: sewa dilepas; panggilan agen berikutnya "sewa tidak valid" (backend juga menghentikan sesi lewat /api/browser/stop). */
    stop: (tabId) => (byTab.has(tabId) ? release(byTab.get(tabId)) : false),
    resume(tabId) {
      const lease = leases.get(byTab.get(tabId));
      if (!lease?.paused) return false;
      lease.paused = false;
      lease.last = now();
      control(tabId, "running");
      return true;
    },
  };
  tabs.setAgentController?.(controller);

  return {
    ...controller,
    /** Mulai server (malas, sekali per proses); aman dipanggil berulang. */
    ensure() {
      if (server) return Promise.resolve();
      starting ??= new Promise((resolve, reject) => {
        const s = createServer({ maxHeaderSize: 8 * 1024 }, handle);
        s.headersTimeout = 5000;
        s.requestTimeout = 15000;
        s.on("error", reject);
        s.listen(0, "127.0.0.1", () => {
          port = s.address().port;
          server = s;
          resolve();
        });
      }).catch((error) => {
        starting = null;
        throw error;
      });
      return starting;
    },
    get port() {
      return port;
    },
    /** Hanya untuk kode di proses main (34.9c: dikirim ke backend lewat POST berotentikasi). Jangan dicatat atau dikirim ke renderer/PTY. */
    connection: () => ({ port, token }),
    leaseCount: () => leases.size,
    dispose() {
      unsubscribe();
      for (const id of [...leases.keys()]) release(id);
      agentTabId = null;
      server?.closeAllConnections?.();
      server?.close();
      server = null;
      starting = null;
      port = 0;
    },
  };
}
