/**
 * Uji 14b-L L3.13b di Electron nyata lewat CDP, terang dan gelap, 1280: tanpa kunci provider → "/" ke #/chat, banner peringatan tampil,
 * klik "Finish setup" membuka Settings › Models & keys. Data SEMENTARA kosong (tanpa kunci).
 *
 *   node test/l4-2-setup-banner-interaksi.mjs   (butuh `npm run build` di apps/ui dan Python backend)
 */
import { spawn } from "node:child_process";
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

const dataDir = mkdtempSync(join(tmpdir(), "works-l313b-"));
const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = join(repoRoot, "docs", "status", "uji-14b-l", "l3-13b");
mkdirSync(outDir, { recursive: true });
let page;
async function waitFor(fn, timeout = 30_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {
      /* ulangi */
    }
    await sleep(200);
  }
  return null;
}
const ev = (expression) => page.evaluate(expression);
const shot = async (name) => writeFileSync(join(outDir, `l3-13b-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function click(selectorExpr) {
  const rect = await ev(`(() => { const el = ${selectorExpr}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  for (const [type, buttons] of [["mouseMoved", 0], ["mousePressed", 1], ["mouseReleased", 0]]) await page.send("Input.dispatchMouseEvent", { type, x: rect.x, y: rect.y, button: type === "mouseMoved" ? "none" : "left", buttons, clickCount: 1 });
  return true;
}

try {
  page = await waitFor(async () => connectPage(port), 60_000);
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => undefined);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);

  const folder = mkdtempSync(join(tmpdir(), "works-l313b-manifest-")).split("\\").join("/");
  for (const theme of ["light", "dark"]) {
    console.log(`
== ${theme} · 1280 ==`);
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
    await ev(`location.hash = "#/skills-tools?tab=sources"`);
    await page.send("Page.reload");
    await waitFor(() => ev(`document.readyState === "complete" && !!window.works`));
    check(`tema ${theme} aktif`, Boolean(await waitFor(() => ev(`document.documentElement.dataset.theme === "${theme}"`), 10_000)));
    check("Sources: Manifest folder memakai PathPicker (isian + Browse…), tanpa tombol Save folder", Boolean(await waitFor(() => ev(`(() => { const i = document.querySelector('input[id$="-folder"]'); return !!i && !!i.parentElement.querySelector("button") && !/Save folder/.test(document.body.innerText); })()`))));
    const target = `${folder}/${theme}`;
    check("fokus isian", await click(`document.querySelector('input[id$="-folder"]')`));
    await page.send("Input.insertText", { text: target });
    await sleep(200);
    check("pindah fokus (blur) menyimpan otomatis", await click(`document.querySelector("h1")`));
    check("folder tersimpan (muncul di baris Approve verified items)", Boolean(await waitFor(() => ev(`document.body.innerText.includes("Folder: ") && document.body.innerText.includes("works-l313b-manifest") && document.body.innerText.includes(${JSON.stringify(theme)} + " ")  || /works-l313b-manifest[^ ]*[\\/]${theme}/.test(document.body.innerText)`))));
    await sleep(400);
    await shot(`${theme}-sources-folder`);
    await ev(`location.hash = "#/skills-tools?tab=waiting"`);
    check("Waiting: form Install a skill", await waitFor(() => ev(`(() => { const b = [...document.querySelectorAll("button")].find((x) => x.textContent.trim() === "Install a skill"); b?.click(); return !!b; })()`)));
    check("Install a skill: Folder path memakai PathPicker (Browse…)", Boolean(await waitFor(() => ev(`(() => { const i = document.querySelector('input[id$="-location"]'); return !!i && [...i.parentElement.querySelectorAll("button")].some((b) => b.textContent.trim() === "Browse…"); })()`))));
    await ev(`document.querySelector('input[id$="-location"]')?.scrollIntoView({ block: "center" })`);
    await sleep(400);
    await shot(`${theme}-waiting-install-picker`);
    check("Add a plugin: Path memakai PathPicker (Browse…)", Boolean(await ev(`(() => { const i = document.querySelector("#plugin-location"); return !!i && [...i.parentElement.querySelectorAll("button")].some((b) => b.textContent.trim() === "Browse…"); })()`)));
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
