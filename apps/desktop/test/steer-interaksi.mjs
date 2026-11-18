/**
 * Uji interaksi 14c-6 (AS-42 Steer) di Electron nyata lewat CDP, terang dan gelap, lebar 1280: model palsu (server lokal OpenAI-compat) memanggil
 * run_shell `ping`; selagi berjalan, catatan steer diketik lalu dikirim. Keadaan mockup: mengetik, menunggu, sudah disisipkan, dibatalkan Stop;
 * plus Remove. Setiap keadaan memeriksa header, titik sidebar, badge Inbox, dan placeholder composer sebelum dan sesudah muat ulang. Data SEMENTARA.
 *
 *   node test/steer-interaksi.mjs     (butuh `npm run build` di apps/ui dan Python backend; BUKTI_DIR = folder tangkapan layar)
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

// --- model palsu: giliran pertama memanggil run_shell; setelah ada hasil tool menjawab dan melaporkan apakah catatan steer ikut terkirim -------------
let command = "ping -t 127.0.0.77";
let seenSteer = false;
const workDir = mkdtempSync(join(tmpdir(), "works-steer-kerja-"));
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
    if (hasTool) seenSteer = JSON.stringify(body.messages).includes("tarif 2026");
    const call = { index: 0, id: "call_1", type: "function", function: { name: "run_shell", arguments: JSON.stringify({ command, cwd: workDir }) } };
    const answer = hasTool ? (seenSteer ? "Selesai. Catatan: diterima" : "Selesai. Catatan: tidak") : "Selesai. Catatan: tidak";
    const delta = hasTool || !body.tools?.length ? { content: answer } : { tool_calls: [call] };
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

const dataDir = mkdtempSync(join(tmpdir(), "works-steer-"));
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
const shot = async (name) => writeFileSync(join(outDir, "14c-6-1280-" + name + ".png"), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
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
const SEND_NOTE = "/send note/i";
const liveText = () => ev("(document.querySelector('[data-live-output]')?.textContent ?? '')");
async function newChat() {
  for (let i = 0; i < 3; i++) {
    await key("n", { ctrl: true, code: "KeyN", vk: 78 });
    await sleep(700);
    if (await ev("!document.querySelector('[data-chat-column] [id^=msg-]')")) break;
  }
}

const inboxItems = () => ev("fetch(window.works.apiBase + '/api/inbox', { headers: { Authorization: 'Bearer ' + window.works.token } }).then((r) => r.json()).then((d) => (d.items || []).filter((i) => i.actionable !== false).map((i) => i.kind + ':' + (i.title || '') + ':' + (i.summary || i.body || '').slice(0, 40)))");
const snap = () => ev(`(() => {
  const badge = document.querySelector('[aria-label$=" waiting"]');
  const input = document.querySelector('[data-composer-input]');
  return {
    runWaiting: !!document.querySelector('[data-run-status="waiting"]'),
    header: [document.querySelector('[data-run-status]')?.getAttribute('data-run-status') || '', (document.querySelector('[data-run-status]')?.textContent || '').trim().slice(0, 30)].join(':'),
    emptySidebar: /No conversations yet/.test(document.querySelector('[data-sidebar-recents]')?.innerText || ''),
    rows: [...document.querySelectorAll('[class*="group/history-row"]')].map((r) => (r.querySelector('[aria-label="Writing an answer"],[aria-label="Waiting for your answer"],[aria-label="New answer not read yet"]')?.getAttribute('aria-label') || '-')),
    hash: location.hash,
    inbox: ((badge?.getAttribute('aria-label') || '').match(/[0-9]+/) || ['0'])[0],
    placeholder: input?.getAttribute('aria-label') || '',
    steerNotes: [...document.querySelectorAll('[data-steer-note]')].map((n) => n.getAttribute('data-steer-state') + ':' + (n.querySelector('[data-steer-label]')?.textContent || '')),
    strip: document.querySelector('[data-steer-strip]')?.innerText.replace(/\\s+/g, ' ') || '',
    userBubbles: document.querySelectorAll('[data-user-bubble]').length,
  };
})()`);
// Selagi berjalan: header bukan "Waiting for you" (tidak ada izin lain yang menunggu), badge Inbox 0, percakapan ada di Recents, tanpa lampu "menunggu".
const running = (x) => !x.runWaiting && x.inbox === "0" && !x.emptySidebar && x.rows.length >= 1 && !x.rows.includes("Waiting for your answer");
// Selesai/Stop: tanpa header, badge Inbox 0, Recents terisi, tanpa lampu menulis/menunggu (titik "belum dibaca" hanya sah di chat lain: dicatat di rows).
const settled = (x) => !x.runWaiting && x.header === ":" && x.inbox === "0" && !x.emptySidebar && x.rows.length >= 1 && !x.rows.includes("Writing an answer") && !x.rows.includes("Waiting for your answer") && /^Reply to Works/.test(x.placeholder) && x.strip === "";

async function reopenLatest() {
  await waitFor(() => ev("!!document.querySelector('[data-composer-input]')"), 30_000);
  await sleep(1500);
  await click("document.querySelector('[class*=\"group/history-row\"] a, [class*=\"group/history-row\"] button')");
  await sleep(1500);
}
async function startTurn(prompt) {
  await newChat();
  await click("document.querySelector('[data-composer-input]')");
  await page.send("Input.insertText", { text: prompt });
  await key("Enter", { code: "Enter", vk: 13, text: "\r" });
  const approve = await waitFor(() => ev("!!(" + buttonByText(ALLOW) + ")"), 60_000);
  check("kartu izin run_shell tampil", !!approve);
  if (approve) await click(buttonByText(ALLOW));
  await waitFor(async () => (await liveText()).length > 0, 20_000, 250);
}
async function typeNote(text) {
  await click("document.querySelector('[data-composer-input]')");
  await page.send("Input.insertText", { text });
}

async function suite(theme, address) {
  console.log("\n== tema " + theme + " ==");
  await ev("(localStorage.setItem('works.theme', " + JSON.stringify(theme) + "), window.works.desktop.setTheme(" + JSON.stringify(theme) + "))");
  await ev("location.hash = '#/chat'");
  await page.send("Page.reload");
  await waitFor(() => ev("!!document.querySelector('[data-composer-input]')"), 30_000);
  await sleep(800);

  const only = (process.env.SCENARIOS ?? "A,C,B").split(",");
  // A) steer disisipkan setelah langkah berikutnya
  if (only.includes("A")) {
  command = "ping -n 10 " + address;
  seenSteer = false;
  await startTurn("jalankan ping sepuluh kali");
  await typeNote("Pakai tarif 2026");
  console.log("    inbox (servidor) selagi berjalan: " + JSON.stringify(await inboxItems()));
  const typing = (await waitFor(async () => { const x = await snap(); return running(x) ? x : null; }, 8000, 250)) ?? (await snap());
  const sendOk = await ev("(() => { const b = " + buttonByText(SEND_NOTE) + "; return !!b && !b.disabled && !!(" + buttonByText(STOP) + "); })()");
  check("mengetik saat berjalan: placeholder 'Add a note…', Kirim catatan aktif, Stop ada, header bukan Waiting, badge Inbox 0, Recents terisi", /^Add a note/.test(typing.placeholder) && sendOk && running(typing), JSON.stringify(typing));
  await shot(theme + "-1-mengetik");
  await click(buttonByText(SEND_NOTE));
  const waiting = await waitFor(async () => {
    const x = await snap();
    return /1 note waiting/.test(x.strip) && x.steerNotes.includes("waiting:Steer · added after the current step") && running(x) ? x : null;
  }, 8000, 200);
  check("menunggu: strip '1 note waiting' + bubble 'Steer · added after the current step'", !!waiting, JSON.stringify(waiting ?? (await snap())));
  await shot(theme + "-2-menunggu");
  const added = await waitFor(async () => {
    const x = await snap();
    return x.steerNotes.includes("added:Steer") && x.strip === "" && !x.steerNotes.some((n) => n.startsWith("waiting")) ? x : null;
  }, 40_000, 400);
  check("sudah disisipkan: bubble berlabel 'Steer' di transkrip, strip hilang", !!added, JSON.stringify(added ?? (await snap())));
  await waitFor(() => ev("/Selesai/.test(document.body.innerText)"), 40_000);
  await sleep(800);
  check("model menerima catatan (jawaban akhir 'Catatan: diterima')", await ev("/Catatan: diterima/.test(document.body.innerText)"));
  const tDone = Date.now();
  const live = (await waitFor(async () => { const x = await snap(); return settled(x) ? x : null; }, 8000, 250)) ?? (await snap());
  check("sesudah selesai (tanpa muat ulang, < 5 dtk): header, badge Inbox 0, Recents terisi, lampu chat ini padam, placeholder normal", settled(live) && Date.now() - tDone < 5000, ((Date.now() - tDone) / 1000).toFixed(1) + " dtk " + JSON.stringify(live));
  await shot(theme + "-3-disisipkan");
  console.log("    sebelum muat ulang: " + JSON.stringify(await snap()));
  await ev("location.reload()");
  await reopenLatest();
  await waitFor(() => ev("/Selesai/.test(document.body.innerText)"), 15_000);
  const after = await snap();
  check("sesudah muat ulang: tepat satu catatan 'Steer', tanpa gelembung ganda, keadaan normal", settled(after) && after.steerNotes.length === 1 && after.steerNotes[0] === "added:Steer" && after.userBubbles === 2, JSON.stringify(after));
  await shot(theme + "-4-muat-ulang");
  }

  // C) Remove menghapus catatan yang menunggu
  if (only.includes("C")) {
  command = "ping -n 10 " + address;
  seenSteer = false;
  await startTurn("jalankan ping sepuluh kali lagi");
  await typeNote("Pakai tarif 2026");
  await click(buttonByText(SEND_NOTE));
  await waitFor(async () => /1 note waiting/.test((await snap()).strip), 8000, 200);
  await click(buttonByText("/^\\s*remove\\s*$/i"));
  const removed = await waitFor(async () => {
    const x = await snap();
    return x.strip === "" && x.steerNotes.length === 0 ? x : null;
  }, 5000, 200);
  check("Remove: strip dan bubble menunggu hilang", !!removed);
  await waitFor(() => ev("/Selesai/.test(document.body.innerText)"), 40_000);
  check("catatan yang dihapus tidak sampai ke model ('Catatan: tidak')", await ev("/Catatan: tidak/.test(document.body.innerText)"));
  }

  // B) Stop membatalkan catatan yang belum disisipkan (B0 = pembanding: Stop tanpa catatan, untuk memisahkan perilaku Stop yang sudah ada)
  if (only.includes("B") || only.includes("B0")) {
  const withNote = only.includes("B");
  command = "ping -t " + address;
  await startTurn("jalankan ping tanpa akhir");
  if (withNote) {
  await typeNote("Pakai tarif 2026");
  await click(buttonByText(SEND_NOTE));
  await waitFor(async () => /1 note waiting/.test((await snap()).strip), 8000, 200);
  }
  await click(buttonByText(STOP));
  const stopped = await waitFor(async () => {
    const x = await snap();
    return (!withNote || x.steerNotes.includes("stopped:Steer · not sent, the task was stopped")) && x.strip === "" ? x : null;
  }, 10_000, 250);
  check("Stop: catatan tampil 'Steer · not sent, the task was stopped', strip hilang", !!stopped, JSON.stringify(stopped ?? (await snap())));
  const tStop = Date.now();
  const stoppedState = (await waitFor(async () => { const x = await snap(); return settled(x) ? x : null; }, 8000, 250)) ?? (await snap());
  check("sesudah Stop (tanpa muat ulang, < 5 dtk): header, badge Inbox 0, Recents terisi, lampu chat ini padam, placeholder normal", settled(stoppedState) && Date.now() - tStop < 5000, ((Date.now() - tStop) / 1000).toFixed(1) + " dtk " + JSON.stringify(stoppedState));
  await shot(theme + "-5-stop");
  console.log("    sebelum muat ulang: " + JSON.stringify(await snap()));
  await ev("location.reload()");
  await reopenLatest();
  const afterStop = await snap();
  check("sesudah muat ulang: catatan tak terkirim tidak muncul dan tidak tersimpan" + (withNote ? "" : " (pembanding tanpa catatan)"), settled(afterStop) && afterStop.steerNotes.length === 0 && afterStop.userBubbles === 1, JSON.stringify(afterStop));
  }
}

try {
  page = await waitFor(() => connectPage(port), 90_000);
  if (!page) throw new Error("halaman app://works tidak muncul dalam 90 dtk");
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev("typeof window.works === 'object' && !!window.works.apiBase"), 60_000);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  for (const theme of (process.env.THEMES ?? "dark,light").split(",")) await suite(theme, theme === "dark" ? "127.0.0.77" : "127.0.0.78");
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
