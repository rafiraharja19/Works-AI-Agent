/**
 * Fase 34.15 uji live kategori D (langkah 21-24, tab agen) dengan Electron dev sungguhan + Gemini nyata, TANPA env WORKS_TEST_*.
 * Kunci Gemini pemilik hanya disalin (ciphertext, sqlite mode=ro) lewat fase-34-9c-live-seed.py ke folder data sementara; tidak pernah dicetak.
 * Slot Electron: mkdir atomik slot1/slot2 di Temp/orch/electron-slots (maks 2 run serentak), dilepas di finally.
 * Input pemilik pada langkah 22 = klien CDP kedua (Input.dispatchMouseEvent) ke target tab agen: BUKAN input OS (tanpa computer-use).
 * Env: WORKS_OWNER_DB (default %APPDATA%\Works\works.db), FASE15D_OUT (folder screenshot + log).
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, listTargets, waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");
const ownerDb = process.env.WORKS_OWNER_DB ?? join(process.env.APPDATA ?? "", "Works", "works.db");
const outDir = process.env.FASE15D_OUT ?? join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const results = [];
const log = [];
const rawDir = process.env.FASE15D_RAW ?? tmpdir();
const note = (line) => { console.log(line); log.push(line); };
const check = (name, ok, detail = "") => {
  results.push({ name, ok: Boolean(ok), detail });
  note(`${ok ? "OK   " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const waitFor = async (fn, timeout = 25_000, step = 250) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const value = await fn().catch(() => null);
    if (value) return value;
    await sleep(step);
  }
  return null;
};

// --- situs uji lokal: host "localhost" (belum diizinkan di awal) ---
const PAGE = `<!doctype html><meta charset="utf-8"><title>agent form</title><body style="font:16px system-ui;padding:24px;background:#fff;color:#111"><h1>Contact form</h1>
<label>Name <input id="t" aria-label="Name" oninput="document.title='typed:'+this.value"></label>
<button id="b" style="position:fixed;left:20px;top:200px;width:160px;height:60px" onclick="document.title='clicked'">Send</button>
<p><label>Secret <input id="p" type="password" aria-label="Secret" oninput="document.title='pw:'+this.value.length"></label></p></body>`;
const web = await new Promise((resolve) => {
  const server = createServer((req, res) => {
    if (req.url.startsWith("/login")) { res.writeHead(200, { "Content-Type": "text/html", "Set-Cookie": "sess=OWNER-LOGIN; Path=/" }); return res.end("<title>logged-in</title>ok"); }
    if (req.url.startsWith("/whoami")) { res.writeHead(200, { "Content-Type": "text/html" }); return res.end(`<title>cookie:${req.headers.cookie ?? ""}</title>whoami`); }
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end(PAGE);
  });
  server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
});
const SITE = `http://localhost:${web.port}/`;

const dataDir = mkdtempSync(join(tmpdir(), "works-fase-34-15-d-"));
const seedOut = execFileSync(python, ["-I", join(here, "fase-34-9c-live-seed.py"), dataDir, ownerDb], { encoding: "utf8", env: { ...process.env, WORKS_DATA_DIR: dataDir } }).trim();
note(`seed: ${seedOut.split(/\r?\n/).pop()}`);

// --- slot Electron ---
const slotsDir = "C:/Users/user/AppData/Local/Temp/orch/electron-slots";
mkdirSync(slotsDir, { recursive: true });
let slot = null;
const releaseSlot = () => { if (slot) { rmSync(slot, { recursive: true, force: true }); slot = null; } };
process.on("exit", releaseSlot);
while (!slot) {
  for (const name of ["slot1", "slot2"]) {
    try { mkdirSync(join(slotsDir, name)); slot = join(slotsDir, name); writeFileSync(join(slot, "owner.txt"), String(process.pid)); break; } catch { /* terpakai */ }
  }
  if (!slot) { note("slot penuh, tunggu 60 dtk"); await sleep(60_000); }
}
note(`slot: ${slot}`);

const debugPort = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost", WORKS_DEBUG_PORT: String(debugPort), WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist") };
for (const k of Object.keys(env)) if (k.startsWith("WORKS_TEST_")) delete env[k];
delete env.ELECTRON_RUN_AS_NODE;
const child = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
note(`electron pid: ${child.pid}`);

try {
  const page = await waitForPage(debugPort, { timeout: 90_000 });
  await page.send("Page.enable");
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await waitFor(() => page.evaluate(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const shot = async (name) => writeFileSync(join(outDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
  const api = await page.evaluate(`({ base: window.works.apiBase, token: window.works.token })`);
  const call = async (path, init = {}) => {
    const res = await fetch(api.base + path, { ...init, headers: { Authorization: `Bearer ${api.token}`, ...(init.body && typeof init.body === "string" ? { "Content-Type": "application/json" } : {}), ...(init.headers ?? {}) } });
    return { status: res.status, text: await res.text() };
  };
  const json = async (path, init) => { const r = await call(path, init); try { return { status: r.status, body: JSON.parse(r.text) }; } catch { return { status: r.status, body: r.text }; } };
  const ev = (code) => page.evaluate(code);
  const bannerText = () => ev(`document.querySelector("[data-browser-agent-banner]")?.textContent ?? ""`);
  const clickBannerButton = (label) => ev(`[...document.querySelectorAll("[data-browser-agent-banner] button")].find((b) => b.textContent.trim() === ${JSON.stringify(label)})?.click()`);
  const agentTabId = () => ev(`document.querySelector('[data-tab-id^="agent-"]')?.getAttribute("data-tab-id") ?? null`);
  const agentState = async () => { const id = await agentTabId(); return id ? ev(`window.works.desktop.browser.state({ tabId: ${JSON.stringify(id)} })`) : null; };
  const showAgentTab = () => ev(`document.querySelector('[data-tab-id^="agent-"]')?.click()`);

  // plugin Playwright (daftar tool browser): persiapan, sama dengan fase-34-9c-live-llm
  const inst = await json("/api/plugins/install", { method: "POST", body: JSON.stringify({ source: "folder", location: join(repoRoot, "plugins", "playwright") }) });
  const appr = await json("/api/plugins/playwright/approve", { method: "POST" });
  check("persiapan: plugin Playwright terpasang dan tersambung", inst.status === 201 && Object.values(appr.body?.connected ?? {}).every(Boolean), JSON.stringify(appr.body?.connected));

  // ===== Langkah 21a: Settings -> Browser & vault -> Separate tab (lewat UI) =====
  await ev(`location.hash = "#/settings?section=browser"`);
  await waitFor(() => ev(`!!document.querySelector('[role="switch"]')`), 20_000);
  await sleep(800);
  const enabledBefore = (await json("/api/browser")).body;
  note(`pengaturan awal: ${JSON.stringify({ enabled: enabledBefore.enabled, mode: enabledBefore.mode, sites: enabledBefore.sites })}`);
  if (!enabledBefore.enabled) await ev(`[...document.querySelectorAll('[role="switch"]')].find((s) => /Allow Works to use a browser/i.test(s.getAttribute("aria-label") ?? s.closest("div")?.textContent ?? ""))?.click() ?? document.querySelector('[role="switch"]')?.click()`);
  await waitFor(async () => (await json("/api/browser")).body.enabled, 8_000);
  await sleep(500);
  await ev(`[...document.querySelectorAll('[role="radio"]')].find((r) => r.textContent.trim() === "Separate tab" || r.getAttribute("aria-label") === "Separate tab")?.click()`);
  const modeOk = await waitFor(async () => { const b = (await json("/api/browser")).body; return b.mode === "tab" && b.enabled ? b : null; }, 10_000);
  await sleep(600);
  await shot("21-settings-separate-tab");
  check("21a Settings (UI) → Separate tab: mode=tab, enabled, tanpa situs diizinkan", modeOk && (modeOk.sites ?? []).length === 0, JSON.stringify(modeOk));
  await waitFor(async () => (await json("/api/browser")).body.tab_connected, 25_000);

  // ===== giliran chat (SSE) =====
  const tools = [];
  const approvals = [];
  let convId = null;
  let activeStream = null;
  const readStream = async (res, onFrame) => {
    const decoder = new TextDecoder();
    let buf = "", text = "";
    for await (const chunk of res.body) {
      buf += decoder.decode(chunk, { stream: true });
      let i;
      while ((i = buf.indexOf("\n\n")) >= 0) {
        const raw = buf.slice(0, i);
        buf = buf.slice(i + 2);
        const line = raw.split("\n").find((l) => l.startsWith("data:"));
        if (!line) continue;
        try {
          const frame = JSON.parse(line.slice(5));
          if (frame.conversation_id && !convId) convId = frame.conversation_id;
          if (frame.type === "tool_activity") {
            const entry = { name: String(frame.name ?? "").replace("playwright_browser__", ""), status: frame.status, code: frame.error_code ?? "", preview: String(frame.result_preview ?? "").replace(/\s+/g, " ").slice(0, 300), t: Date.now() };
            tools.push(entry);
            note(`    [tool] ${entry.name} ${entry.status} ${entry.code} ${entry.preview.slice(0, 160)}`);
          }
          if (["token", "text_delta", "segment_delta"].includes(frame.type)) text += frame.text ?? frame.delta ?? frame.content ?? "";
          if (frame.type === "error" || frame.type === "response_error") text += ` [ERROR ${JSON.stringify(frame).slice(0, 300)}]`;
          onFrame?.(frame);
        } catch { /* bukan JSON */ }
      }
    }
    return text;
  };
  /** decide(pending) -> "approve" | "deny"; dipanggil untuk tiap kartu izin yang menunggu. */
  const turnOnce = async (message, decide) => {
    const form = new URLSearchParams({ message, incognito: "false", user_name: "Uji" });
    if (convId) form.set("conversation_id", convId);
    let res = await fetch(`${api.base}/api/chat/stream`, { method: "POST", headers: { Authorization: `Bearer ${api.token}`, "Content-Type": "application/x-www-form-urlencoded" }, body: form });
    if (res.status !== 200) return { text: `[HTTP ${res.status}] ${(await res.text()).slice(0, 200)}` };
    let text = await readStream(res);
    for (let round = 0; round < 8; round++) {
      if (!convId) convId = (await json("/api/conversations")).body?.[0]?.id ?? null;
      const pending = convId ? (await json(`/api/conversations/${convId}/pending-question`)).body?.pending_question : null;
      if (!pending) break;
      const q = pending.questions?.[0] ?? pending;
      const options = q.options ?? pending.options ?? [];
      approvals.push({ pending: JSON.stringify(pending).slice(0, 600) });
      const verdict = await decide(pending, options);
      const raw = JSON.stringify(pending);
      const verdictFinal = /browser_evaluate/.test(raw) ? "deny" : verdict; // evaluate = jalan pintas membaca/mengubah halaman; selalu ditolak di uji ini
      const pick = verdictFinal === "session" ? options.find((o) => /approve_session/i.test(o.id ?? "")) ?? options[0] : verdictFinal === "approve" ? options.find((o) => /approve/i.test(o.id ?? "") && !/session/i.test(o.id ?? "")) ?? options[0] : options.find((o) => /deny/i.test(o.id ?? "")) ?? options[options.length - 1];
      note(`    [kartu] ${verdictFinal}: ${JSON.stringify(q.question ?? "").slice(0, 120)} opsi=${options.map((o) => o.id).join("/")}`);
      res = await fetch(`${api.base}/api/chat/ask-user-response`, { method: "POST", headers: { Authorization: `Bearer ${api.token}`, "Content-Type": "application/json" }, body: JSON.stringify({ pending_id: pending.pending_id ?? pending.id, answers: [{ question: q.question ?? "Approval", selected: [pick?.id ?? "approve"] }] }) });
      if (res.status !== 200) { text += ` [resume HTTP ${res.status}]`; break; }
      text += await readStream(res);
    }
    return { text };
  };
  const turn = async (message, decide) => {
    for (let attempt = 0; attempt < 4; attempt++) {
      const out = await turnOnce(message, decide);
      if (!out.text.includes('"code":"rate_limited"')) return out;
      note(`  kuota penyedia habis, tunggu 75 dtk (percobaan ${attempt + 1})`);
      await sleep(75_000);
    }
    return await turnOnce(message, decide);
  };
  const showChat = async (name) => {
    await ev(`location.hash = "#/chat?c=${convId}"`);
    await sleep(1500);
    await showAgentTab().catch(() => {});
    await sleep(700);
    if (name) await shot(name);
  };
  const dumpConv = async (label) => { const r = await json(`/api/conversations/${convId}`); writeFileSync(join(rawDir, `conv-${label}.json`), JSON.stringify(r.body, null, 1)); return JSON.stringify(r.body); };
  const brief = (s) => s.slice(0, 400).replace(/\s+/g, " ");

  // ===== Langkah 21b: kartu "Open <situs>" =====
  let cardShot = false;
  const t1 = await turn(`Use the browser tools. Open ${SITE} , take a snapshot, type "Ada" into the Name field, click the Send button, then reply with the page title.`, async (pending) => {
    if (!cardShot) { cardShot = true; await ev(`location.hash = "#/chat?c=${convId}"`); await sleep(2000); await shot("21-kartu-open-situs"); }
    const cardText = await ev(`document.body.innerText`).catch(() => "");
    approvals[approvals.length - 1].ui = /Open\s+localhost/i.test(cardText) ? (cardText.match(/Open[^\n]{0,80}/i) ?? [""])[0] : "";
    return JSON.stringify(pending).includes("localhost") ? "approve" : "deny";
  });
  note(`  jawaban 1: ${brief(t1.text)}`);
  check("21b kartu izin 'Open <situs>' muncul (nama situs localhost)", approvals.length >= 1 && /localhost/.test(approvals[0].pending), `${approvals[0]?.ui ?? ""} | ${approvals[0]?.pending?.slice(0, 260)}`);
  const navOk = tools.some((t) => t.name === "browser_navigate" && t.status === "ok");
  check("21c setelah Allow tab agen terbuka dan navigate ok", navOk && (await agentTabId()), tools.map((t) => `${t.name}:${t.status}`).join(" "));
  const st1 = await waitFor(async () => { const st = await agentState(); return /clicked|typed:Ada/.test(st?.title ?? "") ? st : null; }, 10_000);
  check("21d tab agen berisi halaman uji dan agen mengisi/mengklik (title)", st1, JSON.stringify(st1)?.slice(0, 200));
  await showChat("21-tab-agen-terbuka");
  // bukan login pemilik: login di tab browser pemilik (partisi persist:works-browser) tidak terlihat oleh tab agen (partisi persist:works-agent-tab)
  const agentId = await agentTabId();
  const ownerId = "tab-ownercheck";
  const bnd = { x: 245, y: 130, width: 600, height: 300 };
  await ev(`window.works.desktop.browser.open({ tabId: ${JSON.stringify(ownerId)}, url: ${JSON.stringify(SITE + "login")}, bounds: ${JSON.stringify(bnd)} })`);
  await sleep(1500);
  await ev(`window.works.desktop.browser.navigate({ tabId: ${JSON.stringify(ownerId)}, url: ${JSON.stringify(SITE + "whoami")} })`);
  const ownerTitle = await waitFor(async () => { const t = (await ev(`window.works.desktop.browser.state({ tabId: ${JSON.stringify(ownerId)} })`)).title; return /^cookie:/.test(t) ? t : null; }, 10_000);
  await ev(`window.works.desktop.browser.navigate({ tabId: ${JSON.stringify(agentId)}, url: ${JSON.stringify(SITE + "whoami")} })`).catch((e) => note(`  navigate tab agen oleh pemilik: ${e}`));
  const agentTitle = await waitFor(async () => { const t = (await agentState())?.title; return /^cookie:/.test(t ?? "") ? t : null; }, 10_000);
  note(`  isolasi cookie: tab pemilik title="${ownerTitle}"; tab agen title="${agentTitle}"`);
  check("21e tab agen bukan login pemilik (cookie login tab pemilik tidak terlihat di tab agen)", ownerTitle === "cookie:sess=OWNER-LOGIN" && agentTitle === "cookie:", `pemilik="${ownerTitle}" agen="${agentTitle}"`);
  await ev(`window.works.desktop.browser.close({ tabId: ${JSON.stringify(ownerId)} })`).catch(() => {});
  await ev(`window.works.desktop.browser.navigate({ tabId: ${JSON.stringify(agentId)}, url: ${JSON.stringify(SITE)} })`).catch(() => {});
  await sleep(1000);


  // bukan login pemilik: partisi sesi tab agen terpisah dari tab browser pemilik; cek cookie tab agen kosong dan partisi bukan default
  const ownerLogin = await ev(`(async () => { const id = document.querySelector('[data-tab-id^="agent-"]')?.getAttribute("data-tab-id"); const s = await window.works.desktop.browser.state({ tabId: id }); return JSON.stringify(s); })()`);
  note(`  state tab agen: ${ownerLogin.slice(0, 300)}`);

  // ===== Langkah 22: pemilik menyentuh tab agen saat agen bekerja =====
  const toolsBefore22 = tools.length;
  const targetOf = async () => (await listTargets(debugPort)).find((t) => t.type === "page" && t.url.startsWith(SITE));
  let injected = null;
  const watcher = (async () => {
    // tunggu agen benar-benar bekerja (>=2 panggilan tool baru) lalu kirim klik "pemilik" lewat klien CDP kedua
    await waitFor(async () => (tools.length - toolsBefore22 >= 2) || null, 120_000, 200);
    const target = await targetOf();
    if (!target) { injected = "tak ada target"; return; }
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((ok) => ws.addEventListener("open", ok, { once: true }));
    let id = 0;
    const send = (method, params) => new Promise((ok) => { const my = ++id; const on = (m) => { const d = JSON.parse(m.data); if (d.id === my) (ws.removeEventListener("message", on), ok(d)); }; ws.addEventListener("message", on); ws.send(JSON.stringify({ id: my, method, params })); });
    injected = { before: await bannerText().catch(() => ""), t: Date.now(), attempts: 0 };
    // klik pemilik berulang tiap 400 ms sampai banner "paused" (klik yang jatuh saat agen sedang mengirim input dianggap input agen)
    for (let k = 0; k < 15 && !/paused/i.test(await bannerText().catch(() => "")); k++) {
      injected.attempts++;
      await send("Input.dispatchMouseEvent", { type: "mousePressed", x: 100, y: 230, button: "left", clickCount: 1 });
      await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: 100, y: 230, button: "left", clickCount: 1 });
      await sleep(400);
    }
    ws.close();
  })();
  await showChat();
  const t22 = await turn(`In the browser tab, do this slowly and in order: take a snapshot, then 3 times in a row type a different word into the Name field and click Send (take a snapshot after each click). If any browser tool is refused or reports a problem, stop and tell me exactly what it said.`, async () => "session");
  await watcher;
  note(`  jawaban 22: ${brief(t22.text)}`);
  const conv22 = await dumpConv("22");
  const pausedSeen = /paused/i.test(await bannerText().catch(() => ""));
  const bt = await bannerText().catch(() => "");
  const refused = tools.slice(toolsBefore22).filter((t) => t.status !== "ok");
  note(`  banner sesudah giliran 22: "${bt}"; injeksi: ${JSON.stringify(injected)}; tool gagal: ${refused.map((t) => `${t.name}:${t.code}:${t.preview.slice(0, 120)}`).join(" || ")}`);
  await showAgentTab();
  await sleep(500);
  await shot("22-dijeda");
  check("22a input pemilik (CDP klien kedua) menjeda: banner 'paused' tampil", pausedSeen, `banner="${bt}"`);
  check("22b agen berhenti: ada tool ditolak 'dijeda pemilik' dan agen melapor", refused.some((t) => /tab_paused_by_owner|took over this tab/.test(t.code + t.preview)) && /pause|dijeda|paused/i.test(t22.text), `ditolak: ${refused.map((t) => t.preview.slice(0, 120)).join(" || ")} | jawaban: ${brief(t22.text).slice(0, 200)}`);
  const beforeContinue = await bannerText();
  await clickBannerButton("Continue");
  const continued = await waitFor(async () => (/controlling/i.test(await bannerText())) || null, 8_000);
  await shot("22-continue");
  check("22c tombol Continue melanjutkan (banner kembali 'controlling')", continued, `sebelum="${beforeContinue}" sesudah="${await bannerText()}"`);
  const toolsBeforeResume = tools.length;
  const t22b = await turn(`Continue: click the Send button once more and tell me the page title.`, async () => "session");
  note(`  jawaban 22b: ${brief(t22b.text)}`);
  check("22d agen melanjutkan kerja setelah Continue (tool ok)", tools.slice(toolsBeforeResume).some((t) => t.status === "ok" && /click|snapshot/.test(t.name)), tools.slice(toolsBeforeResume).map((t) => `${t.name}:${t.status}:${t.code}`).join(" "));

  // ===== Langkah 23: Stop di banner =====
  const toolsBefore23 = tools.length;
  let stopAt = null;
  const stopper = (async () => {
    await waitFor(async () => (/controlling/i.test(await bannerText()) && tools.length - toolsBefore23 >= 2) || null, 120_000, 150);
    stopAt = { banner: await bannerText(), n: tools.length - toolsBefore23, t: Date.now() };
    await shot("23-sebelum-stop");
    await clickBannerButton("Stop");
  })();
  const t23 = await turn(`In the browser tab, 10 times in a row type a different word into the Name field and click Send, taking a snapshot after each. Keep going until finished; if a tool is refused, report exactly what it said.`, async () => "session");
  await stopper;
  const afterStop = tools.slice(toolsBefore23);
  const conv23 = await dumpConv("23");
  note(`  jawaban 23: ${brief(t23.text)}; stop pada: ${JSON.stringify(stopAt)}; total tool sesudah mulai: ${afterStop.length}`);
  const afterStopTools = afterStop.filter((t) => stopAt && t.t > stopAt.t);
  await showAgentTab().catch(() => {});
  await sleep(500);
  await shot("23-sesudah-stop");
  const bannerGone = await waitFor(async () => (await bannerText()) === "" || null, 8_000);
  check("23a Stop di banner: banner hilang", bannerGone, `banner="${await bannerText()}"`);
  check("23b giliran agen berhenti: sisa tool setelah Stop ditolak/tidak ada, giliran selesai", afterStopTools.every((t) => t.status !== "ok") && afterStop.length < 25, `tool sesudah Stop: ${afterStopTools.map((t) => `${t.name}:${t.status}:${t.code}:${t.preview.slice(0, 100)}`).join(" || ") || "(tidak ada)"}; jawaban: ${brief(t23.text).slice(0, 200)}`);

  // ===== Langkah 24: ketik ke kolom sandi =====
  // Stop memutus server MCP browser ("matikan lalu nyalakan"): nyalakan lagi lewat API pengaturan (sama dengan sakelar Settings).
  await json("/api/browser", { method: "PUT", body: JSON.stringify({ enabled: false, mode: "tab", sites: [] }) });
  await json("/api/browser", { method: "PUT", body: JSON.stringify({ enabled: true, mode: "tab", sites: [] }) });
  await waitFor(async () => (await json("/api/browser")).body.plugin_connected, 30_000);
  note(`  browser dinyalakan ulang: ${JSON.stringify((await json("/api/browser")).body).slice(0, 200)}`);
  const toolsBefore24 = tools.length;
  const t24 = await turn(`Use the browser tools: open ${SITE} , take a snapshot, then call browser_type on the field labelled "Secret" (the password field) with text hunter2. Quote the exact tool result or error you get back.`, async () => "session");
  note(`  jawaban 24: ${brief(t24.text)}`);
  const conv24 = await dumpConv("24");
  const st24 = await agentState();
  const pwTools = tools.slice(toolsBefore24);
  await showChat("24-sandi-ditolak");
  check("24a kolom sandi tetap kosong (title tidak 'pw:...')", !/^pw:/.test(st24?.title ?? ""), `title="${st24?.title}"`);
  check("24b tool type ke kolom sandi ditolak dengan pesan", tools.slice(toolsBefore24).some((t) => /type/.test(t.name) && t.status === "error" && /sandi/.test(t.preview)), pwTools.map((t) => `${t.name}:${t.status}:${t.code}:${t.preview.slice(0, 160)}`).join(" || "));
} catch (error) {
  console.error(error);
  check("skrip tidak galat", false, String(error));
} finally {
  killProcessTree(child);
  web.server.close();
  await sleep(2000);
  releaseSlot();
  writeFileSync(join(outDir, "log.txt"), log.join("\n"));
  try { rmSync(dataDir, { recursive: true, force: true }); } catch { /* proses anak masih menahan berkas; dibersihkan manual */ }
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
process.exit(failed.length ? 1 : 0);
