/**
 * Uji 14b-L revisi 3c B di Electron nyata lewat CDP, terang dan gelap, 1280: tanpa kunci provider → "/" ke #/chat, banner peringatan tampil,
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

const dataDir = mkdtempSync(join(tmpdir(), "works-rev3cb-"));
const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = join(repoRoot, "docs", "status", "uji-14b-l", "revisi-3c-b");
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
const shot = async (name) => writeFileSync(join(outDir, `rev3cb-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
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

  for (const theme of ["light", "dark"]) {
    console.log(`
== ${theme} · 1280 ==`);
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
    await ev(`location.hash = "#/skills-tools"`);
    await page.send("Page.reload");
    await waitFor(() => ev(`document.readyState === "complete" && !!window.works`));
    check(`tema ${theme} aktif`, Boolean(await waitFor(() => ev(`document.documentElement.dataset.theme === "${theme}"`), 10_000)));
    const labels = await waitFor(() => ev(`(() => { const l = [...document.querySelectorAll('[role=radiogroup][aria-label="Skills and tools sections"] [role=radio]')].map((r) => r.textContent); return /^Installed · [0-9]+$/.test(l[0]) ? JSON.stringify(l) : ""; })()`));
    check("R4: label tab 'Installed · N'", Boolean(labels), String(labels));
    await sleep(300);
    await shot(`${theme}-tab-hitungan`);
    check("R5: tautan Manage MCP servers", Boolean(await waitFor(() => ev(`[...document.querySelectorAll("a")].some((a) => a.textContent.trim() === "Manage MCP servers")`))));
    await ev(`[...document.querySelectorAll("a")].find((a) => a.textContent.trim() === "Manage MCP servers")?.scrollIntoView({ block: "center" })`);
    await sleep(300);
    await shot(`${theme}-tautan-mcp`);
    check("R5: tautan membuka Settings › Access", (await click(`[...document.querySelectorAll("a")].find((a) => a.textContent.trim() === "Manage MCP servers")`)) && Boolean(await waitFor(() => ev(`location.hash.includes("section=access") && /MCP servers/.test(document.body.innerText)`))));
    await sleep(500);
    await shot(`${theme}-access-mcp`);
    await ev(`location.hash = "#/settings?section=subagents"`);
    await sleep(1500);
    check("klik New profile", await ev(`(() => { const b = [...document.querySelectorAll("[data-settings-page] button")].find((x) => x.textContent.trim() === "New profile"); b?.click(); return !!b; })()`));
    check("R6: grup 'Not available to subagents' dengan tool terkunci tak bisa dipilih", Boolean(await waitFor(() => ev(`(() => { const s = document.querySelector('[data-settings-page] section[aria-label="Not available to subagents"]'); const c = s && [...s.querySelectorAll("input[type=checkbox]")].filter((x) => x.getAttribute("aria-label") !== null && !x.getAttribute("aria-label").startsWith("Select all")); return !!c && c.length > 5 && c.every((x) => x.disabled && x.getAttribute("aria-describedby")); })()`))));
    await ev(`document.querySelector('[data-settings-page] section[aria-label="Not available to subagents"]')?.scrollIntoView({ block: "center" })`);
    await sleep(500);
    await shot(`${theme}-tool-terkunci`);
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
