/**
 * Dropdown Answer style dan Permission mode di halaman Team dan Bot: Electron nyata, keyboard, pilihan terkunci, potongan teks, screenshot.
 *
 * Penggunaan:
 *   node apps/desktop/test/dropdown-teams-bots-interaksi.mjs [outDir]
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
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "dropdown-teams-bots"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend not found (set WORKS_PYTHON)");

// Isolated temp WORKS_DATA_DIR — never touch %APPDATA%\Works\works.db
const dataDir = mkdtempSync(join(tmpdir(), "works-dropdown-"));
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

const KEYS = { Escape: 27, Tab: 9, Enter: 13, " ": 32, ArrowDown: 40, ArrowUp: 38 };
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
  if (!(await waitFor(`!!(${byText("button", "New team")})`, 30_000))) throw new Error("pane did not load");
};
const row = (name) => `[...document.querySelectorAll("[data-settings-page] .settings-scale button")].find((b) => b.querySelector("span.font-medium")?.textContent === ${JSON.stringify(name)})`;
const setTheme = async (theme) => {
  await ev(`(() => { localStorage.setItem("works.theme", ${JSON.stringify(theme)}); document.documentElement.dataset.theme = ${JSON.stringify(theme)}; window.works?.desktop?.setTheme?.(${JSON.stringify(theme)}); })()`);
  await sleep(300);
};
const viewport = async (width, height) => {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await sleep(350);
};
const combo = (name) => `[role=combobox][aria-label="${name}"]`;
const value = (name) => `${q(combo(name))}?.textContent.trim()`;
const listbox = `!!${q("[role=listbox]")}`;
const open = async (name) => {
  await ev(`${q(combo(name))}.scrollIntoView({ block: "center" })`);
  await sleep(200);
  await click(q(combo(name)));
  await waitFor(listbox);
};
const close = async () => {
  await press("Escape");
  await waitFor(`!${q("[role=listbox]")}`);
};
/** Teks opsi yang terpotong di daftar terbuka. */
const clipped = () => ev(`[...document.querySelectorAll("[role=option] span.block")].filter((el) => el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight + 1).map((el) => el.textContent)`);
const options = () => ev(`[...document.querySelectorAll("[role=option]")].map((el) => ({ text: el.innerText.replace(/\\n/g, " | "), disabled: el.getAttribute("aria-disabled") === "true" }))`);
const layout = () => ev(`(() => {
  const widths = Object.fromEntries(["Model", "Answer style", "Permission mode"].map((n) => [n, Math.round(document.querySelector('[role=combobox][aria-label="' + n + '"]')?.getBoundingClientRect().width ?? 0)]));
  let pane = 0;
  for (let el = document.querySelector('[role=combobox][aria-label="Permission mode"]').parentElement; el && el !== document.body; el = el.parentElement) pane = Math.max(pane, el.scrollWidth - el.clientWidth);
  return { widths, doc: document.documentElement.scrollWidth - document.documentElement.clientWidth, pane };
})()`);

async function shots(kind) {
  for (const [theme, width] of [["light", 1280], ["dark", 1280], ["light", 720]]) {
    await setTheme(theme);
    await viewport(width, 800);
    check(`${kind} ${theme} ${width}: theme applied`, await ev(`document.documentElement.dataset.theme === ${JSON.stringify(theme)}`));
    await open("Permission mode");
    check(`${kind} ${theme} ${width}: no clipped option text`, (await clipped()).length === 0, await clipped());
    const inside = await ev(`(() => { const r = ${q("[role=listbox]")}.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: innerWidth, h: innerHeight }; })()`);
    check(`${kind} ${theme} ${width}: menu inside window`, inside.l >= 0 && inside.t >= 0 && inside.r <= inside.w && inside.b <= inside.h, inside);
    await shot(`${kind}-permission-${theme}-${width}`);
    await close();
    const at = await layout();
    check(`${kind} ${theme} ${width}: equal widths, no overflow`, new Set(Object.values(at.widths)).size === 1 && at.doc === 0 && at.pane === 0, at);
  }
  await setTheme("light");
  await viewport(1280, 800);
}

/** Buka dengan panah, geser, Enter: nilai tersimpan dan fokus kembali ke pemicu. */
async function keyboard(kind, name, keys, expected) {
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1 });
  await ev(`${q(combo(name))}.focus()`);
  await press("ArrowDown");
  check(`${kind} ${name}: ArrowDown opens`, await waitFor(listbox));
  for (const key of keys) await press(key);
  await press("Enter");
  check(`${kind} ${name}: keyboard saves ${expected}`, await waitFor(`${value(name)} === ${JSON.stringify(expected)}`), await ev(value(name)));
  check(`${kind} ${name}: focus back on trigger`, await waitFor(`document.activeElement?.getAttribute("aria-label") === ${JSON.stringify(name)}`));
}

try {
  page = await waitForPage(port, { urlIncludes: "app://works/", timeout: 90_000 });
  await page.send("Runtime.enable");
  // Jendela tertutup jendela lain membekukan animasi tutup popover; fokus tidak kembali.
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await page.send("Page.bringToFront");
  page.on((evt) => {
    if (evt.method === "Runtime.consoleAPICalled" && evt.params?.type === "error") {
      report.consoleErrors.push((evt.params.args ?? []).map((a) => a.value ?? a.description ?? "").join(" "));
    } else if (evt.method === "Runtime.exceptionThrown") {
      report.consoleErrors.push(evt.params?.exceptionDetails?.text ?? "exceptionThrown");
    }
  });
  await viewport(1280, 800);
  await waitFor(`!!window.works?.getConnection`, 30_000);
  await waitFor(`document.body.innerText.length > 0`, 30_000);
  await sleep(1500);

  const team = await api("POST", "/api/bot-teams", { slug: "marketing", name: "Marketing", description: "Campaigns and copy.", default_work_mode: "auto" });
  const teamId = (team.team ?? team).id;
  await api("POST", "/api/bots", { team_id: teamId, slug: "scribe", name: "Scribe", role_tag: "writer" });
  await page.send("Page.reload", {});
  await sleep(1000);
  await openPane();
  await click(row("Marketing"));
  await waitFor(`!!${q(combo("Permission mode"))}`);

  await keyboard("team", "Permission mode", ["ArrowUp", "ArrowUp"], "Manual");
  await keyboard("team", "Answer style", ["End"], "Detailed");
  await open("Permission mode");
  check("team: Full access selectable", (await options()).every((o) => !o.disabled), await options());
  await close();
  check("team: Escape keeps Settings open", await ev(`!!${q(combo("Permission mode"))}`));
  await shots("team");

  await click(row("Scribe"));
  await waitFor(`!!${q("#bot-budget")}`);
  await open("Permission mode");
  const locked = await options();
  check("bot: Full access locked with reason", locked.some((o) => o.disabled && o.text.includes("Full access") && o.text.includes("Locked: team is Manual")), locked);
  await close();
  check("bot: inherited before change", !(await ev(`!!${q('[aria-label="Reset permission mode"]')}`)));
  await open("Permission mode");
  await click(byText('[role="option"] span.block', "Manual"));
  await sleep(500);
  check("bot: re-picking current value does not override", !(await ev(`!!${q('[aria-label="Reset permission mode"]')}`)));
  await keyboard("bot", "Permission mode", ["ArrowDown"], "Plan");
  check("bot: override shows Reset", await waitFor(`!!${q('[aria-label="Reset permission mode"]')}`));
  const botId = (await api("GET", "/api/bot-teams")).teams.flatMap((t) => t.bots).find((b) => b.name === "Scribe").id;
  await api("PATCH", `/api/bots/${botId}`, { style_override: "short", model_override: "openai/gpt-5" });
  await page.send("Page.reload", {});
  await sleep(1000);
  await openPane();
  await click(row("Marketing"));
  await click(row("Scribe"));
  await waitFor(`!!${q('[aria-label="Reset answer style"]')}`);
  await shots("bot");

  // Team diturunkan ke Plan saat Bot menyimpan Auto: nilai terbaca, mode berlaku disebut, Reset jalan.
  const reopenBot = async () => {
    await page.send("Page.reload", {});
    await sleep(1000);
    await openPane();
    await click(row("Marketing"));
    await click(row("Scribe"));
    await waitFor(`!!${q("#bot-budget")}`);
  };
  await api("PATCH", `/api/bot-teams/${teamId}`, { default_work_mode: "auto" });
  await api("PATCH", `/api/bots/${botId}`, { work_mode_override: "auto", style_override: null, model_override: null });
  await api("PATCH", `/api/bot-teams/${teamId}`, { default_work_mode: "plan" });
  await reopenBot();
  check("lowered team: stored mode readable", (await ev(value("Permission mode"))) === "Auto", await ev(value("Permission mode")));
  check("lowered team: mode in effect shown", await ev(has("Auto is not applied. In effect: Plan.")));
  await open("Permission mode");
  const lowered = await options();
  check("lowered team: only Plan allowed", lowered.filter((o) => !o.disabled).map((o) => o.text.split(" | ")[0]).join() === "Plan" && lowered.filter((o) => o.disabled).every((o) => o.text.includes("Locked: team is Plan")), lowered);
  await close();
  await click(q('[aria-label="Reset permission mode"]'));
  check("lowered team: Reset follows the team", await waitFor(`${value("Permission mode")} === "Plan" && !${q('[aria-label="Reset permission mode"]')}`));

  // Screenshot untuk pemilik: halaman utuh (jendela ditinggikan sampai tidak perlu gulir) dan dropdown terbuka.
  const overflow = () => ev(`Math.max(0, ...[...document.querySelectorAll("*")].filter((el) => /auto|scroll/.test(getComputedStyle(el).overflowY) && el.contains(document.querySelector('[role=combobox][aria-label="Permission mode"]'))).map((el) => el.scrollHeight - el.clientHeight))`);
  const full = async (name) => {
    for (const theme of ["light", "dark"]) {
      await setTheme(theme);
      await viewport(1280, 800);
      await viewport(1280, 800 + (await overflow()));
      check(`${name} ${theme}: whole page visible`, (await overflow()) === 0, await overflow());
      await shot(`full-${name}-${theme}-1280`);
    }
    const rows = await ev(`[...document.querySelectorAll("[data-settings-page] [role=radiogroup], [data-settings-page] [role=radio], [data-settings-page] [role=tablist]")].map((el) => el.getAttribute("aria-label") ?? el.textContent)`);
    check(`${name}: no segmented buttons left`, rows.length === 0, rows);
    await setTheme("light");
    await viewport(1280, 800);
  };
  await api("PATCH", `/api/bot-teams/${teamId}`, { default_work_mode: "auto" });
  await reopenBot();
  await full("bot");
  await viewport(1280, 800);
  await open("Answer style");
  await shot("bot-answer-style-open-light-1280");
  await close();
  await openPane();
  await click(row("Marketing"));
  await waitFor(`!!${q(combo("Permission mode"))}`);
  await full("team");
  await api("PATCH", `/api/bot-teams/${teamId}`, { default_work_mode: "plan" });
  await reopenBot();
  for (const theme of ["light", "dark"]) {
    await setTheme(theme);
    await viewport(1280, 800);
    await open("Permission mode");
    check(`plan team ${theme}: no clipped option text`, (await clipped()).length === 0, await clipped());
    await shot(`bot-plan-team-permission-${theme}-1280`);
    await close();
  }
  await setTheme("light");
  await api("PATCH", `/api/bots/${botId}`, { style_override: "short" });
  await reopenBot();

  // Galat simpan: nilai tidak tampak tersimpan.
  await ev(`(() => { const real = window.fetch; window.fetch = (input, init) => init?.method === "PATCH" ? Promise.resolve(new Response(JSON.stringify({ detail: { code: "internal_error", message: "Disk is full." } }), { status: 500, headers: { "Content-Type": "application/json" } })) : real(input, init); window.__restore = () => (window.fetch = real); })()`);
  await open("Answer style");
  await click(byText('[role="option"]', "Balanced"));
  check("save error shown", await waitFor(`!!${q('[role="alert"]')}`));
  check("save error keeps the server value", (await ev(value("Answer style"))) === "Short", await ev(value("Answer style")));
  await ev(`window.__restore()`);
  check("no console errors", report.consoleErrors.length === 0, report.consoleErrors);
} finally {
  writeFileSync(join(dataDir, "report.json"), JSON.stringify(report, null, 2));
  killProcessTree(electron);
  await sleep(1000);
  try { rmSync(dataDir, { recursive: true, force: true }); } catch {}
}
console.log(`${Object.keys(report.checks).length - failures.length}/${Object.keys(report.checks).length} checks passed`);
process.exit(failures.length ? 1 : 0);
