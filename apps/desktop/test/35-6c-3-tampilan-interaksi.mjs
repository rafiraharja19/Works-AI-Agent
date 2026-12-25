/**
 * Fase 35.6c-3 — Uji Electron nyata & screenshot kartu Look around dan Memory upkeep di halaman Bot.
 * Data sementara (WORKS_DATA_DIR), keadaan disuntikkan lewat sqlite3; "Look now"/"Tidy now" dipalsukan di `fetch`
 * halaman, jadi tidak ada panggilan model.
 *
 * Penggunaan:
 *   node apps/desktop/test/35-6c-3-tampilan-interaksi.mjs [outDir]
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
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "35-6c-3-tampilan"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend not found (set WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-35-6c-"));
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

/** Tulis keadaan kartu langsung ke DB sementara (hanya sqlite3, tanpa kode agen). */
const inject = (botId, column, value) =>
  execFileSync(
    python,
    ["-I", "-c", `import sqlite3,sys; c=sqlite3.connect(sys.argv[1]); n=c.execute("UPDATE bots SET ${column}=? WHERE id=?", (sys.argv[2], sys.argv[3])).rowcount; c.commit(); assert n==1`, join(dataDir, "works.db"), JSON.stringify(value), botId],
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
const button = (text) => byText("button", text);

async function click(expr) {
  const pos = await waitFor(`(() => { const el = ${expr}; if (!el || el.disabled) return null; el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect(); return r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`);
  if (!pos) throw new Error(`not clickable: ${expr}`);
  for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, ...pos, button: "left", clickCount: 1 });
  await sleep(150);
}
const KEYS = { Escape: 27, Tab: 9, Enter: 13, " ": 32, ArrowDown: 40 };
async function press(key) {
  const base = { key, code: key === " " ? "Space" : key, windowsVirtualKeyCode: KEYS[key] };
  const text = key === "Enter" ? "\r" : key === " " ? " " : undefined;
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", ...base, text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
  await sleep(200);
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
/** Potongan kedua kartu saja. Viewport ditinggikan karena panel Settings menggulir di dalam. */
const shot = async (name, theme, width) => {
  await setTheme(theme);
  await viewport(width, 2000);
  await ev(`${card("Look around")}.scrollIntoView({ block: "start" })`);
  await sleep(300);
  const clip = await ev(`(() => { const a = ${card("Look around")}.getBoundingClientRect(); const b = ${card("Memory upkeep")}.getBoundingClientRect(); return { x: a.left - 16, y: a.top - 8, width: a.width + 32, height: b.bottom - a.top + 24, scale: 1 }; })()`);
  const { data } = await page.send("Page.captureScreenshot", { format: "png", clip });
  writeFileSync(join(outDir, `${name}-${theme}-${width}.png`), Buffer.from(data, "base64"));
  await setTheme("light");
  await viewport(1280, 800);
};
const overflow = () =>
  ev(`(() => {
    let pane = 0;
    for (let el = ${card("Look around")}; el && el !== document.body; el = el.parentElement) pane = Math.max(pane, el.scrollWidth - el.clientWidth);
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
  const created = await api("POST", "/api/bots", { team_id: (team.team ?? team).id, slug: "scout", name: "Scout", role_tag: "researcher" });
  const botId = (created.bot ?? created).id;
  const bot = async () => (await api("GET", `/api/bots/${botId}`)).bot;

  // Keadaan awal: mati dan kosong.
  await openBot("Scout");
  check("empty: off and not tidied", await waitFor(`${has("Look-around is off")} && ${has("Not tidied yet")}`));
  await shot("kosong", "light", 1280);

  // Papan ketik: saklar dengan Space, menu Select dengan Enter + panah.
  await ev(`${q('[role="switch"][aria-label="Suggest next steps"]')}.focus()`);
  await press(" ");
  check("Space turns look-around on", await waitFor(has("How often")) && (await bot()).look_around_cfg.enabled === true);
  await waitFor(`!${q('[aria-label="How often"]')}.disabled`);
  await ev(`${q('[aria-label="How often"]')}.focus()`);
  await press("Enter");
  await press("ArrowDown");
  await press("Enter");
  check("keyboard changes How often", await waitFor(has("Twice a day, 8 AM and 1 PM")) && (await bot()).look_around_cfg.frequency === "twice_daily", (await bot()).look_around_cfg);
  await waitFor(`!${q('[role="switch"][aria-label="Tidy memory"]')}.disabled`);
  await ev(`${q('[role="switch"][aria-label="Tidy memory"]')}.focus()`);
  await press(" ");
  check("Space turns upkeep on", await waitFor(`${q('[role="switch"][aria-label="Tidy memory"]')}.getAttribute("aria-checked") === "true"`));

  const now = new Date().toISOString();
  const look = {
    enabled: true, frequency: "daily_8", weekdays_only: true, look_for: "New survey files and unanswered questions", enabled_at: now,
    last_run_at: now, last_result: "suggested", last_count: 2,
    suggestions: [
      { id: "s1", title: "Three new sensor files have no summary", detail: "Folder data/ changed since the last report.", created_at: now },
      { id: "s2", title: "The trail closure note may be out of date", detail: "", created_at: now },
    ],
  };
  inject(botId, "look_around_cfg", look);
  inject(botId, "upkeep_cfg", { enabled: true, schedule: "weekly", last_run_at: now, last_result: "tidied", last_changes: { merged: 2, archived: 1 }, last_version: 2 });
  await openBot("Scout");
  check("filled: suggestions and last tidy-up", await waitFor(`${has("Three new sensor files have no summary")} && ${has("Merged 2 repeated lines")}`));
  await shot("terisi", "light", 1280);
  await shot("terisi", "dark", 1280);
  await shot("terisi", "light", 720);
  await shot("terisi", "dark", 720);
  for (const [width, height] of [[1280, 800], [720, 800], [720, 600]]) {
    await viewport(width, height);
    const size = await overflow();
    check(`no horizontal overflow ${width}x${height}`, size.doc <= 0 && size.pane <= 0, size);
  }
  await viewport(1280, 800);

  await click(q('[aria-label="Dismiss: The trail closure note may be out of date"]'));
  check("Dismiss removes the suggestion", await waitFor(`!${has("The trail closure note may be out of date")}`) && (await bot()).look_around_cfg.suggestions.length === 1);

  // Dijeda: jawaban 409 dipalsukan di halaman, tanpa panggilan model.
  await ev(`(() => { window.__realFetch = window.fetch; window.fetch = (input, init) => /\\/(look-around|upkeep)\\/run$/.test(String(input?.url ?? input)) ? Promise.resolve(new Response(JSON.stringify({ detail: { code: "paused", message: "Agents are paused. Resume them to run this." } }), { status: 409, headers: { "Content-Type": "application/json" } })) : window.__realFetch(input, init); })()`);
  await click(button("Look now"));
  check("paused message on Look now", await waitFor(has("Agents are paused")));
  await click(button("Tidy now"));
  check("paused message on Tidy now", await waitFor(`[...document.querySelectorAll('[role="alert"]')].filter((el) => el.innerText.includes("Agents are paused")).length === 2`));
  await shot("dijeda", "light", 1280);
  await ev(`window.fetch = window.__realFetch`);

  // Gagal dan mati otomatis.
  inject(botId, "look_around_cfg", { ...look, suggestions: [], last_result: "failed", last_error: "model quota used up", consecutive_failures: 1 });
  inject(botId, "upkeep_cfg", { enabled: false, schedule: "weekly", consecutive_failures: 10, last_run_at: now, last_result: "failed", last_error: "model quota used up" });
  await openBot("Scout");
  check("failed and auto-off", await waitFor(`${has("The last look did not finish")} && ${has("Turned off after 10 tidy-ups in a row failed.")}`));
  await shot("gagal", "light", 1280);
  await shot("gagal", "dark", 1280);
  await click(button("Turn back on"));
  check("Turn back on enables upkeep", await waitFor(`!${has("Turned off after 10")}`) && (await bot()).upkeep_cfg.enabled === true);

  // Start chat: composer terisi, tidak ada yang terkirim. Pertama kali = percakapan setup (35.6e), berikutnya = draft Bot.
  inject(botId, "look_around_cfg", look);
  const composerWith = (text) => `[...document.querySelectorAll("[data-composer-input]")].some((el) => (el.value || el.textContent).includes(${JSON.stringify(text)}))`;
  const userMessages = async () => {
    const found = [];
    for (const { id } of (await api("GET", "/api/conversations")).conversations) found.push(...(await api("GET", `/api/conversations/${id}/messages`)).messages.filter((m) => m.role === "user"));
    return found.length;
  };
  for (const [name, title] of [["first chat (setup conversation)", "Three new sensor files have no summary"], ["later chat (bot draft)", "The trail closure note may be out of date"]]) {
    await openBot("Scout");
    await click(q(`[aria-label="Start chat: ${title}"]`));
    check(`Start chat fills the composer, ${name}`, await waitFor(composerWith(title), 30_000));
    await sleep(1500);
    check(`Start chat sends nothing, ${name}`, (await userMessages()) === 0);
  }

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
