/**
 * Uji interaksi 14c-4 (AS-44) di Electron nyata lewat CDP, terang dan gelap, lebar 1280: model palsu memanggil run_shell; kartu izin (batas 1 menit) dibiarkan tanpa jawaban:
 * kartu harus menjadi Expired sendiri, lalu penyapu backend (30 dtk) menutupnya dengan pesan "not run". Data SEMENTARA.
 *
 *   node test/izin-kedaluwarsa-interaksi.mjs     (butuh `npm run build` di apps/ui dan Python backend; BUKTI_DIR = folder tangkapan layar; 14c-4b: bukti ke docs/status/komparasi/bukti/14c-4b/)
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
let command = "echo halo";
const workDir = mkdtempSync(join(tmpdir(), "works-izin-kerja-"));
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

const dataDir = mkdtempSync(join(tmpdir(), "works-izin-"));
console.log(execFileSync(python, ["-I", join(here, "izin-kedaluwarsa-seed.py"), dataDir, fakeUrl, workDir], { encoding: "utf8" }).trim());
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
const shot = async (name) => writeFileSync(join(outDir, (process.env.BUKTI_PREFIX ?? "14c-4") + "-1280-" + name + ".png"), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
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
const STOP = "/\\bstop\\b/i";
const snap = () => ev(`(() => {
  const badge = document.querySelector('[aria-label$=" waiting"]');
  return {
    waiting: !!document.querySelector('[data-run-status="waiting"]'),
    dot: !!document.querySelector('[class*="group/history-row"] [class*="bg-warning"]'),
    inbox: ((badge?.getAttribute('aria-label') || '').match(/[0-9]+/) || ['0'])[0],
    placeholder: document.querySelector('[data-composer-input]')?.getAttribute('aria-label') || '',
    card: !!document.querySelector('[data-question-card]'),
    expiredRow: /Expired/.test(document.querySelector('[data-approval-row]')?.innerText || ''),
    rawCode: /approval_expired|Failed [(]/.test(document.body.innerText), // 14c-4b: kode mentah tidak boleh tampil di kartu aktivitas
  };
})()`);
const settled = (x) => !x.rawCode && !x.waiting && !x.dot && x.inbox === "0" && /^Reply to Works/.test(x.placeholder);
async function suite(theme) {
  console.log("\n== tema " + theme + " ==");
  await ev("(localStorage.setItem('works.theme', " + JSON.stringify(theme) + "), window.works.desktop.setTheme(" + JSON.stringify(theme) + "))");
  await ev("location.hash = '#/chat'");
  await page.send("Page.reload");
  await waitFor(() => ev("!!document.querySelector('[data-composer-input]')"), 30_000);
  await sleep(800);
  for (let i = 0; i < 3; i++) {
    await key("n", { ctrl: true, code: "KeyN", vk: 78 });
    await sleep(700);
    if (await ev("!document.querySelector('[data-chat-column] [id^=msg-]')")) break;
  }
  await click("document.querySelector('[data-composer-input]')");
  await page.send("Input.insertText", { text: "jalankan perintah halo" });
  await key("Enter", { code: "Enter", vk: 13, text: "\r" });
  const card = await waitFor(() => ev("!!document.querySelector('[data-question-card][data-kind=approval]')"), 60_000);
  check("kartu izin tampil dengan hitung mundur", !!card && (await ev("/Expires in/.test(document.body.innerText)")));
  const waitingState = await waitFor(async () => { const x = await snap(); return x.waiting && x.dot && x.inbox !== "0" && /Tell Works/.test(x.placeholder) ? x : null; }, 30_000, 500);
  check("sebelum kedaluwarsa: header Waiting, titik sidebar, badge Inbox, placeholder 'Tell Works…'", !!waitingState, JSON.stringify(waitingState ?? await snap()));
  await shot(theme + "-1-menunggu");
  const hash = await ev("location.hash");
  const t0 = Date.now();
  const expired = await waitFor(() => ev("!!document.querySelector('[data-question-card][data-expired]') || /Expired/.test(document.querySelector('[data-approval-row]')?.innerText || '')"), 90_000, 500);
  check("kartu menjadi Expired sendiri tanpa interaksi", !!expired, ((Date.now() - t0) / 1000).toFixed(0) + " dtk");
  const live = await waitFor(async () => { const x = await snap(); return settled(x) && x.expiredRow ? x : null; }, 15_000, 500);
  check("saat Expired (tanpa muat ulang): header tanpa Waiting, titik hilang, badge Inbox 0, placeholder 'Reply to Works…', baris Expired", !!live, JSON.stringify(live ?? await snap()));
  await shot(theme + "-2-expired");
  const t1 = Date.now();
  await sleep(20_000);
  await page.send("Page.reload");
  await waitFor(() => ev("!!document.querySelector('[data-composer-input]')"), 30_000);
  await ev("location.hash = " + JSON.stringify(hash));
  await sleep(2500);
  const closed = await waitFor(async () => {
    await page.send("Page.reload");
    await waitFor(() => ev("!!document.querySelector('[data-composer-input]')"), 30_000);
    await sleep(1500);
    return ev("!document.querySelector('[data-question-card]') && /Expired/.test(document.querySelector('[data-approval-row]')?.innerText || '') && !/Waiting for you/.test(document.body.innerText)");
  }, 90_000, 1000);
  check("penyapu backend menutup izin: kartu hilang, baris Expired tersimpan, status bukan Waiting setelah muat ulang", !!closed, ((Date.now() - t1) / 1000).toFixed(0) + " dtk");
  const after = await snap();
  check("sesudah muat ulang: tanpa kartu, header tanpa Waiting, titik hilang, badge Inbox 0, placeholder 'Reply to Works…'", !after.card && settled(after) && after.expiredRow, JSON.stringify(after));
  await shot(theme + "-3-tertutup");
}

try {
  page = await waitFor(() => connectPage(port), 90_000);
  if (!page) throw new Error("halaman app://works tidak muncul dalam 90 dtk");
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev("typeof window.works === 'object' && !!window.works.apiBase"), 60_000);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await suite("dark");
  await suite("light");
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
