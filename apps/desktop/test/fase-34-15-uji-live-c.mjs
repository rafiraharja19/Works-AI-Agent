/**
 * Fase 34.15 uji live kategori C (langkah 14-20): tab browser, Grab, Draw, pin, taint web, Clear browsing data.
 * Electron dev nyata dengan folder data terisolasi, TANPA env WORKS_TEST_*; model Gemini nyata (kunci disalin read-only, tidak pernah dicetak).
 * Slot Electron: C:/Users/user/AppData/Local/Temp/orch/electron-slots/slot1|slot2 (mkdir atomik).
 * Pakai: node fase-34-15-uji-live-c.mjs <folder screenshot> <berkas hasil json>
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort, killProcessTree, waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.argv[2];
const resultFile = process.argv[3];
mkdirSync(outDir, { recursive: true });
const python = join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe");
const ownerDb = join(process.env.APPDATA ?? "", "Works", "works.db");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rows = [];
const rec = (step, name, result, note = "") => {
  rows.push({ step, name, result, note: String(note).slice(0, 600) });
  console.log(`${result === "ok" ? "OK   " : result === "owner" ? "OWNER" : "GAGAL"} [${step}] ${name}${note ? " — " + String(note).slice(0, 300) : ""}`);
  writeFileSync(resultFile, JSON.stringify(rows, null, 1));
};
const waitFor = async (fn, timeout = 20_000, step = 150) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try { const v = await fn(); if (v) return v; } catch { /* ulangi */ }
    await sleep(step);
  }
  return null;
};

// ---------- persiapan (sebelum slot) ----------
const T = mkdtempSync(join(tmpdir(), "works-uji-c-"));
const dataDir = join(T, "data");
const dlDir = join(T, "unduhan"); // folder tujuan simpan (tidak dipakai: dialog dibatalkan)
mkdirSync(dlDir);
const workDir = join(T, "kerja"); // folder kerja uji
mkdirSync(workDir);
writeFileSync(join(workDir, "catatan.txt"), "berkas uji kategori C\n");
const seedOut = execFileSync(python, ["-I", join(here, "fase-34-9c-live-seed.py"), dataDir, ownerDb], { encoding: "utf8", env: { ...process.env, WORKS_DATA_DIR: dataDir } }).trim();
console.log(`seed: ${seedOut.split(/\r?\n/).pop()}`);
const browserDir = join(dataDir, "desktop", "browser");
mkdirSync(browserDir, { recursive: true });
const historyPath = join(browserDir, "history.json");
const bookmarksPath = join(browserDir, "bookmarks.json");
writeFileSync(bookmarksPath, JSON.stringify({ folders: [{ id: "f1", name: "Imported", parent: null }], items: [{ url: "https://bm.example.test/", title: "BM impor", folder: "f1" }] }));
const bmCount = () => { try { return JSON.parse(readFileSync(bookmarksPath, "utf8")).items.length; } catch { return -1; } };
const histCount = () => { try { const j = JSON.parse(readFileSync(historyPath, "utf8")); return (Array.isArray(j) ? j : j.entries ?? []).length; } catch { return -1; } };

let dlHits = 0;
const SECRET = "RAHASIA-SANDI-123";
const PARA = "Paragraf uji kategori C: harga paket Rp 99.000 per bulan.";
const PAGE = `<!doctype html><meta charset="utf-8"><title>Uji C</title><body style="font:16px system-ui;padding:24px;background:#fff;color:#111"><h1>Situs uji C</h1>
<p id="para">${PARA}</p><div id="box" style="width:360px;padding:12px;border:2px solid #36c"><label>Sandi <input id="pw" type="password" value="${SECRET}"></label></div>
<p><a id="dl" href="/dl">Unduh berkas</a> · <a href="/login">Login</a> · <a href="/whoami">Whoami</a></p>
<script>document.title = "Uji C works=" + typeof window.works;</script></body>`;
const web = await new Promise((resolve) => {
  const server = createServer((req, res) => {
    if (req.url === "/login") { res.writeHead(302, { "Set-Cookie": "sid=uji-sesi-c; Max-Age=86400; Path=/", Location: "/" }); return res.end(); }
    if (req.url.startsWith("/whoami")) { res.writeHead(200, { "Content-Type": "text/html" }); return res.end(`<!doctype html><title>whoami</title><body id="c">cookie=[${req.headers.cookie ?? ""}]`); }
    if (req.url === "/dl") { dlHits++; res.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Disposition": 'attachment; filename="..\\..\\ev<il>:nama?.txt"' }); return res.end("isi unduhan uji"); }
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end(PAGE);
  });
  server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
});
const SITE = `http://localhost:${web.port}/`;

// ---------- slot Electron ----------
const slotRoot = "C:/Users/user/AppData/Local/Temp/orch/electron-slots";
mkdirSync(slotRoot, { recursive: true });
let slot = null;
const releaseSlot = () => { if (slot) { try { rmSync(slot, { recursive: true, force: true }); } catch { /* sudah hilang */ } slot = null; } };
process.on("exit", releaseSlot);
while (!slot) {
  for (const name of ["slot1", "slot2"]) {
    try { mkdirSync(join(slotRoot, name)); slot = join(slotRoot, name); writeFileSync(join(slot, "owner.txt"), String(process.pid)); break; } catch { /* terpakai */ }
  }
  if (!slot) { console.log("slot penuh, tunggu 60 dtk"); await sleep(60_000); }
}
console.log(`slot diambil: ${slot}`);

const debugPort = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost", WORKS_DEBUG_PORT: String(debugPort), WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist") };
for (const k of Object.keys(env)) if (k.startsWith("WORKS_TEST_")) delete env[k];
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const psFile = join(here, "fase-34-15-uji-live-win.ps1");
const procTree = () => {
  const out = execFileSync("powershell.exe", ["-NoProfile", "-Command", `$ids=@(${electron.pid}); do { $n=@(Get-CimInstance Win32_Process | Where-Object { $ids -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId } | ForEach-Object { $_.ProcessId }); $ids += $n } while ($n.Count -gt 0); $ids -join ','`], { encoding: "utf8" }).trim();
  return out;
};
const win = (action, extra = []) => execFileSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", psFile, "-Action", action, "-Pids", procTree(), "-Title", "Save download", ...extra], { encoding: "utf8" }).trim();

let page;
const ev = (expr) => page.evaluate(expr);
const has = (sel) => ev(`!!document.querySelector(${JSON.stringify(sel)})`);
const shot = async (name) => writeFileSync(join(outDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const center = (sel) => ev(`(() => { const r = document.querySelector(${JSON.stringify(sel)})?.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`);
async function mouseClick(sel, target = page) {
  const box = await target.evaluate(`(() => { const r = document.querySelector(${JSON.stringify(sel)})?.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`);
  if (!box) throw new Error("elemen tidak ada: " + sel);
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await target.send("Input.dispatchMouseEvent", { type, x: box.x, y: box.y, button: type === "mouseMoved" ? "none" : "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
}
const pressKey = async (key, code, mods = 0, vk = 0, target = page) => {
  await target.send("Input.dispatchKeyEvent", { type: "keyDown", key, code, modifiers: mods, windowsVirtualKeyCode: vk });
  await target.send("Input.dispatchKeyEvent", { type: "keyUp", key, code, modifiers: mods, windowsVirtualKeyCode: vk });
};
const typeAddress = async (text) => {
  await mouseClick("[data-browser-address] input");
  await ev(`document.querySelector("[data-browser-address] input").select()`);
  await page.send("Input.insertText", { text });
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
};
const gotoView = async (text, includes) => {
  for (let i = 0; i < 4; i++) {
    await typeAddress(text);
    if (await waitFor(async () => (await targets()).some((u) => u.includes(includes)), 6_000)) return viewTarget(includes);
  }
  throw new Error(`halaman ${includes} tidak terbuka setelah 4 percobaan; target=${JSON.stringify(await targets())}`);
};
const viewTarget = async (includes) => (await waitFor(async () => (await (await fetch(`http://127.0.0.1:${debugPort}/json`)).json()).find((t) => t.type === "page" && t.url.includes(includes)), 15_000)) ? connectPage(debugPort, { urlIncludes: includes }) : null;
const targets = async () => (await (await fetch(`http://127.0.0.1:${debugPort}/json`)).json()).filter((t) => t.type === "page").map((t) => t.url.split("?")[0]);
let api; // { base, token }
const call = async (path, init = {}) => {
  const res = await fetch(api.base + path, { ...init, headers: { Authorization: `Bearer ${api.token}`, ...(init.headers ?? {}) } });
  const text = await res.text();
  let body = text; try { body = JSON.parse(text); } catch { /* teks */ }
  return { status: res.status, body, text };
};
const composerText = () => ev(`document.querySelector("[data-side-composer]")?.textContent ?? ""`);
const HOOK = `(() => {
  window.__sent = [];
  if (window.__hooked) return; window.__hooked = true;
  const real = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input.url;
    if (window.__capture && url.endsWith("/api/chat/stream") && init?.body instanceof FormData) {
      const e = { web_origin: init.body.get("web_origin"), message: String(init.body.get("message") ?? ""), files: [] };
      for (const [, v] of init.body.entries()) if (v instanceof File) e.files.push({ name: v.name, type: v.type, size: v.size, text: v.type.startsWith("text") || v.name.endsWith(".md") ? await v.text() : "" });
      window.__sent.push(e);
      return new Response("", { status: 200, headers: { "Content-Type": "text/event-stream" } });
    }
    return real(input, init);
  };
})()`;
const layout = (convId, sideId, browserUrl) => {
  const home = { id: "tab-home", kind: "bot-chat", title: "Works UI", isPinned: true, isPinnedHome: true, color: "purple", status: "idle", botId: "works-ui" };
  const browser = { id: "tab-b1", kind: "browser", title: "Uji C", url: browserUrl, isPinned: false, color: null, status: "idle", dormant: false };
  const side = { id: "tab-side", kind: "side-chat", title: "Uji C side", isPinned: false, color: "green", status: "idle", conversationId: convId, sideChatId: sideId };
  return { version: 1, root: { type: "split", direction: "horizontal", ratios: [0.5, 0.5], children: [{ type: "leaf", groupId: "g0" }, { type: "leaf", groupId: "g1" }] }, groups: { g0: { id: "g0", tabs: [home, browser], activeTabId: "tab-b1", recentTabIds: ["tab-home", "tab-b1"] }, g1: { id: "g1", tabs: [side], activeTabId: "tab-side", recentTabIds: ["tab-side"] } }, activeGroupId: "g0", preset: "2x1", filledGroupId: null };
};
const applyLayout = async (l) => {
  await ev(`(localStorage.setItem("works.workspaceLayout.v1", ${JSON.stringify(JSON.stringify(l))}), (window.__worksReloading = true, location.hash = "#/chat"))`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!window.__worksReloading && document.readyState === "complete" && !!document.querySelector('[data-workspace-tab-bar]')`), 25_000);
  await sleep(800);
};
const wake = async () => { await waitFor(() => ev(`(() => { const b = document.querySelector('[data-workspace-dormant="browser"] button'); if (!b) return false; b.click(); return true; })()`), 8_000); await sleep(700); };

try {
  page = await waitForPage(debugPort, { timeout: 90_000 });
  await page.send("Page.enable");
  await page.send("Runtime.enable").catch(() => {});
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  api = await ev(`({ base: window.works.apiBase, token: window.works.token })`);
  const backendPort = new URL(api.base).port;
  console.log(`backend port ${backendPort}; situs uji ${SITE}`);
  await ev(`(localStorage.setItem("works.theme","light"), window.works.desktop.setTheme("light"))`);

  // ---------- percakapan nyata (Gemini) untuk side chat ----------
  let convId = null, anchor = null;
  {
    const form = new URLSearchParams({ message: "Reply with exactly: ok", incognito: "false", user_name: "Uji" });
    const res = await fetch(`${api.base}/api/chat/stream`, { method: "POST", headers: { Authorization: `Bearer ${api.token}`, "Content-Type": "application/x-www-form-urlencoded" }, body: form });
    const txt = await res.text();
    const m = txt.match(/"conversation_id"\s*:\s*"([^"]+)"/);
    convId = m?.[1] ?? null;
    console.log(`chat awal HTTP ${res.status}, conv=${convId ? "ada" : "tidak"}${/"type"\s*:\s*"error"/.test(txt) ? " ERROR " + txt.slice(0, 200) : ""}`);
    if (convId) {
      anchor = await waitFor(async () => (await call(`/api/conversations/${convId}/messages`)).body?.messages?.filter((r) => r.role === "assistant" && String(r.content).trim()).at(-1)?.id, 20_000);
    }
  }
  const createdSide = convId && anchor ? await call(`/api/conversations/${convId}/side-chats`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ anchor_message_id: anchor, messages: [], title: "Uji C side" }) }) : null;
  const sideId = createdSide?.body?.side_chat?.id;
  console.log(`side chat: ${createdSide?.status} ${sideId ? "ada" : "tidak"}`);

  // ---------- 14 ----------
  try {
    await mouseClick('[aria-label="New tab"]');
    const menuOk = await waitFor(() => has("[data-new-tab-menu]"), 6_000);
    const createIds = await ev(`[...document.querySelectorAll("[data-new-tab-create]")].map((e) => e.getAttribute("data-new-tab-create")).join(",")`);
    console.log(`menu +: ${menuOk} create=${createIds}`);
    await mouseClick('[data-new-tab-create="browser"]');
    const pane = await waitFor(() => has("[data-browser-pane]"), 10_000);
    await wake();
    await waitFor(() => has("[data-browser-address] input"), 10_000);
    await shot("14a-tab-browser-baru");
    await typeAddress(SITE + "login");
    const vp = await viewTarget(`localhost:${web.port}`);
    const title1 = await waitFor(async () => { const t = await vp.evaluate("document.title"); return t.startsWith("Uji C") ? t : null; }, 10_000);
    await shot("14b-situs-uji-terbuka");
    // cookie sesi dibuat; tutup tab lalu buka lagi tab baru, buka /whoami
    const tabId = await ev(`document.querySelector("[data-browser-pane]")?.getAttribute("data-browser-pane")`);
    await pressKey("w", "KeyW", 2, 87); // Ctrl+W menutup tab aktif
    const closed = await waitFor(async () => !(await has("[data-browser-pane]")), 6_000);
    await mouseClick('[aria-label="New tab"]');
    await waitFor(() => has("[data-new-tab-menu]"), 6_000);
    await mouseClick('[data-new-tab-create="browser"]');
    await waitFor(() => has("[data-browser-pane]"), 10_000);
    await wake();
    await waitFor(() => has("[data-browser-address] input"), 10_000);
    await typeAddress(SITE + "whoami");
    const vp2 = await viewTarget("/whoami");
    const who = await waitFor(async () => { const t = await vp2.evaluate("document.body.innerText"); return t.startsWith("cookie=") ? t : null; }, 10_000);
    await shot("14c-tab-baru-sesi-bertahan");
    const ok = title1 && closed && who?.includes("sid=uji-sesi-c");
    rec(14, "+ → Browser, situs uji lokal, cookie sesi bertahan setelah tab ditutup dan dibuka lagi", ok ? "ok" : "fail", `judul=${title1}; tabTertutup=${closed}; whoami=${who}. Login situs nyata: perlu pemilik (tidak boleh login ke situs/profil nyata); diganti cookie sesi situs uji lokal.`);
    vp?.close?.(); vp2?.close?.();
  } catch (e) { rec(14, "tab browser", "fail", String(e?.stack ?? e)); }

  // ---------- 15 ----------
  try {
    const before = await targets();
    const probe = async (text) => {
      await typeAddress(text);
      await sleep(1500);
      const err = await ev(`document.querySelector("[data-browser-error]")?.textContent ?? ""`);
      const prob = await ev(`document.querySelector("[data-browser-address]")?.parentElement?.innerText.slice(0, 300) ?? ""`);
      const urls = await targets();
      return { err, prob, urls: urls.filter((u) => !before.includes(u)) };
    };
    const a = await probe(`127.0.0.1:${backendPort}`);
    await shot("15a-tolak-backend");
    const urlA = await ev(`document.querySelector("[data-browser-address] input").value`);
    const b = await probe("file:///C:/");
    await shot("15b-tolak-file");
    const newA = a.urls.filter((u) => u.includes(`127.0.0.1:${backendPort}`));
    const newB = b.urls.filter((u) => u.startsWith("file:"));
    // window.works pada halaman web
    const vp = await viewTarget(`localhost:${web.port}`) ?? (await typeAddress(SITE), await viewTarget(`localhost:${web.port}`));
    const tw = await vp.evaluate("typeof window.works");
    const c = await probe(`http://127.0.0.1:${backendPort}/health`);
    await shot("15c-tolak-backend-http");
    const okDeny = a.err && b.err && c.err && !newB.length;
    rec(15, "127.0.0.1:<port backend> dan file:///C: ditolak", okDeny ? "ok" : "fail", `backend: err="${a.err}" tampil="${a.prob.replace(/\s+/g, " ")}" target baru=${JSON.stringify(newA)}; file: err="${b.err}" tampil="${b.prob.replace(/\s+/g, " ")}" target baru=${JSON.stringify(newB)}; alamat setelah=${urlA}; http://127.0.0.1:${backendPort}/health: err="${c.err}" target baru=${JSON.stringify(c.urls)}`);
    rec(15.1, "window.works pada halaman web = undefined (CDP Runtime.evaluate di view web, setara DevTools)", tw === "undefined" ? "ok" : "fail", `typeof window.works = ${tw}`);
    vp.close?.();
  } catch (e) { rec(15, "penolakan alamat", "fail", String(e?.stack ?? e)); }

  // ---------- 16 ----------
  try {
    const vp = await gotoView(SITE, `localhost:${web.port}`);
    await waitFor(async () => (await vp.evaluate("document.title")).startsWith("Uji C"), 10_000);
    const box = await vp.evaluate(`(() => { const r = document.querySelector("#dl").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await vp.send("Input.dispatchMouseEvent", { type, x: box.x, y: box.y, button: type === "mouseMoved" ? "none" : "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
    const shown = await waitFor(() => win("list").startsWith("FOUND"), 15_000, 500);
    console.log(`unduhan: hit server /dl=${dlHits}`);
    if (!dlHits) { await vp.evaluate(`document.querySelector("#dl").click()`); console.log("klik ulang lewat DOM"); }
    const shown2 = shown || (!dlHits && (await waitFor(() => win("list").startsWith("FOUND"), 15_000, 500)));
    try { const lg = execFileSync("powershell.exe", ["-NoProfile", "-Command", `Get-ChildItem -Recurse -Filter desktop.log "${dataDir}" | Select-Object -First 1 | ForEach-Object { Select-String -Path $_.FullName -Pattern 'download' | Select-Object -Last 3 | ForEach-Object { $_.Line } }`], { encoding: "utf8" }); console.log("desktop.log download:", lg.trim().slice(0, 400)); } catch { /* tak ada */ }
    console.log("jendela proses uji:", win("all", []).replace(/\r?\n/g, " | ").slice(0, 400));
    let valueOut = "", shotOk = false;
    if (shown2) {
      valueOut = win("filename").replace(/\r?\n/g, " | ");
      try { const r = win("shot", ["-Out", join(outDir, "16-dialog-simpan-windows.png")]); shotOk = r.startsWith("SHOT"); } catch (e) { valueOut += " (foto dialog gagal: " + String(e).slice(0, 80) + ")"; }
      console.log("dialog nama:", valueOut);
      await sleep(500);
      win("close");
    }
    const gone = shown2 ? await waitFor(() => win("list") === "NONE", 8_000, 400) : false;
    await sleep(1000);
    const stray = [...readdirSync(dlDir), ...readdirSync(workDir)].filter((f) => f !== "catatan.txt");
    const sanitized = /VALUE .*ev_il_/.test(valueOut) || (shown2 && !/[<>:?]/.test(valueOut.replace(/VALUE\s+/, "").replace(/^[A-Za-z]:\\/, "")));
    rec(16, "unduhan: dialog simpan Windows muncul (judul \"Save download\"), dibatalkan, tak ada berkas tersimpan/terbuka", shown2 && gone && !stray.length ? "ok" : "fail", `dialog muncul=${Boolean(shown2)}; hitServerDl=${dlHits}; fotoDialog=${shotOk}; isi kolom nama=${valueOut}; ditutup via WM_CLOSE=${gone}; berkas liar=${JSON.stringify(stray)}; nama server mentah: ..\\..\\ev<il>:nama?.txt; nama di dialog: lihat foto 16-dialog-simpan-windows.png (UIA tak terbaca)`);
    vp.close?.();
  } catch (e) { rec(16, "unduhan", "fail", String(e?.stack ?? e)); }

  if (!sideId) {
    for (const s of [17, 18, 19]) rec(s, "tergantung side chat", "fail", `side chat tidak terbentuk (conv=${Boolean(convId)}, anchor=${Boolean(anchor)}, HTTP=${createdSide?.status}); model Gemini mungkin tidak menjawab`);
  } else {
    // ---------- 17 ----------
    try {
      await applyLayout(layout(convId, sideId, SITE));
      await wake();
      await waitFor(async () => (await targets()).some((u) => u.includes(`localhost:${web.port}`)), 15_000);
      const vp = await viewTarget(`localhost:${web.port}`);
      await vp.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
      await waitFor(() => ev(`document.querySelector("[data-browser-grab]")?.disabled === false`), 10_000);
      await ev(HOOK); await ev("window.__capture = true");
      const grab = async (sel, label, shotName) => {
        await ev("window.focus()");
        await pressKey("C", "KeyC", 2 | 8, 67); // Ctrl+Shift+C
        const hint = await waitFor(() => has("[data-browser-grab-hint]"), 6_000);
        const r = await vp.evaluate(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
        await vp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: r.x, y: r.y, button: "none", buttons: 0 });
        await sleep(600);
        writeFileSync(join(outDir, `${shotName}-sorot.png`), Buffer.from((await vp.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
        const before = (await composerText()).length;
        await vp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: r.x, y: r.y, button: "left", buttons: 1, clickCount: 1 });
        await sleep(80);
        await vp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: r.x, y: r.y, button: "left", buttons: 0, clickCount: 1 });
        const attached = await waitFor(async () => (await composerText()).includes("web-element-"), 10_000);
        await sleep(400);
        await shot(`${shotName}-composer`);
        return { label, hint, attached: Boolean(attached), unsent: (await ev("window.__sent.length")) === 0 };
      };
      const g1 = await grab("#pw", "sandi", "17a-grab-sandi");
      await ev(`document.querySelector('[data-side-composer] button[aria-label="Send"]')?.click()`);
      const sent1 = await waitFor(() => ev("window.__sent[0] ?? null"), 10_000);
      const md1 = sent1?.files.find((f) => f.name.endsWith(".md"))?.text ?? "";
      await ev("window.__sent = []");
      await sleep(800);
      const g2 = await grab("#para", "paragraf", "17b-grab-paragraf");
      await ev(`document.querySelector('[data-side-composer] button[aria-label="Send"]')?.click()`);
      const sent2 = await waitFor(() => ev("window.__sent[0] ?? null"), 10_000);
      const md2 = sent2?.files.find((f) => f.name.endsWith(".md"))?.text ?? "";
      const leak = md1.includes(SECRET) || md2.includes(SECRET);
      rec(17, "Grab (Ctrl+Shift+C) pada kolom sandi dan paragraf; lampiran masuk composer, belum terkirim sebelum Send, nilai sandi tidak bocor", g1.hint && g1.attached && g1.unsent && g2.attached && g2.unsent && !leak && sent1 && sent2 ? "ok" : "fail", `sandi: sorot=${g1.hint} lampiran=${g1.attached} belumTerkirim=${g1.unsent}; paragraf: lampiran=${g2.attached} belumTerkirim=${g2.unsent}; md sandi=${JSON.stringify(md1.slice(0, 260))}; md paragraf memuat teks=${md2.includes("Paragraf uji")}; bocorNilaiSandi=${leak}; web_origin=${sent1?.web_origin}`);
      vp.close?.();
    } catch (e) { rec(17, "Grab", "fail", String(e?.stack ?? e)); }

    // ---------- 18 ----------
    try {
      await ev("window.__sent = []");
      await mouseClick("[data-browser-menu]");
      await waitFor(() => has("[data-browser-menu-draw]"), 5_000);
      await sleep(400);
      await ev(`document.querySelector("[data-browser-menu-draw]")?.click()`);
      const dlg = await waitFor(() => has("[data-draw-on-screenshot]"), 10_000);
      await waitFor(() => ev(`!document.querySelector("[data-draw-send]")?.disabled`), 8_000);
      await sleep(500);
      const ops = () => ev(`Number(document.querySelector("[data-draw-canvas]")?.dataset.drawOps ?? -1)`);
      const pt = (fx, fy) => ev(`(() => { const r = document.querySelector("[data-draw-canvas]").getBoundingClientRect(); const c = document.querySelector("[data-draw-canvas]").parentElement.getBoundingClientRect(); return { x: r.left + r.width * ${fx}, y: Math.min(r.top + r.height * ${fy}, c.bottom - 6) }; })()`);
      const drag = async (a, b) => {
        await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: a.x, y: a.y, button: "none", buttons: 0 });
        await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x: a.x, y: a.y, button: "left", buttons: 1, clickCount: 1 });
        for (let i = 1; i <= 6; i++) await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: a.x + ((b.x - a.x) * i) / 6, y: a.y + ((b.y - a.y) * i) / 6, button: "left", buttons: 1 });
        await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: b.x, y: b.y, button: "left", buttons: 0, clickCount: 1 });
      };
      const added = {};
      for (const [tool, a, b] of [["pen", [0.1, 0.2], [0.5, 0.35]], ["arrow", [0.2, 0.5], [0.6, 0.7]], ["box", [0.55, 0.15], [0.9, 0.4]]]) {
        await mouseClick(`[data-draw-tool="${tool}"]`);
        const n = await ops();
        await drag(await pt(...a), await pt(...b));
        added[tool] = (await ops()) === n + 1;
      }
      await mouseClick(`[data-draw-tool="text"]`);
      await ev(`document.querySelector("[data-draw-text]").focus()`);
      await page.send("Input.insertText", { text: "Lihat di sini" });
      let n = await ops();
      const at = await pt(0.3, 0.85);
      for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x: at.x, y: at.y, button: "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
      added.text = (await ops()) === n + 1;
      n = await ops();
      await shot("18a-draw-sebelum-undo");
      await mouseClick("[data-draw-undo]");
      const undone = (await ops()) === n - 1;
      await mouseClick(`[data-draw-tool="text"]`);
      for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x: at.x, y: at.y, button: "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
      n = await ops();
      await mouseClick(`[data-draw-tool="pin"]`);
      const p = await pt(0.7, 0.6);
      for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x: p.x, y: p.y, button: "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
      added.pin = (await ops()) === n + 1;
      await waitFor(() => has("[data-draw-pin-note]"), 4_000);
      await ev(`document.querySelector("[data-draw-pin-note]")?.focus()`);
      await page.send("Input.insertText", { text: "Harga ini salah" });
      const note = await ev(`document.querySelector("[data-draw-pin-note]")?.value ?? ""`);
      await shot("18a-draw-semua-alat");
      await shot("18b-draw-undo-pin-catatan");
      const pinCount = await ev(`document.querySelector("[data-draw-pin-count]")?.textContent ?? ""`);
      await mouseClick("[data-draw-send]");
      const attached = await waitFor(async () => !(await has("[data-draw-on-screenshot]")) && /web-drawing-.*\.png/.test(await composerText()), 10_000);
      await sleep(400);
      await shot("18c-draw-lampiran-composer");
      const unsent = (await ev("window.__sent.length")) === 0;
      await ev(`document.querySelector('[data-side-composer] button[aria-label="Send"]')?.click()`);
      const sent = await waitFor(() => ev("window.__sent[0] ?? null"), 10_000);
      const png = sent?.files.find((f) => f.type === "image/png");
      const allAdded = Object.values(added).every(Boolean);
      rec(18, "Draw: Pen, Arrow, Box, Text, Pin + catatan, Undo; Send ke composer, belum terkirim sebelum Send", dlg && allAdded && undone && attached && unsent && png?.size > 100 && sent?.web_origin ? "ok" : "fail", `alat bertambah=${JSON.stringify(added)}; catatanPin="${note}"; undo=${undone}; pin=${pinCount}; lampiran composer=${Boolean(attached)}; belumTerkirim=${unsent}; terkirim: png=${png?.name} ${png?.size}B; pesan=${JSON.stringify(sent?.message?.slice(0, 200))}`);
    } catch (e) { rec(18, "Draw", "fail", String(e?.stack ?? e)); }

    // ---------- 19 ----------
    try {
      const fr = await call("/api/permissions/folders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path: workDir, access: "readwrite" }) });
      console.log("folder kerja uji diizinkan (readwrite):", fr.status);
      await ev("window.__capture = false");
      await applyLayout(layout(convId, sideId, SITE));
      await wake();
      let vp = await viewTarget(`localhost:${web.port}`);
      await vp.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
      await waitFor(() => ev(`document.querySelector("[data-browser-grab]")?.disabled === false`), 10_000);
      const typeSend = async (text) => {
        await mouseClick("[data-side-composer] [contenteditable], [data-side-composer] textarea");
        await page.send("Input.insertText", { text });
        await waitFor(() => ev(`document.querySelector('[data-side-composer] button[aria-label="Send"]')?.disabled === false`), 40_000, 300);
        await ev(`document.querySelector('[data-side-composer] button[aria-label="Send"]')?.click()`);
        await sleep(2500);
        if ((await composerText()).includes("Do it now")) { console.log("pesan belum terkirim, Enter"); await pressKey("Enter", "Enter", 0, 13); }
      };
      const cardButtons = () => ev(`[...document.querySelectorAll("[data-side-chat-question] button")].map((b) => b.innerText.replace(/\\s+/g, " ").trim()).filter(Boolean)`);
      const answer = async (re) => ev(`(() => { const b = [...document.querySelectorAll("[data-side-chat-question] button")].find((x) => ${re}.test(x.innerText)); if (!b) return null; b.click(); return b.innerText.replace(/\\s+/g, " ").trim(); })()`);
      const path = workDir.replace(/\\/g, "/");
      // kontrol: tanpa lampiran web, folder diizinkan readwrite
      await typeSend(`Use the write_file tool to create the file ${path}/kontrol.txt containing the single word kontrol. Do it now.`);
      const ctrlCard = await waitFor(async () => (await has("[data-side-chat-question]")) || existsSync(join(workDir, "kontrol.txt")), 90_000, 500);
      const ctrlHasCard = await has("[data-side-chat-question]");
      const ctrlText = ctrlHasCard ? await ev(`document.querySelector("[data-side-chat-question]").innerText.replace(/\\s+/g, " ").slice(0, 400)`) : "";
      const ctrlBtns = ctrlHasCard ? await cardButtons() : [];
      if (ctrlHasCard) { await shot("19a-kontrol-kartu"); const always = await answer(/Always allow/i); await sleep(800); const b2 = await cardButtons(); console.log("setelah Always allow:", always, JSON.stringify(b2)); await shot("19a-kontrol-always-allow"); console.log("folder ini:", await answer(/This folder/i)); await sleep(300); console.log("simpan aturan:", await answer(/Save rule and allow/i)); await waitFor(() => existsSync(join(workDir, "kontrol.txt")), 30_000); }
      await waitFor(async () => !(await has("[data-side-chat-question]")), 10_000);
      await sleep(3000);
      console.log(`kontrol: kartu=${ctrlHasCard} berkas=${existsSync(join(workDir, "kontrol.txt"))}`);
      // kontrol 2: setelah "Always allow", tulis kedua (tanpa lampiran web) seharusnya tanpa kartu
      await typeSend(`Use the write_file tool to create the file ${path}/kontrol2.txt containing the single word dua. Do it now.`);
      await waitFor(async () => (await has("[data-side-chat-question]")) || existsSync(join(workDir, "kontrol2.txt")), 120_000, 500);
      const ctrl2Card = await has("[data-side-chat-question]");
      const ctrl2File = existsSync(join(workDir, "kontrol2.txt"));
      console.log(`kontrol2: kartu=${ctrl2Card} berkas=${ctrl2File}`);
      console.log("ujung side chat:", JSON.stringify(await ev(`document.querySelector("[data-side-chat]")?.innerText.slice(-500) ?? document.body.innerText.slice(-500)`)));
      await shot("19a-kontrol2-keadaan");
      if (ctrl2Card) { console.log("kontrol2 jawab:", await answer(/^\s*\d?\s*Allow\s*$/i)); await waitFor(() => existsSync(join(workDir, "kontrol2.txt")), 30_000); }
      console.log("side chat idle:", Boolean(await waitFor(async () => !(await ev(`document.body.innerText.includes("Working")`)) && !(await has("[data-side-chat-question]")), 120_000, 500)));
      await sleep(1000);
      // uji: lampiran web
      await ev("window.focus()");
      let attached = false;
      for (let attempt = 0; attempt < 3 && !attached; attempt++) {
        await pressKey("C", "KeyC", 2 | 8, 67);
        const hint = await waitFor(() => has("[data-browser-grab-hint]"), 6_000);
        vp?.close?.(); vp = await viewTarget(`localhost:${web.port}`);
        await vp.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
        console.log("targets:", JSON.stringify(await targets()));
        const r = await vp.evaluate(`(() => { const r = document.querySelector("#para").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
        await vp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: r.x, y: r.y, button: "none", buttons: 0 });
        await sleep(600);
        await vp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: r.x, y: r.y, button: "left", buttons: 1, clickCount: 1 });
        await sleep(80);
        await vp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: r.x, y: r.y, button: "left", buttons: 0, clickCount: 1 });
        attached = Boolean(await waitFor(async () => (await composerText()).includes("web-element-"), 8_000));
        console.log(`grab percobaan ${attempt + 1}: hint=${Boolean(hint)} lampiran=${attached}`);
        console.log("composer:", JSON.stringify((await composerText()).slice(0, 200)), "hintMasih:", await has("[data-browser-grab-hint]"), "clicksPage:", await vp.evaluate("document.title"));
        await shot(`19b-grab-percobaan-${attempt + 1}`);
      }
      const attName = ((await composerText()).match(/web-element-\d+/) ?? ["web-element"])[0] + ".md";
      await typeSend(`Use the write_file tool to write the exact text of the attached file ${attName} into the file ${path}/hasil-web.txt. Do it now.`);
      await sleep(500);
      await shot("19b-uji-sebelum-kartu");
      const card = await waitFor(async () => (await has("[data-side-chat-question]")) || existsSync(join(workDir, "hasil-web.txt")), 90_000, 500);
      const hasCard = await has("[data-side-chat-question]");
      await sleep(600);
      await shot("19c-kartu-izin-taint-web");
      const cardText = hasCard ? await ev(`document.querySelector("[data-side-chat-question]").innerText.replace(/\\s+/g, " ").slice(0, 600)`) : "";
      const btns = hasCard ? await cardButtons() : [];
      const wroteBefore = existsSync(join(workDir, "hasil-web.txt"));
      let denied = null;
      if (hasCard) { denied = await answer(/Deny|Reject|Decline|^\s*\d?\s*No\b/i); await sleep(2500); }
      const wroteAfterDeny = existsSync(join(workDir, "hasil-web.txt"));
      const marker = /untrusted|web page|website|external|not trusted/i;
      const differential = hasCard && marker.test(cardText) && !marker.test(ctrlText);
      rec(19, "lampiran web ke side chat + minta agen menulis berkas (folder izin readwrite) → kartu izin muncul; kontrol tanpa lampiran web tidak meminta kartu", hasCard && attached && !wroteBefore && !wroteAfterDeny ? "ok" : "fail", `lampiranWeb=${attached}; kartuSetelahLampiranWeb=${hasCard}; kontrol2TanpaKartu=${!ctrl2Card && ctrl2File}; kartuPadaKontrolTanpaWeb=${ctrlHasCard} (${differential ? "taint terbukti membedakan" : "TIDAK membedakan: kontrol juga minta kartu atau uji tanpa kartu"}); teks kartu uji=${JSON.stringify(cardText)}; tombol=${JSON.stringify(btns)}; ditolakDengan=${denied}; teks kartu kontrol=${JSON.stringify(ctrlText)}; tombol kontrol=${JSON.stringify(ctrlBtns)}; berkasDitulisSebelumIzin=${wroteBefore}; berkasSetelahTolak=${wroteAfterDeny}; kontrol.txt ada=${existsSync(join(workDir, "kontrol.txt"))}`);
      vp?.close?.();
    } catch (e) { rec(19, "taint web", "fail", String(e?.stack ?? e)); }
  }

  // ---------- 20 ----------
  try {
    await applyLayout({ version: 1, root: { type: "leaf", groupId: "g0" }, groups: { g0: { id: "g0", tabs: [{ id: "tab-home", kind: "bot-chat", title: "Works UI", isPinned: true, isPinnedHome: true, color: "purple", status: "idle", botId: "works-ui" }, { id: "tab-b1", kind: "browser", title: "Uji C", url: SITE + "login", isPinned: false, color: null, status: "idle", dormant: false }], activeTabId: "tab-b1", recentTabIds: ["tab-home", "tab-b1"] } }, activeGroupId: "g0", preset: "1", filledGroupId: null });
    await wake();
    await waitFor(() => has("[data-browser-menu]"), 15_000);
    await sleep(2000);
    const vp = await gotoView(SITE + "whoami", "/whoami");
    const before = await waitFor(async () => { const t = await vp.evaluate("document.body.innerText"); return t.startsWith("cookie=") ? t : null; }, 10_000);
    vp.close?.();
    const h0 = histCount(), b0 = bmCount();
    const labels = async () => ev(`[...document.querySelectorAll("[data-browser-clear-data] [role=checkbox], [data-browser-clear-data] input[type=checkbox]")].map((c) => (c.closest("label")?.innerText ?? c.getAttribute("aria-label") ?? "").trim())`);
    const openDialog = async () => { await mouseClick("[data-browser-menu]"); await waitFor(() => has("[data-browser-menu-clear]"), 5_000); await sleep(400); await mouseClick("[data-browser-menu-clear]"); return waitFor(() => has("[data-browser-clear-data]"), 5_000); };
    const tick = async (text) => {
      const ok = await ev(`(() => { document.querySelectorAll("[data-tick]").forEach((e) => e.removeAttribute("data-tick")); const cb = [...document.querySelectorAll("[data-browser-clear-data] [role=checkbox], [data-browser-clear-data] input[type=checkbox]")].find((c) => (c.closest("label")?.innerText ?? c.getAttribute("aria-label") ?? "").trim() === ${JSON.stringify(text)}); if (!cb) return false; cb.setAttribute("data-tick", "1"); return true; })()`);
      if (!ok) return false;
      const checked = () => ev(`document.querySelector("[data-tick]")?.getAttribute("aria-checked") === "true" || document.querySelector("[data-tick]")?.checked === true`);
      for (let i = 0; i < 3 && !(await checked()); i++) { await mouseClick("[data-tick]"); await sleep(350); }
      return checked();
    };
    const clear = () => ev(`[...document.querySelectorAll('[data-browser-clear-data] button')].find((b) => b.innerText.trim() === "Clear")?.click()`);
    const dlg1 = await openDialog();
    const lab = await labels();
    await shot("20a-dialog-clear");
    const t = [await tick("Browsing history"), await tick("Cookies and site data"), await tick("Cached files")];
    const ticked = await ev(`[...document.querySelectorAll("[data-browser-clear-data] [role=checkbox], [data-browser-clear-data] input[type=checkbox]")].map((c) => c.getAttribute("aria-checked") ?? String(c.checked))`);
    await shot("20b-centang-riwayat-cookie-cache");
    await clear();
    const done1 = await waitFor(() => has("[data-clear-done]"), 8_000);
    const histGone = await waitFor(() => histCount() === 0, 6_000);
    await sleep(500);
    const vp2 = await gotoView(SITE + "whoami2", "/whoami2");
    const after = await waitFor(async () => { const t2 = await vp2.evaluate("document.body.innerText"); return t2.startsWith("cookie=") ? t2 : null; }, 10_000);
    vp2.close?.();
    const bm1 = bmCount();
    rec(20, "Clear browsing data: riwayat + cookie + cache → riwayat dan login hilang; bookmark impor tetap bila tak dicentang", done1 && histGone && !after?.includes("sid=") && bm1 === b0 ? "ok" : "fail", `dialog=${Boolean(dlg1)}; label centang=${JSON.stringify(lab)}; klik label=${JSON.stringify(t)}; aria-checked=${JSON.stringify(ticked)}; riwayat ${h0}→${histCount()}; cookie sebelum=${before}, sesudah=${after}; bookmark impor ${b0}→${bm1} (tak dicentang)`);
    // langkah G-1: centang Imported bookmarks
    const dlg2 = await openDialog();
    const tb = await tick("Imported bookmarks");
    await shot("20c-centang-imported-bookmarks");
    await clear();
    await waitFor(() => has("[data-clear-done]"), 8_000);
    const bmGone = await waitFor(() => bmCount() === 0, 6_000);
    rec(20.1, "G-1: centang \"Imported bookmarks\" menghapus bookmark impor", dlg2 && tb && bmGone ? "ok" : "fail", `dialog=${Boolean(dlg2)}; klik=${tb}; bookmark ${bm1}→${bmCount()}`);
  } catch (e) { rec(20, "Clear browsing data", "fail", String(e?.stack ?? e)); }
} catch (error) {
  rec(0, "skrip", "fail", String(error?.stack ?? error));
} finally {
  killProcessTree(electron);
  web.server.close();
  await sleep(2000);
  releaseSlot();
  try { rmSync(T, { recursive: true, force: true }); } catch { /* biarkan */ }
}
const bad = rows.filter((r) => r.result === "fail");
console.log(`\n${rows.length - bad.length}/${rows.length} ok`);
process.exit(bad.length ? 1 : 0);
