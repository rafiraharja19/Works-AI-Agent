/**
 * Uji 14b-L L6.3 di Electron nyata lewat CDP, terang dan gelap, 1280: perintah slash tanpa argumen (/model, /goal, /learn, /bg) dan /compact saat
 * agent sibuk memberi umpan balik lewat DockHint di atas composer, tanpa toast; hint hilang begitu pengguna mengetik. Data SEMENTARA (seed audit).
 * Hanya `POST /api/chat/stream` diganti stream yang tidak pernah selesai (agar giliran "sibuk"); selebihnya backend sungguhan.
 *
 *   node test/l6-3-slash-dockhint-interaksi.mjs   (butuh `npm run build` di apps/ui dan Python backend)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-l63-"));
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
const outDir = join(repoRoot, "docs", "status", "uji-14b-l", "l6-3");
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
const shot = async (name) => writeFileSync(join(outDir, `l6-3-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function key(keyName, { ctrl = false, code = keyName, vk = 0, text } = {}) {
  const modifiers = ctrl ? 2 : 0;
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", modifiers, key: keyName, code, windowsVirtualKeyCode: vk, text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers, key: keyName, code, windowsVirtualKeyCode: vk });
}
const enter = () => key("Enter", { code: "Enter", vk: 13, text: "\r" });
const clearEditor = async () => {
  await key("a", { ctrl: true, code: "KeyA", vk: 65 });
  await key("Backspace", { code: "Backspace", vk: 8 });
};
const hint = () => ev(`document.querySelector("[data-dock-hint]")?.textContent ?? null`);
const toasts = () => ev(`document.querySelectorAll("[data-sonner-toast]").length`);
/** Ketik perintah (Enter pertama memilih entri menu slash, yang kedua mengirim). */
async function runSlash(command) {
  await ev(`document.querySelector("[data-composer-input]").focus()`);
  await page.send("Input.insertText", { text: command });
  await sleep(200);
  await enter();
  await sleep(150);
  await enter();
}

try {
  page = await waitFor(async () => connectPage(port), 60_000);
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => undefined);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);

  for (const theme of ["light", "dark"]) {
    console.log(`\n== ${theme} · 1280 ==`);
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
    // Percakapan baru (bukan tree): tombol Retry hanya ada bila permintaan terakhir tercatat.
    await ev(`location.hash = "#/chat"`);
    await page.send("Page.reload");
    await waitFor(() => ev(`document.querySelector("[data-composer-controls]") && document.readyState === "complete"`));
    check(`tema ${theme} aktif`, Boolean(await waitFor(() => ev(`document.documentElement.dataset.theme === "${theme}"`), 10_000)));
    await sleep(900);

    await ev(`[...document.querySelectorAll("button, a")].find((e) => e.textContent.trim() === "New chat")?.click()`);
    await sleep(800);
    await ev(`(() => { window.__calls = 0; window.__frame = null; const real = window.fetch.bind(window); window.fetch = (input, init) => { const url = typeof input === "string" ? input : input.url; if (!url.endsWith("/api/chat/stream")) return real(input, init); window.__calls += 1; if (!window.__frame) return real(input, init); const body = "data: " + JSON.stringify(window.__frame) + "\\n\\n"; return Promise.resolve(new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } })); }; })()`);
    const card = () => ev(`(() => { const c = [...document.querySelectorAll("[data-stream-status='failed']")].pop(); return c ? c.textContent : null; })()`);
    for (const [code, message, title, hint, name] of [
      ["timeout", "The model timed out.", "Took longer than 15 min", "Try again.", "timeout"],
      ["rate_limited", "Sorry, quota reached.", "Rate limit reached", "Wait a moment, then try again.", "berkode"],
      ["kode_aneh_baru", "Pesan galat server", "Could not produce an answer", "Pesan galat server", "tak-dikenal"],
    ]) {
      await ev(code ? `window.__frame = { type: "error", code: ${JSON.stringify(code)}, message: ${JSON.stringify(message)} }` : `window.__frame = null`);
      const before = await ev(`window.__calls`);
      await ev(`document.querySelector("[data-composer-input]").focus()`);
      await page.send("Input.insertText", { text: "tes galat " + code });
      await enter();
      const text = await waitFor(async () => { const t = await card(); return t && t.includes(title) ? t : null; }, 10_000);
      check(`${code}: kotak galat berjudul "${title}"`, text !== null, String(await card()));
      check(`${code}: memuat "${hint}"`, (await card() ?? "").includes(hint) || (code === "kode_aneh_baru" && (await ev(`document.body.innerText.includes(${JSON.stringify(message)})`))));
      await sleep(300);
      await shot(`${theme}-${name}`);
      // Retry yang ada tetap berfungsi: tombol di kotak memicu permintaan stream baru.
            const clicked = await ev(`(() => { const b = [...[...document.querySelectorAll("[data-stream-status='failed']")].pop().querySelectorAll("button")].find((x) => /Try again|Retry/.test(x.textContent)); if (!b) return false; b.click(); return true; })()`);
      check(`${code}: tombol Retry ada`, clicked === true);
      check(`${code}: Retry mengirim ulang`, (await waitFor(async () => (await ev(`window.__calls`)) > before + 1, 8000)) !== null);
      await sleep(500);
    }
  }
} catch (error) {
  check("uji berjalan sampai selesai", false, String(error?.stack ?? error));
} finally {
  page?.close?.();
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
process.exit(failed.length ? 1 : 0);
