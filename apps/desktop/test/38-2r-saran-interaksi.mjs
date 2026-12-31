/**
 * 38.2r bukti Electron: saran pesan di composer dan tombol mode ikon saja saat terlipat (backend asli, model tiruan); light + dark.
 *   node apps/desktop/test/38-2r-saran-interaksi.mjs docs/design/screenshots/saran-composer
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
const outDir = process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "saran-composer");
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-38-2r-"));

const SHORT = "Run the tests for the files we changed";
const LONG = "Run the full test suite again and then update the changelog with every fix we made today please";

// Model tiruan openai_compat: jawaban chat tetap; tebakan "next prompt" dipilih dari pesan pengguna di ringkasan.
const sent = [];
const mockLlm = createServer(async (req, res) => {
  if (req.method === "GET" && (req.url ?? "").includes("/models")) {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ object: "list", data: [{ id: "qwen-local-382r", object: "model" }] }));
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
  const guess = raw.includes("<conversation>");
  const content = guess ? (raw.includes("Explain the build") ? LONG : raw.includes("Say goodbye") ? "NONE" : SHORT) : "I checked the files. Everything is in place.";
  sent.push({ guess, stream: Boolean(body.stream) });
  const model = body.model || "qwen-local-382r";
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
from store import app_settings, db
import provider_router
db.reset()
app_settings.update_ui_settings({"suggest_next_message": True})  # bawaan mati (SP-1)
db.execute("UPDATE providers SET enabled = 0")
provider_router.upsert_provider("ollama", "openai_compat", "Ollama", f"http://127.0.0.1:${mockPort}/v1", None, True)
provider_router.upsert_model("qwen-local-382r", "ollama", "qwen-local-382r", {"tools": True})
for role in ("agent_step", "light", "balanced", "deep", "vision", "subagent", "default"):
    provider_router.set_role_route(role, ["qwen-local-382r"])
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
async function openNewChat({ theme, width, touch = false }) {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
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

const state = () => ev(`(() => {
  const s = document.querySelector(".composer-shell");
  const mode = s.querySelector("[data-mode-picker]");
  const editor = s.querySelector("[data-composer-input]");
  const text = s.querySelector("[data-suggestion-text]");
  const badge = s.querySelector('button[aria-label="Use suggestion"]');
  const shown = (e) => Boolean(e && e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && e.getBoundingClientRect().width > 0);
  const box = (e) => e.getBoundingClientRect();
  return {
    composer: s.dataset.composerState, width: Math.round(box(s).width), height: Math.round(box(s).height),
    mode: mode && { label: mode.getAttribute("aria-label"), title: mode.getAttribute("title"), text: mode.textContent, width: Math.round(box(mode).width), color: getComputedStyle(mode).color, bg: getComputedStyle(mode).backgroundColor },
    value: editor.textContent, described: document.getElementById(editor.getAttribute("aria-describedby") ?? "")?.textContent ?? "",
    ghost: text?.textContent ?? null, ghostShown: shown(text), truncated: Boolean(text && text.scrollWidth > text.clientWidth),
    badge: shown(badge) ? { text: badge.textContent, inside: box(badge).right <= box(s).right && box(badge).left >= box(s).left } : null,
    model: shown(s.querySelector("[data-model-picker]")), mic: shown(s.querySelector("[data-composer-mic]")),
    theme: document.documentElement.dataset.theme, bg: getComputedStyle(document.body).backgroundColor,
    overflow: document.documentElement.scrollWidth - innerWidth,
  };
})()`);

const chatCalls = () => sent.filter((s) => s.stream).length;
const guesses = () => sent.filter((s) => s.guess).length;

/** Kirim pesan pertama di New chat, tunggu jawaban selesai dan composer melipat. */
async function turn(text, { expectGhost = true, stayFocused = false, expectGuess = true } = {}) {
  const before = guesses();
  const calls = chatCalls();
  await ev(`document.querySelector(".composer-shell [data-composer-input]").focus()`);
  await page.send("Input.insertText", { text });
  await sleep(200);
  if (stayFocused) await key("Enter", 13); // alur nyata: kirim dengan Enter, fokus tetap di kolom yang melipat
  else await click('.composer-shell button[type="submit"]');
  await waitFor(() => (expectGuess ? guesses() > before : chatCalls() > calls), 30_000);
  if (expectGhost) await waitFor(() => ev(`!!document.querySelector(".composer-shell [data-suggestion-text]")`), 15_000);
  else await sleep(1500);
  if (!stayFocused) await click("[data-workspace-tab-bar]");
  await waitFor(() => ev(`document.querySelector(".composer-shell").dataset.composerState === "collapsed"`), 10_000);
  await waitForStableBox(page, ".composer-shell");
}

const COLLAPSED_ICON = (s) => s.mode && s.mode.text === "" && s.mode.width <= 34 && s.mode.title === s.mode.label;

try {
  page = await waitForPage(port, { timeout: 90_000 });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const backgrounds = {};

  for (const theme of ["light", "dark"]) {
    for (const width of [1280, 720]) {
      const tag = `${theme}-${width}`;
      console.log(`\n=== ${tag} ===`);

      await openNewChat({ theme, width });
      await turn("List the files");
      let s = await state();
      backgrounds[theme] = s.bg;
      check(`${tag} tema terpasang`, s.theme === theme, JSON.stringify(s));
      check(`${tag} terlipat: saran redup, lencana Tab di dalam composer`, s.composer === "collapsed" && s.ghost === SHORT && s.ghostShown && s.badge?.text === "Tab" && s.badge.inside && s.value === "" && s.overflow <= 0, JSON.stringify(s));
      check(`${tag} terlipat: tombol mode hanya ikon, nama di tooltip dan label`, COLLAPSED_ICON(s) && s.mode.label === "Work mode: Manual", JSON.stringify(s.mode));
      check(`${tag} teks pembaca layar`, s.described === `Suggestion: ${SHORT}. Press Tab to use it.`, s.described);
      await shot(`${tag}-1-terlipat`);

      await click(".composer-shell [data-composer-strip-placeholder] [data-suggestion-text]");
      await waitForStableBox(page, ".composer-shell");
      s = await state();
      check(`${tag} klik kolom: terbuka, saran tetap redup, tidak diterima`, s.composer === "open" && s.ghost === SHORT && s.ghostShown && s.value === "" && s.mode.text === "Manual", JSON.stringify(s));
      await shot(`${tag}-2-terbuka`);

      const before = chatCalls();
      await key("Tab", 9);
      s = await state();
      check(`${tag} Tab: saran masuk ke kolom, tidak terkirim`, s.value === SHORT && s.ghost === null && chatCalls() === before, JSON.stringify(s));
      await shot(`${tag}-3-setelah-tab`);

      await openNewChat({ theme, width });
      await turn("Explain the build", { stayFocused: true });
      s = await state();
      check(`${tag} saran panjang terlipat: satu baris terpotong, lencana tetap terlihat`, s.composer === "collapsed" && s.ghost === LONG && s.badge?.inside && s.height < 70 && (width >= 900 || s.truncated) && s.overflow <= 0, JSON.stringify(s));
      await shot(`${tag}-4-panjang-terlipat`);
      await key("ArrowRight", 39);
      await waitForStableBox(page, ".composer-shell");
      s = await state();
      check(`${tag} panah kanan saat terlipat: terbuka, teks utuh`, s.composer === "open" && s.value === LONG, JSON.stringify(s));

      // Full access terkunci sebelum pesan pertama: kirim dulu, lalu pilih di percakapan.
      await openNewChat({ theme, width });
      await turn("List the files");
      await click(".composer-shell [data-mode-picker]");
      const full = await waitFor(() => ev(`(() => { const e = [...document.querySelectorAll('[role="menuitemradio"]')].find((n) => n.textContent.includes("Full access")); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, off: e.getAttribute("aria-disabled") === "true" }; })()`), 10_000);
      if (full && !full.off) {
        await clickAt(full);
        await sleep(400);
        await click("[data-workspace-tab-bar]");
        await waitFor(() => ev(`document.querySelector(".composer-shell").dataset.composerState === "collapsed"`), 10_000);
        await waitForStableBox(page, ".composer-shell");
        s = await state();
        check(`${tag} Full access terlipat: ikon saja dengan warna latar, saran tetap`, s.composer === "collapsed" && COLLAPSED_ICON(s) && s.mode.label === "Work mode: Full access" && s.mode.bg !== "rgba(0, 0, 0, 0)" && s.ghost === SHORT, JSON.stringify(s.mode));
        await shot(`${tag}-5-full-access`);
      } else check(`${tag} Full access bisa dipilih`, false, JSON.stringify(full));

      await openNewChat({ theme, width });
      await turn("Say goodbye", { expectGhost: false });
      s = await state();
      check(`${tag} tanpa saran: teks biasa, mode tetap ikon, model dan mikrofon tampil`, s.composer === "collapsed" && s.ghost === null && COLLAPSED_ICON(s) && s.model, JSON.stringify(s));
      await shot(`${tag}-6-tanpa-saran`);
    }

    // Lebar ponsel dengan layar sentuh (web remote): "Use", tanpa pemilih model dan mikrofon.
    await openNewChat({ theme, width: 420, touch: true });
    await turn("Explain the build");
    let s = await state();
    check(`${theme} sentuh 420: tombol Use, model dan mikrofon disembunyikan`, s.badge?.text === "Use" && s.badge.inside && !s.model && !s.mic && s.overflow <= 0, JSON.stringify(s));
    await shot(`${theme}-420-1-terlipat-use`);
    await click('.composer-shell button[aria-label="Use suggestion"]');
    await waitForStableBox(page, ".composer-shell");
    s = await state();
    check(`${theme} sentuh 420: Use mengisi kolom; model kembali`, s.value === LONG && s.composer === "open" && s.model, JSON.stringify(s));

    // Sakelar di Settings › Chat: mati = tidak ada permintaan sama sekali.
    const SWITCH = '[role="switch"][aria-label="Suggest next message"]';
    const checked = () => ev(`document.querySelector(${JSON.stringify(SWITCH)})?.getAttribute("aria-checked")`);
    const openSettings = async () => {
      await page.send("Emulation.setTouchEmulationEnabled", { enabled: false });
      await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
      await ev(`location.hash = "#/settings?section=chat"`);
      return waitFor(() => ev(`document.querySelector(${JSON.stringify(SWITCH)})?.disabled === false`), 15_000);
    };
    await openNewChat({ theme, width: 1280 });
    await openSettings();
    check(`${theme} Settings: sakelar nyala`, (await checked()) === "true");
    await shot(`${theme}-1280-7-settings`);
    await click(SWITCH);
    await waitFor(async () => (await checked()) === "false", 10_000);
    await openNewChat({ theme, width: 1280 });
    const before = guesses();
    await turn("List the files", { expectGhost: false, expectGuess: false });
    s = await state();
    check(`${theme} sakelar mati: tidak ada permintaan dan tidak ada saran`, guesses() === before && s.ghost === null, `${guesses() - before} ${s.ghost}`);
    await openSettings();
    await click(SWITCH);
    check(`${theme} Settings: sakelar nyala lagi`, await waitFor(async () => (await checked()) === "true", 10_000));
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
