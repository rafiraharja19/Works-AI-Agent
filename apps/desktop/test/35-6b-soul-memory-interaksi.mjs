/**
 * Fase 35.6b — Uji Electron nyata & screenshot tab "Soul & memory": Save, tambah/Forget memori, Restore, konflik versi.
 *
 * Penggunaan:
 *   node apps/desktop/test/35-6b-soul-memory-interaksi.mjs [outDir]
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
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "35-6b-soul-memory"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend not found (set WORKS_PYTHON)");

// Isolated temp WORKS_DATA_DIR — never touch %APPDATA%\Works\works.db
const dataDir = mkdtempSync(join(tmpdir(), "works-35-6b-"));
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
    // Menu yang sedang menutup masih menutupi tombol di bawahnya: tunggu sampai hilang.
    if (await waitFor(`${chosen} && !document.querySelector("[role=listbox]")`, 8000)) return;
  }
  throw new Error(`team not selected: ${name}`);
};
const SOUL = 'textarea[aria-label="Soul"]';
const NOTE = 'input[aria-label="New memory"]';
const DIALOG = '[role="alertdialog"]';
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
    // Kegagalan jaringan (409 yang disengaja) dicatat terpisah, bukan disembunyikan.
    const entry = evt.method === "Log.entryAdded" ? evt.params.entry : null;
    if (entry?.level !== "error") return;
    const list = entry.source === "network" && / 409 /.test(entry.text) ? report.expectedRejections : report.consoleErrors;
    list.push(entry.text);
  });
  await viewport(1280, 800);
  await waitFor(`!!window.works?.getConnection`, 30_000);
  await waitFor(`document.body.innerText.length > 0`, 30_000);
  await sleep(1500);

  const team = await api("POST", "/api/bot-teams", { slug: "marketing", name: "Marketing", description: "Campaigns and copy." });
  const created = await api("POST", "/api/bots", { team_id: (team.team ?? team).id, slug: "scribe", name: "Scribe", role_tag: "writer" });
  const botId = (created.bot ?? created).id;
  const doc = async (kind) => (await api("GET", `/api/bots/${botId}`)).docs[kind];
  const openDocs = async () => {
    await reload();
    await chooseTeam("Marketing");
    await click(byText("button, [role=radio], [role=tab]", "Bots"));
    await click(q('[aria-label="Open Scribe"]'));
    await click(byText("button, [role=radio], [role=tab]", "Soul & memory"));
    await waitFor(`!!${q(SOUL)} && ${has("Sources: You")}`);
  };
  /** Tiga keadaan wajib: terang + gelap 1280, terang 720. */
  const shots = async (name, anchor) => {
    for (const [theme, width] of [["light", 1280], ["dark", 1280], ["light", 720]]) {
      await setTheme(theme);
      await viewport(width, 800);
      if (anchor) await scrollTo(anchor);
      await shot(`${name}-${theme}-${width}`);
    }
    await setTheme("light");
    await viewport(1280, 800);
  };
  const save = byText("button", "Save");

  await openDocs();
  check("empty state", await waitFor(has("Nothing remembered yet") + " && " + has("Empty · the bot uses its role only")));
  await shots("empty", "Soul");

  // Soul: Discard lalu Save.
  await type(SOUL, "Draft to discard", false);
  await click(byText("button", "Discard"));
  check("Discard restores saved text", await waitFor(`${q(SOUL)}.value === ""`));
  await type(SOUL, "You are Scribe.\nWrite short, plain copy.", false);
  await click(save);
  check("Soul saved", await waitFor(has("Version 2 · saved by you")), await doc("soul"));

  // Memory: tambah lewat Enter, Forget, Restore.
  await type(NOTE, "Product is called Works.");
  check("first memory added", await waitFor(`!!${q('[aria-label="Forget: Product is called Works."]')}`));
  await type(NOTE, "Owner prefers British spelling.");
  check("second memory added", await waitFor(`!!${q('[aria-label="Forget: Owner prefers British spelling."]')}`));
  await click(q('[aria-label="Forget: Product is called Works."]'));
  check("Forget removes the line", await waitFor(`!${q('[aria-label="Forget: Product is called Works."]')}`));
  await click(q('[aria-label="Restore Memory version 3"]'));
  check("Restore brings the line back", await waitFor(`!!${q('[aria-label="Forget: Product is called Works."]')}`));
  check("Restore adds a revision", (await doc("memory")).version === 5, await doc("memory"));
  await openDocs();
  check("state persists after reload", await waitFor(`${q(SOUL)}.value.startsWith("You are Scribe.") && !!${q('[aria-label="Forget: Product is called Works."]')}`));
  await shots("main-soul", "Soul");
  await shots("main-memory", "Memory");
  await shots("main-history", "History");

  // Konflik nyata: penulis lain menyimpan saat draf masih terbuka.
  const clash = async (mine, theirs) => {
    await type(SOUL, mine, false);
    await api("PUT", `/api/bots/${botId}/docs/soul`, { content: theirs, expected_version: (await doc("soul")).version, summary: "Soul edited" });
    await click(save);
    return waitFor(`!!${q(DIALOG)}`);
  };
  check("conflict dialog opens", await clash("You are Scribe.\nWrite playful copy.", "You are Scribe.\nWrite formal copy."));
  check("dialog shows both versions", await ev(`${q(DIALOG)}.innerText.includes("formal copy") && ${q(DIALOG)}.innerText.includes("playful copy")`));
  await shots("conflict");
  await press("Escape");
  check("Cancel keeps the draft", await waitFor(`!${q(DIALOG)} && ${q(SOUL)}.value.includes("playful copy")`));
  check("Cancel writes nothing", (await doc("soul")).content.includes("formal copy"));
  await click(save);
  await click(byText("button", "Keep mine"));
  check("Keep mine saves mine", await waitFor(`!${q(DIALOG)} && !${has("Unsaved changes")}`) && (await doc("soul")).content.includes("playful copy"), await doc("soul"));
  await clash("You are Scribe.\nWrite in rhyme.", "You are Scribe.\nWrite bullet lists.");
  await click(byText("button", "Use theirs"));
  check("Use theirs keeps the saved text", await waitFor(`!${q(DIALOG)} && ${q(SOUL)}.value.includes("bullet lists")`));
  const history = await api("GET", `/api/bots/${botId}/history`);
  check("losing draft stays in History", history.revisions.filter((r) => r.doc_kind === "soul").length >= 7, history.revisions.filter((r) => r.doc_kind === "soul"));

  for (const [width, height] of [[1280, 800], [720, 800], [720, 600]]) {
    await viewport(width, height);
    const size = await overflow(SOUL);
    check(`no horizontal overflow ${width}x${height}`, size.doc <= 0 && size.pane <= 0, size);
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
