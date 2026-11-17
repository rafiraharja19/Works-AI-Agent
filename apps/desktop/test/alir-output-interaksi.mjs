/**
 * Uji interaksi 14c-2 (AS-39) di Electron nyata lewat CDP, terang dan gelap, lebar 1280: model palsu (server lokal OpenAI-compat) memanggil
 * run_shell `ping -n 8`; keluarannya harus tumbuh bertahap di kartu aktivitas (bukan sekaligus di akhir). Lalu `ping -t` + Stop tetap mematikan proses. Data SEMENTARA.
 *
 *   node test/alir-output-interaksi.mjs     (butuh `npm run build` di apps/ui dan Python backend; BUKTI_DIR = folder tangkapan layar)
 */
import { execFileSync, spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");
const outDir = process.env.BUKTI_DIR ?? join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });

// --- model palsu: giliran pertama memanggil run_shell, setelah ada hasil tool menjawab teks -------------------------
let command = "ping -t 127.0.0.77";
const workDir = mkdtempSync(join(tmpdir(), "works-stop-kerja-"));
const fake = createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const body = raw ? JSON.parse(raw) : {};
    if (!req.url.endsWith("/chat/completions")) {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ data: [] }));
    }
    const hasTool = (body.messages ?? []).some((m) => m.role === "tool");
    const call = { index: 0, id: "call_1", type: "function", function: { name: "run_shell", arguments: JSON.stringify({ command, cwd: workDir }) } };
    const delta = hasTool || !body.tools?.length ? { content: "Selesai." } : { tool_calls: [call] };
    const finish = delta.tool_calls ? "tool_calls" : "stop";
    if (!body.stream) {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ id: "x", model: "fake-1", choices: [{ index: 0, message: { role: "assistant", ...delta }, finish_reason: finish }], usage: { prompt_tokens: 5, completion_tokens: 5 } }));
    }
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    const send = (data) => res.write("data: " + JSON.stringify(data) + "\n\n");
    send({ id: "x", model: "fake-1", choices: [{ index: 0, delta: { role: "assistant", ...delta }, finish_reason: null }] });
    send({ id: "x", model: "fake-1", choices: [{ index: 0, delta: {}, finish_reason: finish }], usage: { prompt_tokens: 5, completion_tokens: 5 } });
    res.end("data: [DONE]\n\n");
  });
});
await new Promise((r) => fake.listen(0, "127.0.0.1", r));
const fakeUrl = "http://127.0.0.1:" + fake.address().port + "/v1";

const dataDir = mkdtempSync(join(tmpdir(), "works-stop-"));
console.log(execFileSync(python, ["-I", join(here, "stop-proses-seed.py"), dataDir, fakeUrl, workDir], { encoding: "utf8" }).trim());
const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log("  " + (ok ? "OK   " : "GAGAL") + " " + name + (detail ? " — " + detail : ""));
};
let page;
async function waitFor(fn, timeout = 20_000, step = 150) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {
      /* ulangi */
    }
    await sleep(step);
  }
  return null;
}
const ev = (expression) => page.evaluate(expression);
const shot = async (name) => writeFileSync(join(outDir, "14c-2-1280-" + name + ".png"), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function key(keyName, { ctrl = false, code = keyName, vk = 0, text } = {}) {
  const modifiers = ctrl ? 2 : 0;
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", modifiers, key: keyName, code, windowsVirtualKeyCode: vk, text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers, key: keyName, code, windowsVirtualKeyCode: vk });
}
async function click(selectorExpr) {
  const rect = await ev("(() => { const el = " + selectorExpr + "; if (!el) return null; el.scrollIntoView?.({ block: 'nearest' }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()");
  if (!rect) return false;
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: rect.x, y: rect.y, button: "none", buttons: 0 });
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x: rect.x, y: rect.y, button: "left", buttons: 1, clickCount: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: rect.x, y: rect.y, button: "left", buttons: 0, clickCount: 1 });
  return true;
}
const buttonByText = (re) => "[...document.querySelectorAll('button')].find((b) => " + re + ".test((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '')))";
const ALLOW = "/allow once|^\\s*allow\\s*$|approve/i";
const STOP = "/\\bstop\\b/i";
const pingCount = () => {
  const out = execFileSync("tasklist", ["/FI", "IMAGENAME eq PING.EXE", "/FO", "CSV", "/NH"], { encoding: "utf8" });
  return out.split("\n").filter((l) => /ping\.exe/i.test(l)).length;
};

const liveText = () => ev("(document.querySelector('[data-live-output]')?.textContent ?? '')");
async function newChat() {
  for (let i = 0; i < 3; i++) {
    await key("n", { ctrl: true, code: "KeyN", vk: 78 });
    await sleep(700);
    if (await ev("!document.querySelector('[data-chat-column] [id^=msg-]')")) break;
  }
}
async function send(text) {
  await click("document.querySelector('[data-composer-input]')");
  await page.send("Input.insertText", { text });
  await key("Enter", { code: "Enter", vk: 13, text: "\r" });
  const approve = await waitFor(() => ev("!!(" + buttonByText(ALLOW) + ")"), 60_000);
  check("kartu izin run_shell tampil", !!approve);
  if (approve) await click(buttonByText(ALLOW));
}

async function suite(theme, address) {
  console.log("\n== tema " + theme + " ==");
  await ev("(localStorage.setItem('works.theme', " + JSON.stringify(theme) + "), window.works.desktop.setTheme(" + JSON.stringify(theme) + "))");
  await ev("location.hash = '#/chat'");
  await page.send("Page.reload");
  await waitFor(() => ev("!!document.querySelector('[data-composer-input]')"), 30_000);
  await sleep(800);

  // 1) output bertahap: ping -n 8 (~7 dtk); contoh panjang teks tiap 400 ms
  command = "ping -n 8 " + address;
  await newChat();
  await send("jalankan ping delapan kali");
  const samples = [];
  let shotTaken = false;
  const end = Date.now() + 25_000;
  while (Date.now() < end) {
    const text = await liveText();
    if (text && samples.at(-1) !== text.length) samples.push(text.length);
    if (!shotTaken && text.split("\n").length >= 4) {
      await shot(theme + "-1-mengalir");
      shotTaken = true;
    }
    if (/Selesai/.test(await ev("document.body.innerText")) && !text) break;
    await sleep(400);
  }
  check("keluaran tumbuh bertahap (>= 3 ukuran berbeda sebelum selesai)", samples.length >= 3, "ukuran: " + samples.join(","));
  check("tangkapan layar saat mengalir diambil", shotTaken);
  await waitFor(() => ev("/Selesai/.test(document.body.innerText)"), 30_000);
  await sleep(800);
  check("setelah selesai keluaran langsung hilang, hasil akhir di kartu", await ev("!document.querySelector('[data-live-output]')"));
  await shot(theme + "-2-selesai");

  // 2) Stop di tengah aliran
  command = "ping -t " + address;
  await newChat();
  const before = pingCount();
  await send("jalankan ping tanpa akhir");
  await waitFor(() => pingCount() > before, 30_000, 250);
  const flowing = await waitFor(async () => (await liveText()).length > 0, 15_000, 250);
  check("ping -t: keluaran mengalir sebelum Stop", !!flowing);
  const t0 = Date.now();
  if (await ev("!!(" + buttonByText(STOP) + ")")) await click(buttonByText(STOP));
  else await key("Escape", { code: "Escape", vk: 27 });
  const dead = await waitFor(() => pingCount() <= before, 5000, 100);
  check("Stop mematikan ping < 5 dtk", !!dead, ((Date.now() - t0) / 1000).toFixed(1) + " dtk");
  const stopped = await waitFor(() => ev("/Stopped/.test(document.body.innerText)"), 10_000);
  check("aktivitas berbunyi \"Stopped\"", !!stopped);
  check("keluaran langsung tidak tersisa setelah Stop", await waitFor(() => ev("!document.querySelector('[data-live-output]')"), 5000));
  await shot(theme + "-3-stop");
}

try {
  page = await waitFor(() => connectPage(port), 90_000);
  if (!page) throw new Error("halaman app://works tidak muncul dalam 90 dtk");
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev("typeof window.works === 'object' && !!window.works.apiBase"), 60_000);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await suite("dark", "127.0.0.77");
  await suite("light", "127.0.0.78");
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
  fake.close();
}
const failed = results.filter((r) => !r.ok);
console.log("\n" + (results.length - failed.length) + "/" + results.length + " lulus");
for (const item of failed) console.log("  GAGAL: " + item.name + " " + item.detail);
process.exit(failed.length ? 1 : 0);
