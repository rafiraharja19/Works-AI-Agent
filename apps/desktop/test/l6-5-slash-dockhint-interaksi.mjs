/**
 * Uji 14b-L L6.5 di Electron nyata lewat CDP, terang dan gelap, 1280: perintah slash tanpa argumen (/model, /goal, /learn, /bg) dan /compact saat
 * agent sibuk memberi umpan balik lewat DockHint di atas composer, tanpa toast; hint hilang begitu pengguna mengetik. Data SEMENTARA (seed audit).
 * Hanya `POST /api/chat/stream` diganti stream yang tidak pernah selesai (agar giliran "sibuk"); selebihnya backend sungguhan.
 *
 *   node test/l6-5-slash-dockhint-interaksi.mjs   (butuh `npm run build` di apps/ui dan Python backend)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-l65-"));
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
const outDir = join(repoRoot, "docs", "status", "uji-14b-l", "l6-5");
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
const shot = async (name) => writeFileSync(join(outDir, `l6-5-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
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
    const id = await ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const b = await r.json(); return b.conversations.find((c) => c.title === "Audit · ASCII diagram")?.id; })()`);
    await ev(`location.hash = "#/chat?c=${id}"`);
    await page.send("Page.reload");
    await waitFor(() => ev(`document.querySelector("[data-composer-controls]") && document.readyState === "complete"`));
    check(`tema ${theme} aktif`, Boolean(await waitFor(() => ev(`document.documentElement.dataset.theme === "${theme}"`), 10_000)));
    await sleep(900);

    for (const [command, text, name] of [
      ["/model", "Type a model name after /model", "model"],
      ["/goal", "Type a goal after /goal", "goal"],
      ["/learn", "Type a folder or URL after /learn", "learn"],
      ["/bg", "Type a task after /bg", "bg"],
    ]) {
      await runSlash(command);
      check(`${command} tanpa argumen: DockHint "${text}"`, (await waitFor(async () => (await hint()) === text, 5000)) !== null, String(await hint()));
      check(`${command}: tanpa toast`, (await toasts()) === 0);
      if (name === "model") await shot(`${theme}-model`);
      await page.send("Input.insertText", { text: "x" });
      check(`${command}: hint hilang saat mengetik`, (await waitFor(async () => (await hint()) === null, 3000)) !== null);
      await clearEditor();
    }

    // /compact saat sibuk: stream tidak pernah selesai, jadi giliran berjalan.
    await ev(`(() => { const real = window.fetch.bind(window); window.fetch = (input, init) => { const url = typeof input === "string" ? input : input.url; if (!url.endsWith("/api/chat/stream")) return real(input, init); return Promise.resolve(new Response(new ReadableStream({ start() {} }), { status: 200, headers: { "Content-Type": "text/event-stream" } })); }; })()`);
    await ev(`document.querySelector("[data-composer-input]").focus()`);
    await page.send("Input.insertText", { text: "tes sibuk" });
    await enter();
    check("giliran sibuk (tombol Stop answer tampil)", Boolean(await waitFor(() => ev(`!!document.querySelector("[aria-label='Stop answer']")`), 8000)));
    await runSlash("/compact");
    const wanted = "Wait for this answer to finish before compacting";
    check(`/compact sibuk: DockHint "${wanted}"`, (await waitFor(async () => (await hint()) === wanted, 5000)) !== null, String(await hint()));
    check("/compact sibuk: tanpa toast", (await toasts()) === 0);
    await shot(`${theme}-compact-sibuk`);
    await page.send("Input.insertText", { text: "x" });
    check("/compact sibuk: hint hilang saat mengetik", (await waitFor(async () => (await hint()) === null, 3000)) !== null);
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
