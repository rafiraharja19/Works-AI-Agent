/**
 * Uji interaksi 4.2 (IconButton) di Electron nyata lewat CDP, terang dan gelap: ukuran/radius/warna tombol ikon halaman chat, hover, pressed.
 * Data seed SEMENTARA (WORKS_DATA_DIR). Foto: <P42_OUT>/p4-2-<P42_TAG>-<tema>-<keadaan>.png
 *
 *   P42_TAG=sesudah node test/p4-2-icon-button-interaksi.mjs   (butuh `npm run build` di apps/ui; P42_UI_DIR = dist lain bila perlu)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p42-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: process.env.P42_UI_DIR ?? join(repoRoot, "apps", "ui", "dist") };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const tag = process.env.P42_TAG ?? "sesudah";
const outDir = process.env.P42_OUT ?? join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
let page;
const ev = (expression) => page.evaluate(expression);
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
const shot = async (theme, name) => writeFileSync(join(outDir, `p4-2-${tag}-${theme}-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const move = (x, y) => page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none", buttons: 0 });
const BUTTONS = `[...document.querySelectorAll("button[data-variant='plain']")].filter((b) => b.getBoundingClientRect().width > 0)`;

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const id = await ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=5", { headers: { Authorization: "Bearer " + window.works.token } }); return (await r.json()).conversations[0].id; })()`);
  for (const theme of ["light", "dark"]) {
    console.log(`\n== tema ${theme} (${tag}) ==`);
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}), location.hash = "#/chat?c=${id}")`);
    await page.send("Page.reload");
    await waitFor(() => ev(`document.readyState === "complete" && ${BUTTONS}.length > 0`), 30_000);
    await sleep(1500);
    await shot(theme, "awal");
    const info = await ev(`${BUTTONS}.map((b) => { const r = b.getBoundingClientRect(); const c = getComputedStyle(b); return { label: b.getAttribute("aria-label"), w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, radius: c.borderTopLeftRadius, color: c.color, bg: c.backgroundColor, pressed: b.getAttribute("aria-pressed") }; })`);
    const tally = {};
    for (const i of info) tally[`${i.w}x${i.h}/${i.radius}`] = (tally[`${i.w}x${i.h}/${i.radius}`] ?? 0) + 1;
    console.log("  ukuran/radius:", JSON.stringify(tally));
    check(`${theme}: ada tombol ikon polos di halaman chat`, info.length > 0, `${info.length}`);
    check(`${theme}: ukuran hanya 28 atau 30 px (bukan 32)`, tag === "sebelum" || info.every((i) => [28, 30].includes(Math.round(i.w))), JSON.stringify(tally));
    const target = await ev(`(() => { const b = ${BUTTONS}.find((b) => b.getAttribute("aria-label") === "Collapse sidebar"); b.setAttribute("data-p42", ""); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, label: b.getAttribute("aria-label") }; })()`);
    await move(5, 5);
    await sleep(300);
    const before = await ev(`(() => { const c = getComputedStyle(document.querySelector("[data-p42]")); return { bg: c.backgroundColor, color: c.color }; })()`);
    console.log("  target", JSON.stringify(target));
    await move(target.x - 2, target.y);
    await move(target.x, target.y);
    await sleep(400);
    const after = await ev(`(() => { const c = getComputedStyle(document.querySelector("[data-p42]")); return { bg: c.backgroundColor, color: c.color, shadow: c.boxShadow, transform: c.transform }; })()`);
    console.log(`  hover "${target.label}": ${JSON.stringify(before)} -> ${JSON.stringify(after)}`);
    check(`${theme}: hover mengubah latar, teks, tanpa shadow/transform`, after.bg !== before.bg && after.color !== before.color && after.shadow === "none" && after.transform === "none");
    await shot(theme, "hover");
    await move(5, 5);
  }
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  page?.close();
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
