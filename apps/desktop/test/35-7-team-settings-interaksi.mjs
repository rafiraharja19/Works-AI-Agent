/**
 * Fase 35.7 — Uji Electron nyata & screenshot Settings › Teams & bots: ubah, Reset, muat ulang,
 * penolakan server, keyboard, console, overflow.
 *
 * Penggunaan:
 *   node apps/desktop/test/35-7-team-settings-interaksi.mjs [outDir]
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
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "35-7-team-settings"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend not found (set WORKS_PYTHON)");

// Isolated temp WORKS_DATA_DIR — never touch %APPDATA%\Works\works.db
const dataDir = mkdtempSync(join(tmpdir(), "works-35-7-"));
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
const report = { checks: {}, consoleErrors: [], expectedRejections: [] };
const failures = [];
const check = (name, ok, detail) => {
  report.checks[name] = { ok: Boolean(ok), detail };
  if (!ok) failures.push(name);
  console.log(ok ? "ok  " : "FAIL", name, ok ? "" : JSON.stringify(detail ?? ""));
};
const shot = async (name) => {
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
/** Tombol/kontrol berdasar teks persis. */
const byText = (sel, text) => `[...document.querySelectorAll(${JSON.stringify(sel)})].find((el) => el.textContent.trim() === ${JSON.stringify(text)})`;
const has = (text) => `document.body.innerText.includes(${JSON.stringify(text)})`;

async function click(expr) {
  const pos = await waitFor(`(() => { const el = ${expr}; if (!el || el.disabled) return null; el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect(); return r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`);
  if (!pos) throw new Error(`not clickable: ${expr}`);
  for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, ...pos, button: "left", clickCount: 1 });
  await sleep(150);
}

const KEYS = { Escape: 27, Tab: 9, Enter: 13, " ": 32, ArrowRight: 39, ArrowLeft: 37 };
async function press(key, modifiers = 0) {
  const base = { key, code: key === " " ? "Space" : key, windowsVirtualKeyCode: KEYS[key] ?? key.toUpperCase().charCodeAt(0), modifiers };
  const text = key === "Enter" ? "\r" : key === " " ? " " : undefined;
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", ...base, text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
  await sleep(150);
}

/** Ganti isi input lewat ketikan nyata; `commit` = Enter. */
async function type(sel, value, commit = true) {
  await click(q(sel));
  await ev(`${q(sel)}.select()`);
  if (value) await page.send("Input.insertText", { text: value });
  else await press("Delete");
  if (commit) await press("Enter");
  await sleep(250);
}

const openPane = async () => {
  await ev(`location.hash = "#/settings?section=teams"`);
  if (!(await waitFor(`!!${q('[aria-label="Team settings view"]')}`, 30_000))) throw new Error("pane did not load");
};
const reload = async () => {
  await page.send("Page.reload", {});
  await sleep(1000);
  await openPane();
};
const chooseTeam = async (name) => {
  const chosen = `${q("#team-name")}?.value === ${JSON.stringify(name)}`;
  // Sesudah muat ulang daftar Tim bisa belum lengkap saat menu pertama dibuka; ulangi sampai terpilih.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await click(q('[aria-label="Team"]'));
    if (await waitFor(`!!(${byText('[role="option"]', name)})`, 3000)) await click(byText('[role="option"]', name));
    else await press("Escape");
    if (await waitFor(chosen, 3000)) return;
  }
  throw new Error(`team not selected: ${name}`);
};
const openBot = async () => {
  await click(byText("button, [role=radio], [role=tab]", "Bots"));
  await click(q('[aria-label="Open Scribe"]'));
  await waitFor(`!!${q("#bot-budget")}`);
};
const setTheme = async (theme) => {
  await ev(`(() => { localStorage.setItem("works.theme", ${JSON.stringify(theme)}); document.documentElement.dataset.theme = ${JSON.stringify(theme)}; window.works?.desktop?.setTheme?.(${JSON.stringify(theme)}); })()`);
  await sleep(300);
};
const viewport = async (width, height) => {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await sleep(350);
};
/** Leluhur konten saja: `data-settings-pane-scroll` adalah daftar tab, yang di < 768 px memang digulir horizontal. */
const overflow = (anchor) => ev(`(() => {
  let pane = 0;
  for (let el = ${q(anchor)}.parentElement; el && el !== document.body; el = el.parentElement) pane = Math.max(pane, el.scrollWidth - el.clientWidth);
  return { doc: document.documentElement.scrollWidth - document.documentElement.clientWidth, pane };
})()`);
/** Gulir panel Settings ke judul kartu (atau ke atas bila kosong). */
const scrollTo = async (title) => {
  await ev(title ? `(${byText("h2, h3", title)})?.scrollIntoView({ block: "start" })` : `${q('[aria-label="Team settings view"]')}.scrollIntoView({ block: "center" })`);
  await sleep(250);
};

try {
  page = await waitForPage(port, { urlIncludes: "app://works/", timeout: 90_000 });
  await page.send("Runtime.enable");
  page.on((evt) => {
    if (evt.method === "Runtime.consoleAPICalled" && evt.params?.type === "error") {
      report.consoleErrors.push((evt.params.args ?? []).map((a) => a.value ?? a.description ?? "").join(" "));
    } else if (evt.method === "Runtime.exceptionThrown") {
      report.consoleErrors.push(evt.params?.exceptionDetails?.text ?? "exceptionThrown");
    }
  });
  await page.send("Log.enable");
  page.on((evt) => {
    // Kegagalan jaringan (400 yang disengaja) dicatat terpisah, bukan disembunyikan.
    const entry = evt.method === "Log.entryAdded" ? evt.params.entry : null;
    if (entry?.level !== "error") return;
    const list = entry.source === "network" && / 400 /.test(entry.text) ? report.expectedRejections : report.consoleErrors;
    list.push(entry.text);
  });
  await viewport(1280, 800);
  await waitFor(`!!window.works?.getConnection`, 30_000);
  await waitFor(`document.body.innerText.length > 0`, 30_000);
  await sleep(1500);

  const team = await api("POST", "/api/bot-teams", { slug: "marketing", name: "Marketing", description: "Campaigns and copy." });
  const teamId = (team.team ?? team).id;
  await api("POST", "/api/bots", { team_id: teamId, slug: "scribe", name: "Scribe", role_tag: "writer" });

  await reload();
  await chooseTeam("Marketing");
  check("team pane loads", await waitFor(has("Defaults for bots")));

  // Ubah nilai Team, muat ulang, tetap.
  await type("#team-description", "Launch campaigns.");
  await type("#team-budget", "10");
  await click(byText("[role=radiogroup][aria-label='Answer style'] *", "Detailed"));
  await click(q('[aria-label="Mute this team"]'));
  await sleep(500);
  await reload();
  await chooseTeam("Marketing");
  check("team description persists", await waitFor(`${q("#team-description")}?.value === "Launch campaigns."`));
  check("team budget persists", await waitFor(`${q("#team-budget")}?.value === "10"`));
  check("mute persists", await waitFor(`${q('[aria-label="Mute this team"]')}?.getAttribute("aria-checked") === "true"`));

  // Keyboard: Tab pindah fokus, Enter menyimpan, Space menekan sakelar.
  await click(q("#team-name"));
  await press("Tab");
  check("Tab moves from name to description", await ev(`document.activeElement?.id === "team-description"`));
  await press("Tab");
  check("Tab reaches pinned switch", await ev(`document.activeElement?.getAttribute("aria-label") === "Pinned in sidebar"`), await ev(`document.activeElement?.outerHTML.slice(0, 160)`));
  const pinned = await ev(`document.activeElement?.getAttribute("aria-checked")`);
  await press(" ");
  check("Space toggles the switch", await waitFor(`${q('[aria-label="Pinned in sidebar"]')}?.getAttribute("aria-checked") !== ${JSON.stringify(pinned)}`));

  for (const theme of ["light", "dark"]) {
    await setTheme(theme);
    for (const width of [1280, 720]) {
      await viewport(width, 800);
      await scrollTo();
      await shot(`team-${theme}-${width}`);
      await scrollTo("Budget and notifications");
      await shot(`team-budget-${theme}-${width}`);
    }
  }
  await setTheme("light");
  await viewport(1280, 800);

  // Bot: diwarisi → ditimpa → Reset.
  await openBot();
  check("bot budget inherited", await waitFor(has("Inherited from Marketing")));
  await type("#bot-budget", "5");
  check("override shows source and Reset", await waitFor(`${has("Overridden · team: $10")} && !!${q('[aria-label="Reset budget"]')}`));
  await reload();
  await chooseTeam("Marketing");
  await openBot();
  check("bot override persists", await waitFor(`${q("#bot-budget")}?.value === "5"`));

  // Penolakan server: ketikan tetap, galat tampil, nilai server tidak berubah.
  await type("#bot-budget", "50");
  const alert = await waitFor(`document.querySelector('[role=alert]')?.textContent`);
  check("server rejection is shown", /cannot exceed the team monthly budget/.test(alert || ""), alert);
  check("typed value is kept", await ev(`${q("#bot-budget")}.value === "50"`));
  check("effective value unchanged", await ev(has("In effect: $5")));
  for (const theme of ["light", "dark"]) {
    await setTheme(theme);
    for (const width of [1280, 720]) {
      await viewport(width, 800);
      await ev(`${q("#bot-budget")}.scrollIntoView({ block: "center" })`);
      await sleep(250);
      await shot(`bot-rejected-${theme}-${width}`);
      await scrollTo();
      await shot(`bot-${theme}-${width}`);
    }
  }
  await setTheme("light");
  await viewport(1280, 800);

  // Fokus masih di input berisi nilai yang ditolak: satu klik Reset harus tetap jalan.
  await click(q("#bot-budget"));
  await click(q('[aria-label="Reset budget"]'));
  check("Reset returns to inherited", await waitFor(`!${q('[aria-label="Reset budget"]')} && ${has("In effect: $10")} && ${q("#bot-budget")}.value === ""`));
  await reload();
  await chooseTeam("Marketing");
  await openBot();
  check("Reset persists", await waitFor(`${q("#bot-budget")}?.value === "" && ${has("In effect: $10")}`));

  // Tanpa overflow pada ukuran uji, kedua tab.
  for (const [width, height] of [[1280, 800], [720, 800], [720, 600]]) {
    await viewport(width, height);
    const bot = await overflow("#bot-budget");
    await click(byText("button, [role=radio], [role=tab]", "Team"));
    await waitFor(`!!${q("#team-name")}`);
    const teamSize = await overflow("#team-name");
    check(`no horizontal overflow ${width}x${height}`, [bot, teamSize].every((o) => o.doc <= 0 && o.pane <= 0), { bot, teamSize });
    await openBot();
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
