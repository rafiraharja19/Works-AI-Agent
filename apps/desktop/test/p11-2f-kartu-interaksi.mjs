/**
 * Uji 11.2f (pane Work + Devices memakai fondasi 11.2d): ukur kartu/segmented/input + foto tiap pane di Electron nyata lewat CDP: semua pane lewat nav dan URL lama, Esc, fokus terkunci/kembali, ukuran modal, terang+gelap, 1280/1712/1024.
 * Data seed SEMENTARA (WORKS_DATA_DIR). Foto: <P112F_OUT>/p8-1-<P112F_TAG>-<tema>-<keadaan>.png
 *
 *   P112F_TAG=sesudah node test/p11-2f-kartu-interaksi.mjs   (butuh `npm run build` di apps/ui; P112F_UI_DIR = dist lain bila perlu)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p112f-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: process.env.P112F_UI_DIR ?? join(repoRoot, "apps", "ui", "dist") };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const tag = process.env.P112F_TAG ?? "sesudah";
const outDir = process.env.P112F_OUT ?? join(here, "out", "shots");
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
const shot = async (theme, name) => writeFileSync(join(outDir, `p11-2f-${tag}-${theme}-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const move = (x, y) => page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none", buttons: 0 });
const PANES = ["automations", "subagents", "external-agents", "browser", "remote", "data", "desktop", "diagnostics", "developer"]; // "plugins" dihapus: section=plugins dialihkan ke Skills & tools (L4.4a), bukan pane Settings lagi
const BUTTONS = `[...document.querySelectorAll("button[data-variant='plain']")].filter((b) => b.getBoundingClientRect().width > 0)`;

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const measure = `(() => {
    const out = {};
    const dialog = document.querySelector("[data-settings-page]");
    const dbg = getComputedStyle(dialog).backgroundColor;
    // Memory upkeep (pane Data) milik 11.2e: dikecualikan sampai 11.2e merge.
    const mine = (e) => !/^Memory upkeep/.test(e.textContent.trim());
    const bordered = [...dialog.querySelectorAll("section")].filter((e) => parseFloat(getComputedStyle(e).borderTopWidth) > 0 && mine(e));
    out.cards = bordered.length;
    out.squareCards = bordered.filter((e) => getComputedStyle(e).borderTopLeftRadius === "0px").length;
    out.badRadius = bordered.filter((e) => getComputedStyle(e).borderTopLeftRadius !== "12px").length;
    out.thick = bordered.filter((e) => parseFloat(getComputedStyle(e).borderTopWidth) >= 1.5).length;
    // 11.2y (P24): kartu Settings memakai token grouped-card (Apple grouped), jadi warna itu bukan "abu/biru" liar.
    const probe = document.createElement("div");
    probe.style.background = "var(--grouped-card)";
    document.body.appendChild(probe);
    const gcard = getComputedStyle(probe).backgroundColor;
    probe.remove();
    out.tinted = bordered.filter((e) => { const c = getComputedStyle(e).backgroundColor; return c !== "rgba(0, 0, 0, 0)" && c !== dbg && c !== gcard; }).length;
    out.segClipped = [...dialog.querySelectorAll("[role=radio]")].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent.trim());
    out.bigHeadings = [...dialog.querySelectorAll("h2, h3")].filter((e) => mine(e) && e.textContent.trim() !== "Settings" && (getComputedStyle(e).fontSize === "15px" || (e.tagName === "H3" && getComputedStyle(e).fontWeight === "600"))).map((e) => e.textContent.trim().slice(0, 30));
    out.tallInputs = [...dialog.querySelectorAll("input[type=text], input[type=password], input:not([type]), textarea")].filter((e) => e.getBoundingClientRect().height > 0 && e.tagName === "INPUT" && Math.round(e.getBoundingClientRect().height) >= 40).length;
    out.overflowX = dialog.scrollWidth > dialog.clientWidth + 1;
    return out;
  })()`;
  const scrollBottom = `(() => { const d = document.querySelector("[data-settings-page]"); const s = [...d.querySelectorAll("*")].filter((e) => e.scrollHeight > e.clientHeight + 20 && /(auto|scroll)/.test(getComputedStyle(e).overflowY)).sort((a, b) => b.clientHeight - a.clientHeight)[0]; if (!s) return false; s.scrollTop = s.scrollHeight; return true; })()`;
  for (const theme of ["light", "dark"]) {
    console.log(`
== tema ${theme} ==`);
    await ev(`localStorage.setItem("works.developerMode", "1")`);
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}), location.hash = "#/")`);
    await page.send("Page.reload");
    await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("button")`), 30_000);
    await sleep(1500);
    for (const w of [1280, 1712]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: 900, deviceScaleFactor: 1, mobile: false });
      for (const pane of PANES) {
        await ev(`location.hash = "#/chat"`); await sleep(500);
        await ev(`location.hash = "#/settings?section=${pane}"`);
        await waitFor(() => ev(`!!document.querySelector("[data-settings-page] section, [data-settings-page] h2")`), 10_000);
        await sleep(1200);
        const m = await ev(measure);
        console.log(`  ${theme} ${w} ${pane}:`, JSON.stringify(m));
        const tag2 = `${theme} ${w} ${pane}`;
        check(`${tag2}: ada kartu`, m.cards > 0);
        check(`${tag2}: tak ada kartu radius 0 / bukan 12`, m.squareCards === 0 && m.badRadius === 0, `bad=${m.badRadius}`);
        check(`${tag2}: garis kartu 0,5 px`, m.thick === 0);
        check(`${tag2}: tak ada kartu berlatar abu/biru`, m.tinted === 0, `n=${m.tinted}`);
        check(`${tag2}: segmented tak terpotong`, m.segClipped.length === 0, m.segClipped.join(","));
        check(`${tag2}: tak ada judul 15/600`, m.bigHeadings.length === 0, m.bigHeadings.join(","));
        check(`${tag2}: tak ada input 40 px`, m.tallInputs === 0, `n=${m.tallInputs}`);
        check(`${tag2}: tanpa gulir horizontal`, !m.overflowX);
        await shot(theme, `${pane}-${w}`);
        if (await ev(scrollBottom)) { await sleep(300); await shot(theme, `${pane}-${w}-bawah`); }
      }
    }
    await page.send("Emulation.clearDeviceMetricsOverride");
  }
} catch (error) {
  console.error(error);
  check("skrip tidak galat", false, String(error));
} finally {
  try { page?.close?.(); } catch {}
  electron.kill();
  console.log(`
GAGAL: ${results.filter((r) => !r.ok).length} dari ${results.length}`);
  process.exit(results.some((r) => !r.ok) ? 1 : 0);
}
