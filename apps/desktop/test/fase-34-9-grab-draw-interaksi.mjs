/**
 * Fase 34.9: Grab page element + Draw on screenshot ke composer side chat. Electron nyata, WORKS_DATA_DIR sementara.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectBrowser, connectPage, freePort, killProcessTree, waitForPage, waitForStableBox } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "fase-34-9-grab-draw");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), join(repoRoot, "..", "shiner", "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-fase-34-9-"));
const saveDir = mkdtempSync(join(tmpdir(), "works-fase-34-9-save-"));
const seedScript = join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py");
if (existsSync(seedScript)) execFileSync(python, ["-I", seedScript, "--data-dir", dataDir], { stdio: "pipe" });


const SECRET = "SECRET-PW-123";
const PAGE = `<!doctype html><meta charset="utf-8"><title>Grab test page</title><body style="font:16px system-ui;padding:24px;background:#fff;color:#111"><h1>Grab test page</h1><div id="target" class="card" style="width:320px;padding:16px;border:2px solid #36c;margin:16px 0"><h2>Pricing card</h2><p>Plain text inside the card.</p><input type="password" value="${SECRET}"><input type="text" value="typed-value-77"><textarea>area-secret-88</textarea><button id="b">Buy</button></div><script>window.__clicks = 0; document.addEventListener("click", () => window.__clicks++);</script></body>`;
function startServer(handler) {
  return new Promise((resolve) => {
    const server = createServer(handler);
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
  });
}
const main = await startServer((_req, res) => (res.writeHead(200, { "Content-Type": "text/html" }), res.end(PAGE)));
const TEST_URL = `http://127.0.0.1:${main.port}/`;

const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

let page;
const ev = (expr) => page.evaluate(expr);
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok: Boolean(ok) });
  console.log(`${ok ? "OK   " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
async function waitFor(fn, timeout = 25_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {
      /* ulangi */
    }
    await sleep(120);
  }
  return null;
}
const wake = async () => { await waitFor(() => click(`document.querySelector('[data-workspace-dormant="browser"] button')`), 8_000); await sleep(600); };
async function mouseClick(selector) {
  const box = await ev(`(() => { const r = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`);
  if (!box) throw new Error("elemen tidak ada: " + selector);
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x: box.x, y: box.y, button: type === "mouseMoved" ? "none" : "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
}
const has = (selector) => ev(`!!document.querySelector(${JSON.stringify(selector)})`);
const click = (expr) => ev(`(() => { const el = ${expr}; if (!el) return false; el.click(); return true; })()`);

const domShot = async (name) => {
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
};


const api = (method, path, payload) =>
  ev(`(async () => {
    const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" }, ...(${JSON.stringify(payload !== undefined)} ? { body: ${JSON.stringify(JSON.stringify(payload ?? null))} } : {}) });
    let body = null; try { body = await r.json(); } catch {}
    return { status: r.status, body };
  })()`);

function layoutModel({ convId, sideId, withSide = true }) {
  const home = { id: "tab-home", kind: "bot-chat", title: "Works UI", isPinned: true, isPinnedHome: true, color: "purple", status: "idle", botId: "works-ui" };
  const chat = { id: "tab-main", kind: "chat", title: "Main thread", isPinned: false, color: "blue", status: "idle", providerId: "anthropic", conversationId: convId };
  const browser = { id: "tab-b1", kind: "browser", title: "Grab test", url: TEST_URL, isPinned: false, color: null, status: "idle", dormant: false };
  const side = { id: "tab-side", kind: "side-chat", title: "Plan check", isPinned: false, color: "green", status: "idle", conversationId: convId, sideChatId: sideId };
  const g1 = withSide ? [side] : [chat];
  return {
    version: 1,
    root: { type: "split", direction: "horizontal", ratios: [0.5, 0.5], children: [{ type: "leaf", groupId: "g0" }, { type: "leaf", groupId: "g1" }] },
    groups: {
      g0: { id: "g0", tabs: [home, browser], activeTabId: "tab-b1", recentTabIds: ["tab-home", "tab-b1"] },
      g1: { id: "g1", tabs: g1, activeTabId: g1[0].id, recentTabIds: [g1[0].id] },
    },
    activeGroupId: "g0",
    preset: "2x1",
    filledGroupId: null,
  };
}
async function open({ theme, layout, width = 1280 }) {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(
    localStorage.setItem("works.theme", ${JSON.stringify(theme)}),
    window.works.desktop.setTheme(${JSON.stringify(theme)}),
    localStorage.setItem("works.uiSize", "default"),
    localStorage.setItem("works.sidebarCollapsed", "0"),
    localStorage.setItem("works.workspaceLayout.v1", ${JSON.stringify(JSON.stringify(layout))}),
    (window.__worksReloading = true, location.hash = "#/chat")
  )`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!window.__worksReloading && document.readyState === "complete" && !!document.querySelector('[data-workspace-tab-bar]')`), 25_000);
  await waitForStableBox(page, "[data-workspace-tab-bar]");
  await sleep(500);
}
const viewState = (tabId) => ev(`window.works.desktop.browser.state({ tabId: ${JSON.stringify(tabId)} }).catch(() => null)`);
const rendererCount = async () => {
  const browser = await connectBrowser(port);
  try {
    return (await browser.send("SystemInfo.getProcessInfo")).processInfo.filter((p) => p.type === "renderer").length;
  } finally {
    browser.close();
  }
};
const viewTarget = async (urlIncludes) => {
  const found = await waitFor(async () => (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page" && t.url.includes(urlIncludes)), 15_000);
  return found ? connectPage(port, { urlIncludes }) : null;
};
const targetsSummary = async () => (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter((t) => t.type === "page").map((t) => t.url.split("?")[0]);

// Pencegat kirim: merekam FormData stream chat (web_origin + isi berkas) tanpa menjalankan model.
const HOOK = `(() => {
  if (window.__hooked) return;
  window.__hooked = true; window.__sent = [];
  const real = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input.url;
    if (url.endsWith("/api/chat/stream") && init?.body instanceof FormData) {
      const entry = { web_origin: init.body.get("web_origin"), message: String(init.body.get("message") ?? ""), files: [] };
      for (const [k, v] of init.body.entries()) if (v instanceof File) entry.files.push({ name: v.name, type: v.type, size: v.size, text: v.type.startsWith("text") || v.name.endsWith(".md") ? await v.text() : "" });
      window.__sent.push(entry);
      return new Response("", { status: 200, headers: { "Content-Type": "text/event-stream" } });
    }
    return real(input, init);
  };
})()`;

try {
  page = await waitForPage(port, { timeout: 90_000 });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Runtime.enable").catch(() => {});
  await page.send("Page.enable").catch(() => {});
  const runtimeErrors = [];
  page.on(({ method, params }) => {
    if (method === "Runtime.exceptionThrown") runtimeErrors.push(params?.exceptionDetails?.text || "exception");
    else if (method === "Runtime.consoleAPICalled" && params?.type === "error") {
      const text = (params.args || []).map((a) => a.value ?? a.description ?? "").join(" ");
      if (!/favicon|404|409|net::ERR|Failed to load resource/i.test(text)) runtimeErrors.push(text);
    }
  });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);

  const convs = (await api("GET", "/api/conversations?limit=20")).body;
  let convId = null;
  let anchor = null;
  for (const c of convs.conversations ?? convs.items ?? convs) {
    const rows = (await api("GET", `/api/conversations/${c.id}/messages`)).body?.messages ?? [];
    const a = [...rows].reverse().find((r) => r.role === "assistant" && String(r.content).trim());
    if (a) { convId = c.id; anchor = a.id; break; }
  }
  check("seed: percakapan dengan jawaban asisten", convId && anchor);
  const created = await api("POST", `/api/conversations/${convId}/side-chats`, { anchor_message_id: anchor, messages: [], title: "Plan check" });
  const sideId = created.body?.side_chat?.id;
  check("server membuat side chat", created.status === 201 && sideId, String(created.status));

  const key = (k, mods = 0, code = k) => async () => {
    await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: k, code, modifiers: mods, windowsVirtualKeyCode: k === "Escape" ? 27 : k.toUpperCase().charCodeAt(0) });
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, modifiers: mods });
  };
  const composerText = () => ev(`document.querySelector("[data-side-composer]")?.textContent ?? ""`);
  const canvasPoint = (fx, fy) => ev(`(() => { const r = document.querySelector("[data-draw-canvas]").getBoundingClientRect(); const c = document.querySelector("[data-draw-canvas]").parentElement.getBoundingClientRect(); return { x: r.left + r.width * ${fx}, y: Math.min(r.top + r.height * ${fy}, c.bottom - 6) }; })()`);
  const drag = async (a, b) => {
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: a.x, y: a.y, button: "none", buttons: 0 });
    await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x: a.x, y: a.y, button: "left", buttons: 1, clickCount: 1 });
    for (let i = 1; i <= 6; i++) await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: a.x + ((b.x - a.x) * i) / 6, y: a.y + ((b.y - a.y) * i) / 6, button: "left", buttons: 1 });
    await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: b.x, y: b.y, button: "left", buttons: 0, clickCount: 1 });
  };
  const ops = () => ev(`Number(document.querySelector("[data-draw-canvas]")?.dataset.drawOps ?? -1)`);

  for (const theme of ["light", "dark"]) {
    // tanpa side chat: Grab nonaktif
    await open({ theme, layout: layoutModel({ convId, sideId, withSide: false }) });
    check(`[${theme}] data-theme berubah`, await ev(`document.documentElement.dataset.theme === ${JSON.stringify(theme)}`));
    await wake();
    await waitFor(async () => Boolean((await viewState("tab-b1"))?.url), 15_000);
    for (let i = 0; i < 3 && !(await waitFor(() => has("[data-browser-grab]"), 8_000)); i++) {
      if (i === 1) await open({ theme, layout: layoutModel({ convId, sideId, withSide: false }) });
      await wake();
    }
    check(`[${theme}] tanpa side chat: Grab nonaktif`, await waitFor(() => ev(`document.querySelector("[data-browser-grab]")?.disabled === true`), 6_000), await ev(`JSON.stringify([document.querySelector("[data-browser-grab]")?.disabled, document.querySelector("[data-browser-grab]")?.getAttribute("aria-label"), !!document.querySelector("[data-side-chat]")])`));

    // dengan side chat
    await open({ theme, layout: layoutModel({ convId, sideId }) });
    await wake();
    await waitFor(async () => Boolean((await viewState("tab-b1"))?.url), 15_000);
    const vp = await viewTarget(`127.0.0.1:${main.port}`);
    check(`[${theme}] view browser ada`, Boolean(vp));
    await vp.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
    await ev(HOOK);
    await waitFor(() => ev(`document.querySelector("[data-browser-grab]")?.disabled === false`), 8_000);
    check(`[${theme}] dengan side chat: Grab aktif`, await ev(`document.querySelector("[data-browser-grab]")?.disabled === false`));

    // Grab via tombol: sorot elemen
    await mouseClick("[data-browser-grab]");
    check(`[${theme}] petunjuk Grab tampil`, await waitFor(() => has("[data-browser-grab-hint]"), 6_000));
    const rect = await vp.evaluate(`(() => { const r = document.querySelector("#target").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + 40 }; })()`);
    await vp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: rect.x, y: rect.y, button: "none", buttons: 0 });
    await sleep(500);
    // halaman mencoba memicu sendiri (klik sintetis): tidak boleh menyelesaikan Grab
    await vp.evaluate(`document.querySelector("#target").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))`);
    await sleep(400);
    check(`[${theme}] klik sintetis halaman diabaikan`, await has("[data-browser-grab-hint]") && !(await composerText()).includes("web-element-"));
    await vp.evaluate("window.__clicks = 0");
    await vp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: rect.x, y: rect.y, button: "none", buttons: 0 });
    await sleep(150);
    { const { data } = await vp.send("Page.captureScreenshot", { format: "png" }); writeFileSync(join(outDir, `a-grab-sorot-${theme}.png`), Buffer.from(data, "base64")); } // hanya isi view web (sorotan + label)
    await vp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: rect.x, y: rect.y, button: "left", buttons: 1, clickCount: 1 });
    await sleep(80);
    await vp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: rect.x, y: rect.y, button: "left", buttons: 0, clickCount: 1 });
    check(`[${theme}] klik asli: lampiran masuk composer side chat`, await waitFor(async () => (await composerText()).includes("web-element-"), 10_000), `hint=${await has("[data-browser-grab-hint]")} err=${await ev('document.querySelector("[data-browser-error]")?.textContent')} body=${(await ev('document.body.innerText')).match(/web-[\\w.-]+|Open a side chat[^\\n]*/g)}`);
    check(`[${theme}] petunjuk Grab hilang`, !(await has("[data-browser-grab-hint]")));
    check(`[${theme}] klik halaman tidak diteruskan ke aplikasi halaman`, (await vp.evaluate(`window.__clicks`)) === 0);
    await domShot(`b-grab-lampiran-chat-${theme}`);

    // Kirim: web_origin + isi bersih
    await ev(`document.querySelector('[data-side-composer] button[aria-label="Send"]')?.click()`);
    const sent = await waitFor(() => ev(`window.__sent?.[0] ?? null`), 10_000);
    check(`[${theme}] kirim membawa web_origin`, sent && JSON.parse(sent.web_origin ?? "null")?.[0]?.startsWith("http://127.0.0.1"), JSON.stringify(sent?.web_origin));
    const md = sent?.files.find((f) => f.name.endsWith(".md"))?.text ?? "";
    check(`[${theme}] md dibungkus untrusted_web_content dengan selector`, md.includes("<untrusted_web_content") && md.includes("selector:") && md.includes("size:"), JSON.stringify(md.slice(0, 200)));
    check(`[${theme}] nilai password/input/textarea tidak bocor`, !md.includes(SECRET) && !md.includes("typed-value-77") && !md.includes("area-secret-88"));

    // Ctrl+Shift+C memulai Grab; Esc membatalkan
    await ev(`window.focus()`);
    await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "C", code: "KeyC", modifiers: 2 | 8, windowsVirtualKeyCode: 67 });
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "C", code: "KeyC", modifiers: 2 | 8 });
    check(`[${theme}] Ctrl+Shift+C memulai Grab`, await waitFor(() => has("[data-browser-grab-hint]"), 6_000));
    await key("Escape")();
    check(`[${theme}] Esc membatalkan Grab`, await waitFor(async () => !(await has("[data-browser-grab-hint]")), 6_000));

    // Draw via menu ⋯
    await ev(`window.__sent = []`);
    await mouseClick("[data-browser-menu]");
    check(`[${theme}] menu ⋯ terbuka`, await waitFor(() => has('[role="menu"]'), 5_000));
    await sleep(500);
    await ev(`document.querySelector("[data-browser-menu-draw]")?.click()`);
    check(`[${theme}] dialog Draw terbuka`, await waitFor(() => has("[data-draw-on-screenshot]"), 10_000));
    await waitFor(() => ev(`!document.querySelector("[data-draw-send]")?.disabled`), 8_000);
    await sleep(500);
    for (const [tool, a, b] of [["pen", [0.1, 0.2], [0.5, 0.35]], ["arrow", [0.2, 0.5], [0.6, 0.7]], ["box", [0.55, 0.15], [0.9, 0.4]]]) {
      await mouseClick(`[data-draw-tool="${tool}"]`);
      const before = await ops();
      await drag(await canvasPoint(...a), await canvasPoint(...b));
      check(`[${theme}] alat ${tool} menambah coretan`, (await ops()) === before + 1);
      await domShot(`c-draw-${tool}-${theme}`);
    }
    await mouseClick(`[data-draw-tool="text"]`);
    await ev(`document.querySelector("[data-draw-text]").focus()`);
    await page.send("Input.insertText", { text: "Look here" });
    const before = await ops();
    const at = await canvasPoint(0.3, 0.85);
    for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x: at.x, y: at.y, button: "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
    check(`[${theme}] alat text menempatkan teks`, (await ops()) === before + 1);
    await domShot(`c-draw-text-${theme}`);
    await mouseClick("[data-draw-undo]");
    check(`[${theme}] Undo menghapus coretan terakhir`, (await ops()) === before);
    await mouseClick("[data-draw-send]");
    check(`[${theme}] Send menutup dialog dan melampirkan PNG`, await waitFor(async () => !(await has("[data-draw-on-screenshot]")) && /web-drawing-.*\.png/.test(await composerText()), 10_000), (await composerText()).slice(0, 140));
    await domShot(`d-draw-hasil-chat-${theme}`);
    await ev(`document.querySelector('[data-side-composer] button[aria-label="Send"]')?.click()`);
    const sent2 = await waitFor(() => ev(`window.__sent?.[0] ?? null`), 10_000);
    check(`[${theme}] Draw terkirim: PNG + web_origin`, sent2 && sent2.files.some((f) => f.type === "image/png" && f.size > 100) && Boolean(sent2.web_origin), JSON.stringify(sent2?.files?.map((f) => f.name)));
    await ev(`window.works.desktop.browser.destroy?.({ tabId: "tab-b1" })`).catch(() => {});
  }

  check("tidak ada runtime error", runtimeErrors.length === 0, runtimeErrors.slice(0, 3).join(" | "));
} catch (error) {
  check("skrip tanpa exception", false, String(error?.stack ?? error).slice(0, 400));
} finally {
  killProcessTree(electron);
  main.server.close();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
process.exit(failed.length ? 1 : 0);
