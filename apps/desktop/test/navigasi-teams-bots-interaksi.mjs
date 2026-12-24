/**
 * Navigasi Settings > Teams & bots tanpa tab (N1): 3 Team (0, 1, 12 Bot), jejak, tombol kembali, Escape, gulir, draf, tautan langsung, Full access, 720 px.
 *
 * Penggunaan:
 *   node apps/desktop/test/navigasi-teams-bots-interaksi.mjs [outDir]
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
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "navigasi-teams-bots"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend not found (set WORKS_PYTHON)");

// Isolated temp WORKS_DATA_DIR — never touch %APPDATA%\Works\works.db
const dataDir = mkdtempSync(join(tmpdir(), "works-nav-teams-"));
const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"), NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;
execFileSync(python, ["-c", `import sys; sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))}); from store import db; db.reset()`], { env, stdio: "inherit" });

const electron = spawn(createRequire(import.meta.url)("electron"), ["--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", desktopDir], { env, stdio: "ignore" });
let page;
const ev = (expr) => page.evaluate(expr);
const report = { checks: {}, consoleErrors: [], expectedRejections: [] };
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
const PANE = "[data-settings-page]";
const scroller = `document.querySelector(".settings-scale")`;
/** Baris Team/Bot, dicari lewat labelnya. */
const row = (name) => `[...document.querySelectorAll("${PANE} .settings-scale button")].find((b) => b.querySelector("span.font-medium")?.textContent === ${JSON.stringify(name)})`;
const crumb = (name) => byText('nav[aria-label="Breadcrumb"] button', name);
const current = () => ev(`document.querySelector('nav[aria-label="Breadcrumb"] [aria-current="page"]')?.textContent`);
const DIALOG = '[role="alertdialog"]';
const BADGES = `[...document.querySelectorAll('${PANE} .settings-scale [data-mode-badge="full_access"]:not([role="img"])')]`;
const hashSearch = () => ev(`location.hash`);

async function click(expr) {
  const pos = await waitFor(`(() => { const el = ${expr}; if (!el || el.disabled) return null; el.scrollIntoView({ block: "nearest" }); const r = el.getBoundingClientRect(); return r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`);
  if (!pos) throw new Error(`not clickable: ${expr}`);
  for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, ...pos, button: "left", clickCount: 1 });
  await sleep(200);
}
async function escape() {
  const base = { key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 };
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...base });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
  await sleep(200);
}
const setValue = (selector, value) => ev(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement : HTMLInputElement; el.focus(); Object.getOwnPropertyDescriptor(proto.prototype, "value").set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event("input", { bubbles: true })); })()`);
const go = async (hash) => {
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await sleep(500);
};
const LIST = "#/settings?section=teams";
const atList = () => waitFor(`!!(${byText("button", "New team")})`, 90_000);
const atTeam = () => waitFor(`!!${q('[aria-label="Edit folders"]')} && !${q('textarea[aria-label="Soul"]')}`);
const atBot = () => waitFor(`!!${q('textarea[aria-label="Soul"]')}`);
const viewport = async (width, height = 800) => {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await sleep(350);
};
const setTheme = async (theme) => {
  await ev(`(() => { localStorage.setItem("works.theme", ${JSON.stringify(theme)}); document.documentElement.dataset.theme = ${JSON.stringify(theme)}; document.documentElement.style.colorScheme = ${JSON.stringify(theme === "dark" ? "dark" : "light")}; window.works?.desktop?.setTheme?.(${JSON.stringify(theme)}); })()`);
  await sleep(300);
};
const overflow = () => ev(`(() => { let pane = 0; for (let el = ${scroller}; el && el !== document.body; el = el.parentElement) pane = Math.max(pane, el.scrollWidth - el.clientWidth); return { doc: document.documentElement.scrollWidth - document.documentElement.clientWidth, pane }; })()`);
/** Tidak ada kontrol perpindahan lama. `Team` di kartu Profile (pindah Bot) bukan navigasi. */
const oldControls = () => ev(`(() => {
  const root = document.querySelector("${PANE}");
  const names = [...root.querySelectorAll('[role="radio"], [role="tab"]')].map((el) => el.textContent.trim());
  return {
    segments: !!root.querySelector('[aria-label="Team settings view"], [aria-label="Bot page"]'),
    radios: names.filter((n) => ["Team", "Bots", "Profile", "Soul & memory"].includes(n)),
    back: [...root.querySelectorAll("button")].some((b) => b.textContent.trim() === "Back to bots"),
  };
})()`);
const teamPicker = () => ev(`!!${q(`${PANE} [role="combobox"][aria-label="Team"]`)}`);
const noOld = async (where) => {
  const found = await oldControls();
  check(`no old tab controls on ${where}`, !found.segments && found.radios.length === 0 && !found.back, found);
};

try {
  page = await waitForPage(port, { urlIncludes: "app://works/", timeout: 90_000 });
  await page.send("Runtime.enable");
  await page.send("Page.bringToFront");
  await page.send("Log.enable");
  page.on((evt) => {
    if (evt.method === "Runtime.exceptionThrown") report.consoleErrors.push(evt.params?.exceptionDetails?.text ?? "exceptionThrown");
    const entry = evt.method === "Log.entryAdded" ? evt.params.entry : null;
    if (entry?.level !== "error") return;
    // 404 disengaja: tautan langsung ke Team/Bot yang tidak ada.
    (entry.source === "network" && /404/.test(entry.text) ? report.expectedRejections : report.consoleErrors).push(entry.text);
  });
  await viewport(1280);
  await waitFor(`!!window.works?.getConnection`, 30_000);
  await sleep(1500);

  const seeded = (await api("GET", "/api/bot-teams")).teams.map((t) => `${t.name}:${t.non_boss_count}`);
  const makeTeam = async (slug, name, description, extra = {}) => {
    const made = await api("POST", "/api/bot-teams", { slug, name, description, ...extra });
    return (made.team ?? made).id;
  };
  const makeBot = async (teamId, slug, name, role = "writer") => {
    const made = await api("POST", "/api/bots", { team_id: teamId, slug, name, role_tag: role });
    return (made.bot ?? made).id;
  };
  const research = await makeTeam("research", "Research", "Sources and fact checks.");
  const marketing = await makeTeam("marketing", "Marketing", "Launch campaigns.");
  const video = await makeTeam("video", "Video", "Narration and editing.", { default_work_mode: "full_access" });
  const scribe = await makeBot(marketing, "scribe", "Scribe");
  await api("PUT", `/api/bots/${scribe}/docs/soul`, { content: "You are Scribe, the writer of the marketing team.\nWrite plainly. Offer one headline, then two alternatives.", summary: "Soul edited", expected_version: (await api("GET", `/api/bots/${scribe}`)).docs?.soul?.version ?? 0 });
  const names = ["Narrator", "Editor", "Colorist", "Mixer", "Captioner", "Thumbnailer", "Producer", "Scripter", "Animator", "Archivist", "Publisher", "Reviewer"];
  const videoBots = [];
  for (const name of names) videoBots.push(await makeBot(video, name.toLowerCase(), name, "video"));
  await api("PATCH", `/api/bots/${videoBots[1]}`, { work_mode_override: "manual" });
  const counts = Object.fromEntries((await api("GET", "/api/bot-teams")).teams.map((t) => [t.name, t.non_boss_count]));
  check("teams hold 0, 1 and 12 bots", counts.Research === 0 && counts.Marketing === 1 && counts.Video === 12, { counts, seeded });

  // Daftar
  await go(LIST);
  await page.send("Page.reload", {});
  await sleep(1500);
  await atList();
  await waitFor(`${BADGES}.length >= 12`);
  check("list: every team and bot row", await ev(`[${["Research", "Marketing", "Video", "Scribe", ...names].map((n) => JSON.stringify(n)).join(",")}].every((n) => [...document.querySelectorAll("${PANE} .settings-scale span.font-medium")].some((s) => s.textContent === n))`));
  check("list: Full access badges on the team and its bots", (await ev(`${BADGES}.length`)) >= 12, await ev(`${BADGES}.length`));
  check("list: no Team dropdown", !(await teamPicker()));
  await noOld("list");

  // Gulir daftar pulih
  await click(row("Reviewer"));
  await atBot();
  await click(crumb("Teams & bots"));
  await atList();
  await ev(`${scroller}.scrollTop = 0`);
  await ev(`${row("Publisher")}.scrollIntoView({ block: "center" })`);
  await sleep(400);
  const listAt = await ev(`${scroller}.scrollTop`);
  await click(row("Publisher"));
  await atBot();
  check("bot page starts at the top", (await ev(`${scroller}.scrollTop`)) === 0);
  await ev(`history.back()`);
  await atList();
  check("back button restores the list scroll", listAt > 0 && (await waitFor(`Math.abs(${scroller}.scrollTop - ${listAt}) <= 2`)), { listAt, now: await ev(`${scroller}.scrollTop`) });

  // Daftar > Team > Bot, kembali lewat jejak, tombol kembali, Escape
  await ev(`${scroller}.scrollTop = 0`);
  await click(row("Video"));
  await atTeam();
  check("team: trail names the team", (await current()) === "Video", await current());
  check("team: 5 rows then Show all 13", !!(await ev(`!!${byText("button", "Show all 13")}`)));
  check("team: Full access badge", (await ev(`${BADGES}.length`)) >= 1);
  check("team: no Team dropdown", !(await teamPicker()));
  await noOld("team");
  await click(byText("button", "Show all 13"));
  await ev(`${row("Reviewer")}.scrollIntoView({ block: "center" })`);
  await sleep(400);
  const teamAt = await ev(`${scroller}.scrollTop`);
  await click(row("Reviewer"));
  await atBot();
  check("bot: trail names the bot", (await current()) === "Reviewer", await current());
  check("bot: Full access badge", (await waitFor(`${BADGES}.length >= 1`)));
  await noOld("bot");
  await click(crumb("Video"));
  await atTeam();
  check("trail: bot > team", (await current()) === "Video");
  check("trail: scroll restored on the expanded team list", teamAt > 0 && (await waitFor(`Math.abs(${scroller}.scrollTop - ${teamAt}) <= 2`)), { teamAt, now: await ev(`${scroller}.scrollTop`) });
  // Celah yang dicatat: daftar "Show all" terlipat lagi saat kembali; posisi gulirnya tetap pulih.
  report.expandedAfterReturn = await ev(`!!${row("Reviewer")}`);
  await click(byText("button", "Show all 13"));
  await ev(`${row("Reviewer")}.scrollIntoView({ block: "center" })`);
  await sleep(400);
  await click(row("Reviewer"));
  await atBot();
  await ev(`history.back()`);
  await atTeam();
  check("back button: bot > team with scroll restored", await waitFor(`Math.abs(${scroller}.scrollTop - ${teamAt}) <= 2`), { teamAt, now: await ev(`${scroller}.scrollTop`) });
  await click(row("Boss Video"));
  await atBot();
  await escape();
  check("Escape: bot > team", (await atTeam()) && (await current()) === "Video");
  await escape();
  check("Escape: team > list", !!(await atList()));
  await click(row("Research"));
  await atTeam();
  check("team with 0 bots: only the Boss and New bot", await ev(`!!${row("Boss Research")} && !!${row("New bot")} && !${byText("button", "Show all 1")}`));
  await click(crumb("Teams & bots"));
  await atList();

  // Perubahan belum disimpan
  await click(row("Scribe"));
  await atBot();
  await setValue('textarea[aria-label="Soul"]', "Unsaved soul");
  await click(crumb("Marketing"));
  check("unsaved Soul asks before leaving", await waitFor(`!!${q(DIALOG)}`));
  await click(byText(`${DIALOG} button`, "Cancel"));
  check("Cancel keeps the Soul draft", (await waitFor(`!${q(DIALOG)}`)) && (await ev(`document.querySelector('textarea[aria-label="Soul"]').value`)) === "Unsaved soul");
  await click(crumb("Marketing"));
  await click(byText(`${DIALOG} button`, "Discard"));
  check("Discard leaves", !!(await atTeam()));

  await click(q('[aria-label="Edit folders"]'));
  await setValue('textarea[aria-label="Folders, one path per line"]', "C:\\\\Projects\\\\video");
  await ev(`document.activeElement.blur()`);
  await escape();
  check("open Folders editor with changes asks before leaving", await waitFor(`!!${q(DIALOG)}`));
  await click(byText(`${DIALOG} button`, "Cancel"));
  check("Cancel keeps the Folders text", (await waitFor(`!${q(DIALOG)}`)) && (await ev(`!!document.querySelector('textarea[aria-label="Folders, one path per line"]')?.value`)));
  await click(crumb("Teams & bots"));
  await click(byText(`${DIALOG} button`, "Discard"));
  check("Discard drops the editor", !!(await atList()));

  // Tautan langsung
  await go(`${LIST}&team=${video}&bot=${videoBots[0]}`);
  check("direct link to an existing bot", (await atBot()) && (await current()) === "Narrator", await current());
  await go(`${LIST}&team=${video}&bot=nope`);
  check("direct link to a missing bot lands on its team with a notice", await waitFor(has("That bot is no longer available."), 15_000), await hashSearch());
  await go(`${LIST}&team=nope`);
  check("direct link to a missing team lands on the list with a notice", await waitFor(has("That team is no longer available."), 15_000), await hashSearch());

  // Screenshot + 720 px
  const shots = [["light", 1280, "terang"], ["dark", 1280, "gelap"], ["light", 720, "terang"], ["tasku-light", 1280, "krem"]];
  const pages = [
    ["daftar", LIST, atList],
    ["team", `${LIST}&team=${video}`, atTeam],
    ["bot", `${LIST}&team=${marketing}&bot=${scribe}`, atBot],
  ];
  for (const [name, hash, ready] of pages) {
    await viewport(1280);
    await go(LIST);
    await go(hash);
    // Muat ulang: pemberitahuan tautan hilang dari cek sebelumnya tidak ikut terpotret.
    await page.send("Page.reload", {});
    await sleep(1500);
    await ready();
    await sleep(1200);
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1 });
    for (const [theme, width, label] of shots) {
      await setTheme(theme);
      await viewport(width);
      await ev(`(document.activeElement?.blur?.(), ${scroller}.scrollTop = 0)`);
      await sleep(250);
      const { data } = await page.send("Page.captureScreenshot", { format: "png" });
      writeFileSync(join(outDir, `${name}-${label}-${width}.png`), Buffer.from(data, "base64"));
      if (width === 720) {
        const size = await overflow();
        check(`720: no horizontal overflow on ${name}`, size.doc <= 0 && size.pane <= 0, size);
      }
    }
    await setTheme("light");
  }
  await viewport(720);
  await go(`${LIST}&team=${video}&bot=${videoBots[0]}`);
  await atBot();
  const narrow = await ev(`(() => { const nav = document.querySelector('nav[aria-label="Breadcrumb"]'); const shown = [...nav.querySelectorAll("button, [aria-current], h1")].filter((el) => el.getBoundingClientRect().width > 1).map((el) => el.textContent.trim()); const back = [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Back to app" && b.getBoundingClientRect().width > 0); return { shown, back: !!back }; })()`);
  check("720: trail shows parent and current page, plus the back arrow", JSON.stringify(narrow.shown) === JSON.stringify(["Video", "Narrator"]) && narrow.back, narrow);
  await click(crumb("Video"));
  check("720: parent crumb goes up", !!(await atTeam()));
  await click(`[...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Back to app" && b.getBoundingClientRect().width > 0)`);
  check("720: back arrow leaves Settings", await waitFor(`!${q(PANE)}`), await hashSearch());

  check("0 unexpected console errors", report.consoleErrors.length === 0, report.consoleErrors);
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
