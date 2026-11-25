/**
 * 25.2 Start server lokal sekali klik: Electron nyata + Ollama NYATA (berhenti di awal tiap skenario), terang+gelap, 1280x800, 720x800, 720x600.
 *   A. sheet Add provider: probe "Nothing is answering" -> tombol "Start Ollama" -> server hidup -> langkah 3 (daftar model).
 *   B. galat chat: giliran gagal (kode network) -> kartu galat dengan "Start Ollama" + "Try again" -> klik -> giliran diulang dan berhasil.
 * Data SEMENTARA (WORKS_DATA_DIR sementara), port debug acak, fokus diemulasi. Tidak menyentuh %APPDATA%\Works.
 * Hanya proses ollama.exe yang diluncurkan tes ini yang dimatikan (Ollama tidak berjalan sebelum tes; dicek di awal).
 *   node test/25-2-server-lokal-interaksi.mjs <direktori-keluaran>
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.argv[2] ?? join(here, "out", "25-2");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
const dataDir = mkdtempSync(join(tmpdir(), "works-252-"));
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;
const MODEL = "gemma4:e2b";

const alive = () =>
  new Promise((resolve) => {
    const s = connect({ host: "127.0.0.1", port: 11434, timeout: 500 }, () => (s.destroy(), resolve(true)));
    s.on("error", () => resolve(false));
    s.on("timeout", () => (s.destroy(), resolve(false)));
  });
const ollamaProcs = () => {
  try {
    return execFileSync("powershell", ["-NoProfile", "-Command", "(Get-CimInstance Win32_Process -Filter \"Name='ollama.exe'\" | Select-Object -ExpandProperty CommandLine) -join \"`n\""], { encoding: "utf8" }).split("\n").map((l) => l.trim()).filter(Boolean);
  } catch {
    return [];
  }
};
async function waitFor(fn, timeout = 20000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      /* ulangi */
    }
    await sleep(150);
  }
  return null;
}
async function stopOllama() {
  try {
    execFileSync("taskkill", ["/F", "/T", "/IM", "ollama.exe"], { stdio: "ignore" });
  } catch {
    /* tidak berjalan */
  }
  return waitFor(async () => !(await alive()) && ollamaProcs().length === 0, 15000);
}

if ((await alive()) || ollamaProcs().length) {
  console.error("Ollama sudah berjalan sebelum tes: hentikan dulu agar tes tidak mematikan proses milik pemilik.");
  process.exit(2);
}

const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const ev = (e) => page.evaluate(e);
const report = {};
const failures = [];
const check = (r, name, ok, detail) => {
  r[name] = detail ?? ok;
  if (!ok) failures.push(`${r.__tag} ${name}: ${JSON.stringify(detail ?? ok)}`);
};
const shot = async (n) => writeFileSync(join(outDir, `${n}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const mouse = (type, x, y, buttons = 1) => page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: 1 });
const center = (sel) => ev(`(() => { const el = ${sel}; if (!el) return null; el.scrollIntoView?.({ block: "nearest" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
async function click(sel) {
  const c = await center(sel);
  if (!c) return false;
  await mouse("mouseMoved", c.x, c.y, 0);
  await mouse("mousePressed", c.x, c.y);
  await mouse("mouseReleased", c.x, c.y, 0);
  await sleep(250);
  return true;
}
const byText = (sel, text) => `[...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.textContent.trim() === ${JSON.stringify(text)})`;
const dlg = `document.querySelector('[data-sheet=provider]')`;
const dlgBtn = (label) => `[...(${dlg} ?? document).querySelectorAll("button")].find((b) => b.textContent.trim() === ${JSON.stringify(label)})`;
const hscroll = () => ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`);
const api = (method, path, body) =>
  ev(`(async () => { const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" }, body: ${body ? JSON.stringify(JSON.stringify(body)) : "undefined"} }); return { status: r.status, body: await r.json().catch(() => null) }; })()`);

async function go(hash) {
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete"`), 20000);
  await sleep(800);
}

async function sheetScenario(r, tag) {
  check(r, "ollama-berhenti", await stopOllama());
  await go("#/settings?section=models");
  await waitFor(() => ev(`!!(${byText("button", "Add provider")})`));
  await click(byText("button", "Add provider"));
  await waitFor(() => ev(`!!${dlg}?.querySelector("[role=radio]")`));
  await click(`[...${dlg}.querySelectorAll("[role=radio]")].find((e) => e.textContent.trim().startsWith("Ollama"))`);
  await click(dlgBtn("Continue"));
  await waitFor(() => ev(`!!${dlg}?.querySelector("#provider-address")`));
  await click(dlgBtn("Continue"));
  const text = await waitFor(() => ev(`${dlg}?.textContent.includes("Nothing is answering") ? ${dlg}.textContent : null`), 20000);
  check(r, "sheet-galat-tampil", !!text);
  const startBtn = await waitFor(() => ev(`(() => { const b = ${dlgBtn("Start Ollama")}; return b ? { variant: b.getAttribute("data-variant"), disabled: b.disabled, h: Math.round(b.getBoundingClientRect().height) } : null; })()`), 10000);
  check(r, "sheet-tombol-start-ada", !!startBtn, startBtn);
  check(r, "sheet-tombol-secondary", startBtn?.variant === "secondary", startBtn?.variant);
  const primaries = await ev(`[...${dlg}.querySelectorAll("button")].filter((b) => b.getAttribute("data-variant") === "primary").map((b) => b.textContent.trim())`);
  check(r, "sheet-satu-primary", primaries.length === 1 && primaries[0] === "Continue", primaries);
  check(r, "sheet-tanpa-scroll-horizontal", !(await hscroll()));
  const box = await ev(`(() => { const x = ${dlg}.getBoundingClientRect(); return x.left >= 0 && x.right <= innerWidth && x.top >= 0 && x.bottom <= innerHeight; })()`);
  check(r, "sheet-dalam-viewport", box);
  await shot(`sheet-galat-${tag}`);
  await click(dlgBtn("Start Ollama"));
  const step3 = await waitFor(() => ev(`${dlg}?.querySelector("header")?.textContent.includes("Step 3 of 3") ? ${dlg}.textContent : null`), 40000);
  check(r, "sheet-langkah3-setelah-start", !!step3, step3?.slice(0, 160));
  check(r, "sheet-model-nyata-terdaftar", !!step3 && step3.includes(MODEL), step3?.slice(0, 200));
  check(r, "ollama-hidup", await alive());
  const procs = ollamaProcs().filter((c) => /\bserve\b/.test(c));
  check(r, "tepat-satu-ollama-serve", procs.length === 1, procs);
  await shot(`sheet-ok-${tag}`);
  await click(dlgBtn("Cancel"));
}

async function chatScenario(r, tag, withClick) {
  check(r, "ollama-berhenti", await stopOllama());
  await go("#/chat");
  await waitFor(() => ev(`!!document.querySelector("[data-composer-input]")`));
  // chat baru tiap skenario (Ctrl+N): kartu galat dari skenario sebelumnya tidak boleh terbaca
  for (const type of ["rawKeyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, modifiers: 2, key: "n", code: "KeyN", windowsVirtualKeyCode: 78 });
  await waitFor(() => ev(`!document.querySelector('[data-stream-status="failed"]')`), 5000);
  // composer bisa dipasang ulang setelah Ctrl+N (landing): ulangi sampai teks benar-benar ada di isian
  const typed = () => ev(`(document.querySelector("[data-composer-input]")?.textContent ?? document.querySelector("[data-composer-input]")?.value ?? "").includes("Reply with exactly: ready")`);
  for (let attempt = 0; attempt < 4 && !(await typed()); attempt++) {
    await waitFor(() => ev(`!!document.querySelector("[data-composer-input]")`));
    await click(`document.querySelector("[data-composer-input]")`);
    await page.send("Input.insertText", { text: "Reply with exactly: ready" });
    await waitFor(typed, 3000);
  }
  check(r, "chat-teks-di-composer", await typed());
  await click(`[...document.querySelectorAll("[data-composer-controls] button")].find((b) => b.getAttribute("aria-label") === "Send")`);
  const failed = await waitFor(() => ev(`(() => { const c = document.querySelector('[data-stream-status="failed"]'); return c ? c.textContent : null; })()`), 90000);
  check(r, "chat-kartu-galat", !!failed, failed);
  const buttons = await waitFor(() => ev(`(() => { const c = document.querySelector('[data-stream-status="failed"]'); const l = c ? [...c.querySelectorAll("button")].map((b) => b.textContent.trim()) : []; return l.includes("Start Ollama") ? l : null; })()`), 15000);
  check(r, "chat-tombol-start-dan-try-again", !!buttons && buttons.length === 2 && buttons.includes("Try again"), buttons);
  check(r, "chat-tanpa-scroll-horizontal", !(await hscroll()));
  await shot(`chat-galat-${tag}`);
  if (withClick) {
    await click(`[...document.querySelector('[data-stream-status="failed"]').querySelectorAll("button")].find((b) => b.textContent.trim() === "Start Ollama")`);
    const ok = await waitFor(() => ev(`!document.querySelector('[data-stream-status="failed"]') && !!document.querySelector("[data-chat-column]")`), 200000);
    check(r, "chat-kartu-galat-hilang", !!ok);
    const answered = await waitFor(() => ev(`(() => { const t = document.querySelector("[data-chat-column]")?.textContent ?? ""; return /ready/i.test(t.split("Reply with exactly: ready").pop() ?? "") ? true : null; })()`), 200000);
    check(r, "chat-giliran-berhasil-tanpa-terminal", !!answered);
    check(r, "ollama-hidup", await alive());
    const procs = ollamaProcs().filter((c) => /\bserve\b/.test(c));
    check(r, "tepat-satu-ollama-serve", procs.length === 1, procs);
    await shot(`chat-ok-${tag}`);
  }
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60000);

  // provider + model nyata untuk skenario chat (rute agent_step = model Ollama saja, tanpa cadangan)
  const add = await api("POST", "/api/providers/quick-add", { preset_id: "ollama", models: [{ model_id: MODEL, input_usd_per_mtok: 0, output_usd_per_mtok: 0 }] });
  const role = await api("PUT", "/api/roles/agent_step", { models: [MODEL] });
  report.setup = { add: add.status, role: role.status };
  if (add.status !== 200 || role.status !== 200) failures.push(`setup: ${JSON.stringify(report.setup)}`);

  const combos = [];
  for (const theme of ["light", "dark"]) for (const [w, h] of [[1280, 800], [720, 800], [720, 600]]) combos.push([theme, w, h]);
  for (const [theme, width, height] of combos) {
    const tag = `${theme}-${width}x${height}`;
    await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    await ev(`localStorage.setItem("works.theme", ${JSON.stringify(theme)}); sessionStorage.clear()`);
    const rs = (report[`sheet-${tag}`] = { __tag: `sheet-${tag}` });
    await sheetScenario(rs, tag);
    const rc = (report[`chat-${tag}`] = { __tag: `chat-${tag}` });
    await chatScenario(rc, tag, tag === "light-1280x800" || tag === "dark-720x600");
  }
} catch (e) {
  failures.push(`galat skrip: ${e?.stack ?? e}`);
} finally {
  writeFileSync(join(outDir, "hasil-25-2.json"), JSON.stringify({ failures, report }, null, 2));
  electron.kill();
  await stopOllama();
  console.log(failures.length ? `GAGAL (${failures.length}):\n${failures.join("\n")}` : "SEMUA LULUS");
  process.exit(failures.length ? 1 : 0);
}
