/**
 * Uji Electron L3.1 (pemilih ikon/tint subagen): buka Edit profil → Change… → pilih ikon+tint, keyboard, Done, simpan, muat ulang. Terang+gelap.
 * Data seed SEMENTARA (WORKS_DATA_DIR). Foto: <L31_OUT>/l3-1-<tema>-<keadaan>.png
 *   node test/l3-1-pemilih-ikon-interaksi.mjs   (butuh `npm run build` di apps/ui)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");
const dataDir = mkdtempSync(join(tmpdir(), "works-l31-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist") };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
const outDir = process.env.L31_OUT ?? join(repoRoot, "docs", "status", "uji-14b-l", "l3-1");
mkdirSync(outDir, { recursive: true });
let failed = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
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
    } catch { /* ulangi */ }
    await sleep(150);
  }
  return null;
}
const shot = async (theme, name) => writeFileSync(join(outDir, `l3-1-${theme}-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const KEYS = { ArrowRight: 39, ArrowDown: 40, Escape: 27, Enter: 13 };
const key = async (k) => {
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: k, code: k, ...(k === "Enter" ? { text: "\r" } : {}), windowsVirtualKeyCode: KEYS[k] });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code: k, windowsVirtualKeyCode: KEYS[k] });
  await sleep(150);
};
const click = (label) => ev(`(() => { const b = [...document.querySelectorAll("button")].find((x) => x.getAttribute("aria-label") === ${JSON.stringify(label)} || x.textContent.trim() === ${JSON.stringify(label)}); if (!b) return false; b.click(); return true; })()`);
const active = () => ev(`document.activeElement?.getAttribute("aria-label")`);
const picked = () => ev(`[...document.querySelectorAll("[role=dialog] [role=radio][aria-checked=true]")].map((r) => r.getAttribute("aria-label"))`);

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  for (const theme of ["light", "dark"]) {
    console.log(`\n== tema ${theme} ==`);
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}), location.hash = "#/settings?section=subagents")`);
    await ev(`window.__old = 1`);
    await page.send("Page.reload");
    await waitFor(() => ev(`!window.__old`), 20_000);
    await waitFor(() => ev(`[...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "Edit")`), 30_000);
    await sleep(1000);
    check(`${theme}: avatar di daftar profil`, (await ev(`document.querySelectorAll("[data-settings-page] [role=img], main [role=img]").length`)) > 0);
    await shot(theme, "daftar");
    await ev(`[...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Edit").click()`);
    check(`${theme}: baris Icon + Change…`, !!(await waitFor(() => ev(`!!document.querySelector("[aria-label='Change icon']")`))));
    await ev(`document.querySelector("[aria-label='Change icon']").scrollIntoView({block:"center"})`);
    await sleep(300);
    await shot(theme, "form");
    await click("Change icon");
    check(`${theme}: pemilih terbuka (50 ikon, 5 tint)`, !!(await waitFor(() => ev(`document.querySelectorAll("[role=dialog] [role=radiogroup][aria-label=Icon] [role=radio]").length === 50 && document.querySelectorAll("[role=dialog] [role=radiogroup]:not([aria-label=Icon]) [role=radio]").length === 5`))));
    await sleep(300);
    await shot(theme, "pemilih");
    const start = await active();
    await key("ArrowRight");
    const afterRight = await active();
    await key("ArrowDown");
    const afterDown = await active();
    check(`${theme}: panah menggeser fokus (${start} → ${afterRight} → ${afterDown})`, afterRight !== start && afterDown !== afterRight);
    await key("Enter");
    check(`${theme}: Enter memilih ikon`, (await picked()).includes(afterDown), String(await picked()));
    await click("Violet");
    await sleep(200);
    await shot(theme, "pemilih-violet");
    await key("Escape");
    await sleep(400);
    check(`${theme}: Esc menutup pemilih saja`, (await ev(`!!document.querySelector("[aria-label='Change icon']") && !document.querySelector("[role=dialog] [role=radiogroup]")`)));
    await click("Change icon");
    await sleep(400);
    check(`${theme}: pilihan dibuang setelah Esc`, !(await picked()).includes("Violet"));
    await click("rocket");
    await click("Green");
    await click("Done");
    await sleep(400);
    await ev(`document.querySelector("[aria-label='Change icon']").scrollIntoView({block:"center"})`);
    await shot(theme, "setelah-done");
    await click("Save profile");
    await sleep(1500);
    const saved = await ev(`(async () => { const c = window.works; const r = await fetch(c.apiBase + "/api/subagents/profiles", { headers: { Authorization: "Bearer " + c.token } }); const j = await r.json(); return j.profiles.filter((p) => p.icon === "rocket").map((p) => p.id + ":" + p.tint); })()`);
    check(`${theme}: tersimpan lewat API (rocket/green)`, saved.some((s) => s.endsWith(":green")), JSON.stringify(saved));
    await shot(theme, "daftar-sesudah");
  }
} catch (error) {
  failed++;
  console.error("GALAT", error);
} finally {
  electron.kill();
}
console.log(failed ? `\n${failed} GAGAL` : "\nsemua OK");
process.exit(failed ? 1 : 0);
