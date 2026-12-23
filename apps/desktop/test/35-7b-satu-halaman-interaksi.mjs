/**
 * Fase 35.7b — versi pembanding "satu halaman": urutan bagian, pencarian & fokus, draf Soul, konflik, bagian gagal, screenshot halaman penuh.
 * Lebar kolom 720 px (tampilan 36.0a) disuntikkan lewat CSS oleh skrip ini saja, BUKAN kode aplikasi.
 *
 * Penggunaan:
 *   node apps/desktop/test/35-7b-satu-halaman-interaksi.mjs [outDir]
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
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "35-7b-satu-halaman"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend not found (set WORKS_PYTHON)");

// Isolated temp WORKS_DATA_DIR — never touch %APPDATA%\Works\works.db
const dataDir = mkdtempSync(join(tmpdir(), "works-35-7b-page-"));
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

const electron = spawn(createRequire(import.meta.url)("electron"), [
  // Jendela uji yang tertutup jendela lain berhenti menganimasikan: menu Radix yang menutup tidak pernah dilepas (pilih Team gagal).
  "--disable-backgrounding-occluded-windows",
  "--disable-renderer-backgrounding",
  desktopDir,
], { env, stdio: process.env.UJI_DEBUG ? ["ignore", "inherit", "inherit"] : "ignore" });
let page;
const ev = (expr) => page.evaluate(expr).catch((error) => { if (process.env.UJI_DEBUG) console.log("evaluate gagal:", error.message, String(expr).slice(0, 160)); throw error; });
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

const openPane = async () => {
  await ev(`location.hash = "#/settings?section=teams"`);
  if (!(await waitFor(`!!${q('[aria-label="Team settings view"]')}`, 90_000))) throw new Error("pane did not load");
};
const reload = async () => {
  await page.send("Page.reload", {});
  await sleep(1000);
  await openPane();
};
const chooseTeam = async (name) => {
  const chosen = `${q("#team-name")}?.value === ${JSON.stringify(name)}`;
  if (await waitFor(chosen, 5000)) return;
  // Sesudah muat ulang daftar Tim bisa belum lengkap saat menu pertama dibuka; ulangi sampai terpilih.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await click(q('[aria-label="Team"]'));
    if (await waitFor(`!!(${byText('[role="option"]', name)})`, 3000)) await click(byText('[role="option"]', name));
    else await press("Escape");
    // Menu yang sedang menutup masih menutupi tombol di bawahnya: tunggu sampai hilang.
    if (await waitFor(`${chosen} && !document.querySelector("[role=listbox]")`, 8000)) return;
  }
  throw new Error(`team not selected: ${name}; ` + (await ev(`JSON.stringify({ hash: location.hash, value: document.querySelector("#team-name")?.value ?? null, id: document.querySelector("input")?.id, listbox: document.querySelector("[role=listbox]")?.outerHTML.slice(0, 400), inputs: [...document.querySelectorAll("input")].map((i) => i.id + "=" + i.value).slice(0, 8) })`)));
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
const COLUMN_CSS = `.settings-scale{padding-left:max(20px,calc((100% - 720px)/2))!important;padding-right:max(20px,calc((100% - 720px)/2))!important}`;
const scroller = `document.querySelector(".settings-scale")`;
const sectionTitles = () => ev(`[...document.querySelectorAll(".settings-scale section h2")].map((h) => h.textContent.trim())`);
const card = (title) => `[...document.querySelectorAll(".settings-scale section")].find((s) => s.querySelector("h2")?.textContent.trim() === ${JSON.stringify(title)})`;
const setValue = (selector, value) => ev(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement : HTMLInputElement; Object.getOwnPropertyDescriptor(proto.prototype, "value").set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event("input", { bubbles: true })); })()`);
const soulValue = () => ev(`document.querySelector('textarea[aria-label="Soul"]')?.value`);

try {
  page = await waitForPage(port, { urlIncludes: "app://works/", timeout: 90_000 });
  await page.send("Runtime.enable");
  await page.send("Page.bringToFront");
  await page.send("Log.enable");
  await page.send("Network.enable");
  page.on((evt) => {
    if (evt.method === "Runtime.exceptionThrown") report.consoleErrors.push(evt.params?.exceptionDetails?.text ?? "exceptionThrown");
    const entry = evt.method === "Log.entryAdded" ? evt.params.entry : null;
    if (entry?.level !== "error") return;
    // Kegagalan yang disengaja (409 konflik, URL diblokir) dicatat terpisah.
    const list = entry.source === "network" && /409|ERR_BLOCKED_BY_CLIENT/.test(entry.text) ? report.expectedRejections : report.consoleErrors;
    list.push(entry.text);
  });
  await viewport(1280, 800);
  await waitFor(`!!window.works?.getConnection`, 30_000);
  await sleep(1500);

  const team = await api("POST", "/api/bot-teams", { slug: "marketing", name: "Marketing", description: "Campaigns and copy." });
  const created = await api("POST", "/api/bots", { team_id: (team.team ?? team).id, slug: "scribe", name: "Scribe", role_tag: "writer" });
  const botId = (created.bot ?? created).id;
  const detail = () => api("GET", `/api/bots/${botId}`);
  const putDoc = async (kind, content, summary) => api("PUT", `/api/bots/${botId}/docs/${kind}`, { content, summary, expected_version: (await detail()).docs?.[kind]?.version ?? 0 });
  await putDoc("soul", "You are Scribe, the writer of the marketing team.\nWrite plainly. Offer one headline, then two alternatives.\nNever invent figures.", "Soul edited");
  const notes = ["The brand voice is calm and direct.", "Newsletters go out on Tuesdays.", "Avoid exclamation marks in subject lines.", "Prices are quoted without tax.", "The audience is mostly small shop owners.", "Use sentence case in headlines.", "Link to the help page, not the home page.", "Reply drafts stay under 120 words.", "The spring campaign ends in April.", "Product names are never translated.", "Ask before quoting a customer."];
  for (let i = 1; i <= notes.length; i += 1) await putDoc("memory", notes.slice(0, i).join("\n"), "Added 1 memory");

  const column = () => ev(`(() => { const s = document.createElement("style"); s.id = "uji-kolom"; s.textContent = ${JSON.stringify(COLUMN_CSS)}; document.getElementById("uji-kolom")?.remove(); document.head.append(s); })()`);
  const openBot = async () => {
    await chooseTeam("Marketing");
    await click(byText("button, [role=radio], [role=tab]", "Bots"));
    await click(q('[aria-label="Open Scribe"]'));
    await waitFor(`!!${card("History")} && !!${q('[aria-label="Restore Memory version 10"]')}`);
  };
  const fresh = async () => {
    await reload();
    await column();
    await openBot();
  };

  await fresh();
  const titles = await sectionTitles();
  const want = ["Bot", "Settings", "Soul", "Memory", "Memory layers", "Notifications", "History", "Archive"];
  check("section order, Archive last", JSON.stringify(titles) === JSON.stringify(want), titles);
  check("no segmented Bot page control", !(await ev(`!!${q('[aria-label="Bot page"]')}`)));

  const rows = (title) => ev(`${card(title)}.querySelectorAll('button[aria-label^="Forget:"], button[aria-label^="Restore "]').length`);
  const toggle = (title, text) => `[...${card(title)}.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(${JSON.stringify(text)}))`;
  const hasToggle = async () => [await ev(`${toggle("Memory", "Show all")}?.textContent`), await ev(`${toggle("History", "Show all")}?.textContent`)];
  check("collapsed: 5 memories, counted buttons, History has no own scroll", (await rows("Memory")) === 5 && JSON.stringify(await hasToggle()) === JSON.stringify(["Show all 11", "Show all 14"]) && !(await ev(`[...${card("History")}.querySelectorAll("*")].some((el) => el.scrollHeight > el.clientHeight && /auto|scroll/.test(getComputedStyle(el).overflowY))`)), { memory: await rows("Memory"), buttons: await hasToggle() });

  // Halaman penuh: tinggikan jendela sampai isi tidak perlu digulir.
  const fullPages = async (state) => {
    const backgrounds = {};
    for (const [theme, width] of [["light", 1280], ["dark", 1280], ["light", 720]]) {
      await setTheme(theme);
      await viewport(width, 800);
      const extra = await ev(`${scroller}.scrollHeight - ${scroller}.clientHeight`);
      await viewport(width, 800 + extra + 4);
      await ev(`(document.activeElement?.blur?.(), ${scroller}.scrollTop = 0)`);
      backgrounds[theme] = await ev("getComputedStyle(document.body).backgroundColor");
      check(`${state} page fits ${theme} ${width}`, (await ev(`${scroller}.scrollHeight - ${scroller}.clientHeight`)) <= 0);
      await shot(`${state}-${theme}-${width}`);
    }
    check(`${state}: theme changes background`, backgrounds.light !== backgrounds.dark, backgrounds);
    await setTheme("light");
    await viewport(1280, 800);
    report[`${state}Screens`] = await ev(`+(${scroller}.scrollHeight / ${scroller}.clientHeight).toFixed(1)`);
  };
  await fullPages("terlipat");
  await click(toggle("Memory", "Show all"));
  await click(toggle("History", "Show all"));
  check("expanded: every row, Show less", (await rows("Memory")) === 11 && !!(await ev(`!!${toggle("History", "Show less")}`)), await rows("Memory"));
  await fullPages("terbuka");
  await click(toggle("Memory", "Show less"));
  await click(toggle("History", "Show less"));
  check("collapses again", (await rows("Memory")) === 5);

  // Tambah dan lupakan dari keyboard: baris baru terlihat, fokus tidak hilang.
  const focused = () => ev(`document.activeElement?.getAttribute("aria-label")`);
  await setValue('input[aria-label="New memory"]', "Events are announced on Fridays.");
  await ev(`${byText("button", "Add")}.focus()`);
  await press("Enter");
  check("add: new row visible, focus kept", (await waitFor(`!!${q('[aria-label="Forget: Events are announced on Fridays."]')}`)) && (await rows("Memory")) === 5 && (await focused()) === "New memory", await focused());
  await ev(`${q('[aria-label="Forget: Events are announced on Fridays."]')}.focus()`);
  await press("Enter");
  check("forget: focus moves to the neighbouring row", await waitFor(`document.activeElement?.getAttribute("aria-label") === "Forget: Ask before quoting a customer."`), await focused());

  for (const [width, height] of [[1280, 800], [720, 800], [720, 600]]) {
    await viewport(width, height);
    const size = await overflow('[role="switch"]');
    check(`no horizontal overflow ${width}x${height}`, size.doc <= 0 && size.pane <= 0, size);
  }
  await viewport(1280, 800);

  // Draf Soul selamat saat bagian lain disimpan.
  await setValue('textarea[aria-label="Soul"]', "Unsaved soul draft");
  await click(q('[role="switch"][aria-label="Mute Scribe"]'));
  await waitFor(`${q('[role="switch"][aria-label="Mute Scribe"]')}.getAttribute("aria-checked") === "true"`);
  check("draft survives saving notifications", (await soulValue()) === "Unsaved soul draft", await soulValue());
  // Muat ulang data Bot yang gagal: halaman dan draf tetap.
  // Hanya GET detail yang digagalkan: `setBlockedURLs` juga mengenai `.../docs/memory`, jadi tulisannya ikut gagal.
  await ev(`(() => { const real = window.fetch; window.__realFetch = real; window.fetch = (url, init) => (init?.method ?? "GET") === "GET" && String(url).endsWith(${JSON.stringify(`/api/bots/${botId}`)}) ? Promise.reject(new TypeError("blocked by test")) : real(url, init); })()`);
  await setValue('input[aria-label="New memory"]', "Launch is in March.");
  await click(byText("button", "Add"));
  await sleep(2000);
  check("the write itself succeeded", await waitFor(`!!${q('[aria-label="Forget: Launch is in March."]')} || document.querySelector('input[aria-label="New memory"]').value === ""`));
  check("failed refetch keeps the page and the draft", (await soulValue()) === "Unsaved soul draft" && (await sectionTitles()).length === want.length, await sectionTitles());
  check("failed refetch shows a notice", await waitFor(has("Could not refresh")));
  await ev(`${scroller}.scrollTop = 0`);
  await shot("muat-ulang-gagal-light-1280");
  await ev(`void (window.fetch = window.__realFetch)`);
  await click(byText("button", "Retry"));
  check("Retry clears the notice", await waitFor(`!${has("Could not refresh")}`));

  // Ke daftar Bot lalu kembali.
  await click(byText("button", "Back to bots"));
  await click(q('[aria-label="Open Scribe"]'));
  await waitFor(`!!${q('textarea[aria-label="Soul"]')}`);
  check("draft survives leaving the bot page", (await soulValue()) === "Unsaved soul draft", await soulValue());

  // Konflik: dokumen berubah di server selagi draf terbuka.
  await putDoc("soul", "Changed from chat.", "Soul edited");
  await click(`[...${card("Soul")}.querySelectorAll("button")].find((b) => b.textContent.trim() === "Save")`);
  check("conflict dialog opens", await waitFor(has("Soul changed while you were editing")));
  await shot("konflik-light-1280");
  await press("Escape");
  check("cancel keeps the draft and Settings stays open", (await waitFor(`!${has("Soul changed while you were editing")}`)) && (await soulValue()) === "Unsaved soul draft" && (await ev(`!!${scroller}`)));

  // Pencarian: gulir ke bagian dan fokus keyboard ikut.
  for (const title of ["Notifications", "Soul", "History"]) {
    await ev(`${scroller}.scrollTop = 0`);
    await click(q('[aria-label="Search settings"]'));
    await setValue('[aria-label="Search settings"]', title);
    const option = `[...document.querySelectorAll("#settings-results [role=option]")].find((o) => o.textContent.startsWith(${JSON.stringify(title)}) && o.textContent.includes("Teams & bots"))`;
    await click(option);
    const focused = await waitFor(`document.activeElement === ${card(title)}`, 5000);
    await sleep(900);
    const visible = await ev(`(() => { const r = ${card(title)}.getBoundingClientRect(); const v = ${scroller}.getBoundingClientRect(); return r.top < v.bottom && r.bottom > v.top; })()`);
    check(`search "${title}" scrolls and focuses`, focused && visible, { focused, visible, active: await ev(`document.activeElement?.tagName + " " + (document.activeElement?.textContent ?? "").slice(0, 40)`) });
  }
  check("draft survives searching", (await soulValue()) === "Unsaved soul draft", await soulValue());

  // Pencarian tanpa Bot terbuka (dari daftar Bot, tab Team, dan pane lain): daftar Bot + petunjuk.
  const search = async (title) => {
    await click(q('[aria-label="Search settings"]'));
    await setValue('[aria-label="Search settings"]', title);
    await click(`[...document.querySelectorAll("#settings-results [role=option]")].find((o) => o.textContent.startsWith(${JSON.stringify(title)}) && o.textContent.includes("Teams & bots"))`);
  };
  for (const [from, title] of [["list", "Soul"], ["team", "Memory"], ["pane", "History"], ["pane", "Notifications"]]) {
    if (from === "pane") await ev(`location.hash = "#/settings?section=chat"`);
    else {
      await click(byText("button", "Back to bots"));
      if (from === "team") await click(byText("button, [role=radio], [role=tab]", "Team"));
    }
    await sleep(300);
    await search(title);
    const hint = `Choose a bot to see its ${title}.`;
    const ok = await waitFor(`!!${q("[data-bot-pick-hint]")} && ${has(hint)} && document.activeElement === ${q("[data-bot-pick-hint]")}?.closest("section")`, 8000);
    check(`search "${title}" from ${from} without a bot: list with hint`, ok, await ev(`document.activeElement?.textContent?.slice(0, 80)`));
    if (title === "Soul") await shot("petunjuk-pilih-bot-light-1280");
    // Dari pane lain pilihan Team kembali ke yang pertama (perilaku lama pemilih Team).
    if (from === "pane") {
      // `chooseTeam` membaca nama Team dari tab Team.
      await click(byText("button, [role=radio], [role=tab]", "Team"));
      await chooseTeam("Marketing");
      await click(byText("button, [role=radio], [role=tab]", "Bots"));
    }
    await click(q('[aria-label="Open Scribe"]'));
    await waitFor(`!!${q('textarea[aria-label="Soul"]')}`);
  }

  // History gagal dimuat: bagian lain tetap tampil.
  await page.send("Network.setBlockedURLs", { urls: [`*api/bots/${botId}/history`] });
  await reload();
  await column();
  await chooseTeam("Marketing");
  await click(byText("button, [role=radio], [role=tab]", "Bots"));
  await click(q('[aria-label="Open Scribe"]'));
  await waitFor(`!!${card("History")}?.querySelector("[role=alert]")`, 15_000);
  await sleep(1500);
  check("failed history leaves the other sections", (await sectionTitles()).length === want.length && (await soulValue()) === "Changed from chat.", await sectionTitles());
  await ev(`${card("History")}.scrollIntoView({ block: "center" })`);
  await sleep(250);
  await shot("history-gagal-light-1280");

  check("0 unexpected console errors", report.consoleErrors.length === 0, report.consoleErrors);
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
