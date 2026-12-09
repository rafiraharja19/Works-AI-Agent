/** Fase 29.9c: tombol Restore/Delete dialog arsip chat = 36 px; terang/gelap x 720/1280/1920. */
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

const dataDir = mkdtempSync(join(tmpdir(), "works-btn299c-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir, "--demo"], { env: { ...process.env, WORKS_DATA_DIR: dataDir }, stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const shotDir = join(repoRoot, "docs", "design", "screenshots", "fase-29-9c-arsip-36");
mkdirSync(shotDir, { recursive: true });
const pageErrors = [];
let subId;
let page;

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
const ev = (expression) => page.evaluate(expression);
const shot = async (name) => writeFileSync(join(shotDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));





const setTheme = (theme) => ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
const api = (path, init = "{}") => ev(`fetch(window.works.apiBase + ${JSON.stringify(path)}, { headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" }, ...${init} }).then((r) => r.json())`);

async function suite(theme, width) {
  const tag = `${theme}-${width}`;
  await setTheme(theme);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`location.hash = "#/chat"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`typeof window.works === "object" && !!document.body`), 30_000);
  await sleep(1500);
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "A", code: "KeyA", windowsVirtualKeyCode: 65, modifiers: 10 });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "A", code: "KeyA", windowsVirtualKeyCode: 65, modifiers: 10 });
  const open = await waitFor(() => ev(`!!document.querySelector("[data-chat-archive] ul button[aria-label^='Restore']")`), 15_000);
  check(`${tag}: dialog arsip terbuka`, Boolean(open));
  if (!open) return;
  const dims = await ev(`[...document.querySelectorAll("[data-chat-archive] ul button[aria-label^='Restore'], [data-chat-archive] ul button[aria-label^='Delete']")].map((b) => { const r = b.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)].join("x"); })`);
  check(`${tag}: Restore/Delete ${width < 768 ? "40x40 (aturan sentuh <768px)" : "36x36"}`, dims.length > 0 && dims.every((d) => d === (width < 768 ? "40x40" : "36x36")), dims.join(","));
  check(`${tag}: tema ${theme}`, (await ev(`document.documentElement.dataset.theme`)) === theme, await ev(`getComputedStyle(document.body).backgroundColor`));
  check(`${tag}: tanpa scroll horizontal`, await ev(`document.documentElement.scrollWidth <= innerWidth`));
  await shot(`${tag}-dialog-arsip`);
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await sleep(300);
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  page.on((event) => {
    if (event.method === "Runtime.exceptionThrown") pageErrors.push((event.params?.exceptionDetails?.exception?.description ?? "exception").split("\n")[0]);
  });
  await page.send("Page.bringToFront").catch(() => {});
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const rows = (await api("/api/conversations?archived=false&limit=3")).conversations ?? [];
  for (const row of rows) await api(`/api/conversations/${row.id}/archive`, JSON.stringify({ method: "POST", body: JSON.stringify({ archived: true, expected_updated_at: row.updated_at, expected_archived: row.archived }) }));
  check("3 percakapan diarsipkan", rows.length === 3, String(rows.length));
  for (const theme of ["light", "dark"]) for (const width of [720, 1280, 1920]) await suite(theme, width);
  check("tanpa galat halaman", pageErrors.length === 0, pageErrors.join(" | "));
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
process.exit(failed.length ? 1 : 0);
