/**
 * 31e.11b2: menu ⋯ per ingatan di halaman Memory, Electron nyata dengan data SEMENTARA.
 * Semat, Until, History, Restore, Delete; potret terang+gelap 1280 dan 720. Butuh `npm run build -w @works/ui`.
 *   node test/31e-11b2-memory-interaksi.mjs <direktori-keluaran>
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
const outDir = process.argv[2] ?? join(here, "out", "31e-11b2-memory");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
const dataDir = mkdtempSync(join(tmpdir(), "works-31e-11b2-"));
const env = { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost", WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
execFileSync(python, ["-I", join(here, "31e-11b2-memory-seed.py")], { env, stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
env.WORKS_DEBUG_PORT = String(port);
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const ev = (e) => page.evaluate(e);
const report = {};
const failures = [];
const check = (name, ok) => {
  report[name] = Boolean(ok);
  if (!ok) failures.push(name);
};
const shot = async (n) => {
  await sleep(400);
  writeFileSync(join(outDir, `${n}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
};
async function waitFor(fn, timeout = 15000) {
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
async function click(sel) {
  const c = await waitFor(() => ev(`(() => { const el = ${sel}; if (!el) return null; el.scrollIntoView({ block: "nearest" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`), 8000);
  if (!c) throw new Error(`tidak ketemu: ${sel}`);
  await mouse("mouseMoved", c.x, c.y, 0);
  await mouse("mousePressed", c.x, c.y);
  await mouse("mouseReleased", c.x, c.y, 0);
  await sleep(350);
}
const key = async (name, code) => {
  for (const type of ["keyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key: name, code: name, windowsVirtualKeyCode: code });
  await sleep(250);
};
const byText = (selector, text) => `[...document.querySelectorAll(${JSON.stringify(selector)})].find((el) => el.textContent.trim().startsWith(${JSON.stringify(text)}))`;
const more = (text) => `document.querySelector('button[aria-label="More: ${text}"]')`;
const rowText = (text) => ev(`${more(text)}?.parentElement.innerText ?? null`);
const item = (text) => byText("[role=menuitem]", text);
const PNPM = "I use pnpm for every new project.";
const NPM = "I use npm for every project.";

async function go() {
  await ev(`location.hash = "#/memory"`);
  await ev(`window.__lama = true`);
  await page.send("Page.reload");
  // tunggu dokumen baru: DOM lama masih terbaca sesaat setelah reload diminta
  await waitFor(() => ev(`!window.__lama && document.querySelectorAll('button[aria-label^="More: "]').length > 0`), 30000);
  // tampilkan semua baris
  await ev(`${byText("button", "Show all")}?.click()`);
  await sleep(800);
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60000);

  const look = async (theme, width) => {
    await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
    await ev(`localStorage.setItem("works.theme", ${JSON.stringify(theme)})`);
    await go();
    const tag = `${theme}-${width}`;
    check(`${tag} tanpa gulir mendatar`, !(await ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`)));
    await shot(`list-${tag}`);
    await click(more(PNPM));
    await shot(`menu-${tag}`);
    await click(item("Until"));
    await shot(`until-${tag}`);
    await key("Escape", 27);
    await key("Escape", 27);
    await click(more(PNPM));
    await click(item("History"));
    await waitFor(() => ev(`!!(${byText("[role=dialog] span", "Current")})`));
    await shot(`history-${tag}`);
    await key("Escape", 27);
    check(`${tag} fokus kembali ke ⋯`, await waitFor(() => ev(`document.activeElement?.getAttribute("aria-label") === ${JSON.stringify(`More: ${PNPM}`)}`), 3000));
  };
  for (const theme of ["light", "dark"]) for (const width of [1280, 720]) await look(theme, width);

  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await ev(`localStorage.setItem("works.theme", "light")`);
  await go();
  const first = await rowText("Call me Alex.");
  check("baris: Pinned, In profile, You said", /Pinned/.test(first) && /In profile/.test(first) && /You said/.test(first));
  check("baris: Ended", /Ended 20 Dec/.test((await rowText("Trial laptop is a ThinkPad.")) ?? ""));
  check("baris: asal", /Works learned/.test((await rowText("Works on a thermodynamics report with a 12-page limit.")) ?? "") && /Unknown/.test((await rowText("Prefers metric units.")) ?? "") && /Added by you/.test((await rowText("Exam week: keep answers short.")) ?? ""));

  // Semat lewat keyboard
  await ev(`${more(PNPM)}.focus()`);
  await key("Enter", 13);
  check("menu dibuka keyboard", await waitFor(() => ev(`!!(${item("Pin")})`), 3000));
  await click(item("Pin"));
  check("Pin", await waitFor(async () => /Pinned/.test(await rowText(PNPM))));

  // Until: pilihan singkat, No end date, tanggal sendiri
  await click(more(PNPM));
  await click(item("Until"));
  await click(item("1 week"));
  check("Until 1 week", await waitFor(async () => /Until \d/.test(await rowText(PNPM))));
  await click(more(PNPM));
  await click(item("Until"));
  await click(item("No end date"));
  check("Until No end date", await waitFor(async () => !/Until \d/.test(await rowText(PNPM))));
  await click(more(PNPM));
  await click(item("Until"));
  await click(item("Pick a date"));
  const field = `document.querySelector('input[aria-label="End date and time"]')`;
  await click(field);
  await ev(`${field}.select()`);
  await page.send("Input.insertText", { text: "2027-03-05 23:59" });
  await key("Tab", 9);
  await key("Escape", 27);
  if (!(await ev(`!!(${field})`))) {
    await click(more(PNPM));
    await click(item("Until"));
    await click(item("Pick a date"));
    await click(field);
    await ev(`${field}.select()`);
    await page.send("Input.insertText", { text: "2027-03-05 23:59" });
  }
  await shot("pick-date-light-1280");
  await click(byText("[role=dialog] button", "Set date"));
  check("Until tanggal sendiri", await waitFor(async () => /Until 5 Mar/.test(await rowText(PNPM))));

  // History dan Restore
  await click(more(PNPM));
  check("History (3)", await ev(`!!(${item("History (3)")})`));
  await click(item("History"));
  await waitFor(() => ev(`!!(${byText("[role=dialog] button", "Restore")})`));
  await click(byText("[role=dialog] button", "Restore"));
  check("Restore", await waitFor(async () => Boolean(await rowText(NPM))));
  check("semat ikut versi yang dipulihkan", await waitFor(async () => /Pinned/.test(await rowText(NPM))));
  await shot("restored-light-1280");
  await click(byText("[data-sonner-toast] button", "Undo"));
  check("Undo restore", await waitFor(async () => Boolean(await rowText(PNPM))));

  // Cari tetap membawa tanda dan menu
  await click(`document.querySelector('input[aria-label="Search memories"]')`);
  await page.send("Input.insertText", { text: "pnpm" });
  check("hasil cari membawa Pinned", await waitFor(async () => (await ev(`/Matching memories/.test(document.body.innerText)`)) && /Pinned/.test(await rowText(PNPM))));
  await ev(`${byText("button", "Clear search")}?.click()`);
  await go();

  // Delete: konfirmasi, semua versi hilang
  await click(more(PNPM));
  await click(item("Delete"));
  check("Delete menyebut semua versi", await waitFor(() => ev(`/All its versions are deleted too/.test(document.querySelector("[role=alertdialog]")?.innerText ?? "")`)));
  await shot("delete-light-1280");
  await click(byText("[role=alertdialog] button", "Delete"));
  check("Delete", await waitFor(async () => !(await rowText(PNPM)) && !(await rowText(NPM))));
  await go();
  check("hilang setelah muat ulang", !(await rowText(PNPM)) && !(await rowText(NPM)) && !(await ev(`/I use (yarn|npm|pnpm)/.test(document.body.innerText)`)));
} catch (error) {
  failures.push(`galat: ${error.message}`);
  if (page) await shot("galat").catch(() => {});
} finally {
  writeFileSync(join(outDir, "hasil.json"), JSON.stringify({ report, failures }, null, 2));
  console.log(JSON.stringify({ report, failures }, null, 2));
  try { electron.kill(); } catch { /* sudah mati */ }
  process.exitCode = failures.length ? 1 : 0;
}
