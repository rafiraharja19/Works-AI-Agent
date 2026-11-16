/**
 * Uji interaksi 8.1 (modal Settings) di Electron nyata lewat CDP: semua pane lewat nav dan URL lama, Esc, fokus terkunci/kembali, ukuran modal, terang+gelap, 1280/1712/1024.
 * Data seed SEMENTARA (WORKS_DATA_DIR). Foto: <P81_OUT>/p8-1-<P81_TAG>-<tema>-<keadaan>.png
 *
 *   P81_TAG=sesudah node test/p8-1-icon-button-interaksi.mjs   (butuh `npm run build` di apps/ui; P81_UI_DIR = dist lain bila perlu)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p81-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: process.env.P81_UI_DIR ?? join(repoRoot, "apps", "ui", "dist") };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const tag = process.env.P81_TAG ?? "sesudah";
const outDir = process.env.P81_OUT ?? join(here, "out", "shots");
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
const shot = async (theme, name) => writeFileSync(join(outDir, `p8-1-${tag}-${theme}-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const move = (x, y) => page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none", buttons: 0 });
const BUTTONS = `[...document.querySelectorAll("button[data-variant='plain']")].filter((b) => b.getBoundingClientRect().width > 0)`;

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const key = (k, code) => page.send("Input.dispatchKeyEvent", { type: "keyDown", key: k, code: code ?? k, windowsVirtualKeyCode: k === "Escape" ? 27 : 9 }).then(() => page.send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code: code ?? k }));
  const modal = `document.querySelector("[role=dialog]")`;
  const panes = async () => ev(`[...${modal}.querySelectorAll("nav a")].map((a) => a.textContent.trim())`);
  for (const theme of ["light", "dark"]) {
    console.log(`\n== tema ${theme} ==`);
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}), location.hash = "#/")`);
    await page.send("Page.reload");
    await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("button")`), 30_000);
    await sleep(1500);
    // Pemicu: tombol Settings di sidebar -> modal terbuka, fokus kembali ke pemicu saat Esc.
    await ev(`location.hash = "#/chat"`); await sleep(800);
    const opened = await ev(`(() => { const l = [...document.querySelectorAll("a")].find((a) => a.getAttribute("href")?.includes("/settings")); if (!l) return false; l.focus(); l.click(); return true; })()`);
    check(`${theme}: tautan Settings ada di sidebar`, opened);
    check(`${theme}: modal terbuka`, !!(await waitFor(() => ev(`!!${modal}`), 10_000)));
    await sleep(600);
    const bg = await ev(`(() => { const b = document.querySelector("main [inert]"); return { has: !!b, text: b?.innerText.length ?? 0, hash: location.hash }; })()`);
    check(`${theme}: latar modal = halaman sebelumnya (inert, berisi)`, bg.has && bg.text > 20, JSON.stringify(bg));
    const names = await panes();
    console.log("  pane:", names.join(" | "));
    for (const w of [1280, 1712, 1024, 760]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: 800, deviceScaleFactor: 1, mobile: false });
      await sleep(500);
      const box = await ev(`(() => { const r = ${modal}.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), vw: innerWidth, vh: innerHeight, scrollX: document.documentElement.scrollWidth > innerWidth }; })()`);
      check(`${theme} ${w}: ukuran modal ${box.w}x${box.h}`, box.w === Math.min(900, w - 32) && box.h === 600 && !box.scrollX, JSON.stringify(box));
      await shot(theme, `modal-${w}`);
    }
    await page.send("Emulation.clearDeviceMetricsOverride");
    // Semua pane lewat nav
    for (const [i, name] of names.entries()) {
      await ev(`[...${modal}.querySelectorAll("nav a")][${i}].click()`);
      await sleep(350);
      const r = await ev(`(() => { const m = ${modal}; const hdr = m.querySelector("nav + div > div"); return { open: !!m, header: hdr?.textContent.trim(), cur: m.querySelector("nav a[aria-current=page]")?.textContent.trim(), body: (m.innerText || "").length }; })()`);
      check(`${theme}: pane "${name}" lewat nav`, r.open && r.cur?.replace(/New$/, "") === name.replace(/New$/, "") && r.header === name.replace(/New$/, "") + "Close" && r.body > 40, JSON.stringify(r));
    }
    // Semua pane lewat URL lama
    const ids = await ev(`[...${modal}.querySelectorAll("nav a")].map((a) => new URL(a.href, location.href).hash)`);
    for (const [i, hash] of ids.entries()) {
      await ev(`location.hash = ${JSON.stringify(hash.replace(/^#?/, "#"))}`);
      await page.send("Page.reload");
      await waitFor(() => ev(`!!${modal}?.querySelector("nav a[aria-current=page]")`), 20_000);
      await sleep(300);
      const cur = await ev(`${modal}?.querySelector("nav a[aria-current=page]")?.textContent.trim()`);
      check(`${theme}: URL lama ${hash} membuka modal di "${names[i]}"`, cur === names[i], String(cur));
    }
    // Keyboard: Tab terkunci
    await ev(`document.activeElement?.blur?.()`);
    let escaped = false;
    for (let i = 0; i < 80; i++) { await key("Tab"); if (!(await ev(`${modal}.contains(document.activeElement)`))) { escaped = true; break; } }
    check(`${theme}: 80x Tab tidak keluar dari modal`, !escaped);
    await shot(theme, "fokus");
    // Esc menutup dan kembali ke halaman sebelumnya
    await ev(`location.hash = "#/chat"`); await sleep(600);
    await ev(`(() => { const l = [...document.querySelectorAll("a")].find((a) => a.getAttribute("href")?.includes("/settings")); l.focus(); l.click(); })()`);
    await waitFor(() => ev(`!!${modal}`), 10_000);
    await sleep(400);
    await key("Escape");
    const closed = await waitFor(() => ev(`!${modal}`), 5_000);
    check(`${theme}: Esc menutup modal`, !!closed);
    check(`${theme}: kembali ke halaman sebelumnya`, await ev(`location.hash.startsWith("#/chat")`), await ev(`location.hash`));
    check(`${theme}: fokus kembali ke pemicu`, await ev(`document.activeElement?.getAttribute("href")?.includes("/settings") === true`), await ev(`document.activeElement?.tagName + ":" + (document.activeElement?.getAttribute("href") ?? "")`));
    // Tombol ×
    await ev(`[...document.querySelectorAll("a")].find((a) => a.getAttribute("href")?.includes("/settings")).click()`);
    await waitFor(() => ev(`!!${modal}`), 10_000);
    await ev(`${modal}.querySelector("button").click()`);
    const closedX = await waitFor(() => ev(`!${modal}`), 5_000);
    const xs = await ev(`(() => { const b = [...${modal}?.querySelectorAll("button") ?? []]; return b.length; })()`).catch(() => 0);
    check(`${theme}: tombol × menutup modal`, !!closedX, String(xs));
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
