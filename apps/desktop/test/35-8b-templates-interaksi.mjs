/**
 * Fase 35.8b — Uji Electron nyata & screenshot: galeri templat, buat Tim/Bot dari templat (jadwal mati),
 * jarak kartu Settings, dan tab Settings aktif yang terlihat di 720 px.
 *
 * Penggunaan: node apps/desktop/test/35-8b-templates-interaksi.mjs [outDir]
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
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "35-8b-templates"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend not found (set WORKS_PYTHON)");

// Isolated temp WORKS_DATA_DIR — never touch %APPDATA%\Works\works.db
const dataDir = mkdtempSync(join(tmpdir(), "works-35-8b-"));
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
execFileSync(python, ["-c", `import sys; sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))}); from store import db; db.reset()`], { env, stdio: "inherit" });

const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const ev = (expr) => page.evaluate(expr);
const report = { checks: {}, consoleErrors: [] };
const failures = [];
const check = (name, ok, detail) => {
  report.checks[name] = { ok: Boolean(ok), detail };
  if (!ok) failures.push(name);
  console.log(ok ? "ok  " : "FAIL", name, JSON.stringify(detail ?? ""));
};
/** Jendela uji yang tidak fokus menahan frame: paksa render supaya animasi tutup dan event `resize` berjalan. */
const frame = () => page.send("Page.captureScreenshot", { format: "png" });
const gone = async (sel) => {
  for (let i = 0; i < 20; i += 1) {
    await frame();
    if (await ev(`!${q(sel)}`)) return true;
    await sleep(250);
  }
  return false;
};
const shot = async (name) => {
  await sleep(300); // animasi dialog
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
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
const api = (path) =>
  ev(`(async () => { const c = window.works; const r = await fetch(c.apiBase + ${JSON.stringify(path)}, { headers: { Authorization: "Bearer " + c.token } }); return r.json(); })()`);
const q = (sel) => `document.querySelector(${JSON.stringify(sel)})`;
const byText = (sel, text) => `[...document.querySelectorAll(${JSON.stringify(sel)})].find((el) => el.textContent.trim() === ${JSON.stringify(text)})`;
async function click(expr) {
  const pos = await waitFor(`(() => { const el = ${expr}; if (!el || el.disabled) return null; el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect(); return r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`);
  if (!pos) throw new Error(`not clickable: ${expr}`);
  for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, ...pos, button: "left", clickCount: 1 });
  await sleep(200);
}
const setTheme = async (theme) => {
  await ev(`(() => { localStorage.setItem("works.theme", ${JSON.stringify(theme)}); document.documentElement.dataset.theme = ${JSON.stringify(theme)}; window.works?.desktop?.setTheme?.(${JSON.stringify(theme)}); })()`);
  await sleep(300);
};
const viewport = async (width, height) => {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await sleep(500);
};
const background = () => ev(`getComputedStyle(document.body).backgroundColor`);
const noHScroll = () => ev(`(() => { const d = ${q("[data-create-team-modal], [data-create-bot-modal], [role=dialog]")}; return document.documentElement.scrollWidth - document.documentElement.clientWidth <= 0 && (!d || d.scrollWidth - d.clientWidth <= 0); })()`);
const tabVisible = () =>
  ev(`(() => { const box = ${q("[data-settings-pane-scroll]")}; const el = box?.querySelector('[aria-current="page"]'); if (!el) return null;
    const b = box.getBoundingClientRect(), e = el.getBoundingClientRect(); return { ok: e.left >= b.left && e.right <= Math.min(b.right, innerWidth), label: el.textContent.trim(), left: Math.round(e.left), right: Math.round(e.right), box: [Math.round(b.left), Math.round(b.right)] }; })()`);
const cardGaps = () =>
  ev(`(() => { const s = [...${q('[aria-label="Team settings view"]')}.closest(".settings-scale").querySelectorAll("section")].map((x) => x.getBoundingClientRect()); return s.slice(1).map((r, i) => Math.round(r.top - s[i].bottom)); })()`);
const openPane = async (section) => {
  await ev(`location.hash = "#/settings?section=${section}"`);
  if (!(await waitFor(`!!${q('[aria-label="Team settings view"]')}`, 30_000))) throw new Error("pane did not load");
  await sleep(600);
};

try {
  page = await waitForPage(port, { urlIncludes: "app://works/", timeout: 90_000 });
  await page.send("Runtime.enable");
  await page.send("Log.enable");
  page.on((evt) => {
    if (evt.method === "Runtime.consoleAPICalled" && evt.params?.type === "error") report.consoleErrors.push((evt.params.args ?? []).map((a) => a.value ?? a.description ?? "").join(" "));
    else if (evt.method === "Runtime.exceptionThrown") report.consoleErrors.push(evt.params?.exceptionDetails?.text ?? "exceptionThrown");
    else if (evt.method === "Log.entryAdded" && evt.params.entry.level === "error") report.consoleErrors.push(evt.params.entry.text);
  });
  await viewport(1280, 800);
  await waitFor(`!!window.works?.getConnection`, 30_000);
  await waitFor(`!!${q("[data-new-team]")}`, 30_000);

  // Galeri + pratinjau Tim, dua tema.
  await click(q("[data-new-team]"));
  await click(byText("[data-create-team-modal] [role=radio]", "From a template"));
  check("gallery lists 6 team templates", (await waitFor(`document.querySelectorAll("[data-template]").length === 6 && 6`)) === 6);
  const colors = {};
  for (const theme of ["light", "dark"]) {
    await setTheme(theme);
    colors[theme] = await background();
    await shot(`gallery-${theme}-1280`);
  }
  check("theme changes the background", colors.light !== colors.dark, colors);
  await click(q('[aria-label="Use template: Video Creation"]'));
  check("preview shows schedule as off", await waitFor(`document.body.innerText.includes("(off)")`));
  for (const theme of ["dark", "light"]) {
    await setTheme(theme);
    await shot(`preview-${theme}-1280`);
  }
  check("preview saves nothing", ((await api("/api/bot-teams")).teams ?? []).length === 1);
  for (const [w, h] of [[720, 800], [720, 600]]) {
    await viewport(w, h);
    check(`preview has no horizontal scroll ${w}x${h}`, await noHScroll());
  }
  await click(byText("[data-template-gallery] button", "Back"));
  check(`gallery has no horizontal scroll 720x600`, await noHScroll());
  await viewport(720, 800);
  await shot("gallery-light-720");
  await click(q('[aria-label="Use template: Video Creation"]'));
  await shot("preview-light-720");
  await click(byText("[data-template-gallery] button", "Create team"));
  check("dialog closes after create", await gone("[data-create-team-modal]"));
  await viewport(1280, 800);
  const teams = (await api("/api/bot-teams")).teams;
  const team = teams.find((item) => item.name === "Video Creation");
  check("team created from template", team && team.non_boss_count > 0, team && { bots: team.non_boss_count, mode: team.default_work_mode });
  const jobs = (await api("/api/schedule/jobs")).jobs.filter((job) => job.team_id === team.id);
  check("template schedules are off", jobs.length > 0 && jobs.every((job) => job.status === "paused"), jobs.map((job) => [job.name, job.status]));

  // Bot templat lewat New bot.
  await click(q(`[data-team-new-bot="${team.id}"]`));
  await click(byText("[data-create-bot-modal] [role=radio]", "From a template"));
  await waitFor(`!!${q("[data-template]")}`);
  await shot("bot-gallery-light-1280");
  await click(q("[data-template] button"));
  await click(byText("[data-template-gallery] button", "Add bot"));
  check("bot added from template", await gone("[data-create-bot-modal]"));
  const after = (await api("/api/bot-teams")).teams.find((item) => item.id === team.id);
  check("bot count grew by one", after.non_boss_count === team.non_boss_count + 1, after.non_boss_count);

  // Settings: jarak kartu, kartu Template, tab aktif di 720.
  await openPane("teams");
  for (const theme of ["light", "dark"]) {
    await setTheme(theme);
    await viewport(1280, 800);
    const gaps = await cardGaps();
    check(`settings cards are spaced (${theme})`, gaps.length >= 4 && gaps.every((gap) => gap >= 12), gaps);
    await shot(`settings-${theme}-1280`);
    await ev(`(${byText("h2", "Template")})?.scrollIntoView({ block: "center" })`);
    await shot(`settings-template-card-${theme}-1280`);
    await ev(`${q(".settings-scale")}.scrollTop = 0`);
  }
  await setTheme("light");
  // Jendela dipersempit saat Settings sudah terbuka.
  await viewport(720, 800);
  await frame();
  await sleep(300);
  const resized = await tabVisible();
  check("active tab visible after narrowing to 720", resized?.ok, resized);
  // Dibuka langsung pada lebar 720.
  await ev(`location.hash = "#/chat"`);
  await sleep(500);
  await openPane("teams");
  // Jendela uji tersembunyi menahan timer (gulir ulang 300 ms): tunggu sampai terjadi, jangan ukur sekali.
  let opened = await tabVisible();
  for (let i = 0; i < 20 && !opened?.ok; i++) { await frame(); await sleep(200); opened = await tabVisible(); }
  check("active tab visible when opened at 720", opened?.ok, opened);
  await shot("settings-light-720");
  for (const [w, h] of [[720, 800], [720, 600], [1280, 800]]) {
    await viewport(w, h);
    check(`settings no horizontal scroll ${w}x${h}`, await ev(`(() => { const b = ${q(".settings-scale")}; return b.scrollWidth - b.clientWidth <= 0 && document.documentElement.scrollWidth - document.documentElement.clientWidth <= 0; })()`));
  }
  check("0 console errors", report.consoleErrors.length === 0, report.consoleErrors);
} catch (error) {
  console.error(error);
  check("script ran without exception", false, String(error));
  try { await shot("_failure"); } catch {}
} finally {
  writeFileSync(join(outDir, "hasil.json"), JSON.stringify(report, null, 2));
  try { page?.close?.(); } catch {}
  killProcessTree(electron);
  try { rmSync(dataDir, { recursive: true, force: true }); } catch {}
  console.log(`\nTotal checks: ${Object.keys(report.checks).length}, failed: ${failures.length}`);
  process.exit(failures.length ? 1 : 0);
}
