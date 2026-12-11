/**
 * 28.9b: baris aktif sidebar memakai --selected (#353535 gelap; terang/tasku-light tak berubah) di 720/1280/1920.
 * (turunan 25c.2)
 * 25c.2 Fokus tanpa cahaya (no. 13, KC-1, T7 pilihan B):
 * uji interaksi Electron nyata pada tema light, dark, tasku-light serta lebar 1280 dan 720 (800 & 600).
 * Memastikan tidak ada cincin fokus (:focus-visible outline, box-shadow aksen, border aksen Search settings,
 * atau border tebal fokus Checkbox) pada kontrol interaktif.
 *   node apps/desktop/test/25c-2-fokus-tanpa-cahaya-interaksi.mjs docs/status/komparasi/bukti/fase-28-9b-patch-audit
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "fase-28-9b-patch-audit"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));

function freePort() {
  return new Promise((res, rej) => {
    const srv = createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const p = typeof addr === "object" && addr ? addr.port : 19252;
      srv.close(() => res(p));
    });
    srv.on("error", rej);
  });
}

const dataDir = join(repoRoot, ".tmp-works-data", `electron-28-9b-${Date.now()}`);
mkdirSync(dataDir, { recursive: true });
const port = await freePort();
const env = {
  ...process.env,
  WORKS_DATA_DIR: dataDir,
  WORKS_DEBUG_PORT: String(port),
  WORKS_PYTHON: python,
  NO_PROXY: "127.0.0.1,localhost",
};
delete env.ELECTRON_RUN_AS_NODE;

const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const ev = (expr) => page.evaluate(expr);
const report = { checks: {}, themes: {}, widths: {} };
const failures = [];
const consoleErrors = [];

const check = (name, ok, detail) => {
  report.checks[name] = { ok: Boolean(ok), detail };
  if (!ok) failures.push(`${name}: ${JSON.stringify(detail ?? ok)}`);
};

const shot = async (name) => {
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
};

async function waitFor(fn, timeout = 25000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      // ulangi sampai siap
    }
    await sleep(150);
  }
  return null;
}

const key = async (k, code = k, keyCode = 9) => {
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: k, code, windowsVirtualKeyCode: keyCode });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: keyCode });
  await sleep(120);
};

const mouse = (type, x, y, buttons = 1) =>
  page.send("Input.dispatchMouseEvent", {
    type,
    x,
    y,
    button: type === "mouseMoved" && !buttons ? "none" : "left",
    buttons,
    clickCount: 1,
  });

const center = (sel) =>
  ev(`(() => {
    const el = ${sel};
    if (!el) return null;
    el.scrollIntoView?.({ block: "nearest" });
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);

async function click(sel) {
  const c = await waitFor(() => center(sel), 10000);
  if (!c) return false;
  await mouse("mouseMoved", c.x, c.y, 0);
  await mouse("mousePressed", c.x, c.y);
  await mouse("mouseReleased", c.x, c.y, 0);
  await sleep(250);
  return true;
}

const hscroll = () => ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`);

async function navigate(hash, theme, width, height = 800, readyExpr = "true") {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await ev(`localStorage.setItem("works.theme", ${JSON.stringify(theme)}); document.documentElement.dataset.theme = ${JSON.stringify(theme)};`);
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await sleep(120);
  await page.send("Page.reload");
  await waitFor(
    () => ev(`document.readyState === "complete" && location.hash.startsWith(${JSON.stringify(hash)}) && document.documentElement.dataset.theme === ${JSON.stringify(theme)} && (${readyExpr})`),
    25000,
  );
  await sleep(350);
}

const EXPECT = { dark: "rgb(53, 53, 53)", light: "rgb(229, 229, 234)", "tasku-light": "rgb(255, 250, 238)" };
const ACTIVE = `document.querySelector("a.active, .active")`;
try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60000);
  for (const theme of ["dark", "light", "tasku-light"]) {
    for (const width of [720, 1280, 1920]) {
      await navigate("#/inbox", theme, width, 800, `!!${ACTIVE}`);
      const bg = await ev(`getComputedStyle(${ACTIVE}).backgroundColor`);
      const color = await ev(`getComputedStyle(${ACTIVE}).color`);
      check(`${theme}-${width}-bg`, bg === EXPECT[theme], { bg, color });
      check(`${theme}-${width}-hscroll`, !(await hscroll()));
      await shot(`sidebar-selected-${theme}-${width}`);
    }
  }
} catch (e) {
  failures.push(String(e?.stack ?? e));
} finally {
  writeFileSync(join(outDir, "report.json"), JSON.stringify(report, null, 2));
  try { electron.kill(); } catch {}
  try { rmSync(dataDir, { recursive: true, force: true }); } catch {}
  console.log(JSON.stringify(report.checks));
  if (failures.length) { console.error("GAGAL:", failures); process.exit(1); }
  console.log("OK");
  process.exit(0);
}
