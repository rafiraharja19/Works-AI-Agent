/**
 * 38.2a bukti Electron: chip perintah di editor composer, keyboard sungguhan (CDP), backend asli + model tiruan; light + dark.
 *   node apps/desktop/test/38-2a-chip-interaksi.mjs [folder-screenshot] [folder-frame-gif]
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage, waitForStableBox } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "chip-editor");
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-38-2a-"));

// Model tiruan openai_compat: jawaban chat tetap; tebakan "next prompt" dipilih dari pesan pengguna di ringkasan.
const sent = [];
const mockLlm = createServer(async (req, res) => {
  if (req.method === "GET" && (req.url ?? "").includes("/models")) {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ object: "list", data: [{ id: "qwen-local-382a", object: "model" }] }));
    return;
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString("utf8");
  let body = {};
  try {
    body = JSON.parse(raw);
  } catch {
    body = {};
  }
  const content = "I checked the files. Everything is in place.";
  sent.push({ stream: Boolean(body.stream), raw });
  const model = body.model || "qwen-local-382a";
  if (!body.stream) {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ id: "c1", object: "chat.completion", model, choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }], usage: { prompt_tokens: 4, completion_tokens: 4 } }));
    return;
  }
  res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache", Connection: "keep-alive" });
  res.write(`data: ${JSON.stringify({ id: "c1", object: "chat.completion.chunk", model, choices: [{ index: 0, delta: { content }, finish_reason: "stop" }], usage: { prompt_tokens: 4, completion_tokens: 4 } })}\n\n`);
  res.write("data: [DONE]\n\n");
  res.end();
});
await new Promise((resolve) => mockLlm.listen(0, "127.0.0.1", resolve));
const mockPort = mockLlm.address().port;

execFileSync(
  python,
  ["-c", `
import os, sys
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
import provider_router
db.reset()
db.execute("UPDATE providers SET enabled = 0")
provider_router.upsert_provider("ollama", "openai_compat", "Ollama", f"http://127.0.0.1:${mockPort}/v1", None, True)
provider_router.upsert_model("qwen-local-382a", "ollama", "qwen-local-382a", {"tools": True})
for role in ("agent_step", "light", "balanced", "deep", "vision", "subagent", "default"):
    provider_router.set_role_route(role, ["qwen-local-382a"])
db.close()
`],
  { stdio: "pipe", env: { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" } },
);

const port = await freePort();
const env = {
  ...process.env,
  WORKS_DATA_DIR: dataDir,
  WORKS_DEBUG_PORT: String(port),
  WORKS_PYTHON: python,
  WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"),
  NO_PROXY: "127.0.0.1,localhost",
};
delete env.ELECTRON_RUN_AS_NODE;

const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const ev = (expr) => page.evaluate(expr);
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? "OK   " : "GAGAL"} ${name}${detail && !ok ? ` — ${detail}` : ""}`);
};

const shot = async (name) => {
  await sleep(350); // transisi composer 180 ms + pudar teks saran
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
};

async function waitFor(fn, timeout = 25_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {
      /* ulangi */
    }
    await sleep(120);
  }
  return null;
}

const chatTab = { id: "t0", kind: "chat", title: "t0", isPinned: false, color: null, status: "idle", providerId: "anthropic" };
const LAYOUT = { version: 1, root: { type: "leaf", groupId: "g0" }, groups: { g0: { id: "g0", tabs: [chatTab], activeTabId: "t0", recentTabIds: ["t0"] } }, activeGroupId: "g0", preset: "1", filledGroupId: null };

/** Muat ulang ke New chat kosong (saran hanya untuk giliran yang selesai selama aplikasi berjalan). */
async function openNewChat({ theme, width, height = 800, touch = false }) {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await page.send("Emulation.setTouchEmulationEnabled", { enabled: touch });
  await ev(`(() => {
    window.__worksReloading = true;
    localStorage.setItem("works.theme", ${JSON.stringify(theme)});
    window.works.desktop.setTheme(${JSON.stringify(theme)});
    localStorage.setItem("works.sidebarRail", ${JSON.stringify(width < 900 ? "1" : "0")});
    localStorage.setItem("works.sidebarCollapsed", "0");
    localStorage.setItem("works.workspaceLayout.v1:umum", ${JSON.stringify(JSON.stringify(LAYOUT))});
    location.hash = "#/chat";
    location.reload();
  })()`);
  await waitFor(() => ev(`!window.__worksReloading && document.readyState === "complete" && !!document.querySelector(".composer-shell [data-composer-input]")`));
  await waitForStableBox(page, ".composer-shell");
}

const center = (selector) => ev(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
const clickAt = async (p) => {
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x: p.x, y: p.y, button: "left", clickCount: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: p.x, y: p.y, button: "left", clickCount: 1 });
};
const click = async (selector) => {
  const p = await waitFor(() => center(selector), 10_000);
  if (!p) return false;
  await clickAt(p);
  await sleep(300);
  return true;
};
const key = async (name, code, modifiers = 0) => {
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: name, code: name, windowsVirtualKeyCode: code, modifiers });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: name, code: name, windowsVirtualKeyCode: code, modifiers });
  await sleep(250);
};


const EDITOR = ".composer-shell [data-composer-input]";
const framesDir = process.argv[3];

/** Ketik seperti keyboard: satu keydown + teks per karakter. */
async function typeKeys(text, onKey) {
  for (const char of text) {
    await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: char, text: char, unmodifiedText: char });
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: char });
    await sleep(40);
    if (onKey) await onKey();
  }
  await sleep(200);
}
const BACKSPACE = () => key("Backspace", 8);
const LEFT = (shift = false) => key("ArrowLeft", 37, shift ? 8 : 0);
const RIGHT = (shift = false) => key("ArrowRight", 39, shift ? 8 : 0);
const HOME = () => key("Home", 36);
const DEL = () => key("Delete", 46);
const UNDO = () => key("z", 90, 2);
const SHIFT_ENTER = async () => {
  const event = { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, modifiers: 8 };
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", ...event, text: "\r", unmodifiedText: "\r" });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", ...event });
  await sleep(250);
};

const state = () => ev(`(() => {
  const editor = document.querySelector(${JSON.stringify(EDITOR)});
  const chip = editor.querySelector("[data-composer-chip]");
  const read = (node) => node.nodeType === 3 ? node.data : node.dataset?.composerChip ?? (node.tagName === "BR" ? "" : [...node.childNodes].map(read).join(""));
  const selection = getSelection();
  let range = null;
  if (selection.rangeCount && editor.contains(selection.anchorNode)) {
    const at = (node, offset) => { const r = document.createRange(); r.setStart(editor, 0); r.setEnd(node, offset); return read(r.cloneContents()).length; };
    const r = selection.getRangeAt(0);
    range = [at(r.startContainer, r.startOffset), at(r.endContainer, r.endOffset)];
  }
  const box = (e) => e.getBoundingClientRect();
  return {
    value: read(editor), chip: chip && chip.textContent, chips: editor.querySelectorAll("[data-composer-chip]").length, range,
    menu: !!document.querySelector('.composer-shell [role="listbox"], [role="listbox"][aria-label="Commands"]'),
    composer: document.querySelector(".composer-shell").dataset.composerState,
    lines: Math.round(box(editor).height), chipBox: chip && { w: Math.round(box(chip).width), h: Math.round(box(chip).height) },
    theme: document.documentElement.dataset.theme, bg: getComputedStyle(document.body).backgroundColor,
    overflow: document.documentElement.scrollWidth - innerWidth,
  };
})()`);

/** Kontras teks chip terhadap latar gabungan (latar leluhur + latar chip) lewat kanvas. */
const contrast = () => ev(`(() => {
  const chip = document.querySelector(${JSON.stringify(EDITOR)} + " [data-composer-chip]");
  const chain = []; for (let e = chip; e; e = e.parentElement) chain.unshift(getComputedStyle(e).backgroundColor);
  const c = document.createElement("canvas"); c.width = c.height = 1; const g = c.getContext("2d", { willReadFrequently: true });
  const paint = (color) => { g.fillStyle = color; g.fillRect(0, 0, 1, 1); };
  const lum = () => { const [r, gr, b] = [...g.getImageData(0, 0, 1, 1).data].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * gr + 0.0722 * b; };
  paint("#fff"); chain.forEach(paint); const back = lum(); paint(getComputedStyle(chip).color); const fore = lum();
  return Math.round(((Math.max(back, fore) + 0.05) / (Math.min(back, fore) + 0.05)) * 100) / 100;
})()`);

/** Salin/potong/tempel lewat event sintetis: clipboard OS milik pemilik tidak disentuh. */
const clip = (type, text) => ev(`(() => {
  const data = new DataTransfer(); ${text === undefined ? "" : `data.setData("text/plain", ${JSON.stringify(text)}); data.setData("text/html", "<b>x</b>");`}
  document.querySelector(${JSON.stringify(EDITOR)}).dispatchEvent(new ClipboardEvent(${JSON.stringify(type)}, { clipboardData: data, bubbles: true, cancelable: true }));
  return data.getData("text/plain");
})()`);

async function clearComposer() {
  await ev(`document.querySelector(${JSON.stringify(EDITOR)}).focus()`);
  await ev(`getSelection().selectAllChildren(document.querySelector(${JSON.stringify(EDITOR)}))`);
  await BACKSPACE();
}

async function behaviour(tag) {
  let s;
  await typeKeys("/goal");
  s = await state();
  check(`${tag} "/goal" tanpa spasi masih teks`, s.chips === 0 && s.value === "/goal", JSON.stringify(s));
  await typeKeys(" ");
  s = await state();
  check(`${tag} spasi: menjadi chip, nilai tetap "/goal "`, s.chips === 1 && s.value === "/goal " && s.chip === "Command: goal" && s.range?.[0] === 6, JSON.stringify(s));
  await typeKeys("fix");
  s = await state();
  check(`${tag} mengetik di belakang chip`, s.value === "/goal fix" && s.chips === 1 && s.range?.[0] === 9, JSON.stringify(s));
  check(`${tag} kontras teks chip >= 4,5`, (await contrast()) >= 4.5, String(await contrast()));
  for (let i = 0; i < 3; i += 1) await LEFT();
  s = await state();
  check(`${tag} panah kiri sampai tepat di belakang chip`, s.range?.[0] === 6 && s.range[1] === 6, JSON.stringify(s));
  await LEFT();
  s = await state();
  check(`${tag} satu panah kiri melewati chip`, s.range?.[0] === 0 && s.range[1] === 0, JSON.stringify(s));
  await RIGHT();
  s = await state();
  check(`${tag} satu panah kanan melewati chip`, s.range?.[0] === 6, JSON.stringify(s));
  await LEFT(true);
  s = await state();
  check(`${tag} Shift+kiri memilih chip utuh`, s.range?.[0] === 0 && s.range[1] === 6, JSON.stringify(s));
  const copied = await clip("copy");
  check(`${tag} salin menghasilkan teks perintah`, copied === "/goal ", JSON.stringify(copied));
  await RIGHT();
  await BACKSPACE();
  s = await state();
  check(`${tag} satu Backspace menghapus chip`, s.chips === 0 && s.value === "fix" && s.range?.[0] === 0, JSON.stringify(s));
  await UNDO();
  s = await state();
  check(`${tag} urungkan mengembalikan chip`, s.chips === 1 && s.value === "/goal fix", JSON.stringify(s));
  await key("y", 89, 2);
  s = await state();
  check(`${tag} ulangi menghapusnya lagi`, s.chips === 0 && s.value === "fix", JSON.stringify(s));
  await UNDO();
  await HOME();
  s = await state();
  check(`${tag} Home: caret di depan chip`, s.range?.[0] === 0, JSON.stringify(s));
  await DEL();
  s = await state();
  check(`${tag} satu Delete menghapus chip`, s.value === "fix" && s.chips === 0, JSON.stringify(s));
  await UNDO();
  await HOME();
  await typeKeys("x");
  s = await state();
  check(`${tag} teks di depan chip: kembali teks biasa`, s.chips === 0 && s.value === "x/goal fix", JSON.stringify(s));
  await BACKSPACE();
  s = await state();
  check(`${tag} dihapus lagi: chip kembali`, s.chips === 1 && s.value === "/goal fix", JSON.stringify(s));

  // Klik chip memilihnya utuh.
  await click(`${EDITOR} [data-composer-chip]`);
  s = await state();
  check(`${tag} klik memilih chip utuh`, s.range?.[0] === 0 && s.range[1] === 6, JSON.stringify(s));
  await BACKSPACE();
  s = await state();
  check(`${tag} chip terpilih + Backspace`, s.value === "fix", JSON.stringify(s));

  // Ketik habis argumen lalu Backspace beruntun sampai kosong.
  await clearComposer();
  await typeKeys("/goal a");
  await key("Escape", 27);
  await BACKSPACE();
  s = await state();
  check(`${tag} Backspace argumen menyisakan chip`, s.value === "/goal " && s.chips === 1, JSON.stringify(s));
  await BACKSPACE();
  s = await state();
  check(`${tag} Backspace berikutnya mengosongkan kolom`, s.value === "" && s.chips === 0, JSON.stringify(s));

  // IME di samping chip.
  await typeKeys("/goal ");
  await page.send("Input.imeSetComposition", { text: "に", selectionStart: 1, selectionEnd: 1 });
  await page.send("Input.imeSetComposition", { text: "にほ", selectionStart: 2, selectionEnd: 2 });
  await page.send("Input.insertText", { text: "日本" });
  await sleep(300);
  s = await state();
  check(`${tag} IME di belakang chip`, s.value === "/goal 日本" && s.chips === 1 && s.range?.[0] === 8, JSON.stringify(s));

  // Tempel banyak baris + HTML, potong, pilih semua lalu hapus.
  await clearComposer();
  await typeKeys("/goal ");
  await clip("paste", "one\r\ntwo");
  await sleep(300);
  s = await state();
  check(`${tag} tempel dua baris (HTML diabaikan)`, s.value === "/goal one\ntwo" && s.chips === 1, JSON.stringify(s));
  await ev(`getSelection().selectAllChildren(document.querySelector(${JSON.stringify(EDITOR)}))`);
  const cut = await clip("cut");
  await sleep(300);
  s = await state();
  check(`${tag} potong semua`, cut === "/goal one\ntwo" && s.value === "", JSON.stringify({ cut, s }));

  // Daftar otomatis di bawah chip.
  await typeKeys("/goal plan");
  await SHIFT_ENTER();
  await typeKeys("- one");
  await SHIFT_ENTER();
  await key("Tab", 9);
  s = await state();
  check(`${tag} daftar otomatis dan tingkat di bawah chip`, s.value === "/goal plan\n  - one\n     - " && s.chips === 1, JSON.stringify(s));

  await clearComposer();
  await typeKeys("/goals fix");
  s = await state();
  check(`${tag} perintah tidak dikenal tetap teks`, s.chips === 0, JSON.stringify(s));
  await clearComposer();
  await typeKeys("say /goal fix");
  s = await state();
  check(`${tag} di tengah kalimat tetap teks`, s.chips === 0, JSON.stringify(s));
  await clearComposer();
}

/** Garis dasar nama chip vs teks sebelahnya, dan tinggi kotak dengan vs tanpa chip. */
const metrics = () => ev(`(() => {
  const chip = document.querySelector(${JSON.stringify(EDITOR)} + " [data-composer-chip]");
  const probe = () => { const p = document.createElement("span"); p.style.cssText = "display:inline-block;width:0;height:0"; return p; };
  const inside = probe(), outside = probe();
  chip.querySelector("[data-composer-chip-name]").append(inside); chip.after(outside);
  const baseline = Math.abs(inside.getBoundingClientRect().bottom - outside.getBoundingClientRect().bottom);
  inside.remove(); outside.remove();
  return { baseline, height: chip.getBoundingClientRect().height };
})()`);
const editorHeight = () => ev(`document.querySelector(${JSON.stringify(EDITOR)}).getBoundingClientRect().height`);

async function alignment(tag) {
  for (const size of ["md", "xs", "lg"]) {
    await ev(`(() => { const d = document.documentElement; ${size === "md" ? "d.removeAttribute('data-text-size')" : `d.dataset.textSize = "${size}"`}; })()`);
    for (const lines of [1, 2]) {
      const heights = [];
      for (const first of ["goal fix", "/goal fix"]) {
        await clearComposer();
        await typeKeys(first);
        if (lines === 2) { await SHIFT_ENTER(); await typeKeys("more"); }
        heights.push(await editorHeight());
      }
      check(`${tag} teks ${size}, ${lines} baris: tinggi sama dengan dan tanpa chip`, Math.abs(heights[0] - heights[1]) < 0.5, JSON.stringify(heights));
    }
    const m = await metrics();
    check(`${tag} teks ${size}: nama chip sejajar garis dasar`, m.baseline <= 0.5, JSON.stringify(m));
  }
  await ev(`document.documentElement.removeAttribute("data-text-size")`);
  await clearComposer();
}

/** Perbandingan 2x: chip lama 24 px (gaya disuntik ulang) dan chip sekarang. */
const OLD_CHIP = `.composer-input [data-composer-chip]{height:24px!important;gap:5px!important;padding:0 8px 0 6px!important;font-size:inherit!important;vertical-align:middle!important}
.composer-input [data-composer-chip] svg{width:14px!important;height:14px!important}
.composer-input [data-composer-chip-name]{align-self:center!important;line-height:22px!important}`;
async function compare(theme) {
  await clearComposer();
  await typeKeys("/goal fix the failing tests");
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 2, mobile: false });
  await waitForStableBox(page, ".composer-shell");
  for (const old of [true, false]) {
    if (old) await ev(`(() => { const s = document.createElement("style"); s.id = "old-chip"; s.textContent = ${JSON.stringify(OLD_CHIP)}; document.head.append(s); })()`);
    else await ev(`document.getElementById("old-chip").remove()`);
    await sleep(300);
    const clip = await ev(`(() => { const r = document.querySelector(${JSON.stringify(EDITOR)}).getBoundingClientRect(); return { x: r.left - 8, y: r.top - 4, width: 300, height: 44, scale: 1 }; })()`);
    check(`${theme} banding: tinggi chip ${old ? 24 : 20}`, (await metrics()).height === (old ? 24 : 20), JSON.stringify(await metrics()));
    const { data } = await page.send("Page.captureScreenshot", { format: "png", clip });
    writeFileSync(join(framesDir, `banding-${theme}-${old ? "24" : "20"}.png`), Buffer.from(data, "base64"));
  }
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await clearComposer();
}

/** Keadaan yang difoto: chip di awal, argumen dua baris, chip terpilih. */
async function shots(tag, where) {
  await clearComposer();
  await typeKeys("/goal fix the failing tests");
  await waitForStableBox(page, ".composer-shell");
  let s = await state();
  check(`${tag} ${where} chip di awal, tanpa gulir datar`, s.chips === 1 && s.overflow <= 0 && s.chipBox.h === 20, JSON.stringify(s));
  await shot(`${tag}-${where}-1-chip`);
  await typeKeys(" in the composer, then update the changelog with every fix we made today and keep the screenshots up to date for both themes and both widths");
  await waitForStableBox(page, ".composer-shell");
  s = await state();
  check(`${tag} ${where} argumen panjang membungkus`, s.chips === 1 && s.lines >= 56 && s.overflow <= 0, JSON.stringify(s));
  await shot(`${tag}-${where}-2-panjang`);
  await HOME();
  await key("Home", 36, 2);
  await RIGHT(true);
  s = await state();
  check(`${tag} ${where} chip terpilih`, s.range?.[0] === 0 && s.range[1] === 6, JSON.stringify(s));
  await shot(`${tag}-${where}-3-terpilih`);
  await clearComposer();
}

async function recordGif() {
  mkdirSync(framesDir, { recursive: true });
  await clearComposer();
  await waitForStableBox(page, ".composer-shell");
  const rect = await ev(`(() => { const r = document.querySelector(".composer-shell").getBoundingClientRect(); return { x: r.left - 8, y: r.bottom - 148, width: r.width + 16, height: 156, scale: 1 }; })()`);
  let n = 0;
  const frame = async () => {
    const { data } = await page.send("Page.captureScreenshot", { format: "png", clip: rect });
    writeFileSync(join(framesDir, `${String(n++).padStart(3, "0")}.png`), Buffer.from(data, "base64"));
  };
  await frame();
  await typeKeys("/goal ", frame);
  await key("Escape", 27);
  await frame();
  await typeKeys("fix tests", frame);
  for (let i = 0; i < 9; i += 1) { await LEFT(); }
  await frame(); await LEFT(); await frame(); await RIGHT(); await frame();
  await BACKSPACE(); await frame();
  await UNDO(); await frame();
  await LEFT(true); await frame();
  await BACKSPACE(); await frame();
}

try {
  page = await waitForPage(port, { timeout: 90_000 });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const backgrounds = {};

  for (const theme of ["light", "dark"]) {
    for (const [width, height] of [[1280, 800], [720, 800], [720, 600]]) {
      const tag = height === 800 ? `${theme}-${width}` : `${theme}-${width}x${height}`;
      console.log(`\n=== ${tag} ===`);
      await openNewChat({ theme, width, height });
      let s = await state();
      backgrounds[theme] = s.bg;
      check(`${tag} tema terpasang`, s.theme === theme, JSON.stringify(s));
      await ev(`document.querySelector(${JSON.stringify(EDITOR)}).focus()`);
      await shots(tag, "new-chat");
      if (height === 600) continue;
      if (width === 1280) await behaviour(tag);
      if (width === 1280) await alignment(tag);
      if (width === 1280 && framesDir) await compare(theme);
      if (width === 1280 && theme === "light" && framesDir) await recordGif();

      // Percakapan: draf ber-chip tetap terbuka saat fokus pergi; kosong = terlipat.
      await clearComposer();
      await typeKeys("List the files");
      await key("Enter", 13);
      await waitFor(() => ev(`!!document.querySelector("[data-workspace-tab-bar]") && document.body.textContent.includes("Everything is in place")`), 30_000);
      await waitForStableBox(page, ".composer-shell");
      await ev(`document.querySelector(${JSON.stringify(EDITOR)}).focus()`);
      await shots(tag, "chat");
      await typeKeys("/goal fix tests");
      await click("[data-workspace-tab-bar]");
      await waitForStableBox(page, ".composer-shell");
      s = await state();
      check(`${tag} fokus pergi: chip tetap, composer terbuka`, s.chips === 1 && s.composer === "open", JSON.stringify(s));
      await shot(`${tag}-chat-4-fokus-pergi`);
      await clearComposer();
      await click("[data-workspace-tab-bar]");
      await waitFor(() => ev(`document.querySelector(".composer-shell").dataset.composerState === "collapsed"`), 10_000);
      await waitForStableBox(page, ".composer-shell");
      s = await state();
      check(`${tag} kosong: terlipat seperti biasa`, s.composer === "collapsed" && s.chips === 0, JSON.stringify(s));
      await shot(`${tag}-chat-5-terlipat`);
    }
  }
  check("latar terang dan gelap berbeda", backgrounds.light && backgrounds.light !== backgrounds.dark, JSON.stringify(backgrounds));
} catch (error) {
  console.error(error);
  check("skrip tidak galat", false, String(error));
} finally {
  mockLlm.close();
  try { page?.close?.(); } catch {}
  killProcessTree(electron);
  await sleep(1500);
  try { rmSync(dataDir, { recursive: true, force: true }); } catch {}
  const bad = results.filter((r) => !r.ok).length;
  console.log(`\nTotal cek: ${results.length}, gagal: ${bad}`);
  process.exit(bad ? 1 : 0);
}
