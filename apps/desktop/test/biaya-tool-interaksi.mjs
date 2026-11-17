/**
 * 14c-3: pane Usage (segmen By model / By tool) dan tooltip `.usage` dengan daftar panggilan; Electron nyata, terang+gelap, 720/1280/1920.
 * Data SEMENTARA (WORKS_DATA_DIR sementara), port debug acak, fokus diemulasi.
 *   node test/biaya-tool-interaksi.mjs <direktori-keluaran>   (butuh `npm run build` di apps/ui)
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
const outDir = process.argv[2] ?? join(here, "out", "14c-3");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
const dataDir = mkdtempSync(join(tmpdir(), "works-14c3-"));
const convId = execFileSync(python, ["-I", join(here, "biaya-tool-seed.py"), dataDir], { encoding: "utf8" }).trim();
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const ev = (e) => page.evaluate(e);
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log("  " + (ok ? "OK   " : "GAGAL") + " " + name + (detail ? " — " + detail : ""));
};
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
async function hover(sel) {
  const c = await center(sel);
  if (!c) return false;
  await mouse("mouseMoved", c.x, c.y, 0);
  await sleep(500);
  return true;
}
async function go(hash) {
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("main, aside")`));
  await sleep(1500);
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60000);
  for (const theme of ["light", "dark"]) {
    for (const width of [720, 1280, 1920]) {
      const tag = `14c-3-${theme}-${width}`;
      console.log("\n== " + tag);
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
      await ev(`localStorage.setItem("works.theme", ${JSON.stringify(theme)})`);

      // pane Usage: By model lalu By tool
      await go("#/settings?section=usage");
      const radio = (name) => `[...document.querySelectorAll('[role="radio"]')].find((r) => r.textContent.trim() === ${JSON.stringify(name)})`;
      check("segmen By model aktif bawaan, tabel model tampil", await ev(`${radio("By model")}?.getAttribute("aria-checked") === "true" && !!document.querySelector("table")`));
      await ev(`document.querySelector("table")?.closest("section, div")?.scrollIntoView({ block: "center" })`);
      await sleep(300);
      await shot(`${tag}-1-by-model`);
      await click(radio("By tool"));
      const tableOk = await waitFor(() => ev(`[...document.querySelectorAll("caption")].some((c) => c.textContent === "Usage by tool")`));
      check("segmen By tool: tabel tampil", !!tableOk);
      const text = await ev(`(document.querySelector("table:not([hidden]) tbody")?.innerText ?? "")`);
      check("nama ramah dan '(no tool)'", /Search the web/.test(text) && /\(no tool\)/.test(text) && /Run a command, Read a file/.test(text), text.replace(/\s+/g, " ").slice(0, 120));
      const heads = await ev(`[...document.querySelectorAll("table")].find((t) => t.querySelector("caption")?.textContent === "Usage by tool")?.querySelector("thead").innerText.replace(/\\s+/g, " ")`);
      check("kolom Tool, Calls, Tokens, Cost", /Tool\s+Calls\s+Tokens\s+Cost/.test(heads ?? ""), heads);
      await ev(`[...document.querySelectorAll("caption")].find((c) => c.textContent === "Usage by tool")?.closest("table").scrollIntoView({ block: "center" })`);
      await sleep(300);
      await shot(`${tag}-2-by-tool`);

      // tooltip .usage dengan 7 panggilan
      await go(`#/chat?c=${convId}`);
      await mouse("mouseMoved", 2, 2, 0);
      const usageSel = `document.querySelector("[data-usage]")`;
      // baris aksi tersembunyi sampai hover (14c-9): hover bubble jawaban dulu, lalu .usage
      await hover(`document.querySelector("[data-message-actions]")`);
      await hover(usageSel);
      const listed = await waitFor(() => ev(`!!document.querySelector("[data-usage-calls]")`), 8000);
      check("tooltip memuat daftar panggilan", !!listed);
      const body = await ev(`(document.querySelector("[data-usage-calls]")?.innerText ?? "")`);
      check("maksimal 5 baris + '+2 more'", /\+2 more/.test(body) && !/6\./.test(body), body.replace(/\n/g, " | "));
      check("tool ramah dan jumlah token/biaya per baris", /1\. Search the web/.test(body) && /\$0\.004/.test(body), body.replace(/\n/g, " | ").slice(0, 100));
      const clipped = await ev(`(() => { const t = document.querySelector("[data-usage-tip]").getBoundingClientRect(); return t.left >= 0 && t.right <= innerWidth && t.top >= 0; })()`);
      check("tooltip tidak terpotong jendela", !!clipped);
      await shot(`${tag}-3-tooltip`);
    }
  }
} catch (e) {
  check("skrip berjalan tanpa galat", false, String(e.stack).slice(0, 300));
} finally {
  electron.kill();
  const failed = results.filter((r) => !r.ok);
  console.log("\n" + (results.length - failed.length) + "/" + results.length + " lulus");
  process.exit(failed.length ? 1 : 0);
}
