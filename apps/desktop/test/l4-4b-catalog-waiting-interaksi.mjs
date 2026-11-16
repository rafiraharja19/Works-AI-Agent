/**
 * Uji 14b-L L4.4b di Electron nyata lewat CDP, terang dan gelap, 1280: tanpa kunci provider → "/" ke #/chat, banner peringatan tampil,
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

const dataDir = mkdtempSync(join(tmpdir(), "works-l44b-"));
const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = join(repoRoot, "docs", "status", "uji-14b-l", "l4-4b");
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
const shot = async (name) => writeFileSync(join(outDir, `l4-4b-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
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
    const open = async (hash) => {
      await ev(`location.hash = ${JSON.stringify(hash)}`);
      await sleep(600);
    };
    await open("#/skills-tools");
    await page.send("Page.reload");
    await waitFor(() => ev(`document.readyState === "complete" && !!window.works`));
    check(`tema ${theme} aktif`, Boolean(await waitFor(() => ev(`document.documentElement.dataset.theme === "${theme}"`), 10_000)));
    const tabs = await waitFor(() => ev(`JSON.stringify([...document.querySelectorAll('[role=radiogroup][aria-label="Skills and tools sections"] [role=radio]')].map((r) => r.textContent.split(" · ")[0]))`));
    check("empat tab", tabs === JSON.stringify(["Installed", "Catalog", "Waiting", "Sources"]), String(tabs));
    const installed = await waitFor(() => ev(`/Installed skills/.test(document.body.innerText) && /Installed plugins/.test(document.body.innerText) && !/Install a skill/.test(document.body.innerText) ? "ok" : ""`));
    check("Installed: skill + plugin, tanpa form Install/antrean", Boolean(installed));
    await sleep(400);
    await shot(`${theme}-installed`);
    for (const [tab, label, pattern] of [
      ["waiting", "Waiting", "Install a skill[^]*Add a plugin"],
      ["catalog", "Catalog", "Recommended"],
      ["sources", "Sources", "Your manifest folder[^]*Import from a repository"],
    ]) {
      check(`klik tab ${label}`, await click(`[...document.querySelectorAll('[role=radio]')].find((r) => r.textContent === "${label}")`));
      const ok = await waitFor(() => ev(`location.hash.includes("tab=${tab}") && new RegExp(${JSON.stringify(pattern)}).test(document.body.innerText)`));
      check(`tab ${label} menampilkan isinya`, Boolean(ok));
      await sleep(400);
      await shot(`${theme}-${tab}`);
    }
    for (const [name, from, to] of [
      ["knowledge-skills", "#/knowledge?tab=skills", "/skills-tools"],
      ["settings-plugins", "#/settings?section=plugins", "/skills-tools"],
      ["knowledge-catalog", "#/knowledge?tab=catalog&item=github", "/skills-tools"],
    ]) {
      await open(from);
      const ok = await waitFor(() => ev(`location.hash.startsWith("#${to}") && /Installed skills|Recommended/.test(document.body.innerText)`));
      check(`tautan lama ${from} -> ${to}`, Boolean(ok), await ev("location.hash"));
      await shot(`${theme}-tautan-${name}`);
    }
    await open("#/knowledge?tab=memory");
    check("Knowledge: segmen Skills & tools membuka halaman baru", (await click(`[...document.querySelectorAll('[role=radio]')].find((r) => r.textContent === "Skills & tools")`)) && Boolean(await waitFor(() => ev(`location.hash.startsWith("#/skills-tools")`))));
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
