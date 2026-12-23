/**
 * Uji P27 (tema Tasku light) di Electron nyata: pilih lewat Settings > Appearance, cek atribut/token/color-scheme, PNG 1280/1712.
 * Data seed SEMENTARA (WORKS_DATA_DIR). Foto: <P27_OUT>/p27-<tema>-<layar>-<w>.png
 *   node test/p27-tasku-light-interaksi.mjs   (butuh `npm run build` di apps/ui)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p27-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist") };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const outDir = process.env.P27_OUT ?? join(repoRoot, "docs", "status", "uji-14b", "tasku-light");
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
const shot = async (theme, name, w) => writeFileSync(join(outDir, `p27-${theme}-${name}-${w}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const go = async (hash) => { await ev(`location.hash = ${JSON.stringify(hash)}`); await sleep(1500); };
const tokens = `(() => { const s = getComputedStyle(document.documentElement); return { theme: document.documentElement.dataset.theme, scheme: document.documentElement.style.colorScheme, bg: s.getPropertyValue("--bg").trim(), accent: s.getPropertyValue("--accent").trim(), link: s.getPropertyValue("--accent-link").trim(), body: getComputedStyle(document.body).backgroundColor }; })()`;
const THEME_BUTTONS = `[...document.querySelectorAll('[data-settings-page] [role=radio], [data-settings-page] [role=radiogroup] button')]`;
const pick = (label) => `${THEME_BUTTONS}.find((b) => (b.textContent.trim() || b.getAttribute("aria-label")) === ${JSON.stringify(label)}).click()`;

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);

  await ev(`(localStorage.removeItem("works.appearance"), localStorage.setItem("works.theme", "light"), window.works.desktop.setTheme("light"), location.hash = "#/")`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("button")`), 30_000);
  await sleep(1500);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await go("#/settings?section=appearance");
  const opts = await ev(`${THEME_BUTTONS}.map((b) => b.textContent.trim() || b.getAttribute("aria-label"))`);
  check("Theme punya 4 pilihan termasuk Tasku light", ["System", "Light", "Dark", "Tasku light"].every((n) => opts.includes(n)), JSON.stringify(opts));
  await ev(pick("Tasku light"));
  await sleep(800);
  const t = await ev(tokens);
  check("klik Tasku light memasang data-theme + color-scheme light", t.theme === "tasku-light" && t.scheme === "light", JSON.stringify(t));
  check("token --bg/--accent/--accent-link sesuai", t.bg === "#f3ecdc" && t.accent === "#c2410c" && t.link === "#a8360a", JSON.stringify(t));
  check("latar body krem", t.body === "rgb(243, 236, 220)", t.body);
  check("tersimpan di localStorage", (await ev(`localStorage.getItem("works.theme")`)) === "tasku-light");
  check("proses utama menyimpan pilihan", (await ev(`window.works.desktop.getTheme()`)) === "tasku-light");

  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("button")`), 30_000);
  await sleep(1200);
  check("setelah reload tetap tasku-light", (await ev(`document.documentElement.dataset.theme`)) === "tasku-light");

  const screens = [["chat", "#/chat"], ["settings-appearance", "#/settings?section=appearance"], ["settings-general", "#/settings?section=general"], ["tasks", "#/tasks"], ["knowledge", "#/knowledge"], ["inbox", "#/inbox"]];
  for (const w of [1280, 1712]) {
    await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: 900, deviceScaleFactor: 1, mobile: false });
    for (const [name, hash] of screens) {
      await go(hash);
      if (name === "chat") {
        await ev(`(document.querySelector('a[href*="/chat/"]')?.click(), true)`);
        await sleep(1500);
      }
      const bad = await ev(`[...document.querySelectorAll("*")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && e.children.length === 0 && e.textContent.trim().length > 0 && getComputedStyle(e).color === getComputedStyle(e).backgroundColor; }).length`);
      check(`${name} ${w}: tidak ada teks sewarna latar`, bad === 0, String(bad));
      await shot("tasku-light", name, w);
    }
  }
  for (const [theme, label] of [["light", "Light"], ["dark", "Dark"], ["system", "System"]]) {
    for (const w of [1280, 1712]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: 900, deviceScaleFactor: 1, mobile: false });
      await go("#/settings?section=appearance");
      await ev(pick(label));
      await sleep(700);
      const r = await ev(tokens);
      if (theme !== "system") check(`${label} ${w}: data-theme=${theme}, token Apple utuh`, r.theme === theme && r.accent !== "#c2410c", JSON.stringify(r));
      else check(`System ${w}: memilih light atau dark Apple, bukan Tasku`, ["light", "dark"].includes(r.theme), r.theme);
      await shot(theme, "settings-appearance", w);
    }
  }
  await page.send("Emulation.clearDeviceMetricsOverride");
} catch (error) {
  console.error(error);
  check("skrip tidak galat", false, String(error));
} finally {
  try { page?.close?.(); } catch {}
  electron.kill();
  console.log(`\nGAGAL: ${results.filter((r) => !r.ok).length} dari ${results.length}`);
  process.exit(results.some((r) => !r.ok) ? 1 : 0);
}
