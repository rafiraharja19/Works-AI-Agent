/**
 * Uji G2 (N14b-26) di Electron nyata: menu aplikasi dibangun dari registri `src/app-commands.json`.
 * Menu dibaca dari proses utama lewat inspector Node (--inspect); shortcut dan klik menu diuji lewat CDP. Data SEMENTARA, tanpa seed.
 *
 *   node test/g2-menu-interaksi.mjs   (butuh `npm run build` di apps/ui dan Python backend)
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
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
const registry = JSON.parse(readFileSync(join(desktopDir, "src", "app-commands.json"), "utf8"));

const dataDir = mkdtempSync(join(tmpdir(), "works-g2-"));
const port = 19000 + Math.floor(Math.random() * 900);
const inspectPort = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [`--inspect=${inspectPort}`, desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });
async function waitFor(fn, timeout = 30_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {
      /* ulangi */
    }
    await sleep(200);
  }
  return null;
}

/** Evaluasi ekspresi di proses utama Electron lewat inspector Node. */
async function mainEval(expression) {
  const targets = await (await fetch(`http://127.0.0.1:${inspectPort}/json/list`)).json();
  const socket = new WebSocket(targets[0].webSocketDebuggerUrl);
  await new Promise((ok, fail) => {
    socket.addEventListener("open", ok, { once: true });
    socket.addEventListener("error", fail, { once: true });
  });
  const reply = new Promise((ok) =>
    socket.addEventListener("message", (m) => {
      const d = JSON.parse(m.data);
      if (d.id === 1) ok(d);
    }),
  );
  socket.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression, returnByValue: true } }));
  const data = await reply;
  socket.close();
  if (data.result?.exceptionDetails) throw new Error(JSON.stringify(data.result.exceptionDetails.exception?.description ?? data.result.exceptionDetails));
  return data.result.result.value;
}
const REQ = `(globalThis.require ?? process.mainModule.require)("electron")`;
const MENU_JS = `(() => { const { Menu } = ${REQ}; const walk = (items) => items.flatMap((i) => [{ label: i.label, accelerator: i.accelerator ?? null, registerAccelerator: i.registerAccelerator }, ...(i.submenu ? walk(i.submenu.items) : [])]); return walk(Menu.getApplicationMenu().items); })()`;
const clickMenu = (label) =>
  mainEval(`(() => { const { Menu, BrowserWindow } = ${REQ}; const find = (items) => { for (const i of items) { if (i.label === ${JSON.stringify(label)}) return i; const f = i.submenu && find(i.submenu.items); if (f) return f; } }; find(Menu.getApplicationMenu().items).click(undefined, BrowserWindow.getAllWindows()[0], undefined); return true; })()`);
const toAccelerator = (combo) => combo.replace(/^mod\+(.)$/, (_, k) => `CommandOrControl+${k.toUpperCase()}`);

let page;
const ev = (expression) => page.evaluate(expression);
async function key(keyName, code, vk, ctrl = true) {
  const modifiers = ctrl ? 2 : 0;
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", modifiers, key: keyName, code, windowsVirtualKeyCode: vk });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers, key: keyName, code, windowsVirtualKeyCode: vk });
}
const hash = () => ev("location.hash");
const searchOpen = () => ev(`!!document.querySelector('input[aria-controls="history-search-results"]')`);
const closeSearch = async () => {
  await key("Escape", "Escape", 27, false);
  await waitFor(async () => !(await searchOpen()), 3000);
};

try {
  page = await waitFor(async () => connectPage(port), 60_000);
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => undefined);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await waitFor(() => ev(`document.readyState === "complete" && !!window.works`), 60_000);
  await sleep(1500);
  // Tanpa kunci provider UI beralih ke wizard #/setup, yang mematikan shortcut global: lewati.
  if ((await hash()).includes("/setup")) {
    await ev(`[...document.querySelectorAll("button")].find((b) => /skip for now/i.test(b.textContent))?.click()`);
    await sleep(1000);
  }

  console.log("\n== menu (proses utama) ==");
  const items = await waitFor(() => mainEval(MENU_JS));
  for (const entry of registry.filter((e) => e.menu)) {
    const item = items.find((i) => i.label === entry.label);
    check(`menu memuat ${entry.label} ${toAccelerator(entry.combo)}`, Boolean(item) && item.accelerator === toAccelerator(entry.combo) && item.registerAccelerator === false, JSON.stringify(item));
  }

  console.log("\n== klik menu mengirim perintah ke UI ==");
  await ev(`location.hash = "#/chat"`);
  await sleep(500);
  await clickMenu("Go to Inbox");
  check("Go to Inbox → #/inbox", Boolean(await waitFor(async () => (await hash()).startsWith("#/inbox"), 5000)), await hash());
  await clickMenu("Go to Tasks");
  check("Go to Tasks → #/tasks", Boolean(await waitFor(async () => (await hash()).startsWith("#/tasks"), 5000)), await hash());
  await clickMenu("Search");
  check("Search (menu) membuka modal", Boolean(await waitFor(searchOpen, 5000)));
  await closeSearch();

  console.log("\n== shortcut keyboard ==");
  await key("k", "KeyK", 75);
  check("Ctrl+K membuka Search", Boolean(await waitFor(searchOpen, 5000)));
  writeFileSync(join(outDir, "g2-search.png"), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
  await closeSearch();
  for (const [digit, route] of [["1", "#/chat"], ["2", "#/inbox"], ["3", "#/knowledge"], ["4", "#/tasks"]]) {
    await key(digit, `Digit${digit}`, 48 + Number(digit));
    check(`Ctrl+${digit} → ${route}`, Boolean(await waitFor(async () => (await hash()).startsWith(route), 5000)), await hash());
  }
} catch (error) {
  check("tidak ada galat skrip", false, String(error?.stack || error));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} OK`);
process.exit(failed.length ? 1 : 0);
