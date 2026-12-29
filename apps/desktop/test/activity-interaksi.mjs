/**
 * Uji interaksi aktivitas stream (14b.9) di Electron nyata lewat CDP, terang dan gelap. Memakai data seed SEMENTARA (bukan DB nyata).
 * Backend tanpa penyedia AI tidak bisa menjawab, jadi hanya `POST /api/chat/stream` yang diganti stream terkendali di halaman;
 * simpan/muat tab (`/side-chats`) tetap lewat backend sungguhan.
 *
 *   npm run test:activity-interaksi   (butuh `npm run build` di apps/ui dan Python backend)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-activity-"));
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
const shot = async (name) => writeFileSync(join(outDir, `activity-${process.env.ACTIVITY_WIDTH ?? 1280}-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

/** Tombol sungguhan lewat Input (melewati menu aplikasi Electron seperti pengguna). */
async function key(keyName, { ctrl = false, shift = false, code = keyName, vk = 0, text } = {}) {
  const modifiers = (ctrl ? 2 : 0) | (shift ? 8 : 0);
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", modifiers, key: keyName, code, windowsVirtualKeyCode: vk, text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers, key: keyName, code, windowsVirtualKeyCode: vk });
}
const ctrlSemicolon = () => key(";", { ctrl: true, code: "Semicolon", vk: 186 });
const ctrlW = () => key("w", { ctrl: true, code: "KeyW", vk: 87 });
const enter = () => key("Enter", { code: "Enter", vk: 13, text: "\r" });

async function mouse(type, x, y, buttons = 1) {
  await page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: 1 });
}
async function click(selectorExpr) {
  const rect = await ev(`(() => { const el = ${selectorExpr}; if (!el) return null; el.scrollIntoView?.({ block: "nearest" }); const r = el.getBoundingClientRect(); if (r.width <= 0 || r.height <= 0) return null; return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  await mouse("mouseMoved", rect.x, rect.y, 0);
  await mouse("mousePressed", rect.x, rect.y);
  await mouse("mouseReleased", rect.x, rect.y, 0);
  return true;
}
async function drag(selectorExpr, dx, dy) {
  const rect = await ev(`(() => { const el = ${selectorExpr}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  await mouse("mouseMoved", rect.x, rect.y, 0);
  await mouse("mousePressed", rect.x, rect.y);
  for (let i = 1; i <= 8; i++) await mouse("mouseMoved", rect.x + (dx * i) / 8, rect.y + (dy * i) / 8);
  await mouse("mouseReleased", rect.x + dx, rect.y + dy, 0);
  return true;
}


const editorBox = `document.querySelector("[data-composer-input]")`;
async function type(text) {
  await page.send("Input.insertText", { text });
}
async function installFetchMock() {
  await ev(`(() => {
    if (window.__mocked) return;
    window.__mocked = true;
    window.__sent = [];
    const realFetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = typeof input === "string" ? input : input.url;
      if (!url.endsWith("/api/chat/stream") || window.__realStream) return realFetch(input, init);
      window.__sent.push([...init.body.entries()].filter(([, v]) => typeof v === "string"));
      const enc = new TextEncoder();
      const body = new ReadableStream({ start(c) { c.enqueue(enc.encode("data: " + JSON.stringify({ type: "done", message: "ok" }) + String.fromCharCode(10, 10))); c.close(); } });
      return Promise.resolve(new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } }));
    };
  })()`);
}
const NL = String.fromCharCode(10);

/** Stream terkendali: frame dikirim bertahap dari halaman (window.__push), sehingga status berjalan -> selesai bisa diamati. */
async function installActivityStream() {
  await ev(`(() => {
    window.__sent = [];
    window.__push = null;
    window.__close = null;
    const realFetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = typeof input === "string" ? input : input.url;
      if (url.includes("/active-path")) return Promise.resolve(new Response(JSON.stringify({ active_leaf_id: "m-uji", messages: [{ id: "m-uji", role: "assistant", learned: [{ proposal_id: 1, kind: "memory", summary: "Suka kopi", status: "approved", memory_id: "mem-uji" }] }], chapters: [] }), { status: 200, headers: { "Content-Type": "application/json" } }));
      if (url.includes("/api/checkpoints?")) return Promise.resolve(new Response(JSON.stringify({ turns: [{ id: "t-uji", created_at: new Date(Date.now() + 1000).toISOString(), tools: ["edit"], files: [{ id: 1, path: "d:/kerja/a.txt", existed: true, tool: "edit", size: 4, status: "changed" }, { id: 2, path: "d:/kerja/b.txt", existed: false, tool: "write_file", size: 4, status: "changed" }] }] }), { status: 200, headers: { "Content-Type": "application/json" } }));
      if (!url.endsWith("/api/chat/stream")) return realFetch(input, init);
      window.__sent.push(1);
      const enc = new TextEncoder();
      let controller;
      const body = new ReadableStream({ start(c) { controller = c; } });
      init?.signal?.addEventListener("abort", () => { try { controller.error(new DOMException("Aborted", "AbortError")); } catch {} });
      window.__push = (frame) => controller.enqueue(enc.encode("data: " + JSON.stringify(frame) + String.fromCharCode(10, 10)));
      window.__close = () => controller.close();
      return Promise.resolve(new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream", "X-Task-Id": "t-act" } }));
    };
  })()`);
}
/** Stream yang putus tanpa frame penutup; `/api/tasks/t-rc/events` ditahan sampai tes menekan __push2 (menguji strip "Reconnecting…"). */
async function installReconnectStream() {
  await ev(`(() => {
    window.__sent = [];
    window.__eventsUrls = [];
    const realFetch = window.fetch.bind(window);
    const enc = new TextEncoder();
    const sse = (id, frame) => "id: " + id + String.fromCharCode(10) + "data: " + JSON.stringify(frame) + String.fromCharCode(10, 10);
    window.fetch = (input, init) => {
      const url = typeof input === "string" ? input : input.url;
      if (url.endsWith("/api/chat/stream")) {
        window.__sent.push(1);
        const body = new ReadableStream({ start(c) { c.enqueue(enc.encode(sse(1, { type: "status", stage: "generating" }))); c.close(); } });
        return Promise.resolve(new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream", "X-Task-Id": "t-rc" } }));
      }
      if (url.includes("/api/tasks/t-rc/events")) {
        window.__eventsUrls.push(url);
        let controller;
        const body = new ReadableStream({ start(c) { controller = c; } });
        window.__push2 = (id, frame) => controller.enqueue(enc.encode(sse(id, frame)));
        window.__close2 = () => { try { controller.close(); } catch {} };
        return Promise.resolve(new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream", "X-Task-Id": "t-rc" } }));
      }
      return realFetch(input, init);
    };
  })()`);
}
/** Menunggu stream tiruan benar-benar terpasang (fungsi __push ada) sebelum mengirim frame; tanpa jeda tetap. */
const push = async (frame) => {
  const ready = await waitFor(() => ev(`typeof window.__push === "function"`), 20_000);
  if (!ready) throw new Error(`stream tiruan tidak terpasang (window.__push tidak ada) untuk frame ${frame.type}; answered=${await ev(`window.__answered`).catch(() => "?")}`);
  return ev(`window.__push(${JSON.stringify(frame)})`);
};

/** G4c: stream terkendali + riwayat palsu (`window.__history`) supaya jawaban izin diuji di stream, sesudah muat ulang, dan di giliran lain. */
const APPROVAL_STREAM = `(() => {
    window.__sent = [];
    window.__answered = 0;
    window.__push = null;
    window.__close = null;
    const realFetch = window.fetch.bind(window);
    const enc = new TextEncoder();
    const json = (data) => Promise.resolve(new Response(JSON.stringify(data), { status: 200, headers: { "Content-Type": "application/json" } }));
    const makeStream = (init) => {
      let controller;
      const body = new ReadableStream({ start(c) { controller = c; } });
      init?.signal?.addEventListener("abort", () => { try { controller.error(new DOMException("Aborted", "AbortError")); } catch {} });
      window.__push = (frame) => controller.enqueue(enc.encode("data: " + JSON.stringify(frame) + String.fromCharCode(10, 10)));
      window.__close = () => { try { controller.close(); } catch {} };
      return Promise.resolve(new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream", "X-Task-Id": "t-izin" } }));
    };
    window.fetch = (input, init) => {
      const url = typeof input === "string" ? input : input.url;
      const history = JSON.parse(localStorage.getItem("g4c.history") || "null");
      if (history && url.endsWith("/api/conversations/conv-izin")) return json({ conversation: { id: "conv-izin", title: "push cabang", created_at: history[0].created_at, updated_at: history[0].created_at, archived: false } });
      if (history && url.includes("/api/conversations/conv-izin/active-path")) return json({ active_leaf_id: history.at(-1).id, messages: history.map((m) => ({ id: m.id })), chapters: [] });
      if (history && url.includes("/api/conversations/conv-izin/messages")) return json({ messages: history });
      if (url.includes("/api/chat/ask-user-response")) { window.__answered = (window.__answered || 0) + 1; return makeStream(init); }
      if (url.endsWith("/api/chat/stream")) { window.__sent.push(1); return makeStream(init); }
      return realFetch(input, init);
    };
  })()`;
const installApprovalStream = () => ev(APPROVAL_STREAM);
const APPROVAL_CARD = {
  question: "Allow run_shell?", header: "Permission", multiSelect: false, kind: "approval", tool: "run_shell", target: "git push origin fix", summary: "Run git push",
  detail: { type: "command", text: "git push origin fix" },
  options: [{ id: "approve", label: "Allow once", tone: "primary" }, { id: "approve_session", label: "Allow for this chat" }, { id: "deny", label: "Deny", tone: "danger" }],
};
const approvalRows = () => ev(`[...document.querySelectorAll("[data-approval-row]")].map((r) => r.innerText.replace(/\\s+/g, " ").trim())`);
const groupState = () => ev(`document.querySelector("[data-activity-group]")?.getAttribute("data-activity-group") ?? null`);
const headerText = () => ev(`document.querySelector("[data-activity-group] > button")?.innerText ?? null`);
const rows = () => ev(`[...document.querySelectorAll("[data-activity-row]")].map((r) => r.getAttribute("data-activity-row") + ":" + r.getAttribute("data-status"))`);
const expanded = () => ev(`document.querySelector("[data-activity-group] > button")?.getAttribute("aria-expanded")`);

/** Fokuskan composer (ukuran non-nol) dan pastikan teks benar-benar masuk ke editor sebelum Enter. */
async function fillComposer(text) {
  await waitFor(
    () => ev(`(() => { const el = ${editorBox}; if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; })()`),
    20_000,
  );
  await click(`document.querySelector('[data-composer-state="collapsed"] [data-composer-strip-placeholder]') ?? ${editorBox}`);
  await ev(`${editorBox}?.focus()`);
  await waitFor(() => ev(`document.activeElement === ${editorBox}`), 2000);
  const alreadyFilled = await ev(`(${editorBox}?.innerText || "").includes(${JSON.stringify(text)})`);
  if (!alreadyFilled) {
    await page.send("Input.insertText", { text });
    await waitFor(() => ev(`(${editorBox}?.innerText || "").includes(${JSON.stringify(text)})`), 3000);
  }
}

/** Kirim pesan dan tunggu stream tiruan terpasang. Fokus/isi diverifikasi dan kartu tanya dibersihkan bila initChat() menimpa belakangan; ulangi hanya selama belum ada permintaan terkirim. */
async function sendMessage(text, { waitPush = true } = {}) {
  for (let attempt = 0; attempt < 5 && !(await ev(`window.__sent.length >= 1`)); attempt++) {
    if (await ev(`!!document.querySelector("[data-question-card]")`)) await newChat();
    await fillComposer(text);
    await key("Enter", { code: "Enter", vk: 13, text: String.fromCharCode(13) });
    if (await waitFor(() => ev(`window.__sent.length >= 1`), 4000)) break;
  }
  const sentOk = Boolean(await ev(`window.__sent.length >= 1`));
  const pushOk = !waitPush || Boolean(await waitFor(() => ev(`typeof window.__push === "function"`), 20_000));
  if (!sentOk || !pushOk) {
    const diag = await ev(`(() => { const ed = ${editorBox}; return JSON.stringify({ sent: window.__sent?.length ?? 0, hasPush: typeof window.__push === "function", text: (ed?.innerText || "").slice(0, 40), question: !!document.querySelector("[data-question-card]"), msgs: document.querySelectorAll("[data-chat-column] [id^=msg-]").length, active: document.activeElement?.getAttribute?.("data-composer-input") !== null ? "composer" : (document.activeElement?.tagName || ""), hash: location.hash }); })()`).catch(() => "?");
    throw new Error(`pesan "${text}" tidak membuka stream tiruan: ${diag}`);
  }
}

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

/** Muat ulang ke #/chat, tunggu initChat() selesai memuat percakapan seed (menggantikan jeda tetap sleep(800)), lalu mulai percakapan baru yang bersih. */
async function resetToNewChat() {
  // Layout tab tersimpan dengan tab kosong/tiruan aktif membatalkan initChat (workspace-provider.tsx), sehingga pesan seed tak pernah muncul: buang dulu.
  await ev(`Object.keys(localStorage).filter((k) => k.startsWith("works.workspaceLayout.")).forEach((k) => localStorage.removeItem(k))`);
  await ev(`location.hash = "#/chat"`);
  await page.send("Page.reload");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  const ready = await waitFor(
    () => ev(`(() => { const el = document.querySelector("[data-composer-input]"); if (!el || document.readyState !== "complete") return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; })()`),
    30_000,
  );
  if (!ready) throw new Error(`composer tidak muncul setelah reload (hash=${await ev("location.hash").catch(() => "?")})`);
  if (!(await waitFor(() => ev(`!!document.querySelector("[data-chat-column] [id^=msg-]")`), 15_000))) throw new Error("percakapan seed tidak dimuat setelah reload (initChat)");
  await newChat();
}

async function suite(theme) {
  console.log(`\n== tema ${theme} ==`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  await resetToNewChat();
  await installActivityStream();
  await sendMessage("uji aktivitas");

  await push({ type: "status", stage: "generating" });
  await sleep(500);
  check("sebelum ada aktivitas: \"Thinking…\" tampil (R4c), status Working… inline di kolom chat (bukan di WorkspaceTabBar), tanpa kartu lama dan tombol Cancel", await ev(`(() => { const h = document.querySelector("[data-thinking]"); return !!h && /Thinking…/.test(h.innerText) && !document.querySelector("[data-workspace-tab-bar] [data-activity-header]") && /Working…/.test(document.querySelector("[data-chat-column] [data-activity-header]")?.innerText ?? "") && !document.body.innerText.includes("Composing answer") && ![...document.querySelectorAll("button")].some((b) => /^cancel$/i.test(b.textContent.trim())); })()`));
  await push({ type: "tool_activity", id: "c1", name: "run_shell", kind: "shell", summary: "Run command ls", target: "ls -la", status: "running" });
  await sleep(500);
  check("saat grup tampil, header Working… tetap satu dan inline di kolom chat (tidak di tab bar)", await ev(`document.querySelectorAll("[data-activity-header]").length === 1 && !!document.querySelector("[data-chat-column] [data-activity-header]") && !document.querySelector("[data-workspace-tab-bar] [data-activity-header]")`));
  // Keputusan pemilik 2026-11-13 (11.1h, CS1): selama giliran berjalan activity = baris ringkas tanpa grup/kartu; grup + kartu 7.1 muncul sesudah selesai.
  check("saat berjalan: baris ringkas 'Running a command…' tanpa grup dan kartu", await ev(`!!document.querySelector('[data-activity-compact] [data-compact-row="shell"]') && /Running a command/.test(document.querySelector("[data-activity-compact]").innerText) && !document.querySelector("[data-activity-group]") && !document.querySelector("[data-activity-card]")`));
  await shot(`${theme}-1-berjalan`);

  const out = Array.from({ length: 20 }, (_, i) => `file-${i + 1}.txt`).join(NL);
  await push({ type: "tool_activity", id: "c1", name: "run_shell", kind: "shell", summary: "Run command ls", target: "ls -la", status: "ok", duration_ms: 1800, exit_code: 0, result_preview: out });
  await push({ type: "tool_activity", id: "c2", name: "read_file", kind: "read", summary: "Read a.txt", target: "a.txt", status: "ok", duration_ms: 20 });
  await push({ type: "tool_activity", id: "c3", name: "edit", kind: "edit", summary: "Edit b.txt", target: "b.txt", status: "error", error_code: "E_LOCKED", result_preview: ["--- a/b.txt", "+++ b/b.txt", "@@ -1 +1 @@", "-a", "+b"].join(NL), duration_ms: 40 });
  await sleep(800);
  check("saat berjalan: tiga baris ringkas, baris galat terbuka dengan kode galat, tanpa kartu", await ev(`document.querySelectorAll("[data-compact-row]").length === 3 && /E_LOCKED/.test(document.querySelector('[data-compact-row="edit"]').innerText) && !document.querySelector("[data-activity-card]")`));
  await shot(`${theme}-1b-berjalan-ringkas`);
  await push({ type: "token", text: "Selesai." });
  await push({ type: "done", conversation_id: "conv-uji", message_id: null, model: null, route: null, sources: null, web_sources: null, images: null, message: "Selesai.", duration_ms: 4300, input_tokens: 10900, output_tokens: 1500 });
  await ev(`window.__close()`);
  await sleep(2500);
  check("selesai: label kalimat lampau dengan '1 failed'", /Ran 1 command.*Read 1 file.*Edited 1 file.*1 failed/.test(String(await headerText())), String(await headerText()));
  check("grup tetap terbuka karena ada galat", (await expanded()) === "true");
  const state = await rows();
  check("baris ok menutup, baris galat tetap terbuka", await ev(`(() => { const open = [...document.querySelectorAll("[data-activity-card]")].filter((c) => c.querySelector("[id]")).map((c) => c.getAttribute("data-activity-card")); return open.length === 1 && open[0] === "edit"; })()`), JSON.stringify(state));
  check("kartu galat bertepi merah dan memuat kode", await ev(`(() => { const card = document.querySelector('[data-activity-card="edit"]'); return !!card && parseFloat(getComputedStyle(card).borderLeftWidth) >= 2 && /E_LOCKED/.test(card.innerText); })()`), String(await ev(`(() => { const c = document.querySelector('[data-activity-card="edit"]'); return c ? getComputedStyle(c).borderLeftWidth + "|" + getComputedStyle(c).borderLeftStyle : "none"; })()`)));
  await shot(`${theme}-2-selesai-galat`);

  // buka baris shell dan tampilkan seluruh output
  await click(`[...document.querySelectorAll("[data-activity-row=shell] button")][0]`);
  await sleep(300);
  check("kartu shell memotong 12 baris dan menawarkan Show all", await ev(`(() => { const card = document.querySelector('[data-activity-card="shell"]'); return !!card && /Show all 20 lines/.test(card.innerText) && card.querySelector("pre").innerText.split(String.fromCharCode(10)).length <= 12; })()`));
  await shot(`${theme}-3-shell`);

  check("setelah giliran selesai grup tetap ada dengan durasi tersimpan", Boolean(await groupState()) && /1\.8s|1\.9s|\d+s/.test(String(await headerText())), String(await headerText()));
  check("ringkasan giliran hanya 'Worked for 4.3s' dari duration_ms backend (R4d, L5.1)", await ev(`/^Worked for 4\.3s$/.test(document.querySelector("[data-turn-summary]")?.innerText ?? "")`), String(await ev(`document.querySelector("[data-turn-summary]")?.innerText ?? null`)));
  check("footer 'Changed 2 files · View changes · Roll back' tampil di jawaban terakhir", await ev(`/Changed 2 files/.test(document.querySelector("[data-turn-changes]")?.innerText ?? "") && /View changes/.test(document.querySelector("[data-turn-changes]")?.innerText ?? "") && /Roll back/.test(document.querySelector("[data-turn-changes]")?.innerText ?? "")`), String(await ev(`document.querySelector("[data-turn-changes]")?.innerText ?? null`)));
  await ev(`document.querySelector("[data-turn-changes]")?.scrollIntoView({ block: "center" })`);
  await sleep(400);
  await shot(`${theme}-3b-ringkasan`);
  // L5.1: token dan biaya ada di tooltip .usage action row (jawaban terakhir selalu menampilkan aksi).
  check("action row memuat .usage '12.4k tokens · $0' (biaya NULL)", await ev(`/12.4k tokens · [$]0/.test(document.querySelector("[data-usage]")?.innerText ?? "")`), String(await ev(`document.querySelector("[data-usage]")?.innerText ?? null`)));
  const usageBox = await ev(`(() => { const r = document.querySelector("[data-usage]")?.getBoundingClientRect(); return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; })()`);
  if (usageBox) await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: usageBox.x, y: usageBox.y });
  await sleep(300);
  check("hover .usage membuka tooltip dengan Input, Output, dan 'Price not set for this model'", await ev(`(() => { const t = document.querySelector("[data-usage-tip]"); return !!t && getComputedStyle(t).display !== "none" && /Input 10.9k/.test(t.innerText) && /Output 1.5k/.test(t.innerText) && /Price not set for this model/.test(t.innerText); })()`));
  if (usageBox) await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: usageBox.x + 1, y: usageBox.y });
  await sleep(600);
  await shot(`${theme}-3c-usage-tooltip`);

  // Stop: kartu berjalan menjadi cancelled
  await resetToNewChat();
  await installActivityStream();
  await sendMessage("uji stop");
  await push({ type: "tool_activity", id: "s1", name: "run_shell", kind: "shell", summary: "Run command sleep", target: "sleep 99", status: "running" });
  await sleep(400);
  await click(`document.querySelector('[aria-label="Stop answer"]')`);
  await sleep(1200);
  check("Stop mengubah kartu yang berjalan menjadi cancelled", await ev(`!!document.querySelector('[data-activity-row="shell"][data-status="cancelled"]')`), String(await rows()));
  await shot(`${theme}-4-stop`);

  // Delegasi dan tugas latar (9c)
  await resetToNewChat();
  await installActivityStream();
  await sendMessage("uji delegasi");
  await push({ type: "subagent_activity", run_id: "r1", profile: "researcher", status: "completed", tokens: 1200 });
  await push({ type: "subagent_activity", run_id: "r2", profile: "coder", status: "running", tokens: null });
  await push({ type: "background_update", id: "bg-uji", title: "2 subagent task(s)", status: "running" });
  await sleep(600);
  check("delegasi: 'Started 2 subagents' terbuka dengan 2 anak baris", await ev(`(() => { const s = document.querySelector("[data-activity-subagents]"); return !!s && /Started 2 subagents/.test(s.innerText) && s.querySelectorAll("[data-subagent-row]").length === 2; })()`));
  check("tugas latar: 'Running in background' tampil", await ev(`/Running in background/.test(document.querySelector("[data-activity-background]")?.innerText ?? "")`));
  await shot(`${theme}-4b-delegasi`);
  await ev(`window.__close()`);

  // Baris khas Works (9f)
  await resetToNewChat();
  await installActivityStream();
  await sendMessage("uji baris khas");
  await push({ type: "goal_update", phase: "continue", step: 3, max_steps: 30, reason: "tes belum lulus" });
  await push({ type: "tool_activity", id: "m1", name: "memory_search", kind: "search", summary: "Search memories", status: "ok", auto: true, duration_ms: 30, result_preview: JSON.stringify({ memories: [{ content: "a" }, { content: "b" }] }) });
  await push({ type: "preference_saved", key: "language", label: "Language", value: "Indonesian", previous_value: "English", version: 2 });
  await push({ type: "token", text: "Baik." });
  await push({ type: "done", conversation_id: "conv-uji", message_id: "m-uji", model: null, route: null, sources: null, web_sources: null, images: null, message: "Baik.", duration_ms: 3100 });
  await ev(`window.__close()`);
  await sleep(3500);
  check("pembatas goal: Goal, langkah 3 dari 30, alasan lanjut", await ev(`(() => { const t = document.querySelector("[data-goal-divider]")?.innerText ?? ""; return t.includes("step 3") && t.includes("30") && t.includes("continue: tes belum lulus"); })()`));
  check("pembatas goal ada di akhir giliran (G3): sesudah ringkasan giliran dan baris belajar", await ev(`(() => { const d = document.querySelector("[data-goal-divider]"); const s = document.querySelector("[data-turn-summary]"); const l = document.querySelector("[data-learning-rows]"); const f = Node.DOCUMENT_POSITION_FOLLOWING; return !!d && (!s || !!(s.compareDocumentPosition(d) & f)) && (!l || !!(l.compareDocumentPosition(d) & f)); })()`));
  check("memory_search tampil sebagai baris sendiri 'Recalled 2 memories' (G4b), di luar grup, dengan Open Memory", await ev(`(() => { const r = document.querySelector("[data-recalled-row]"); const t = r?.innerText ?? ""; return /Recalled 2 memories/.test(t) && /Open Memory/.test(t) && !r.closest("[data-activity-group]") && !document.querySelector("[data-activity-group]"); })()`));
  check("baris yang berjalan tanpa izin memakai lencana Auto", await ev(`!!document.querySelector("[data-recalled-row] [data-auto-badge]")`));
  check("preferensi: 'Saved preference: Language: Indonesian' dengan Undo", await ev(`/Saved preference: Language: Indonesian/.test(document.querySelector("[data-learning-rows]")?.innerText ?? "") && /Undo/.test(document.querySelector("[data-learning-rows]")?.innerText ?? "")`));
  check("belajar otomatis ditarik ulang: 'Remembered: Suka kopi' dengan Undo", await ev(`/Remembered: Suka kopi/.test(document.querySelector("[data-learning-rows]")?.innerText ?? "")`), String(await ev(`document.querySelector("[data-learning-rows]")?.innerText ?? null`)));
  await ev(`document.querySelector("[data-goal-divider]")?.scrollIntoView({ block: "center" })`);
  await sleep(400);
  await shot(`${theme}-4c-baris-khas-atas`);
  await ev(`document.querySelector("[data-learning-rows]")?.scrollIntoView({ block: "center" })`);
  await sleep(400);
  await shot(`${theme}-4c-baris-khas`);

  // Jawaban izin tersimpan per tool call (G4c): stream, muat ulang, dan perintah sama di giliran lain tanpa izin
  await ev(`localStorage.removeItem("g4c.history")`);
  await resetToNewChat();
  await installApprovalStream();
  await sendMessage("push cabang");
  await push({ type: "status", stage: "generating", conversation_id: "conv-izin" });
  const waitingCall = { type: "tool_activity", id: "c1", name: "run_shell", kind: "shell", summary: "Run command git push", target: "git push origin fix", text_offset: 0 };
  await push({ ...waitingCall, status: "waiting_approval" });
  await push({ type: "ask_user_question", pending_id: "p-izin", conversation_id: "conv-izin", questions: [{ ...APPROVAL_CARD, expires_at: new Date(Date.now() + 582_000).toISOString() }] }); // masa berlaku dihitung saat kartu dikirim, bukan saat skrip dimuat (tes panjang di runner berbeban melewati 582 dtk)
  await ev(`window.__close()`);
  const cardShown = await waitFor(() => ev(`!!document.querySelector("[data-question-card][data-kind=approval]")`), 20_000);
  if (!cardShown) throw new Error(`kartu izin tidak tampil dalam 20 dtk: ${await ev(`JSON.stringify({ cards: [...document.querySelectorAll("[data-question-card]")].map((c) => c.getAttribute("data-kind") + ":" + c.innerText.slice(0, 80)), msgs: document.querySelectorAll("[data-chat-column] [id^=msg-]").length, hash: location.hash })`).catch(() => "?")}`);
  await sleep(400);
  check("izin belum dijawab: tidak ada baris 'Allowed once'", (await approvalRows()).length === 0);
  await ev(`window.__push = null`);
  // Tombol izin kadang belum ada saat klik (uji gagal sporadis); tunggu dulu supaya klik tidak meleset.
  await waitFor(() => ev(`[...document.querySelectorAll("[data-question-card] button")].some((b) => b.innerText.includes("Allow once"))`), 20_000);
  // Klik bisa meleset saat kartu dirender ulang: klik lagi hanya selama permintaan jawaban belum terkirim; sesudah terkirim, tunggu stream baru (beban CI membuatnya lambat).
  for (let attempt = 0; attempt < 5 && !(await ev(`window.__answered > 0`)); attempt++) {
    // Klik hanya bila titik klik benar-benar mengenai tombol (bukan composer/dock yang menutupi): gulir ke tengah dan tunggu tata letak tenang dulu.
    const allowOnce = `[...document.querySelectorAll("[data-question-card] button")].find((b) => b.innerText.includes("Allow once"))`;
    await ev(`${allowOnce}?.scrollIntoView({ block: "center" })`).catch(() => {});
    await waitFor(() => ev(`(() => { const b = ${allowOnce}; if (!b) return false; const r = b.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !b.disabled && (t === b || b.contains(t)); })()`), 3000);
    await click(allowOnce).catch(() => {});
    await waitFor(() => ev(`window.__answered > 0`), 4000);
  }
  if (!(await ev(`window.__answered > 0`))) {
    throw new Error(`jawaban izin tidak terkirim setelah klik "Allow once": ${await ev(`JSON.stringify({ cards: [...document.querySelectorAll("[data-question-card]")].map((c) => ({ kind: c.getAttribute("data-kind"), text: c.innerText.replace(/\s+/g, " ").slice(0, 160), btns: [...c.querySelectorAll("button")].map((b) => b.innerText.trim() + (b.disabled ? "[disabled]" : "")) })), msgs: document.querySelectorAll("[data-chat-column] [id^=msg-]").length, hash: location.hash, sent: window.__sent.length })`).catch(() => "?")}`);
  }
  await waitFor(() => ev(`typeof window.__push === "function"`), 20_000);
  const answered = { ...waitingCall, status: "ok", exit_code: 0, duration_ms: 900, approval: { decision: "allow_once", answered_at: Date.now() } };
  await push(answered);
  await push({ type: "token", text: "Sudah di-push." });
  await push({ type: "done", conversation_id: "conv-izin", message_id: "b1", model: null, route: null, sources: null, web_sources: null, images: null, message: "Sudah di-push.", duration_ms: 1500 });
  await ev(`window.__close()`);
  await sleep(1500);
  let live = await approvalRows();
  check("izin dijawab: satu baris 'Allowed once' + perintah dari data tool call", live.length === 1 && /^Allowed once.*git push origin fix/.test(live[0]), JSON.stringify(live));
  await shot(`${theme}-7-izin-dijawab`);

  // Muat ulang: riwayat dari backend membawa jawaban yang sama
  const now = new Date().toISOString();
  const history = [
    { id: "u1", conversation_id: "conv-izin", parent_id: null, role: "user", content: "push cabang", created_at: now },
    { id: "b1", conversation_id: "conv-izin", parent_id: "u1", role: "assistant", content: "Sudah di-push.", created_at: now, tool_activity: [answered] },
    { id: "u2", conversation_id: "conv-izin", parent_id: "b1", role: "user", content: "push lagi", created_at: now },
    { id: "b2", conversation_id: "conv-izin", parent_id: "u2", role: "assistant", content: "Selesai.", created_at: now, tool_activity: [{ ...waitingCall, id: "c2", status: "ok", exit_code: 0, auto: true }] },
  ];
  await ev(`localStorage.setItem("g4c.history", ${JSON.stringify(JSON.stringify(history))})`);
  // Tiruan harus sudah ada saat app boot: URL ?c=conv-izin dimuat ulang sendiri, dan percakapan itu tidak ada di backend asli.
  // Penanda sekali pakai: skrip tetap terdaftar, tetapi hanya memasang tiruan pada reload ini.
  await ev(`sessionStorage.setItem("g4c.boot", "1")`);
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `if (sessionStorage.getItem("g4c.boot")) { sessionStorage.removeItem("g4c.boot"); ${APPROVAL_STREAM}; }` });
  await page.send("Page.reload");
  await waitFor(() => ev(`!!document.querySelector("[data-composer-input]")`), 30_000);
  await ev(`location.hash = "#/chat?c=conv-izin"`);
  const restored = await waitFor(() => ev(`document.querySelectorAll("[data-chat-column] [id^=msg-]").length >= 4 || null`), 15_000);
  await sleep(1200);
  const after = await approvalRows();
  check("muat ulang: percakapan dimuat dari riwayat", !!restored, String(await ev(`document.querySelectorAll("[data-chat-column] [id^=msg-]").length`)));
  check("muat ulang: baris 'Allowed once' tetap ada (satu), hanya di giliran yang dijawab", after.length === 1 && /^Allowed once.*git push origin fix/.test(after[0]), JSON.stringify(after));
  check("giliran lain dengan perintah sama tanpa izin: tidak ada baris", await ev(`(() => { const m = document.querySelector("[id^=msg-]:last-of-type") ; const msgs = [...document.querySelectorAll("[data-chat-column] [id^=msg-]")]; const last = msgs.at(-1); return !!last && !last.querySelector("[data-approval-row]") && !!last.querySelector("[data-activity-group], [data-activity-row]"); })()`));
  await shot(`${theme}-7-izin-muat-ulang`);
  await ev(`localStorage.removeItem("g4c.history")`);

  // Narasi memutus grup, accordion per aksi, dan galat foldable (R4b, N14b-80/83)
  await resetToNewChat();
  await installActivityStream();
  await sendMessage("uji narasi");
  await push({ type: "token", text: "Saya mulai dari sini. " });
  await push({ type: "tool_activity", id: "n1", name: "read_file", kind: "read", summary: "Read a.txt", target: "a.txt", status: "ok", duration_ms: 1500 });
  await push({ type: "token", text: "Lalu saya ubah berkasnya. " });
  await push({ type: "tool_activity", id: "n2", name: "edit", kind: "edit", summary: "Edit b.txt", target: "b.txt", status: "error", error_code: "E_LOCKED", result_preview: ["--- a/b.txt", "+++ b/b.txt", "@@ -1 +1 @@", "-a", "+b"].join(NL), duration_ms: 40 });
  await push({ type: "tool_activity", id: "n3", name: "run_shell", kind: "shell", summary: "Run command ls", target: "ls", status: "running" });
  await sleep(500);
  const order = () => ev(`(() => [...document.querySelectorAll("[data-chat-column] [data-activity-group], [data-chat-column] .chat-prose")].map((n) => (n.hasAttribute("data-activity-group") ? "G" : "T")).join(""))()`);
  check("saat berjalan: baris ringkas (tanpa grup) di antara narasi", await ev(`document.querySelectorAll("[data-chat-column] [data-activity-compact]").length >= 1 && !document.querySelector("[data-activity-group]")`));
  await push({ type: "tool_activity", id: "n3", name: "run_shell", kind: "shell", summary: "Run command ls", target: "ls", status: "ok", duration_ms: 900, exit_code: 0 });
  await push({ type: "done", conversation_id: "conv-uji", message_id: null, model: null, route: null, sources: null, web_sources: null, images: null, message: "Saya mulai dari sini. Lalu saya ubah berkasnya. " });
  await ev(`window.__close()`);
  await sleep(800);
  await waitFor(async () => (await order()) === "TGTG" && (await ev(`!!document.querySelector('[data-activity-row="edit"] [data-activity-card] [id]')`)), 15_000);
  check("narasi memutus grup: teks, grup, teks, grup", (await order()) === "TGTG", String(await order()));
  check("dua grup terpisah (Read a file / Edited a file...)", await ev(`document.querySelectorAll("[data-activity-group]").length === 2`));
  // accordion per aksi: baris galat bisa dilipat lalu dibuka lagi
  const errBtn = `document.querySelector('[data-activity-row="edit"] button[aria-expanded]')`;
  check("baris galat terbuka dengan kartu rincian", (await ev(`${errBtn}?.getAttribute("aria-expanded")`)) === "true" && (await ev(`!!document.querySelector('[data-activity-row="edit"] [data-activity-card] [id]')`)));
  await ev(`${errBtn}.scrollIntoView({ block: "center" })`);
  await sleep(1200); // tata letak harus tenang (grup lain menutup sendiri ±600 ms) sebelum klik koordinat
  await ev(`${errBtn}.__marker = 1; window.__hit = null; document.addEventListener("click", (e) => { window.__hit = e.target.tagName + ":" + (e.target.closest("[data-activity-row]")?.getAttribute("data-activity-row") ?? "-") + ":" + e.target.className.toString().slice(0, 80) + ":" + e.clientX + "," + e.clientY + " btn=" + JSON.stringify(document.querySelector('[data-activity-row="edit"] button[aria-expanded]').getBoundingClientRect()); }, { once: true, capture: true })`);
  await click(errBtn);
  await sleep(300);
  check("klik baris galat melipat kartunya", (await ev(`${errBtn}?.getAttribute("aria-expanded")`)) === "false" && (await ev(`!document.querySelector('[data-activity-row="edit"] [data-activity-card] [id]')`)), String(await ev(`${errBtn}?.getAttribute("aria-expanded") + "/" + !!document.querySelector('[data-activity-row="edit"] [data-activity-card]') + " marker=" + ${errBtn}?.__marker + " hit=" + window.__hit`)));
  await click(errBtn);
  await sleep(300);
  check("klik lagi membuka kartu galat (kode dan rincian)", await ev(`/E_LOCKED/.test(document.querySelector('[data-activity-row="edit"] [data-activity-card]')?.innerText ?? "")`));
  check("ukuran teks baris = 13px (callout, mockup 7.1)", await ev(`(() => { const row = document.querySelector("[data-activity-row] button"); const answer = document.querySelector("[data-chat-column] .chat-prose"); return !!row && getComputedStyle(row).fontSize === "13px"; })()`), String(await ev(`getComputedStyle(document.querySelector("[data-activity-row] button")).fontSize + " vs " + getComputedStyle(document.querySelector("[data-chat-column] .chat-prose")).fontSize`)));
  await shot(`${theme}-4d-narasi-grup`);
  check("setelah selesai urutan narasi dan grup tetap", /^TG/.test(String(await order())), String(await order()));

  // Thinking…, baris reasoning, dan kursor (R4c, N14b-44/81)
  await resetToNewChat();
  await installActivityStream();
  await sendMessage("uji berpikir");
  await waitFor(() => ev(`!!document.querySelector("[data-thinking]")`), 5000);
  check("'Thinking…' tampil sebelum token atau aktivitas pertama", await ev(`document.querySelector("[data-thinking]")?.innerText.trim() === "Thinking…"`), String(await ev(`document.querySelector("[data-thinking]")?.innerText ?? null`)));
  check("'Thinking…' memakai ukuran teks baris aktivitas", await ev(`(() => { const t = document.querySelector("[data-thinking]"); const probe = document.createElement("div"); probe.className = "activity-text"; document.body.append(probe); const ok = getComputedStyle(t).fontSize === getComputedStyle(probe).fontSize; probe.remove(); return ok; })()`));
  await shot(`${theme}-4e-thinking`);
  await push({ type: "reasoning", text: "CI gagal di tes parser tanggal. ", duration_ms: 0, text_offset: 0 });
  await sleep(300);
  check("reasoning live: 'Thinking…' polos hilang, baris reasoning terbuka dengan teksnya", await ev(`!document.querySelector("[data-thinking]") && document.querySelector("[data-reasoning-label]")?.innerText === "Thinking…" && document.querySelector("[data-reasoning-row] button[aria-expanded]")?.getAttribute("aria-expanded") === "true" && /tes parser/.test(document.querySelector("[data-reasoning-text]")?.innerText ?? "")`));
  await push({ type: "reasoning", text: "", duration_ms: 4000, text_offset: 0, final: true });
  await push({ type: "token", text: "Saya cek dulu parsernya." });
  // lipat otomatis bisa lambat di runner sibuk (CI main #679): tunggu kondisinya, bukan jeda tetap
  check("selesai berpikir: 'Thought for 4s' dan baris melipat sendiri", !!(await waitFor(() => ev(`document.querySelector("[data-reasoning-label]")?.innerText === "Thought for 4s" && document.querySelector("[data-reasoning-row] button[aria-expanded]")?.getAttribute("aria-expanded") === "false"`), 8_000)), String(await ev(`document.querySelector("[data-reasoning-label]")?.innerText`)));
  const rorder = () => ev(`(() => [...document.querySelectorAll("[data-chat-column] [data-reasoning-row], [data-chat-column] .chat-prose")].map((n) => (n.hasAttribute("data-reasoning-row") ? "R" : "T")).join(""))()`);
  check("baris reasoning ada di posisinya (di atas teks, offset 0)", (await rorder()) === "RT", String(await rorder()));
  check("baris reasoning tanpa ikon Sparkles dengan ukuran teks yang sama dengan baris aksi", await ev(`(() => { const b = document.querySelector("[data-reasoning-row] button"); const p = document.createElement("div"); p.className = "activity-text"; document.body.append(p); const ok = !b.querySelector("svg.lucide-sparkles") && getComputedStyle(b).fontSize === getComputedStyle(p).fontSize; p.remove(); return ok; })()`));
  const rBtn = `document.querySelector("[data-reasoning-row] button[aria-expanded]")`;
  await click(rBtn);
  await sleep(300);
  check("klik membuka teks reasoning; klik lagi melipat", (await ev(`/tes parser/.test(document.querySelector("[data-reasoning-text]")?.innerText ?? "")`)) && (await (async () => { await click(rBtn); await sleep(300); return ev(`!document.querySelector("[data-reasoning-text]")`); })()));
  await click(rBtn);
  await sleep(300);
  await shot(`${theme}-4e-reasoning-terbuka`);
  const cursor = (prop) => ev(`(() => { const p = document.querySelector("[data-chat-column] .chat-prose[data-streaming] > p:last-child"); return p ? getComputedStyle(p, "::after").${prop} : null; })()`);
  check("kursor 2 px tampil di ujung teks selama streaming", (await cursor("width")) === "2px" && (await cursor("animationName")) === "stream-cursor-blink", `${await cursor("width")} / ${await cursor("animationName")}`);
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await sleep(200);
  check("reduced motion: kursor tidak berkedip", (await cursor("animationName")) === "none", String(await cursor("animationName")));
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  await shot(`${theme}-4e-kursor`);
  await push({ type: "done", conversation_id: "conv-uji", message_id: null, model: null, route: null, sources: null, web_sources: null, images: null, message: "Saya cek dulu parsernya." });
  await ev(`window.__close()`);
  await sleep(800);
  check("kursor hilang setelah selesai; baris reasoning tetap", await ev(`!document.querySelector("[data-streaming]") && document.querySelector("[data-reasoning-label]")?.innerText === "Thought for 4s"`));

  // Sambung ulang (9a): stream putus -> "Reconnecting…" -> pulih dari id terakhir -> hilang
  await resetToNewChat();
  await installReconnectStream();
  await sendMessage("uji sambung ulang", { waitPush: false });
  const sawReconnecting = await waitFor(() => ev(`/Reconnecting…/.test(document.querySelector("[data-reconnecting]")?.innerText ?? "")`), 8000);
  check("stream putus tanpa frame penutup: \"Reconnecting…\" satu baris di tengah tepat di atas composer (G4b), bukan header atau baris jawaban", Boolean(sawReconnecting) && await ev(`(() => { const r = document.querySelector("[data-reconnecting]"); const c = document.querySelector("[data-chat-composer]"); if (!r || !c) return false; const a = r.getBoundingClientRect(), b = c.getBoundingClientRect(); const mid = (a.left + a.right) / 2, cmid = (b.left + b.right) / 2; return !document.querySelector("[data-activity-header]") && !r.closest("[data-chat-column]") && a.bottom <= b.top + 1 && Math.abs(mid - cmid) < 24; })()`));
  await shot(`${theme}-5-reconnecting`);
  await waitFor(() => ev(`typeof window.__push2 === "function"`), 20_000);
  check("penyambungan memakai ?after=<id terakhir>", await ev(`window.__eventsUrls.some((u) => u.endsWith("/api/tasks/t-rc/events?after=1"))`), String(await ev(`window.__eventsUrls.join(",")`)));
  await ev(`window.__push2(2, { type: "token", text: "Pulih." })`);
  await sleep(600);
  check("pulih: \"Reconnecting…\" hilang begitu frame berikutnya tiba", await ev(`!/Reconnecting…/.test(document.body.innerText) && !document.querySelector("[data-reconnecting]")`));
  await ev(`window.__push2(3, { type: "task_status", status: "teleported", message: "The task hit its time limit." })`);
  await ev(`window.__close2()`);
  await sleep(800);
  check("task_status tak dikenal (N14b-85): giliran berhenti aman sebagai terputus dengan catatan server", await ev(`!document.querySelector("[data-activity-header]") && /time limit/.test(document.body.innerText)`));
  await shot(`${theme}-6-budget`);
}

try {
  page = await waitFor(() => connectPage(port), 90_000);
  if (!page) throw new Error("halaman app://works tidak muncul dalam 90 dtk");
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {}); // jendela lain boleh mencuri fokus OS (N14b-50)
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await page.send("Emulation.setDeviceMetricsOverride", { width: Number(process.env.ACTIVITY_WIDTH ?? 1280), height: 800, deviceScaleFactor: 1, mobile: false });
  for (const theme of ["dark", "light"]) await suite(theme);
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
