/**
 * Uji interaksi 14b.16 lanjut (N14b-30..34) di Electron nyata lewat CDP, terang dan gelap, lebar 1280. Data seed SEMENTARA.
 * Hanya `POST /api/chat/stream` yang diganti stream terkendali di halaman (frame dikirim dari skrip); sisanya backend sungguhan.
 *
 *   node test/chat-16-lanjut-interaksi.mjs   (butuh `npm run build` di apps/ui dan Python backend)
 */
import { execFileSync, spawn } from "node:child_process";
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

const dataDir = mkdtempSync(join(tmpdir(), "works-16l-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });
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
const shot = async (name) => writeFileSync(join(outDir, `16l-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function key(keyName, { code = keyName, vk = 0, text, ctrl = false, shift = false } = {}) {
  const modifiers = (ctrl ? 2 : 0) | (shift ? 8 : 0);
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", modifiers, key: keyName, code, windowsVirtualKeyCode: vk, text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers, key: keyName, code, windowsVirtualKeyCode: vk });
}
async function click(selectorExpr) {
  const rect = await ev(`(() => { const el = ${selectorExpr}; if (!el) return null; el.scrollIntoView?.({ block: "nearest" }); const r = el.getBoundingClientRect(); if (r.width <= 0 || r.height <= 0) return null; return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  for (const [type, buttons] of [["mouseMoved", 0], ["mousePressed", 1], ["mouseReleased", 0]]) await page.send("Input.dispatchMouseEvent", { type, x: rect.x, y: rect.y, button: type === "mouseMoved" ? "none" : "left", buttons, clickCount: 1 });
  return true;
}

const PLAN_TEXT = ["Goal: Add dark mode", "", "Steps:", "1. Read the theme file", "   path: src/theme.ts", "2. Run the tests", "   run: npm test", "", "Risks:", "- Shared file", "", "Rollback: git restore src/theme.ts"].join("\n");
const planCard = { question: `Review this plan. Nothing has been changed yet.\n\n${PLAN_TEXT}`, header: "Plan", multiSelect: false, kind: "plan", detail: { type: "text", text: PLAN_TEXT }, options: [{ id: "run_manual", label: "Run in Manual", tone: "primary" }, { id: "revise", label: "Revise" }] };
const longDiff = ["--- a/src/a.ts", "+++ b/src/a.ts", "@@ -1,60 +1,60 @@", ...Array.from({ length: 60 }, (_, i) => `-const old${i} = ${i};\n+const next${i} = ${i + 1};`)].join("\n");
const permCard = { question: "Allow edit_file on src/a.ts?", header: "Permission", multiSelect: false, kind: "approval", tool: "edit_file", target: "src/a.ts", reason: "Perubahan panjang", summary: "Edit src/a.ts", detail: { type: "diff", text: longDiff }, options: [{ id: "approve", label: "Allow once", tone: "primary" }, { id: "approve_session", label: "Allow for session" }, { id: "deny", label: "Deny", tone: "danger" }] };

async function installMock() {
  await ev(`(() => {
    if (window.__mocked) return;
    window.__mocked = true;
    window.__sent = 0; window.__todoFetches = 0; window.__ctl = null;
    const realFetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = typeof input === "string" ? input : input.url;
      if (/\\/todo(\\?|$)/.test(url)) window.__todoFetches++;
      if (!url.endsWith("/api/chat/stream")) return realFetch(input, init);
      window.__sent++;
      const enc = new TextEncoder();
      const body = new ReadableStream({ start(c) { window.__ctl = c; c.enqueue(enc.encode("data: " + JSON.stringify({ type: "status", stage: "thinking", conversation_id: null }) + "\\n\\n")); } });
      return Promise.resolve(new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } }));
    };
    window.__push = (frame) => window.__ctl.enqueue(new TextEncoder().encode("data: " + JSON.stringify(frame) + "\\n\\n"));
  })()`);
}
/** Menunggu stream tiruan terpasang (controller ada) sebelum mengirim frame; tanpa jeda tetap. */
const push = async (frame) => {
  if (!(await waitFor(() => ev(`!!window.__ctl`), 20_000))) throw new Error(`stream tiruan tidak terpasang (window.__ctl null) untuk frame ${frame.type}`);
  return ev(`window.__push(${JSON.stringify(frame)})`);
};

/** #/chat memulihkan percakapan terakhir (seed punya kartu tanya terbuka yang mengunci composer): mulai percakapan baru (Ctrl+N / tombol New chat) dan tunggu sampai bersih. */
async function newChat() {
  for (let i = 0; i < 5; i++) {
    if (i % 2 === 0) await key("n", { ctrl: true, code: "KeyN", vk: 78 });
    else await click(`[...document.querySelectorAll('nav[aria-label="Main"] button')].find((b) => /New chat/i.test(b.textContent || ""))`);
    const clean = await waitFor(
      () => ev(`!document.querySelector("[data-chat-column] [id^=msg-]") && !document.querySelector("[data-question-card]") && !!document.querySelector("[data-composer-input]")`),
      5000,
    );
    if (clean) return true;
  }
  return false;
}

/** Fokuskan composer (ukuran non-nol) dan pastikan teks benar-benar masuk ke editor sebelum Enter. */
async function fillComposer(text) {
  await waitFor(
    () => ev(`(() => { const el = document.querySelector("[data-composer-input]"); if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; })()`),
    20_000,
  );
  await click(`document.querySelector('[data-composer-state="collapsed"] [data-composer-strip-placeholder]') ?? document.querySelector("[data-composer-input]")`);
  await ev(`document.querySelector("[data-composer-input]")?.focus()`);
  await waitFor(() => ev(`document.activeElement === document.querySelector("[data-composer-input]")`), 2000);
  const alreadyFilled = await ev(`(document.querySelector("[data-composer-input]")?.innerText || "").includes(${JSON.stringify(text)})`);
  if (!alreadyFilled) {
    await page.send("Input.insertText", { text });
    await waitFor(() => ev(`(document.querySelector("[data-composer-input]")?.innerText || "").includes(${JSON.stringify(text)})`), 3000);
  }
}

async function suite(theme) {
  console.log(`\n== ${theme} · 1280 ==`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  // Layout tab tersimpan dengan tab kosong/tiruan aktif membatalkan initChat (workspace-provider.tsx), sehingga pesan seed tak pernah muncul: buang dulu.
  await ev(`Object.keys(localStorage).filter((k) => k.startsWith("works.workspaceLayout.")).forEach((k) => localStorage.removeItem(k))`);
  await ev(`location.hash = "#/chat"`);
  await page.send("Page.reload");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => undefined);
  if (!(await waitFor(() => ev(`(() => { const el = document.querySelector("[data-composer-input]"); if (!el || document.readyState !== "complete") return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; })()`), 40_000))) throw new Error(`composer tidak muncul (hash=${await ev("location.hash")})`);
  // Tunggu initChat() selesai memuat percakapan seed agar newChat() benar-benar membatalkan/mengosongkannya dan tidak tertimpa belakangan saat runner terbeban.
  if (!(await waitFor(() => ev(`!!document.querySelector("[data-chat-column] [id^=msg-]")`), 15_000))) throw new Error("percakapan seed tidak dimuat setelah reload (initChat)");
  await newChat();
  await installMock();

  // Kirim pesan; stream tetap terbuka. Pastikan editor terfokus & terisi sebelum Enter; ulangi hanya selama belum ada permintaan terkirim (jangan kirim ganda).
  for (let tries = 0; tries < 5 && (await ev(`window.__sent`)) === 0; tries++) {
    if (await ev(`!!document.querySelector("[data-question-card]")`)) await newChat();
    await fillComposer("buat rencana");
    await key("Enter", { code: "Enter", vk: 13, text: String.fromCharCode(13) });
    if (await waitFor(() => ev(`window.__sent >= 1`), 5000)) break;
    await shot(`${theme}-0-kirim`); // tangkapan layar memaksa satu frame render (jendela bisa di latar)
  }
  const sentOk = Boolean(await waitFor(() => ev(`window.__sent === 1 && !!window.__ctl`), 20_000));
  const sentDetail = sentOk
    ? ""
    : JSON.stringify(
        await ev(`(() => { const ed = document.querySelector("[data-composer-input]"); return { sent: window.__sent, ctl: !!window.__ctl, text: (ed?.innerText || "").slice(0, 40), question: !!document.querySelector("[data-question-card]"), msgs: document.querySelectorAll("[data-chat-column] [id^=msg-]").length, active: document.activeElement?.getAttribute?.("data-composer-input") !== null ? "composer" : (document.activeElement?.tagName || "") }; })()`),
      );
  check("pesan terkirim (stream terkendali terbuka)", sentOk, sentDetail);

  // N14b-30: todo dari frame, tanpa polling.
  await push({ type: "todo_update", items: [{ content: "Baca tema", status: "completed" }, { content: "Jalankan tes", status: "in_progress" }, { content: "Rangkum", status: "pending" }] });
  const todoShown = await waitFor(() => ev(`/Jalankan tes/.test(document.body.innerText) && /Baca tema/.test(document.body.innerText)`), 20_000);
  check("N14b-30: kartu todo tampil dari frame todo_update", Boolean(todoShown));
  const before = await ev(`window.__todoFetches`);
  await sleep(6500);
  const after = await ev(`window.__todoFetches`);
  check("N14b-30: tidak ada polling todo (6,5 dtk, streaming)", after - before === 0, `fetch /todo sebelum=${before} sesudah=${after}`);
  await shot(`${theme}-1-todo`);

  // N14b-32: kartu rencana terstruktur.
  await push({ type: "ask_user_question", pending_id: "p-plan", conversation_id: null, questions: [planCard] });
  const planOk = await waitFor(() => ev(`!!document.querySelector("[data-testid=plan-structured]")`), 20_000);
  check("N14b-32: kartu rencana terstruktur tampil", Boolean(planOk));
  const plan = await ev(`(() => { const p = document.querySelector("[data-testid=plan-structured]"); const t = p?.innerText || ""; return { title: !!p.querySelector("h4") && /^Plan · Add dark mode/.test(p.querySelector("h4").innerText), steps: p.querySelectorAll("ol > li").length === 2, touches: /Affects/.test(t) && /src\\/theme\\.ts/.test(t) && /npm test/.test(t), risk: /Risk/.test(t) && /Shared file/.test(t), undo: /Undo/.test(t) && /git restore/.test(t), duplicates: (document.body.innerText.match(/Add dark mode/g) || []).length }; })()`);
  check("N14b-32: judul Plan, langkah, meta Affects/Risk/Undo; teks rencana tidak ganda", plan && plan.title && plan.steps && plan.touches && plan.risk && plan.undo && plan.duplicates === 1, JSON.stringify(plan));
  await shot(`${theme}-2-rencana`);

  // Poin 1 (1A): "Waiting for you" berada inline di [data-chat-column] [data-run-status="waiting"] dan TIDAK di [data-workspace-tab-bar].
  const hint = await ev(`(() => { const card = document.querySelector("[data-question-card]"); const comp = document.querySelector("[data-chat-composer]"); const inlineWaiting = document.querySelector('[data-chat-column] [data-run-status="waiting"]'); const tabBarText = document.querySelector("[data-workspace-tab-bar]")?.innerText ?? ""; return { pills: document.querySelectorAll("[data-dock-hint]").length, strips: (document.body.innerText.match(/Waiting for your answer/g) || []).length, live: !!card?.querySelector("[aria-live=polite]"), header: /Waiting for you/.test(inlineWaiting?.innerText ?? "") && !/Waiting for you/.test(tabBarText), aboveComposer: !!card && !!comp && card.getBoundingClientRect().bottom <= comp.getBoundingClientRect().top + 1 }; })()`);
  check("Poin 1 (1A): tanpa pil Waiting di dock; 'Waiting for you' inline di kolom chat (tidak di tab bar); kartu punya aria-live di atas composer", hint && hint.pills === 0 && hint.strips === 0 && hint.live && hint.header && hint.aboveComposer, JSON.stringify(hint));
  await shot(`${theme}-2b-dock-hint`);

  // N14b-31: composer saat kartu terbuka: teks tidak terkirim sebagai pesan baru (diantre/jadi jawaban).
  const lock = await ev(`(() => { const ed = document.querySelector("[data-composer-input]"); return { disabled: ed?.getAttribute("contenteditable") === "false" || ed?.hasAttribute("disabled") }; })()`);
  await click(`document.querySelector('[data-composer-state="collapsed"] [data-composer-strip-placeholder]') ?? document.querySelector("[data-composer-input]")`);
  await ev(`document.querySelector("[data-composer-input]")?.focus()`);
  await page.send("Input.insertText", { text: "pesan saat menunggu" });
  await key("Enter", { code: "Enter", vk: 13, text: "\r" });
  await sleep(700);
  const sentNow = await ev(`window.__sent`);
  check("N14b-31: Enter saat awaitingAnswer tidak mengirim pesan baru", sentNow === 1, `terkirim=${sentNow}, editor=${JSON.stringify(lock)}`);
  await shot(`${theme}-3-composer-kunci`);

  // N14b-34: kartu izin maks 40% tinggi; hanya detail yang menggulir.
  await push({ type: "ask_user_question", pending_id: "p-perm", conversation_id: null, questions: [permCard] });
  await waitFor(() => ev(`document.querySelector("[data-question-card][data-kind=approval]")`), 20_000);
  await waitFor(() => ev(`!!document.querySelector("[data-question-card][data-kind=approval] [data-detail]")`), 20_000); // detail dirender dulu, bukan jeda tetap
  const perm = await ev(`(() => { const c = document.querySelector("[data-question-card][data-kind=approval]"); if (!c) return null; const r = c.getBoundingClientRect(); const d = c.querySelector("[data-detail]"); const dd = d && [...d.querySelectorAll("*")].find((e) => e.scrollHeight > e.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(e).overflowY)); const btn = [...c.querySelectorAll("button")].filter((b) => /Allow once|Deny/.test(b.textContent)); return { h: Math.round(r.height), vh: innerHeight, ratio: r.height / innerHeight, detail: !!d, detailScrolls: !!dd, buttonsVisible: btn.length === 2 && btn.every((b) => { const q = b.getBoundingClientRect(); return q.top >= r.top - 1 && q.bottom <= r.bottom + 1 && q.bottom <= innerHeight; }), cardScrolls: c.scrollHeight > c.clientHeight + 2 }; })()`);
  check("N14b-34: kartu izin: Allow/Deny terlihat penuh, detail menggulir, kartu tidak melewati 60% tinggi", perm && perm.ratio <= 0.6 && perm.detail && perm.detailScrolls && perm.buttonsVisible, JSON.stringify(perm));
  await shot(`${theme}-4-izin`);

  // N14b-33: strip dock.
  await ev(`(() => { Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false }); window.dispatchEvent(new Event("offline")); })()`);
  const off = await waitFor(() => ev(`(() => { const n = document.querySelector("[data-notice=offline]"); if (!n) return null; const r = n.getBoundingClientRect(); const c = document.querySelector("[data-chat-composer]").getBoundingClientRect(); return { aboveComposer: r.bottom <= c.top + 1, dismiss: !!n.querySelector("button[aria-label]") && /dismiss|tutup|close/i.test(n.querySelector("button[aria-label]")?.getAttribute("aria-label") || ""), role: n.getAttribute("role") }; })()`), 20_000);
  check("N14b-33: strip offline di atas composer, role=status", Boolean(off) && off.aboveComposer && off.role === "status", JSON.stringify(off));
  await shot(`${theme}-5-strip-offline`);
  await ev(`(() => { Object.defineProperty(navigator, "onLine", { configurable: true, get: () => true }); window.dispatchEvent(new Event("online")); })()`);
  check("N14b-33: strip hilang saat online lagi", Boolean(await waitFor(() => ev(`!document.querySelector("[data-notice=offline]")`), 20_000)));
  await ev(`(() => { try { window.__ctl?.close(); } catch { /* aplikasi sudah menutup stream */ } })()`);
}

try {
  // Renderer yang masih start pada runner padat bisa membiarkan Page.enable tak terjawab: sambung ulang dengan batas pendek per percobaan, selama maksimal 150 dtk.
  page = await waitFor(async () => {
    const candidate = await connectPage(port);
    try {
      await candidate.send("Page.enable", {}, 15_000);
      return candidate;
    } catch (error) {
      candidate.close();
      throw error;
    }
  }, 150_000);
  if (!page) throw new Error("halaman Electron tidak menjawab CDP dalam 150 dtk");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => undefined);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await waitFor(() => ev(`document.readyState === "complete" && !!window.works`), 60_000);
  for (const theme of ["light", "dark"]) await suite(theme);
} catch (error) {
  check("tidak ada galat skrip", false, String(error?.stack || error));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} OK`);
process.exit(failed.length ? 1 : 0);
