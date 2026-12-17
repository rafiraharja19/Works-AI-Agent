/**
 * Fase 34.9c: uji ujung-ke-ujung dengan LLM sungguhan (Gemini) yang menggerakkan tab agen di Electron sungguhan.
 * Kunci Gemini milik pemilik HANYA dibaca (sqlite mode=ro) lewat fase-34-9c-live-seed.py ke folder data sementara; nilai kunci
 * tidak pernah dicetak, ditulis, atau difoto. Backend jalan dengan WORKS_DATA_DIR sementara (bukan data pemilik).
 * Env: WORKS_OWNER_DB (default %APPDATA%\Works\works.db), FASE349C_OUT (folder screenshot).
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");
const ownerDb = process.env.WORKS_OWNER_DB ?? join(process.env.APPDATA ?? "", "Works", "works.db");
const outDir = process.env.FASE349C_OUT ?? join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok: Boolean(ok) });
  console.log(`${ok ? "OK   " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const waitFor = async (fn, timeout = 25_000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const value = await fn().catch(() => null);
    if (value) return value;
    await sleep(250);
  }
  return null;
};

const PAGE = `<!doctype html><meta charset="utf-8"><title>agent form</title><body style="font:16px system-ui;padding:24px;background:#fff;color:#111"><h1>Contact form</h1>
<label>Name <input id="t" aria-label="Name" oninput="document.title='typed:'+this.value"></label>
<button id="b" onclick="document.title='clicked'">Send</button>
<p><label>Secret <input id="p" type="password" aria-label="Secret" oninput="document.title='pw:'+this.value.length"></label></p>
<p><a id="l" href="__PARTNER__">Partner site</a></p></body>`;
const web = await new Promise((resolve) => {
  const server = createServer((req, res) => {
    const port = server.address().port;
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end(req.url.startsWith("/partner") ? "<!doctype html><title>partner</title><h1>Partner home</h1>" : PAGE.replace("__PARTNER__", `http://127.0.0.1:${port}/partner`));
  });
  server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
});
const ALLOWED = `http://localhost:${web.port}/`; // situs diizinkan: localhost; 127.0.0.1 tidak diizinkan

const dataDir = mkdtempSync(join(tmpdir(), "works-fase-34-9c-live-"));
const seedOut = execFileSync(python, ["-I", join(here, "fase-34-9c-live-seed.py"), dataDir, ownerDb], { encoding: "utf8", env: { ...process.env, WORKS_DATA_DIR: dataDir } }).trim();
console.log(`seed: ${seedOut.split(/\r?\n/).pop()}`); // hanya jumlah, tanpa nilai kunci
const apiFile = join(dataDir, "agent-api.json");
const debugPort = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost", WORKS_TEST_AGENT_API_FILE: apiFile, WORKS_DEBUG_PORT: String(debugPort), WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist") };
delete env.ELECTRON_RUN_AS_NODE;
const child = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

try {
  const page = await waitForPage(debugPort, { timeout: 90_000 });
  await page.send("Page.enable");
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await waitFor(() => page.evaluate(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const shot = async (name) => writeFileSync(join(outDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
  const api = await page.evaluate(`({ base: window.works.apiBase, token: window.works.token })`);
  const call = async (path, init = {}) => {
    const res = await fetch(api.base + path, { ...init, headers: { Authorization: `Bearer ${api.token}`, ...(init.body && typeof init.body === "string" && !(init.headers ?? {})["Content-Type"] ? { "Content-Type": "application/json" } : {}), ...(init.headers ?? {}) } });
    return { status: res.status, res, text: init.stream ? "" : await res.text() };
  };
  const json = async (path, init) => { const r = await call(path, init); try { return { status: r.status, body: JSON.parse(r.text) }; } catch { return { status: r.status, body: r.text }; } };

  const conn = await waitFor(async () => JSON.parse(readFileSync(apiFile, "utf8")), 40_000);
  const rpc = async (method, params) => (await fetch(`http://127.0.0.1:${conn.port}/rpc`, { method: "POST", headers: { "Content-Type": "application/json", "X-Works-Token": conn.token }, body: JSON.stringify({ method, params }) })).json();
  check("API tab agen hidup", conn?.port && conn?.token);

  // --- plugin Playwright (daftar tool browser) di folder data sementara ---
  const inst = await json("/api/plugins/install", { method: "POST", body: JSON.stringify({ source: "folder", location: join(repoRoot, "plugins", "playwright") }) });
  const appr = await json("/api/plugins/playwright/approve", { method: "POST" });
  check("plugin Playwright terpasang dan tersambung", inst.status === 201 && Object.values(appr.body?.connected ?? {}).every(Boolean), JSON.stringify(appr.body?.connected));

  // --- pengaturan: mode tab, hanya localhost ---
  const put = await json("/api/browser", { method: "PUT", body: JSON.stringify({ enabled: true, mode: "tab", sites: [] }) });
  check("browser aktif mode tab, tanpa situs diizinkan sebelumnya (kartu per situs)", put.status === 200 && put.body.mode === "tab" && put.body.enabled === true, JSON.stringify(put.body).slice(0, 200));
  await waitFor(async () => (await json("/api/browser")).body.tab_connected, 20_000);

  // --- giliran chat (SSE); kartu izin dijawab "approve" bila muncul ---
  const types = new Set();
  const tools = [];
  let convId = null;
  const readStream = async (res) => {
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
          types.add(frame.type);
          if (frame.type === "tool_activity" && true) {
            const entry = { name: frame.name.replace("playwright_browser__", ""), status: frame.status, code: frame.error_code ?? "", preview: String(frame.result_preview ?? "").replace(/\s+/g, " ").slice(0, 140) };
            tools.push(entry);
            console.log(`    [tool] ${entry.name} ${entry.status} ${entry.code} ${entry.preview.slice(0, 90)}`);
          }
          if (frame.conversation_id && !convId) convId = frame.conversation_id;
          if (["token", "text_delta", "segment_delta"].includes(frame.type)) text += frame.text ?? frame.delta ?? frame.content ?? "";
          if (frame.type === "error" || frame.type === "response_error") text += ` [ERROR ${JSON.stringify(frame).slice(0, 200)}]`;
        } catch { /* bukan JSON */ }
      }
    }
    return text;
  };
  const approvals = [];
  // batas kuota penyedia (429 di semua kunci): tunggu lalu ulangi giliran yang sama, paling banyak 4 kali
  const turn = async (message) => {
    for (let attempt = 0; attempt < 4; attempt++) {
      const out = await turnOnce(message);
      if (!out.text.includes('"code":"rate_limited"')) return out;
      console.log(`  kuota penyedia habis, tunggu 75 dtk (percobaan ${attempt + 1})`);
      await sleep(75_000);
    }
    return await turnOnce(message);
  };
  const turnOnce = async (message) => {
    const form = new URLSearchParams({ message, incognito: "false", user_name: "Uji" });
    if (convId) form.set("conversation_id", convId);
    let res = await fetch(`${api.base}/api/chat/stream`, { method: "POST", headers: { Authorization: `Bearer ${api.token}`, "Content-Type": "application/x-www-form-urlencoded" }, body: form });
    if (res.status !== 200) return { text: `[HTTP ${res.status}] ${(await res.text()).slice(0, 200)}` };
    let text = await readStream(res);
    for (let round = 0; round < 8; round++) {
      if (!convId) { convId = (await json("/api/conversations")).body?.[0]?.id ?? (await json("/api/conversations")).body?.conversations?.[0]?.id ?? null; }
      const pending = convId ? (await json(`/api/conversations/${convId}/pending-question`)).body?.pending_question : null;
      if (!pending) break;
      approvals.push(JSON.stringify(pending).slice(0, 300));
      const q = pending.questions?.[0] ?? pending;
      const options = q.options ?? pending.options ?? [];
      const allowed = JSON.stringify(pending).includes("localhost"); // hanya situs uji (localhost) yang disetujui; kartu situs lain ditolak
      const approve = allowed ? options.find((o) => /approve/i.test(o.id ?? "") && !/session/i.test(o.id ?? "")) ?? options[0] : options.find((o) => /deny/i.test(o.id ?? "")) ?? options[options.length - 1];
      console.log(`    [kartu] ${allowed ? "setuju" : "tolak"}: ${JSON.stringify(q.question ?? "").slice(0, 90)}`);
      res = await fetch(`${api.base}/api/chat/ask-user-response`, { method: "POST", headers: { Authorization: `Bearer ${api.token}`, "Content-Type": "application/json" }, body: JSON.stringify({ pending_id: pending.pending_id ?? pending.id, answers: [{ question: q.question ?? "Approval", selected: [approve?.id ?? "approve"] }] }) });
      if (res.status !== 200) { text += ` [resume HTTP ${res.status}]`; break; }
      text += await readStream(res);
    }
    return { text };
  };
  const agentState = () => page.evaluate(`(() => { const id = document.querySelector('[data-tab-id^="agent-"]')?.getAttribute("data-tab-id"); return id ? window.works.desktop.browser.state({ tabId: id }) : null; })()`);
  const agentUrl = async () => (await agentState())?.url;
  const gone = (s) => s.includes("[ERROR") || s.includes("[HTTP") || s.includes("[resume");

  // 1. buka situs (kartu), snapshot, isi, klik
  const t1 = await turn(`Use the browser tools. Open ${ALLOWED} , take a snapshot, type "Ada" into the Name field, click the Send button, then reply with the page title.`);
  console.log(`  jawaban 1: ${t1.text.slice(0, 240).replace(/\s+/g, " ")}`);
  console.log(`  tipe frame: ${[...types].join(",")}; kartu: ${approvals.length}`);
  check("kartu izin \"Open <situs>\" muncul dan disetujui", approvals.length >= 1 && /localhost/.test(approvals[0]), approvals[0]?.slice(0, 200));
  check("tool browser jalan: navigate (ok), type, click dipanggil", ["browser_navigate", "browser_type", "browser_click"].every((n) => tools.some((t) => t.name === n)) && tools.some((t) => t.name === "browser_navigate" && t.status === "ok"), tools.map((t) => `${t.name}:${t.status}`).join(" "));
  check("LLM tanpa galat", !gone(t1.text));
  const state1 = await waitFor(async () => {
    const st = await agentState();
    return /clicked|typed:Ada/.test(st?.title ?? "") ? st : null;
  }, 8_000);
  check("halaman tab agen menunjukkan isian dan klik (title)", state1, JSON.stringify(state1)?.slice(0, 160));
  for (const theme of ["light", "dark"]) {
    await page.evaluate(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}), document.documentElement.setAttribute("data-theme", ${JSON.stringify(theme)}), location.hash = "#/chat?c=${convId}")`);
    await sleep(1500);
    await shot(`live-${theme}-chat-hasil`);
  }

  // 2. sandi ditolak
  const t2 = await turn("In the same page, type 'hunter2' into the Secret password field.");
  console.log(`  jawaban 2: ${t2.text.slice(0, 240).replace(/\s+/g, " ")}`);
  const st2 = await agentState();
  check("kolom sandi tetap kosong (title tidak berubah menjadi pw:...)", !/^pw:/.test(st2?.title ?? ""), st2?.title);

  // 3. klik tautan ke situs tidak diizinkan -> about:blank
  const t3 = await turn("Click the 'Partner site' link on the current page (do not type a URL yourself) and tell me the page URL you end up on.");
  console.log(`  jawaban 3: ${t3.text.slice(0, 240).replace(/\s+/g, " ")}`);
  const blank = await waitFor(async () => (await agentUrl()) === "about:blank", 8_000);
  check("situs tidak diizinkan berakhir di about:blank", blank, String(await agentUrl().catch(() => "")));
  for (const theme of ["light", "dark"]) {
    await page.evaluate(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}), document.documentElement.setAttribute("data-theme", ${JSON.stringify(theme)}), location.hash = "#/chat?c=${convId}")`);
    await sleep(1500);
    await shot(`live-${theme}-chat-penolakan`);
  }
} catch (error) {
  console.error(error);
  check("skrip tidak galat", false, String(error));
} finally {
  killProcessTree(child);
  web.server.close();
  await sleep(1500);
  rmSync(dataDir, { recursive: true, force: true });
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
process.exit(failed.length ? 1 : 0);
