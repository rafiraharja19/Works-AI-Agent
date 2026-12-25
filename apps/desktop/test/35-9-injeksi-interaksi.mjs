/**
 * Fase 35.9 B — screenshot kartu Look around / Memory upkeep (nama model latar) dan keterangan Export.
 * Data sementara, tanpa panggilan model. Kerangka dari 35-6c-3.
 *
 * Penggunaan:
 *   node apps/desktop/test/35-9-injeksi-interaksi.mjs [outDir]
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "35-9-injeksi"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend not found (set WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-35-9-b-"));
const port = await freePort();
const env = {
  ...process.env,
  WORKS_DATA_DIR: dataDir,
  WORKS_DEBUG_PORT: String(port),
  WORKS_PYTHON: python,
  WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"),
  NO_PROXY: "127.0.0.1,localhost",
};
delete env.ELECTRON_RUN_AS_NODE;
execFileSync(
  python,
  ["-c", `import sys; sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))}); from store import db; db.reset()`],
  { env, stdio: "inherit" },
);

const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const ev = (expr) => page.evaluate(expr);
const report = { checks: {}, consoleErrors: [] };
const failures = [];
const check = (name, ok, detail) => {
  report.checks[name] = { ok: Boolean(ok), detail };
  if (!ok) failures.push(name);
  console.log(ok ? "ok  " : "FAIL", name, ok ? "" : JSON.stringify(detail ?? ""));
};
async function waitFor(expr, timeout = 10_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await ev(expr);
      if (value) return value;
    } catch {}
    await sleep(100);
  }
  return false;
}
const api = (method, path, body) =>
  ev(`(async () => {
    const c = window.works;
    const r = await fetch(c.apiBase + ${JSON.stringify(path)}, {
      method: ${JSON.stringify(method)},
      headers: { Authorization: "Bearer " + c.token, "Content-Type": "application/json" },
      body: ${body ? JSON.stringify(JSON.stringify(body)) : "undefined"},
    });
    const data = await r.json().catch(() => null);
    if (!r.ok) throw new Error(r.status + " " + JSON.stringify(data));
    return data;
  })()`);

const q = (sel) => `document.querySelector(${JSON.stringify(sel)})`;
const byText = (sel, text) => `[...document.querySelectorAll(${JSON.stringify(sel)})].find((el) => el.textContent.trim() === ${JSON.stringify(text)})`;
const has = (text) => `document.body.innerText.includes(${JSON.stringify(text)})`;
async function click(expr) {
  const pos = await waitFor(`(() => { const el = ${expr}; if (!el || el.disabled) return null; el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect(); return r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`);
  if (!pos) throw new Error(`not clickable: ${expr}`);
  for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, ...pos, button: "left", clickCount: 1 });
  await sleep(150);
}
const row = (name) => `[...document.querySelectorAll("[data-settings-page] .settings-scale button")].find((b) => b.querySelector("span.font-medium")?.textContent === ${JSON.stringify(name)})`;
const card = (title) => `(${byText("h2", title)})?.closest("section")`;
const openBot = async (name) => {
  await page.send("Page.reload", {});
  await sleep(1000);
  await ev(`location.hash = "#/settings?section=teams"`);
  await click(row("Marketing"));
  await click(row(name));
  if (!(await waitFor(`!!${card("Memory upkeep")}`, 30_000))) throw new Error("bot page did not load");
};
const setTheme = async (theme) => {
  await ev(`(() => { localStorage.setItem("works.theme", ${JSON.stringify(theme)}); document.documentElement.dataset.theme = ${JSON.stringify(theme)}; window.works?.desktop?.setTheme?.(${JSON.stringify(theme)}); })()`);
  await sleep(300);
};
const viewport = async (width, height) => {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await sleep(350);
};
/** Potongan dari kartu pertama sampai terakhir. Viewport ditinggikan karena panel Settings menggulir di dalam. */
const shot = async (name, first, last, theme, width) => {
  await setTheme(theme);
  await viewport(width, 2000);
  await ev(`${card(first)}.scrollIntoView({ block: "start" })`);
  await sleep(300);
  const clip = await ev(`(() => { const a = ${card(first)}.getBoundingClientRect(); const b = ${card(last)}.getBoundingClientRect(); return { x: a.left - 16, y: a.top - 8, width: a.width + 32, height: b.bottom - a.top + 24, scale: 1 }; })()`);
  const { data } = await page.send("Page.captureScreenshot", { format: "png", clip });
  writeFileSync(join(outDir, `${name}-${theme}-${width}.png`), Buffer.from(data, "base64"));
  const size = await overflow(first);
  check(`no horizontal overflow ${name} ${theme} ${width}`, size.doc <= 0 && size.pane <= 0, size);
  await setTheme("light");
  await viewport(1280, 800);
};
const overflow = (title) =>
  ev(`(() => {
    let pane = 0;
    for (let el = ${card(title)}; el && el !== document.body; el = el.parentElement) pane = Math.max(pane, el.scrollWidth - el.clientWidth);
    return { doc: document.documentElement.scrollWidth - document.documentElement.clientWidth, pane };
  })()`);

try {
  page = await waitForPage(port, { urlIncludes: "app://works/", timeout: 90_000 });
  await page.send("Runtime.enable");
  page.on((evt) => {
    if (evt.method === "Runtime.consoleAPICalled" && evt.params?.type === "error") report.consoleErrors.push((evt.params.args ?? []).map((a) => a.value ?? a.description ?? "").join(" "));
    else if (evt.method === "Runtime.exceptionThrown") report.consoleErrors.push(evt.params?.exceptionDetails?.text ?? "exceptionThrown");
  });
  await viewport(1280, 800);
  await waitFor(`!!window.works?.getConnection`, 30_000);
  await waitFor(`document.body.innerText.length > 0`, 30_000);
  await sleep(1500);
  // Di mesin sibuk backend bisa butuh lebih dari semenit sebelum siap.
  console.log("waiting for backend");
  if (!(await waitFor(`fetch(window.works.apiBase + "/api/bot-teams", { headers: { Authorization: "Bearer " + window.works.token }, signal: AbortSignal.timeout(3000) }).then((r) => r.ok)`, 180_000))) throw new Error("backend not ready");
  console.log("backend ready");

  const team = await api("POST", "/api/bot-teams", { slug: "marketing", name: "Marketing", description: "Campaigns and copy." });
  await api("POST", "/api/bots", { team_id: (team.team ?? team).id, slug: "scout", name: "Scout", role_tag: "researcher" });

  await openBot("Scout");
  check("both cards name the background model", await waitFor(`(document.body.innerText.match(/Runs on the light model, [^ ]+\\./g) ?? []).length === 2`));
  for (const theme of ["light", "dark"]) for (const width of [1280, 720]) await shot("kartu", "Look around", "Memory upkeep", theme, width);

  await page.send("Page.reload", {});
  await sleep(1000);
  await ev(`location.hash = "#/settings?section=teams"`);
  await click(row("Marketing"));
  check("Export says Soul goes in as written", await waitFor(has("Soul text goes in as written; only recognized secret formats are masked."), 30_000));
  for (const theme of ["light", "dark"]) for (const width of [1280, 720]) await shot("export", "Template", "Template", theme, width);

  check("0 console errors", report.consoleErrors.length === 0, report.consoleErrors);
} catch (error) {
  console.error(error);
  check("script ran without exception", false, String(error));
  try {
    const { data } = await page.send("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(outDir, "_failure.png"), Buffer.from(data, "base64"));
  } catch {}
} finally {
  writeFileSync(join(outDir, "hasil.json"), JSON.stringify(report, null, 2));
  try { page?.close?.(); } catch {}
  killProcessTree(electron);
  try { rmSync(dataDir, { recursive: true, force: true }); } catch {}
  console.log(`\nTotal checks: ${Object.keys(report.checks).length}, failed: ${failures.length}`);
  process.exit(failures.length ? 1 : 0);
}
