/**
 * Tangkapan layar mockup-subagents-ringkas.html lewat Chrome headless + CDP (WebSocket bawaan Node). Tanpa Electron.
 *   node ambil.mjs [keadaan,keadaan...]   (kosong = semua; keluaran di folder skrip ini)
 * Nama berkas: sa-<keadaan>-<light|dark>-<lebar>.png. Tinggi halaman diukur dari isi (jendela tanpa gulir).
 */
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const html = resolve(here, "..", "..", "..", "..", "design", "mockup-subagents-ringkas.html");
const chrome = ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find((p) => { try { readFileSync(p); return true; } catch { return false; } });
const KEYS = ["3", "8", "20", "sug", "sugedit", "sugmenu", "open", "adv", "risky", "rowmenu", "new", "menu", "empty", "nores", "noact", "off", "settings", "setadv", "setoff"];
const keys = process.argv[2] ? process.argv[2].split(",") : KEYS;
const port = 9300 + Math.floor(Math.random() * 500);
const proc = spawn(chrome, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "sa-"))}`, "--hide-scrollbars", "--force-device-scale-factor=1", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let targets;
for (let i = 0; i < 50; i++) { try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (targets.some((t) => t.type === "page")) break; } catch {} await sleep(200); }
const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let id = 0; const pend = new Map();
ws.addEventListener("message", (m) => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d.result); pend.delete(d.id); } });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });

let n = 0;
for (const theme of ["light", "dark"]) for (const w of [720, 1280]) for (const k of keys) {
  await send("Emulation.setDeviceMetricsOverride", { width: w, height: 800, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: `${pathToFileURL(html).href}#s=${k}&t=${theme}&w=${w}&shot=1&h=auto` });
  await sleep(250);
  await send("Runtime.evaluate", { expression: "location.reload()" });
  await sleep(350);
  const r = await send("Runtime.evaluate", { expression: "document.getElementById('win').getBoundingClientRect().height", returnByValue: true });
  const h = Math.ceil(r.result.value);
  await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  await sleep(150);
  const shot = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(here, `sa-${k}-${theme}-${w}.png`), Buffer.from(shot.data, "base64"));
  console.log(`sa-${k}-${theme}-${w}.png ${w}x${h}`);
  n++;
}
console.log(`${n} gambar`);
ws.close(); proc.kill();
process.exit(0);
