/**
 * Uji interaksi side chat (14b.10c) di Electron nyata lewat CDP, terang dan gelap. Memakai data seed SEMENTARA (bukan DB nyata).
 * Backend tanpa penyedia AI tidak bisa menjawab, jadi hanya `POST /api/chat/stream` yang diganti stream terkendali di halaman;
 * simpan/muat tab (`/side-chats`) tetap lewat backend sungguhan.
 *
 *   npm run test:side-chat-interaksi   (butuh `npm run build` di apps/ui dan Python backend)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-side-chat-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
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
const shotPrefix = process.env.WORKS_SHOT_PREFIX || "side-chat";
const shot = async (name) => writeFileSync(join(outDir, `${shotPrefix}-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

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
  const rect = await ev(`(() => { const el = ${selectorExpr}; if (!el) return null; el.scrollIntoView?.({ block: "nearest" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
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

const PANEL = `document.querySelector("[data-side-chat-wrapper]")`;
const TABS = `[...document.querySelectorAll("[data-side-chat] [role=tab], [data-side-chat] [data-side-chat-tab]")]`;
const tabButtons = () => ev(`document.querySelectorAll("[data-side-chat-tab]").length`);
const layoutMode = () => ev(`document.querySelector("[data-side-chat-layout]")?.getAttribute("data-side-chat-layout")`);
// Animasi masuk panel (5.8) hanya maju bila ada frame; jendela uji tersembunyi tidak menggambar, jadi paksa frame sampai animasi selesai.
const panelBox = async () => {
  for (let i = 0; i < 6; i++) { await page.send("Page.captureScreenshot", { format: "jpeg", quality: 5 }); await sleep(60); }
  return panelBoxNow();
};
const panelBoxNow = () => ev(`(() => { const r = ${PANEL}?.getBoundingClientRect(); return r ? { x: r.left, y: r.top, w: r.width, h: r.height } : null; })()`);
const mainText = () => ev(`document.querySelector("[data-chat-column]")?.innerText ?? ""`);

async function type(text) {
  await page.send("Input.insertText", { text });
}
async function sendInTab(tabIndex, text) {
  await click(`document.querySelectorAll("[data-side-chat-tab]")[${tabIndex}]`);
  await sleep(200);
  await click(`document.querySelector("[data-side-chat] [data-composer-input]")`);
  await type(text);
  await sleep(100);
  await enter();
}

async function installFetchMock() {
  await ev(`(() => {
    if (window.__mocked) return;
    window.__mocked = true;
    window.__streams = [];
    const realFetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = typeof input === "string" ? input : input.url;
      if (!url.endsWith("/api/chat/stream")) return realFetch(input, init);
      let controller;
      const body = new ReadableStream({ start(c) { controller = c; } });
      const enc = new TextEncoder();
      window.__streams.push({ send: (frame) => controller.enqueue(enc.encode("data: " + JSON.stringify(frame) + "\\n\\n")), end: () => controller.close(), body: init && init.body });
      init?.signal?.addEventListener("abort", () => { try { controller.error(new DOMException("aborted", "AbortError")); } catch {} });
      return Promise.resolve(new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } }));
    };
  })()`);
}

async function run(theme) {
  console.log(`\n== tema ${theme} ==`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.removeItem("works.sideChat.layout"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  const id = await ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const b = await r.json(); return b.conversations.find((c) => c.title === "Side chat · 3 tab")?.id; })()`);
  check("percakapan seed ditemukan", Boolean(id));
  await ev(`location.hash = "#/chat?c=${id}"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-chat-column]") && document.readyState === "complete"`));
  await sleep(800);
  await installFetchMock();
  await sleep(2500);
  const mainBefore = await mainText();

  // Pintu masuk dengan tombol sungguhan
  await ctrlSemicolon();
  check("Ctrl+; membuka panel dengan 3 tab seed", Boolean(await waitFor(() => ev(`!!${PANEL}`))) && (await tabButtons()) === 3, `tab=${await tabButtons()}`);
  check("mode awal split di kanan", (await layoutMode()) === "split");
  await shot(`${theme}-1-awal`);
  const buttonsRight = await ev(`(() => {
    const q = (sel) => document.querySelector(sel)?.getBoundingClientRect().left ?? -1;
    const plus = document.querySelector('[data-side-chat] [aria-label="New side chat"]');
    return { plus: q('[data-side-chat] [aria-label="New side chat"]'), layout: q('[data-side-chat] [aria-label="Side Chat layout"]'), close: q('[data-side-chat] [aria-label="Close Side Chat panel"]'), plusInTablist: !!plus?.closest("[role=tablist]"), expandButtons: document.querySelectorAll('[data-side-chat] [aria-label="Fill Side Chat"], [data-side-chat] [aria-label="Restore Side Chat"]').length };
  })()`);
  check("tombol kanan berurutan +, Perbesar, X; + di luar tablist; hanya satu tombol mode", buttonsRight.plus > 0 && buttonsRight.plus < buttonsRight.layout && buttonsRight.layout < buttonsRight.close && !buttonsRight.plusInTablist && buttonsRight.expandButtons === 0, JSON.stringify(buttonsRight));

  // 7.11: Expand 380 -> 640 -> 380 (panel kanan)
  const w0 = (await panelBox()).w;
  await click(`document.querySelector('[data-side-chat] [aria-label="Expand"]')`);
  await sleep(400);
  const w1 = (await panelBox()).w;
  check("Expand melebarkan panel kanan ke 640 px", Math.abs(w0 - 380) <= 2 && Math.abs(w1 - 640) <= 2, `${w0} → ${w1}`);
  await shot(`${theme}-1b-expand`);
  await click(`document.querySelector('[data-side-chat] [aria-label="Collapse"]')`);
  await sleep(400);
  const w2 = (await panelBox()).w;
  check("Collapse mengembalikan 380 px", Math.abs(w2 - 380) <= 2, String(w2));

  // Dua tab mengalir bersamaan
  await sendInTab(0, "pertanyaan paralel A");
  await waitFor(() => ev(`window.__streams.length >= 1`));
  await sendInTab(1, "pertanyaan paralel B");
  await waitFor(() => ev(`window.__streams.length >= 2`));
  check("dua stream terbuka bersamaan", (await ev(`window.__streams.length`)) === 2);
  const spinners = await ev(`document.querySelectorAll("[data-side-chat-tab] svg.animate-spin").length`);
  check("dua tab menampilkan indikator sibuk", spinners === 2, `spinner=${spinners}`);
  await ev(`window.__streams[1].send({ type: "status", stage: "generating" })`);
  await sleep(300);
  const stripInfo = await ev(`(() => { const p = document.querySelector("[data-side-chat]"); return { text: p.innerText.includes("Working…"), cancel: [...p.querySelectorAll("button")].some((b) => /^cancel$/i.test(b.textContent.trim())) }; })()`);
  check("header stream Working… tampil saat menjawab, tanpa tombol Cancel", stripInfo.text && !stripInfo.cancel, JSON.stringify(stripInfo));
  await ev(`window.__streams[1].send({ type: "token", text: "jawab B " }); window.__streams[0].send({ type: "token", text: "jawab A " })`);
  await sleep(300);
  await ev(`window.__streams[0].send({ type: "done", message: "jawab A selesai" }); window.__streams[0].end(); window.__streams[1].send({ type: "done", message: "jawab B selesai" }); window.__streams[1].end()`);
  await sleep(700);
  const panelText = await ev(`document.querySelector("[data-side-chat]").innerText`);
  check("tab aktif (B) menampilkan jawaban B", panelText.includes("jawab B selesai"));
  await click(`document.querySelectorAll("[data-side-chat-tab]")[0]`);
  await sleep(250);
  check("tab A menampilkan jawaban A", (await ev(`document.querySelector("[data-side-chat]").innerText`)).includes("jawab A selesai"));
  { const now = await mainText(); const ok = now.includes("SQLite tertanam") && !now.includes("paralel") && !now.includes("jawab A") && !now.includes("jawab B"); check("main chat tidak berubah (tanpa pesan/jawaban side chat)", ok, JSON.stringify(now.slice(0, 160))); }
  const sentBody = await ev(`typeof window.__streams[0].body === "string" ? window.__streams[0].body : JSON.stringify([...window.__streams[0].body.entries()].map(([k, v]) => [k, String(v).slice(0, 400)]))`);
  check("permintaan membawa konteks beku (anchor + history)", typeof sentBody === "string" && sentBody.includes("anchor") && sentBody.includes("pertanyaan paralel A"), String(sentBody).slice(0, 120));
  await shot(`${theme}-2-paralel`);
  // Hover: baris aksi dan timestamp tersembunyi sampai kursor di atas pesan (side chat dan main chat)
  const opacityOf = (expr) => ev(`(() => { const el = ${expr}; return el ? Number(getComputedStyle(el).opacity) : null; })()`);
  /** Pindah kursor ke pusat elemen (setelah digulir ke tengah), ulangi sampai kondisi terpenuhi atau batas waktu. */
  const hoverUntil = async (pointExpr, condExpr, timeout = 3_000) => {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      const pt = await ev(`(() => { const el = ${pointExpr}; if (!el) return null; el.scrollIntoView?.({ block: "center" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
      if (pt) await mouse("mouseMoved", pt.x, pt.y, 0);
      await sleep(200);
      if (await ev(`(() => { try { return ${condExpr}; } catch { return false; } })()`)) return true;
    }
    return false;
  };
  await mouse("mouseMoved", 5, 5, 0);
  await sleep(300);
  const answerRow = `document.querySelectorAll("[data-side-chat-answer] [data-message-actions]")[0]`;
  const userRow = `document.querySelector("[data-side-chat] [data-message-actions]")`;
  const idle = [await opacityOf(answerRow), await opacityOf(userRow)];
  check("side chat: aksi jawaban dan timestamp tersembunyi tanpa hover (juga jawaban terbaru)", idle[0] === 0 && idle[1] === 0, JSON.stringify(idle));
  // Hover: arahkan ke tengah jawaban yang terlihat, ulangi sampai baris aksi muncul (transisi 150 ms, layar bisa tertutup composer)
  await hoverUntil(`document.querySelector("[data-side-chat-answer]")`, `Number(getComputedStyle(document.querySelector("[data-side-chat-answer] [data-message-actions]")).opacity) === 1`);
  const hovered = await ev(`(() => { const row = document.querySelector("[data-side-chat-answer] [data-message-actions]"); return { opacity: Number(getComputedStyle(row).opacity), time: !!row.querySelector("time"), buttons: row.querySelectorAll("button").length }; })()`);
  check("side chat: hover memunculkan Copy, Send to main, dan timestamp", hovered.opacity === 1 && hovered.time && hovered.buttons === 2, JSON.stringify(hovered));
  await shot(`${theme}-2b-hover`);
  const mainIdle = await opacityOf(`document.querySelector("[data-chat-column] [data-message-time]")`);
  check("main chat: timestamp pesan tersembunyi tanpa hover", mainIdle === 0, String(mainIdle));
  await hoverUntil(`document.querySelector("[data-chat-column] [data-message-time]")?.closest("[class*=group]")`, `Number(getComputedStyle(document.querySelector("[data-chat-column] [data-message-time]")).opacity) === 1`);
  check("main chat: hover memunculkan timestamp", (await opacityOf(`document.querySelector("[data-chat-column] [data-message-time]")`)) === 1);
  await mouse("mouseMoved", 5, 5, 0);

  // Ctrl+W sungguhan, Undo
  await click(`document.querySelector("[data-side-chat] [data-composer-input]")`);
  await ctrlW();
  const closed = await waitFor(async () => (await tabButtons()) === 2);
  check("Ctrl+W menutup tab aktif (tidak dicegat menu Electron)", Boolean(closed), `tab=${await tabButtons()}`);
  if (closed) {
    await waitFor(() => ev(`[...document.querySelectorAll("button")].some((b) => /^undo$/i.test(b.textContent.trim()))`), 4000);
    console.log("   undo buttons:", JSON.stringify(await ev(`[...document.querySelectorAll("button")].filter((b) => /undo/i.test(b.textContent)).map((b) => b.outerHTML.slice(0, 160))`)));
    await sleep(900);
    const undone = await click(`[...document.querySelectorAll("button")].find((b) => /^undo$/i.test(b.textContent.trim()))`);
    await sleep(600);
    if ((await tabButtons()) !== 3) { console.log("   klik mouse tak berhasil; coba .click()"); await ev(`[...document.querySelectorAll("button")].find((b) => /^undo$/i.test(b.textContent.trim()))?.click()`); }
    await sleep(800);
    check("Undo mengembalikan tab", undone && (await tabButtons()) === 3, `tab=${await tabButtons()}`);
  }

  // Muat ulang: tab kembali dari server
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-chat-column]") && document.readyState === "complete"`));
  await sleep(1000);
  await ctrlSemicolon();
  await waitFor(() => ev(`!!${PANEL}`));
  const afterReload = await tabButtons();
  check("muat ulang memulihkan tab dari server", afterReload >= 3, `tab=${afterReload}`);
  const restored = await ev(`document.querySelector("[data-side-chat]").innerText`);
  check("jawaban tersimpan ikut kembali", restored.includes("jawab") || restored.includes("WAL"));

  // Ubah ukuran: seret dan keyboard
  const before = await panelBox();
  await drag(`document.querySelector('[role=separator]')`, -100, 0);
  await sleep(300);
  const afterDrag = await panelBox();
  check("seret pemisah memperlebar panel kanan ±100 px", Math.abs(afterDrag.w - before.w - 100) <= 2, `${before.w} → ${afterDrag.w}`);
  await ev(`document.querySelector('[role=separator]').focus()`);
  await key("ArrowRight", { code: "ArrowRight", vk: 39 });
  await sleep(200);
  check("panah kanan di pemisah mengecilkan 24 px", Math.abs((await panelBox()).w - afterDrag.w + 24) <= 2, `${afterDrag.w} → ${(await panelBox()).w}`);

  // Fill dan Split lewat menu (satu tombol Perbesar membuka menu)
  const pickFromMenu = async (label) => {
    await click(`document.querySelector('[aria-label="Side Chat layout"]')`);
    await sleep(250);
    const picked = await click(`[...document.querySelectorAll('[role=menuitemradio]')].find((el) => el.textContent.trim() === "${label}")`);
    await sleep(350);
    return picked;
  };
  check("menu Fill memperluas panel", (await pickFromMenu("Fill")) && (await layoutMode()) === "fill");
  await shot(`${theme}-3-fill`);
  check("menu Split kembali berdampingan", (await pickFromMenu("Split")) && (await layoutMode()) === "split");

  // Empat posisi lewat menu sungguhan
  for (const position of ["Left", "Top", "Bottom", "Right"]) {
    await click(`document.querySelector('[aria-label="Side Chat layout"]')`);
    await sleep(250);
    const picked = await click(`[...document.querySelectorAll('[role=menuitemradio]')].find((el) => el.textContent.trim() === "${position}")`);
    await sleep(350);
    const box = await panelBox();
    const ok = position === "Left" ? box.x <= 245 : position === "Top" ? box.y < 140 && box.w > 700 : position === "Bottom" ? box.y + box.h > 780 && box.w > 700 : box.x + box.w > 1270;
    check(`menu Move → ${position}`, picked && ok, JSON.stringify(box));
    if (position !== "Right") await shot(`${theme}-4-${position.toLowerCase()}`);
  }

  // Float: menu, seret, ubah ukuran
  await click(`document.querySelector('[aria-label="Side Chat layout"]')`);
  await sleep(250);
  await click(`[...document.querySelectorAll('[role=menuitemradio]')].find((el) => el.textContent.trim() === "Float")`);
  await sleep(350);
  const composerAlive = await ev(`(() => { const t = document.querySelector("[data-composer-input]"); if (!t) return "no-composer"; const r = t.getBoundingClientRect(); const top = document.elementFromPoint(r.left + 10, r.top + r.height / 2); return t === top || t.contains(top); })()`);
  const f0 = await panelBox();
  await drag(`document.querySelector('[aria-label^="Move Side Chat window"]')`, 150, 60);
  await sleep(250);
  const f1 = await panelBox();
  check("seret jendela mengambang", Math.abs(f1.x - f0.x - 150) <= 2 && Math.abs(f1.y - f0.y - 60) <= 2, `${Math.round(f0.x)},${Math.round(f0.y)} → ${Math.round(f1.x)},${Math.round(f1.y)}`);
  await drag(`document.querySelector('[data-resize-handle="se"]')`, 80, 60);
  await sleep(250);
  const f2 = await panelBox();
  check("ubah ukuran dari sudut kanan-bawah", Math.abs(f2.w - f1.w - 80) <= 2 && Math.abs(f2.h - f1.h - 60) <= 2, `${Math.round(f1.w)}x${Math.round(f1.h)} → ${Math.round(f2.w)}x${Math.round(f2.h)}`);
  await shot(`${theme}-5-float`);
  check("composer utama masih terjangkau saat panel mengambang", composerAlive === true, String(composerAlive));

  // Send to main chat
  await ev(`localStorage.removeItem("works.sideChat.layout")`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-chat-column]") && document.readyState === "complete"`));
  // Ctrl+; butuh jawaban terakhir di main chat (anchor). Setelah muat ulang pesan dimuat asinkron: tunggu dulu, kalau tidak panel tidak terbuka tanpa galat di harness.
  await waitFor(() => ev(`document.querySelectorAll("[data-chat-column] [data-message-time]").length >= 1`), 10_000);
  await sleep(900);
  await ctrlSemicolon();
  await waitFor(() => ev(`!!${PANEL}`));
  // Tunggu tombol Send to main ter-render (panel muncul sebelum tab dan jawaban selesai dimuat setelah muat ulang)
  const sendReady = await waitFor(() => ev(`!!document.querySelector('[data-side-chat] [aria-label*="main chat" i]')`), 10_000);
  console.log("   send-to-main:", JSON.stringify(await ev(`[...document.querySelectorAll("[data-side-chat] button")].map((b) => b.getAttribute("aria-label") || b.title).filter(Boolean)`)));
  if (!sendReady) console.log("   diagnosis:", JSON.stringify(await ev(`(() => { const p = document.querySelector("[data-side-chat]"); const w = document.querySelector("[data-side-chat-wrapper]"); return { layout: document.querySelector("[data-side-chat-layout]")?.getAttribute("data-side-chat-layout") ?? null, wrapperRect: w ? w.getBoundingClientRect().toJSON() : null, tabs: document.querySelectorAll("[data-side-chat-tab]").length, answers: document.querySelectorAll("[data-side-chat-answer]").length, buttons: p ? p.querySelectorAll("button").length : -1, text: (p?.innerText ?? "").slice(0, 200) }; })()`)));
  await ev(`document.querySelector('[data-side-chat] [aria-label*="main chat" i]')?.click()`);
  const prefillExpr = `(document.querySelector("[data-composer-input]")?.value ?? document.querySelector("[data-composer-input]")?.innerText) ?? ""`;
  await waitFor(async () => (await ev(prefillExpr)).length > 0, 5_000);
  const prefill = sendReady ? await ev(prefillExpr) : "";
  check("Send to main chat mengisi composer utama tanpa mengirim", prefill.length > 0, JSON.stringify(prefill.slice(0, 40)));
  const mainAfter = await mainText();
  check("tidak ada pesan baru di main chat", !mainAfter.includes(prefill.slice(0, 20)) || prefill.length === 0);
  await shot(`${theme}-6-kirim-ke-main`);
}

/** R7 (N14b-68, N14b-70): strip tab tanpa bilah gulir, roda, seret, fade; float memakai --shadow-window tanpa meredupkan main chat. */
async function runStrip(theme, width) {
  console.log(`
== strip tab + float: tema ${theme}, lebar ${width} ==`);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.removeItem("works.sideChat.layout"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  const id = await ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const b = await r.json(); return b.conversations.find((c) => c.title === "Side chat · 3 tab")?.id; })()`);
  await ev(`location.hash = "#/chat?c=${id}"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-chat-column]") && document.readyState === "complete"`));
  // Ctrl+; butuh jawaban terakhir (anchor) dari main chat; tanpa itu panel tak terbuka dan hanya muncul toast (sama dengan `run`).
  await waitFor(() => ev(`document.querySelectorAll("[data-chat-column] [data-message-time]").length >= 1`), 15_000);
  await sleep(500);
  await ctrlSemicolon();
  await waitFor(() => ev(`!!${PANEL}`));
  // Animasi masuk panel (5.8) bergeser; klik koordinat saat panel masih bergerak mengenai tombol tutup (log: panelOpen true → false lewat onClick 45 ms setelah buka).
  await panelBox();
  for (let i = 0; i < 5 && (await tabButtons()) < 6; i++) {
    await click(`document.querySelector('[data-side-chat] [aria-label="New side chat"]')`);
    await sleep(500);
  }
  const n = await tabButtons();
  check(`siap dengan ≥ 4 tab (${width}px)`, n >= 4, `tab=${n}`);
  const STRIP = `document.querySelector("[data-side-chat] [role=tablist]")`;
  const info = () => ev(`(() => { const s = ${STRIP}; const cs = getComputedStyle(s); return { overflow: s.scrollWidth > s.clientWidth, left: s.scrollLeft, thick: s.offsetHeight - s.clientHeight, sbw: cs.scrollbarWidth, mask: cs.maskImage || cs.webkitMaskImage, fs: s.dataset.fadeStart === "true", fe: s.dataset.fadeEnd === "true" }; })()`);
  await ev(`${STRIP}.scrollLeft = 0`);
  await sleep(150);
  let st = await info();
  check("strip meluap dan tanpa bilah gulir terlihat", st.overflow && st.thick === 0 && st.sbw === "none", JSON.stringify(st));
  check("fade hanya di kanan saat di awal", st.fe && !st.fs && st.mask !== "none", `fs=${st.fs} fe=${st.fe}`);
  await shot(`R7-${theme}-${width}-1-awal`);
  const box = await ev(`(() => { const r = ${STRIP}.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  await mouse("mouseMoved", box.x, box.y, 0);
  await page.send("Input.dispatchMouseEvent", { type: "mouseWheel", x: box.x, y: box.y, deltaX: 0, deltaY: 120 });
  await sleep(300);
  st = await info();
  check("roda vertikal menggeser strip ke samping", st.left > 0, `scrollLeft=${st.left}`);
  check("fade di kedua sisi saat di tengah/ujung sesuai posisi", st.fs, `fs=${st.fs} fe=${st.fe}`);
  await shot(`R7-${theme}-${width}-2-roda`);
  await ev(`${STRIP}.scrollLeft = 0`);
  await sleep(150);
  const activeBefore = await ev(`document.querySelector('[data-side-chat-tab][aria-selected="true"]')?.dataset.sideChatTab`);
  const startLeft = (await info()).left;
  if (process.env.WORKS_DEBUG_DRAG) await ev(`(() => { window.__ev = []; for (const t of ["pointerdown","pointermove","pointerup","pointercancel","click"]) ${STRIP}.addEventListener(t, (e) => window.__ev.push(t + ":" + e.pointerType + ":" + e.button + ":" + e.clientX), true); })()`);
  await drag(`document.querySelectorAll("[data-side-chat-tab]")[1]`, -120, 0);
  await sleep(300);
  const after = await info();
  if (process.env.WORKS_DEBUG_DRAG) console.log("   events:", JSON.stringify(await ev(`window.__ev`)));
  const activeAfter = await ev(`document.querySelector('[data-side-chat-tab][aria-selected="true"]')?.dataset.sideChatTab`);
  check("seret menggeser strip tanpa mengganti tab aktif", after.left > startLeft && activeAfter === activeBefore, `scrollLeft ${startLeft} → ${after.left}; aktif ${activeBefore === activeAfter ? "tetap" : "berubah"}`);
  await shot(`R7-${theme}-${width}-3-seret`);
  const clickable = await click(`document.querySelectorAll("[data-side-chat-tab]")[0]`);
  await sleep(300);
  check("klik biasa sesudah menyeret tetap memilih tab", clickable && (await ev(`document.querySelector('[data-side-chat-tab][aria-selected="true"]')?.dataset.sideChatTab`)) === (await ev(`document.querySelectorAll("[data-side-chat-tab]")[0].dataset.sideChatTab`)));

  // Float: bayangan --shadow-window, latar main chat tidak diredupkan
  await click(`document.querySelector('[aria-label="Side Chat layout"]')`);
  await sleep(250);
  await click(`[...document.querySelectorAll('[role=menuitemradio]')].find((el) => el.textContent.trim() === "Float")`);
  await sleep(400);
  const fl = await ev(`(() => { const w = document.querySelector("[data-side-chat-wrapper=float]"); const token = getComputedStyle(document.documentElement).getPropertyValue("--shadow-window").trim(); const col = document.querySelector("[data-chat-column]"); let dim = false; for (let el = col; el; el = el.parentElement) { if (Number(getComputedStyle(el).opacity) < 1 || getComputedStyle(el).filter !== "none") dim = true; } return { shadow: w ? getComputedStyle(w).boxShadow : null, token, dim }; })()`);
  check("float: box-shadow = --shadow-window", Boolean(fl.shadow) && fl.shadow !== "none" && fl.shadow.includes("48px") && fl.shadow.includes("20px"), String(fl.shadow).slice(0, 80));
  check("float: latar main chat tidak diredupkan", fl.dim === false);
  await shot(`R7-${theme}-${width}-4-float`);
}

/** R6 (N14b-47/55): composer side = composer utama; split kiri/kanan sejajar atas dan bawah, bubble 80% dan teks sama. */
async function runR6(theme, width) {
  console.log(`
== R6 composer side: tema ${theme}, lebar ${width} ==`);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.removeItem("works.sideChat.layout"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  const id = await ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const b = await r.json(); return b.conversations.find((c) => c.title === "Side chat · 3 tab")?.id; })()`);
  await ev(`location.hash = "#/chat?c=${id}"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-chat-column]") && document.readyState === "complete"`));
  await sleep(1200);
  await installFetchMock();
  await ctrlSemicolon();
  await waitFor(() => ev(`!!${PANEL}`));
  await sleep(500);
  const rects = () => ev(`(() => { const r = (el) => { const b = el.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, w: b.width }; }; const side = document.querySelector("[data-side-chat] [data-side-composer]"); const main = [...document.querySelectorAll("[data-chat-composer] .composer-shell")].find((el) => !el.closest("[data-side-chat]")); return side && main ? { side: r(side), main: r(main) } : null; })()`);
  const aligned = async (label) => {
    const r = await rects();
    const ok = Boolean(r) && Math.abs(r.side.top - r.main.top) <= 1 && Math.abs(r.side.bottom - r.main.bottom) <= 1 && r.side.w < r.main.w + 1;
    check(`split ${label}: tepi atas dan bawah composer sejajar (≤ 1 px)`, ok, r ? `atas ${r.side.top.toFixed(1)}/${r.main.top.toFixed(1)}, bawah ${r.side.bottom.toFixed(1)}/${r.main.bottom.toFixed(1)}, lebar ${r.side.w.toFixed(0)}/${r.main.w.toFixed(0)}` : "composer tidak ditemukan");
  };
  await aligned("kanan");
  await shot(`R6-${theme}-${width}-1-kanan`);
  await click(`document.querySelector('[aria-label="Side Chat layout"]')`);
  await sleep(250);
  await click(`[...document.querySelectorAll('[role=menuitemradio]')].find((el) => el.textContent.trim() === "Left")`);
  await sleep(500);
  await aligned("kiri");
  await shot(`R6-${theme}-${width}-2-kiri`);
  // Perilaku sama: daftar bernomor, Enter mengirim, bubble 80% dengan teks sama
  await click(`document.querySelector("[data-side-chat] [data-composer-input]")`);
  await type("1. satu");
  await key("Enter", { code: "Enter", vk: 13, shift: true, text: "\r" });
  await sleep(150);
  const typed = await ev(`document.querySelector("[data-side-chat] [data-composer-input]").innerText`);
  check("composer side: Shift+Enter melanjutkan daftar bernomor", /2\./.test(typed), JSON.stringify(typed));
  const before = await ev(`window.__streams.length`);
  await enter();
  const sent = await waitFor(() => ev(`window.__streams.length > ${before}`), 5000);
  check("composer side: Enter mengirim", Boolean(sent));
  await ev(`window.__streams.at(-1).send({ type: "done", message: "ok" }); window.__streams.at(-1).end()`);
  await sleep(500);
  const bubbles = await ev(`(() => { const side = document.querySelector("[data-side-chat] [class*='max-w-[85%]']"); const cs = side && getComputedStyle(side); const list = side?.closest(".overflow-y-auto"); const bg = side && getComputedStyle(side).backgroundColor; const surface = (() => { const p = document.createElement("div"); p.className = "bg-surface"; document.body.appendChild(p); const c = getComputedStyle(p).backgroundColor; p.remove(); return c; })(); return side ? { size: cs.fontSize, radius: cs.borderTopLeftRadius, bgIsSurface: bg === surface, ratio: list ? side.getBoundingClientRect().width / side.parentElement.getBoundingClientRect().width : null } : null; })()`);
  check("bubble user .sum: 13px, radius 16 (token terdekat 14), latar surface, maks 85%", Boolean(bubbles) && bubbles.size === "13px" && bubbles.radius === "16px" && bubbles.bgIsSurface && bubbles.ratio !== null && bubbles.ratio <= 0.851, JSON.stringify(bubbles));
  const sans = await ev(`(() => { const el = document.querySelector("[data-side-chat-answer] .chat-prose p"); if (!el) return null; const cs = getComputedStyle(el); return { family: cs.fontFamily, size: cs.fontSize, lh: parseFloat(cs.lineHeight) / parseFloat(cs.fontSize) }; })()`);
  check("jawaban serif 14px, line-height 1,6", Boolean(sans) && /serif|Source/i.test(sans.family) && sans.size === "14px" && Math.abs(sans.lh - 1.6) < 0.02, JSON.stringify(sans));
  const tabs = await ev(`(() => { const bar = document.querySelector("[data-side-chat] [role=tablist]").parentElement; const t = document.querySelector('[data-side-chat-tab][aria-selected="true"]').parentElement; const cs = getComputedStyle(t); const x = t.querySelector('[aria-label^="Close "]').getBoundingClientRect(); return { bar: bar.getBoundingClientRect().height, barBorder: getComputedStyle(bar).borderBottomWidth, h: t.getBoundingClientRect().height, maxW: cs.maxWidth, radius: cs.borderTopLeftRadius, fs: cs.fontSize, x: x.width, eye: !!document.querySelector("[data-side-chat-reads] svg") }; })()`);
  check("tab bar 46px tanpa garis bawah; tab 30px, maks 150px, radius 8, 12px; × 18px; ikon mata di Reads", tabs.bar === 46 && tabs.barBorder === "0px" && tabs.h === 30 && tabs.maxW === "150px" && tabs.radius === "8px" && tabs.fs === "12px" && tabs.x === 18 && tabs.eye, JSON.stringify(tabs));
  const cmp = await ev(`(() => { const c = document.querySelector("[data-side-chat] [data-side-composer]"); return { radius: getComputedStyle(c).borderTopLeftRadius, ph: document.querySelector("[data-side-chat] [data-composer-input]")?.getAttribute("aria-label") }; })()`);
  check("composer .scmp: radius 16 (token terdekat 14), placeholder 'Reply in side chat…'", cmp.radius === "16px" && cmp.ph === "Reply in side chat…", JSON.stringify(cmp));
  await shot(`R6-${theme}-${width}-3-bubble`);
  // Lebar kolom: pesan, dock/goal, dan composer chat memakai satu token
  const widths = await ev(`(() => { const tok = parseFloat(getComputedStyle(document.documentElement).fontSize) * 48; const col = document.querySelector("[data-chat-column]").getBoundingClientRect().width; const comp = [...document.querySelectorAll("[data-chat-composer] .composer-shell")].find((el) => !el.closest("[data-side-chat]")).getBoundingClientRect().width; return { tok, col, comp }; })()`);
  check("kolom pesan dan composer utama tidak melebihi --chat-column-width", widths.col <= widths.tok + 1 && widths.comp <= widths.tok + 1, JSON.stringify(widths));
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {}); // jendela lain boleh mencuri fokus OS (N14b-50)
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  // Boot membuka "/" lalu <Navigate> ke /setup setelah status setup datang. Hash chat yang diset sebelum itu ditimpa jadi #/setup dan Page.reload memuat setup, bukan chat (R7 goyah).
  const booted = await waitFor(() => ev(`location.hash.startsWith("#/setup") || location.hash.startsWith("#/chat")`), 30_000);
  if (!booted) throw new Error("boot belum meninggalkan '/' (redirect awal)");
  if (!process.env.WORKS_ONLY_R7 && !process.env.WORKS_ONLY_R6) for (const theme of ["dark", "light"]) await run(theme);
  if (!process.env.WORKS_ONLY_R6) for (const theme of ["dark", "light"]) for (const width of [1280, 1600]) await runStrip(theme, width);
  if (!process.env.WORKS_ONLY_R7) for (const theme of ["dark", "light"]) for (const width of [1280, 1712]) await runR6(theme, width);
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
