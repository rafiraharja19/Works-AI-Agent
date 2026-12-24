/**
 * 22U U-knowledge (T2: Knowledge dipecah): halaman Memory dan Skills & tools (daftar, tambah, Catalog, Sources); Electron nyata, terang+gelap, 720/1280/1920.
 * Data seed SEMENTARA (WORKS_DATA_DIR sementara), port debug acak, fokus diemulasi (aman bila ada sesi paralel). Hanya membaca/memotret.
 *   node test/22u-knowledge-interaksi.mjs <direktori-keluaran>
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
const outDir = process.argv[2] ?? join(here, "out", "22u-knowledge");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
const dataDir = mkdtempSync(join(tmpdir(), "works-22uk-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const ev = (e) => page.evaluate(e);
const report = {};
const shot = async (n) => writeFileSync(join(outDir, `${n}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function waitFor(fn, timeout = 20000) {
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
const mouse = (type, x, y, buttons = 1) => page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: 1 });
const center = (sel) => ev(`(() => { const el = ${sel}; if (!el) return null; el.scrollIntoView?.({ block: "nearest" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
async function click(sel) {
  const c = await center(sel);
  if (!c) return false;
  await mouse("mouseMoved", c.x, c.y, 0);
  await mouse("mousePressed", c.x, c.y);
  await mouse("mouseReleased", c.x, c.y, 0);
  return true;
}

async function go(hash) {
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("main, aside")`));
  await sleep(1200);
}
const primaries = () => ev(`[...document.querySelectorAll("main button, [role=main] button")].filter((b) => b.className.includes("bg-primary") && b.offsetParent).map((b) => b.textContent.trim())`);
const hscroll = () => ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`);
const title = () => ev(`document.querySelector("main h1, main h2")?.textContent.trim() ?? null`);
try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60000);
  for (const theme of ["light", "dark"]) {
    for (const width of [720, 1280, 1920]) {
      const tag = `${theme}-${width}`;
      const r = (report[tag] = {});
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
      await ev(`localStorage.setItem("works.theme", ${JSON.stringify(theme)})`);
      // Memory
      await go("#/memory");
      r.memoryTitle = await title();
      r.memoryPrimaries = await primaries();
      await shot(`memory-${tag}`);
      // cari saat mengetik
      await click(`document.querySelector('input[aria-label="Search memories"]')`);
      await page.send("Input.insertText", { text: "zzzz-tidak-ada" });
      r.searchWhileTyping = Boolean(await waitFor(() => ev(`/Matching memories/.test(document.body.innerText)`), 5000));
      await shot(`memory-cari-${tag}`);
      for (const [name, hash] of [["skills-tools", "#/skills-tools"], ["add-skill", "#/skills-tools/add/skill"], ["catalog", "#/skills-tools/catalog"], ["sources", "#/skills-tools/catalog/sources"]]) {
        await go(hash);
        r[name] = { title: await title(), primaries: await primaries(), hscroll: await hscroll(), segments: await ev(`document.querySelectorAll("main [role=radiogroup], main [role=tablist]").length`) };
        await shot(`${name}-${tag}`);
      }
      // rute lama
      await go("#/knowledge?tab=memory");
      r.oldKnowledge = await ev(`location.hash`);
      await go("#/skills-tools?tab=waiting");
      r.oldRoute = await ev(`location.hash`);
      r.hscroll = await hscroll();
      r.inboxBadge = await ev(`document.querySelector('a[href*="inbox"]')?.innerText.trim() ?? null`);
    }
  }
  writeFileSync(join(outDir, "hasil.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  try { electron.kill(); } catch { /* sudah mati */ }
}
