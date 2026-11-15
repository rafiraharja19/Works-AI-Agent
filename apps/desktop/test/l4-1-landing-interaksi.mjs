/**
 * Uji landing L4.1 di Electron nyata lewat CDP (data seed SEMENTARA): terang/gelap x motion normal/reduced.
 * Memeriksa lebar composer 768 + radius 20, tanpa kartu Can help/Limits, transisi composer turun + sapaan memudar
 * (diambil per frame), dan reduced motion tanpa animasi. Tangkapan layar ke WORKS_SHOT_DIR.
 *   node test/l4-1-landing-interaksi.mjs   (butuh `npm run build` di apps/ui dan Python backend)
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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");
const dataDir = mkdtempSync(join(tmpdir(), "works-l41-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
const outDir = process.env.WORKS_SHOT_DIR || join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
let page;
const ev = (e) => page.evaluate(e);
async function waitFor(fn, timeout = 20_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      /* ulangi */
    }
    await sleep(150);
  }
  return null;
}
const shot = async (name) => writeFileSync(join(outDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function key(k, { ctrl = false, shift = false, code = k, vk = 0, text } = {}) {
  const modifiers = (ctrl ? 2 : 0) | (shift ? 8 : 0);
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", modifiers, key: k, code, windowsVirtualKeyCode: vk, text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers, key: k, code, windowsVirtualKeyCode: vk });
}
const MOCK = `(() => {
  const real = window.fetch.bind(window);
  window.fetch = (i, init) => {
    const u = typeof i === "string" ? i : i.url;
    if (!u.endsWith("/api/chat/stream")) return real(i, init);
    const enc = new TextEncoder();
    const body = new ReadableStream({ start(c) { c.enqueue(enc.encode("data: " + JSON.stringify({ type: "done", message: "ok" }) + String.fromCharCode(10, 10))); c.close(); } });
    return Promise.resolve(new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } }));
  };
})()`;
const SAMPLER = `(() => {
  window.__t0 = performance.now();
  window.__frames = [];
  (function tick() {
    const c = document.querySelector("[data-chat-area] [data-chat-composer]");
    const g = [...document.querySelectorAll("h2")].find((h) => /What can I help/.test(h.textContent));
    window.__frames.push({ t: Math.round(performance.now() - window.__t0), top: c ? Math.round(c.getBoundingClientRect().top) : null, op: g ? +getComputedStyle(g).opacity : null });
    if (performance.now() - window.__t0 < 900) requestAnimationFrame(tick);
  })();
})()`;
async function toLanding(theme, motion) {
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.setItem("works.appearance", JSON.stringify({ motion: ${JSON.stringify(motion)} })), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  await ev(`location.hash = "#/chat"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-composer-controls]") && document.readyState === "complete"`));
  await sleep(900);
  for (let i = 0; i < 3; i++) {
    await key("o", { ctrl: true, shift: true, code: "KeyO", vk: 79 });
    if (await waitFor(() => ev(`!!document.querySelector("[data-composer-controls]") && /What can I help/.test(document.body.innerText)`), 4000)) break;
  }
  await sleep(600);
  await ev(MOCK);
}
async function suite(theme, motion) {
  const tag = `landing-${theme}-${motion}`;
  console.log(`\n== ${theme} · motion ${motion} ==`);
  await toLanding(theme, motion);
  const m = await ev(`(() => { const c = document.querySelector("[data-chat-composer]"); const s = c.querySelector(".composer-shell"); return { w: Math.round(s.getBoundingClientRect().width), r: getComputedStyle(s).borderTopLeftRadius, top: Math.round(c.getBoundingClientRect().top), canHelp: /Can help|Limits/i.test(document.body.innerText), mono: !!document.querySelector("[data-chat-area] .font-mono"), greet: /Hi there! What can I help with\\?/.test(document.body.innerText) }; })()`);
  check("composer landing 768 px, radius 20", m.w === 768 && m.r === "20px", JSON.stringify(m));
  check("sapaan ada; tanpa kartu Can help/Limits dan catatan mono", m.greet && !m.canHelp && !m.mono);
  await shot(`${tag}-1-awal`);
  await ev(`document.querySelector("[data-composer-input]").focus()`);
  await page.send("Input.insertText", { text: "Remind me to pay the bill on Friday" });
  await ev(SAMPLER);
  await key("Enter", { code: "Enter", vk: 13, text: "\r" });
  await sleep(1100);
  const frames = await ev(`window.__frames`);
  const tops = frames.filter((f) => f.top !== null).map((f) => f.top);
  const distinct = new Set(tops).size;
  const mid = tops.some((t) => t > Math.min(...tops) && t < Math.max(...tops));
  console.log("  frames:", frames.slice(0, 18).map((f) => `${f.t}ms top=${f.top} op=${f.op}`).join(" | "));
  if (motion === "reduced") check("reduced motion: composer langsung di posisi akhir, tanpa animasi", !mid, `top distinct=${distinct}`);
  else check("composer turun halus (posisi antara terukur)", mid, `top distinct=${distinct}`);
  await shot(`${tag}-2-pesan`);
}
try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1100, height: 760, deviceScaleFactor: 1, mobile: false });
  for (const theme of ["light", "dark"]) for (const motion of ["full", "reduced"]) await suite(theme, motion);
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
process.exit(failed.length ? 1 : 0);
