/**
 * Uji Electron 5.7c S4: item "Run in background" (menu ⋯) + kartu "Moved turn". Giliran lambat dari provider palsu lokal (tanpa API nyata).
 * Keadaan, terang dan gelap, lebar 1280: tanpa giliran (item nonaktif + tooltip), menu dengan giliran berjalan, sesudah dipindah (toast + kartu),
 * kirim pesan ditolak (teks tetap), buka ulang saat masih berjalan (menyambung). Data SEMENTARA (WORKS_DATA_DIR).
 *
 *   node test/p5-7c-bg-giliran-interaksi.mjs   (butuh `npm run build` di apps/ui; P57C_OUT = folder screenshot)
 */
import { execFileSync, spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");
const outDir = process.env.P57C_OUT || join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });

const dataDir = mkdtempSync(join(tmpdir(), "works-p57c-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });

// Provider palsu OpenAI-compatible: jawaban mengalir lambat (satu kata tiap 400 ms, ±36 s) supaya giliran bisa dipindah ke latar.
let fakeHits = 0;
const fake = createServer((req, res) => {
  req.on("data", () => {});
  req.on("end", () => {
    fakeHits += 1;
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    let i = 0;
    const chunk = (delta, finish = null) => `data: ${JSON.stringify({ id: "x", model: "m1", choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;
    const timer = setInterval(() => {
      if (i < 90) res.write(chunk({ content: `kata${i} ` }));
      else {
        res.write(chunk({}, "stop"));
        res.write(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 10, completion_tokens: 5 } })}\n\ndata: [DONE]\n\n`);
        res.end();
        clearInterval(timer);
      }
      i += 1;
    }, 400);
    res.on("close", () => clearInterval(timer));
  });
});
await new Promise((r) => fake.listen(0, "127.0.0.1", r));
const fakePort = fake.address().port;

const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
let page;
async function waitFor(fn, timeout = 20_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {
      /* ulangi */
    }
    await sleep(150);
  }
  return null;
}
const ev = (expression) => page.evaluate(expression);
const shot = async (name) => writeFileSync(join(outDir, `p5-7c-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function click(selectorExpr) {
  const rect = await ev(`(() => { const el = ${selectorExpr}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  for (const [type, buttons] of [["mouseMoved", 0], ["mousePressed", 1], ["mouseReleased", 0]]) await page.send("Input.dispatchMouseEvent", { type, x: rect.x, y: rect.y, button: type === "mouseMoved" ? "none" : "left", buttons, clickCount: 1 });
  return true;
}
const api = (path, method = "GET", body) => ev(`(async () => { const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { Authorization: "Bearer " + window.works.token${body ? ', "Content-Type": "application/json"' : ""} }${body ? `, body: ${JSON.stringify(JSON.stringify(body))}` : ""} }); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { status: r.status, json: j, text: t.slice(0, 400) }; })()`);

const menuItem = `[...document.querySelectorAll('[role="menu"] [role="menuitem"]')].find((i) => i.textContent.startsWith("Run in background"))`;
const stopBtn = `document.querySelector('button[aria-label*="Stop" i]')`;
async function key(k, code, vk) {
  for (const type of ["rawKeyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key: k, code, windowsVirtualKeyCode: vk, ...(type === "rawKeyDown" && k === "Enter" ? { text: "\r" } : {}) });
}
const openMenu = async () => {
  await click(`document.querySelector('header.app-toolbar [aria-label="Chat actions"]')`);
  await waitFor(() => ev(`!!document.querySelector('[role="menu"]')`), 4000);
  await sleep(400);
};
const closeMenu = async () => {
  await key("Escape", "Escape", 27);
  await sleep(400);
};
const openChat = async (id) => {
  await ev(`location.hash = "#/chat?c=${id}"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-composer-input]") && document.readyState === "complete"`));
  await sleep(1500);
};
async function typeAndSend(text) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await click(`document.querySelector("[data-composer-input]")`);
    await ev(`document.querySelector("[data-composer-input]")?.focus()`);
    await sleep(300);
    await page.send("Input.insertText", { text });
    await sleep(400);
    if ((await composerText()).includes(text)) break;
  }
  await click(`document.querySelector('button[aria-label="Send"]')`);
}
const composerText = () => ev(`(() => { const el = document.querySelector("[data-composer-input]"); return el ? (el.value ?? el.innerText ?? "") : ""; })()`);
const toastText = () => ev(`[...document.querySelectorAll("[data-sonner-toast]")].map((t) => t.innerText.replace(/\\s+/g, " ")).join("|")`);

async function suite(theme, ids) {
  console.log(`\n== ${theme} · 1280 ==`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.setItem("works.sessionRail", "0"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  const id = ids[theme === "light" ? 0 : 1];
  await openChat(id);

  // 1. tanpa giliran: item nonaktif + tooltip
  await openMenu();
  check(`tanpa giliran: item nonaktif [${theme}]`, await ev(`(${menuItem})?.getAttribute("aria-disabled") === "true"`));
  const r = await ev(`(() => { const r = (${menuItem}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: r.x - 3, y: r.y - 3, button: "none", buttons: 0 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: r.x, y: r.y, button: "none", buttons: 0 });
  const tip = await waitFor(() => ev(`document.querySelector('[role="tooltip"]')?.textContent || null`), 3000);
  check(`tanpa giliran: tooltip [${theme}]`, /Only available while a reply is running in this chat/.test(tip ?? ""), String(tip));
  await shot(`${theme}-1-tanpa-giliran`);
  await closeMenu();

  // 2. giliran berjalan: menu
  await typeAndSend("jelaskan migrasi data secara panjang");
  const running = await waitFor(() => ev(`!!(${stopBtn})`), 15000);
  check(`giliran berjalan (tombol Stop) [${theme}]`, Boolean(running));
  await sleep(2000);
  await openMenu();
  check(`giliran berjalan: item aktif [${theme}]`, await ev(`(${menuItem})?.getAttribute("aria-disabled") === null`));
  await shot(`${theme}-2-menu-berjalan`);

  // 3. pindah ke latar: toast + kartu
  await click(menuItem);
  const toast = await waitFor(async () => {
    const t = await toastText();
    return /Moved to background/.test(t) ? t : null;
  }, 6000);
  check(`toast "Moved to background" [${theme}]`, Boolean(toast), String(toast));
  check(`bubble menjadi catatan, composer bebas [${theme}]`, Boolean(await waitFor(() => ev(`document.body.innerText.includes("Moved to background") && !${stopBtn}`), 4000)));
  await sleep(500);
  if (!(await ev(`!!document.querySelector("[data-session-rail]")`))) await click(`document.querySelector("[data-rail-toggle]")`);
  const card = await waitFor(() => ev(`document.querySelector("[data-session-rail]")?.innerText.includes("Moved turn")`), 10000);
  check(`kartu Background tasks memuat "Moved turn" [${theme}]`, Boolean(card), await ev(`document.querySelector("[data-session-rail]")?.innerText.replace(/\\s+/g, " ").slice(0, 200)`));
  const note = await waitFor(() => ev(`document.body.innerText.includes("This answer is still running in the background")`), 8000);
  check(`keterangan giliran di latar menggantikan "no saved answer" [${theme}]`, Boolean(note) && !(await ev(`document.body.innerText.includes("no saved answer")`)));
  await shot(`${theme}-3-sesudah`);

  // 4. kirim pesan saat berjalan di latar: ditolak, teks tetap
  const hitsBefore = fakeHits;
  await typeAndSend("pesan kedua saat berjalan");
  await sleep(2500);
  const err = await toastText();
  const kept = await composerText();
  check(`kirim tidak sampai ke model (tidak ada giliran kedua) [${theme}]`, fakeHits === hitsBefore, `hits ${hitsBefore} -> ${fakeHits}; toast: ${err}`);
  check(`teks composer tetap [${theme}]`, /pesan kedua saat berjalan/.test(kept), JSON.stringify(kept));
  await shot(`${theme}-4-kirim-ditolak`);

  // 5. buka ulang saat masih berjalan: menyambung
  await openChat(ids[2]);
  await openChat(id);
  const again = await waitFor(() => ev(`!!(${stopBtn})`), 15000);
  check(`buka ulang: giliran menyambung (Stop tampil) [${theme}]`, Boolean(again));
  await openMenu();
  check(`buka ulang: item aktif lagi [${theme}]`, await ev(`(${menuItem})?.getAttribute("aria-disabled") === null`));
  await shot(`${theme}-5-buka-ulang`);
  await closeMenu();
  await click(stopBtn); // hentikan giliran supaya suite berikutnya bersih
  await sleep(1500);
}

try {
  page = await waitFor(async () => connectPage(port), 60_000);
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => undefined);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await waitFor(() => ev(`document.readyState === "complete" && !!window.works`), 60_000);
  const steps = [
    ["provider", await api("/api/providers/fakeo", "PUT", { kind: "openai_compat", name: "Fake S4", base_url: `http://127.0.0.1:${fakePort}/v1`, enabled: true })],
    ["model", await api("/api/models/fakeo%2Fm1", "PUT", { provider_id: "fakeo", remote_name: "m1", capabilities: { tools: true, context_tokens: 100000, max_output_tokens: 4000 } })],
    ["peran", await api("/api/roles/agent_step", "PUT", { models: ["fakeo/m1"] })],
  ];
  for (const [n, r] of steps) console.log(`  setup ${n}: ${r.status} ${r.status >= 300 ? r.text : ""}`);
  const ids = (await api("/api/conversations?limit=100")).json.conversations.map((c) => c.id);
  for (const theme of (process.env.P57C_THEMES ?? "light,dark").split(",")) await suite(theme, ids);
} catch (error) {
  check("tidak ada galat skrip", false, String(error?.stack || error));
} finally {
  electron.kill();
  fake.close();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} OK`);
process.exit(failed.length ? 1 : 0);
