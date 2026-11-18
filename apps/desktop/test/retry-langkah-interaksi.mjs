/**
 * Uji interaksi 14c-5 (AS-41 Retry per langkah) di Electron nyata lewat CDP, terang dan gelap, lebar 1280. Model palsu memanggil run_shell yang gagal pada percobaan pertama.
 * A) "Allow for this chat": kartu galat bertombol Retry; Retry menjalankan ulang langkah yang sama dan berhasil (izin sesi masih berlaku).
 * B) "Allow once": Retry butuh izin lagi, tidak jalan diam-diam (pesan "needs your approval again").
 * Header, titik sidebar, badge Inbox, dan placeholder composer diperiksa sebelum dan sesudah muat ulang. Data SEMENTARA.
 *
 *   node test/retry-langkah-interaksi.mjs     (butuh `npm run build` di apps/ui dan Python backend; BUKTI_DIR = folder tangkapan layar)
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
let command = "node retry-demo.js x";
const workDir = mkdtempSync(join(tmpdir(), "works-retry-kerja-"));
// Skrip demo: percobaan pertama gagal (membuat berkas penanda), percobaan berikutnya berhasil.
writeFileSync(join(workDir, "retry-demo.js"), "const fs=require('fs');const p=process.argv[2]+'.flag';if(fs.existsSync(p)){console.log('tests passed');}else{fs.writeFileSync(p,'1');console.error('1 failing');process.exit(1);}\n");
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

const dataDir = mkdtempSync(join(tmpdir(), "works-retry-"));
console.log(execFileSync(python, ["-I", join(here, "retry-langkah-seed.py"), dataDir, fakeUrl, workDir], { encoding: "utf8" }).trim());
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
const shot = async (name) => writeFileSync(join(outDir, "14c-5-1280-" + name + ".png"), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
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
const RETRY_BTN = "[...document.querySelectorAll('[data-retry-footer] button')].find((b) => /Retry/.test(b.innerText))";
const snap = () => ev(`(() => {
  const badge = document.querySelector('[aria-label$=" waiting"]');
  const row = document.querySelector('[data-activity-row]');
  return {
    waiting: !!document.querySelector('[data-run-status="waiting"]'),
    dot: !!document.querySelector('[class*="group/history-row"] [class*="bg-warning"]'),
    inbox: ((badge?.getAttribute('aria-label') || '').match(/[0-9]+/) || ['0'])[0],
    placeholder: document.querySelector('[data-composer-input]')?.getAttribute('aria-label') || '',
    card: !!document.querySelector('[data-question-card]'),
    status: row?.getAttribute('data-status') || '',
    retryBtn: !!(${RETRY_BTN}),
    reran: /Re-ran this step/.test(document.querySelector('[data-retry-footer]')?.innerText || ''),
    alert: document.querySelector('[data-retry-footer] [role=alert]')?.innerText || '',
  };
})()`);
const settled = (x) => !x.waiting && !x.dot && x.inbox === "0" && /^Reply to Works/.test(x.placeholder) && !x.card;
const reload = async (hash) => {
  await page.send("Page.reload");
  await waitFor(() => ev("!!document.querySelector('[data-composer-input]')"), 30_000);
  await ev("location.hash = " + JSON.stringify(hash));
  await sleep(2500);
};
async function newChatAndAsk(cmd, text) {
  command = cmd;
  for (let i = 0; i < 3; i++) {
    await key("n", { ctrl: true, code: "KeyN", vk: 78 });
    await sleep(700);
    if (await ev("!document.querySelector('[data-chat-column] [id^=msg-]')")) break;
  }
  await click("document.querySelector('[data-composer-input]')");
  await page.send("Input.insertText", { text });
  await key("Enter", { code: "Enter", vk: 13, text: "\r" });
  await waitFor(() => ev("!!document.querySelector('[data-question-card][data-kind=approval]')"), 60_000);
}
const answer = (label) => click("[...document.querySelectorAll('[data-question-card] button')].find((b) => b.innerText.includes(" + JSON.stringify(label) + "))");
// Langkah yang sukses menciut sendiri (K12); buka grup dan barisnya supaya catatan di kaki kartu terbaca.
const expand = async () => {
  for (let i = 0; i < 3; i++) {
    await ev("[...document.querySelectorAll('[data-chat-column] button[aria-expanded=false]')].forEach((b) => b.click())");
    await sleep(300);
  }
};
const until = (test, timeout = 60_000) => waitFor(async () => { const x = await snap(); return test(x) ? x : null; }, timeout, 500);

async function suite(theme) {
  console.log("\n== tema " + theme + " ==");
  await ev("(localStorage.setItem('works.theme', " + JSON.stringify(theme) + "), window.works.desktop.setTheme(" + JSON.stringify(theme) + "))");
  await ev("location.hash = '#/chat'");
  await page.send("Page.reload");
  await waitFor(() => ev("!!document.querySelector('[data-composer-input]')"), 30_000);
  await sleep(800);

  // A) Allow for this chat -> galat -> Retry -> sukses
  await newChatAndAsk("node retry-demo.js " + theme + "-a", "jalankan tes");
  check("A: kartu izin tampil sebelum langkah dijalankan", await ev("!!document.querySelector('[data-question-card][data-kind=approval]')"));
  await answer("Allow for this chat");
  const failed = await until((x) => x.status === "error" && x.retryBtn && settled(x));
  check("A: kartu galat bertombol Retry; header, titik, badge Inbox, placeholder normal", !!failed, JSON.stringify(failed ?? (await snap())));
  await shot(theme + "-1-galat");
  const hash = await ev("location.hash");
  await reload(hash);
  const failedReload = await until((x) => x.status === "error" && x.retryBtn && settled(x), 30_000);
  check("A: setelah muat ulang tombol Retry tetap ada (checkpoint tersimpan) dan keadaan normal", !!failedReload, JSON.stringify(failedReload ?? (await snap())));
  await click(RETRY_BTN);
  await waitFor(() => ev("!document.querySelector('[data-retry-footer] button[disabled]')"), 30_000);
  await sleep(1500);
  await expand();
  const ok = await until((x) => x.status === "ok" && !x.retryBtn && x.reran && settled(x));
  check("A: Retry menjalankan langkah yang sama: sukses, catatan 'Re-ran this step', tanpa tombol, keadaan normal", !!ok, JSON.stringify(ok ?? (await snap())));
  await shot(theme + "-2-retry-sukses");
  await reload(hash);
  await expand();
  const okReload = await until((x) => x.status === "ok" && !x.retryBtn && x.reran && settled(x), 30_000);
  check("A: setelah muat ulang hasil retry tersimpan (sukses + catatan) dan keadaan normal", !!okReload, JSON.stringify(okReload ?? (await snap())));
  await shot(theme + "-3-sukses-muat-ulang");

  // B) Allow once -> galat -> Retry butuh izin lagi (tidak jalan diam-diam)
  await newChatAndAsk("node retry-demo.js " + theme + "-b", "jalankan tes lagi");
  await answer("Allow once");
  const failedB = await until((x) => x.status === "error" && x.retryBtn && settled(x));
  check("B: kartu galat bertombol Retry (izin sekali pakai sudah habis)", !!failedB, JSON.stringify(failedB ?? (await snap())));
  await click(RETRY_BTN);
  const again = await until((x) => /needs your approval again/.test(x.alert) && x.status === "error" && x.retryBtn && settled(x), 30_000);
  check("B: Retry tidak jalan diam-diam: pesan 'needs your approval again', kartu tetap galat, keadaan normal", !!again, JSON.stringify(again ?? (await snap())));
  await shot(theme + "-4-izin-lagi");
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
const failedChecks = results.filter((r) => !r.ok);
console.log("\n" + (results.length - failedChecks.length) + "/" + results.length + " lulus");
for (const item of failedChecks) console.log("  GAGAL: " + item.name + " " + item.detail);
process.exit(failedChecks.length ? 1 : 0);
