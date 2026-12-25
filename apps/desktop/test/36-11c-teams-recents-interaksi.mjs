/**
 * Fase 36.11c — Uji Electron nyata pilihan Teams dan Recents, klik kanan, seret, dan keyboard: terang dan gelap, 1280 dan 720 px,
 * dengan 30 Team dan 200 chat. Data contoh di WORKS_DATA_DIR sementara; database asli tidak disentuh.
 *
 * Penggunaan (sesudah `vite build` di apps/ui): node apps/desktop/test/36-11c-teams-recents-interaksi.mjs [outDir]
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage } from "./cdp.mjs";

const desktopDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = join(desktopDir, "..", "..");
const agentDir = join(repoRoot, "services", "agent");
const uiDist = join(repoRoot, "apps", "ui", "dist");
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "36-11c-teams-recents"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(agentDir, ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend not found (set WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-36-11c-"));
const pyEnv = { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" };
const port = await freePort();
const env = { ...pyEnv, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: uiDist };
delete env.ELECTRON_RUN_AS_NODE;

const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const failures = [];
const consoleErrors = [];
const check = (name, ok, detail) => {
  console.log(`${ok ? "  ok " : "GAGAL"} ${name}${ok || detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`);
  if (!ok) failures.push(name);
};

const ev = async (expression) => {
  const { result, exceptionDetails } = await page.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
};

async function waitFor(expr, label, timeout = 30_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      if (await ev(expr)) return true;
    } catch {
      // halaman sedang dimuat ulang
    }
    await sleep(150);
  }
  check(`menunggu ${label}`, false);
  return false;
}

/** Elemen pertama yang tampak; `text` menyaring menurut isi teks. */
const find = (sel, text) =>
  `[...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.getBoundingClientRect().width${text ? ` && e.textContent.includes(${JSON.stringify(text)})` : ""})`;

async function click(sel, text) {
  const pos = await ev(`(() => { const el = ${find(sel, text)}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!pos) return false;
  for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, ...pos, button: "left", clickCount: 1 });
  await sleep(350);
  return true;
}

async function press(key, code, text) {
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key, code: key, windowsVirtualKeyCode: code, ...(text ? { text } : {}) });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key, code: key, windowsVirtualKeyCode: code });
  await sleep(350);
}

const parkMouse = () => page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 600, y: 300 });
const size = (width, height) => page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });

/** PNG satu elemen (skala 1) atau seluruh jendela. */
async function shot(path, sel) {
  const params = { format: "png" };
  if (sel) {
    const box = await ev(`(() => { const el = ${find(sel)}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height }; })()`);
    if (!box) return check(`potongan ${path}: elemen ada`, false, sel);
    params.clip = { ...box, scale: 1 };
  }
  const capture = async () => {
    await page.send("Page.bringToFront");
    return page.send("Page.captureScreenshot", params, 45_000);
  };
  // Mesin penuh: potret pertama kadang lewat batas waktu.
  const taken = await capture().catch(capture).catch((error) => error);
  if (taken instanceof Error) return check(`potret ${path}`, false, taken.message);
  writeFileSync(path, Buffer.from(taken.data, "base64"));
}

const noOverflow = async (label) => check(`${label}: tanpa gulir mendatar`, !(await ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`)));

const DEFAULT_ORDER = ["new", "search", "inbox", "memory", "skills", "tasks", "teams", "recents"];
const enter = () => press("Enter", 13, "\r");
const focus = (expr) => ev(`(() => { const el = ${expr}; if (!el) return false; el.scrollIntoView({ block: "center" }); el.focus(); return document.activeElement === el; })()`);
const stored = () => ev(`JSON.parse(localStorage.getItem("works.sidebarLayout") ?? "null")`);
async function setLayout(extra = {}) {
  await ev(`(() => { localStorage.setItem("works.sidebarLayout", JSON.stringify(${JSON.stringify({ version: 1, order: DEFAULT_ORDER, vis: {}, ...extra })})); window.dispatchEvent(new Event("works:sidebar-layout-change")); })()`);
  await sleep(700);
}
/** Sidebar yang tampak: kolom (>= 900 px) atau overlay. */
const SB = `[...document.querySelectorAll('[data-sidebar-scroll], nav[aria-label="Main"]')].find((e) => e.getBoundingClientRect().width)?.closest("aside, [role=dialog], #app-sidebar")`;
const sb = (body) => ev(`(() => { const root = ${SB}; if (!root) return null; return (${body})(root); })()`);
const teamRows = () => sb(`(r) => [...r.querySelectorAll('[data-team-list="expanded"] [data-team-item]')].map((e) => ({ id: e.dataset.teamItem, pinned: e.dataset.teamPinned === "true", name: e.querySelector("[data-team-select]").getAttribute("aria-label").replace(/ settings.*$/, ""), signal: e.querySelector("[data-team-row]").dataset.teamSignal ?? "idle" }))`);
const chatRows = () => sb(`(r) => [...r.querySelectorAll("[data-recent-chat]")].map((e) => e.querySelector("button").textContent)`);
const recentsText = () => sb(`(r) => r.querySelector("[data-sidebar-recents]").innerText`);
const scrollers = () => sb(`(r) => [r, ...r.querySelectorAll("*")].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 1).map((e) => e.hasAttribute("data-sidebar-scroll") ? "sidebar" : e.className.toString().slice(0, 60))`);
const itemOrder = () => sb(`(r) => [...r.querySelectorAll("[data-sidebar-item]")].map((e) => e.dataset.sidebarItem).filter((v, i, a) => a.indexOf(v) === i)`);
const menuItems = () => ev(`[...document.querySelectorAll('[role="menu"] [role="menuitem"]')].map((e) => e.textContent.trim())`);
const itemEl = (id) => `${SB}.querySelector('[data-sidebar-item="${id}"]')`;
const center = (expr) => ev(`(() => { const el = ${expr}; if (!el) return null; el.scrollIntoView({ block: "nearest" }); const r = el.getBoundingClientRect(); return { x: Math.round(r.left + Math.min(r.width / 2, 60)), y: Math.round(r.top + r.height / 2) }; })()`);
async function rightClick(expr) {
  const pos = await center(expr);
  for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, ...pos, button: "right", clickCount: 1 });
  await sleep(500);
}
/** Gulir barisnya dulu: `click` tidak menggulir. */
const clickIn = async (sel) => {
  await ev(`${SB}.querySelector(${JSON.stringify(sel)}).scrollIntoView({ block: "center" })`);
  return click(sel);
};
const menuItem = (text) => click('[role="menuitem"]', text);
const escape = () => press("Escape", 27);
/** Seret asli: Chromium memulai drag dari gerakan mouse, lalu CDP meneruskan dragOver dan drop. */
async function drag(from, to, tag) {
  const a = await center(itemEl(from));
  const b = await center(itemEl(to));
  let data = null;
  page.on((evt) => { if (evt.method === "Input.dragIntercepted") data = evt.params.data; });
  await page.send("Input.setInterceptDrags", { enabled: true });
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", ...a, button: "left", buttons: 1, clickCount: 1 });
  for (let i = 1; i <= 5; i++) await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: a.x, y: a.y + i * (b.y > a.y ? 4 : -4), button: "left", buttons: 1 });
  const end = Date.now() + 5000;
  while (!data && Date.now() < end) await sleep(100);
  let marker = null;
  if (data) {
    for (const type of ["dragEnter", "dragOver"]) await page.send("Input.dispatchDragEvent", { type, ...b, data });
    await sleep(300);
    marker = await sb(`(r) => r.querySelector("[data-drop]")?.dataset.drop ?? null`);
    await shot(join(outDir, `seret-${from}-${tag}.png`));
    await page.send("Input.dispatchDragEvent", { type: "drop", ...b, data });
  }
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...b, button: "left", clickCount: 1 });
  await page.send("Input.setInterceptDrags", { enabled: false });
  await sleep(600);
  return { started: !!data, marker };
}

async function chat() {
  await ev(`location.hash = "#/chat"`);
  await sleep(600);
}
async function openOverlay() {
  if (await ev(`!!${SB}`)) return;
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "b", code: "KeyB", windowsVirtualKeyCode: 66, modifiers: 2 });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "b", code: "KeyB", windowsVirtualKeyCode: 66, modifiers: 2 });
  await waitFor(`!!${SB}`, "overlay sidebar", 5_000);
  await sleep(600);
}

async function reload(theme) {
  await ev(`(() => {
    for (const key of Object.keys(localStorage)) if (key.startsWith("works.workspaceLayout") || key.startsWith("works.sidebar") || key === "works.channelCollapsed") localStorage.removeItem(key);
    localStorage.setItem("works.setup.skipped", "1");
    localStorage.setItem("works.theme", ${JSON.stringify(theme)});
    window.works.desktop.setTheme(${JSON.stringify(theme)});
    localStorage.setItem("works.activeTeamId.v1", "umum");
    window.__reloading = true;
    location.hash = "#/chat";
  })()`);
  await page.send("Page.reload", { ignoreCache: true });
  await waitFor(`!window.__reloading && document.readyState === "complete" && !!document.querySelector("#app-sidebar nav")`, "aplikasi termuat");
  await waitFor(`document.documentElement.dataset.theme === ${JSON.stringify(theme)}`, `tema ${theme}`, 5_000);
  await waitFor(`document.querySelectorAll('[data-team-item]').length === 31 && document.querySelectorAll('[data-recent-chat]').length > 0`, "30 Team dan chat", 30_000);
  await waitFor(`!!document.querySelector('[data-team-signal="awaiting_input"], [data-team-signal="approval"]')`, "sinyal Team", 30_000);
  await sleep(1000);
}

try {
  page = await waitForPage(port, { urlIncludes: "app://works/", timeout: 240_000 });
  await page.send("Runtime.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  page.on((evt) => {
    if (evt.method === "Runtime.consoleAPICalled" && evt.params?.type === "error") consoleErrors.push((evt.params.args ?? []).map((a) => a.value ?? a.description ?? "").join(" "));
    else if (evt.method === "Runtime.exceptionThrown") consoleErrors.push(evt.params?.exceptionDetails?.text ?? "exceptionThrown");
  });
  await waitFor(`typeof window.works === "object" && !!window.works.apiBase && !!window.works.token`, "backend", 60_000);
  await size(1280, 800);
  await waitFor(`!!document.querySelector("#app-sidebar nav")`, "sidebar pertama", 60_000);
  // Di mesin padat, permintaan pertama halaman bisa tertahan lebih dari batas waktu CDP: tunggu tanpa `await` di halaman.
  await ev(`void fetch(window.works.apiBase + "/api/bot-teams", { headers: { Authorization: "Bearer " + window.works.token } }).then((r) => (window.__apiUp = r.ok))`);
  await waitFor(`window.__apiUp === true`, "API siap", 240_000);
  // Satu evaluasi per Team: 60 permintaan sekaligus melewati batas waktu CDP di mesin yang sibuk.
  const ids = [];
  for (let i = 1; i <= 30; i++) {
    const n = String(31 - i).padStart(2, "0");
    const color = ["#0066d6", "#0e7490", "#7c3aed", "#b45309"][i % 4];
    ids.push(await ev(`(async () => {
      const post = async (path, body) => {
        const r = await fetch(window.works.apiBase + path, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + window.works.token }, body: JSON.stringify(body) });
        const data = await r.json();
        if (!r.ok) throw new Error(path + " " + r.status + " " + JSON.stringify(data));
        return data;
      };
      const { team } = await post("/api/bot-teams", { slug: "team-${n}", name: "Team ${n}", description: "Work of team ${n}", color_from: "${color}", color_to: "${color}", pinned: ${i === 3 || i === 4}, sidebar_order: ${i}, default_work_mode: "manual" });
      const { bot } = await post("/api/bots", { team_id: team.id, slug: "bot-${n}", name: "Bot ${n}", role_tag: "helper", color_from: "${color}", color_to: "${color}" });
      return { team: team.id, bot: bot.id };
    })()`));
  }

  console.log("langkah: 30 Team dibuat");
  const [quiet, approval, unread] = [ids[9], ids[19], ids[24]];
  const seed = `
import json, os, sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(agentDir)})
from store import db
from pending_tool_calls import save_pending_tool_call
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
now = datetime.now(timezone.utc)

def conv(title, age, team="umum", bot=None, channel="desktop", state="idle", pinned=0):
    at = (now - age).isoformat()
    row = {"title": title, "team_id": team, "origin_channel": channel, "pinned": pinned, "unread": 1 if state == "unread" else 0,
           "ai_status": "awaiting_input" if state == "approval" else "idle", "ai_status_at": db.now_iso()}
    if bot:
        row["bot_id"] = bot
    c = db.insert("conversations", row)
    m = db.insert("messages", {"conversation_id": c["id"], "role": "user", "content": title})
    db.execute("UPDATE conversations SET active_leaf_id = ?, last_message_at = ?, updated_at = ? WHERE id = ?", (m["id"], at, at, c["id"]))
    if state == "approval":
        card = {"kind": "approval", "question": title + "?", "header": "Step", "multiSelect": False, "tool": "run_command", "target": "pytest",
                "options": [{"label": "Allow", "description": "Run it"}, {"label": "Deny", "description": "Skip it"}]}
        save_pending_tool_call(c["id"], "ask_user_question", {"tool_name": "ask_user_question", "contents": [], "model": "gemini-3.1-flash-lite", "tree_parent_id": m["id"], "tree_expected_leaf_id": m["id"]}, questions=[card])

channels = ["desktop", "telegram", "whatsapp", "email"]
for i in range(200):
    conv("Chat %03d" % i, timedelta(hours=i * 2), channel=channels[i % 4], pinned=1 if i == 190 else 0)
conv("Old notes", timedelta(days=3), ${JSON.stringify(quiet.team)}, ${JSON.stringify(quiet.bot)})
conv("Run the gateway tests", timedelta(days=2), ${JSON.stringify(approval.team)}, ${JSON.stringify(approval.bot)}, state="approval")
conv("Report is ready", timedelta(minutes=1), ${JSON.stringify(unread.team)}, ${JSON.stringify(unread.bot)}, state="unread")
`;
  execFileSync(python, ["-c", seed], { env: pyEnv, encoding: "utf8" });

  for (const [theme, suffix] of [["light", "terang"], ["dark", "gelap"]].slice(0, Number(process.env.THEMES ?? 2))) {
    for (const width of [1280, 720].slice(0, Number(process.env.WIDTHS ?? 2))) {
      const tag = `${width}-${suffix}`;
      const t = (name) => `${tag}: ${name}`;
      console.log(`langkah: ${tag}`);
      await size(1280, 800);
      await reload(theme);
      await size(width, 800);
      await sleep(900);
      await openOverlay();
      await parkMouse();
      await shot(join(outDir, `bawaan-${tag}.png`));
      await noOverflow(tag);

      // 31 Team di susunan bawaan: Recents tidak terjepit dan Settings tidak tertimpa (cacat lama).
      for (const [height, minRecents, minRows] of [[800, 230, 2], [600, 180, 1]]) {
        await size(width, height);
        await sleep(600);
        await openOverlay();
        const fit = await sb(`(r) => { const set = r.querySelector('a[href*="settings"]'); const b = set.getBoundingClientRect(); const rec = r.querySelector('[data-sidebar-section="recents"]').getBoundingClientRect(); return { settings: set.contains(document.elementFromPoint(b.left + 20, b.top + b.height / 2)), gap: Math.round(b.top - rec.bottom), recents: Math.round(rec.height), rows: [...r.querySelectorAll("[data-recent-chat]")].filter((e) => { const x = e.getBoundingClientRect(); return x.top >= rec.top && x.bottom <= rec.bottom + 1; }).length, teams: Math.round(r.querySelector('[data-team-list="expanded"]').getBoundingClientRect().height) }; }`);
        check(t(`31 Team, tinggi ${height}: Recents terbaca, Settings bebas`), fit.settings && fit.gap >= 0 && fit.recents >= minRecents && fit.rows >= minRows && fit.teams >= 40, fit);
        await shot(join(outDir, `bawaan-${height}-${tag}.png`));
      }
      await size(width, 800);
      await sleep(600);
      await openOverlay();

      // Urutan Teams: yang di-pin tetap di atas.
      const base = await teamRows();
      check(t("31 Team, yang di-pin (General, 28, 27) di atas"), base.length === 31 && base.slice(0, 3).every((x) => x.pinned) && !base[3].pinned, base.slice(0, 3));
      await setLayout({ teamSort: "name" });
      const byName = (await teamRows()).filter((x) => !x.pinned).map((x) => x.name);
      check(t("urut nama"), JSON.stringify(byName) === JSON.stringify([...byName].sort((a, b) => a.localeCompare(b))), byName.slice(0, 5));
      await setLayout({ teamSort: "needs" });
      const needs = (await teamRows()).filter((x) => !x.pinned);
      check(t("Needs you first: yang menunggu izin paling atas"), needs[0].id === approval.team && needs[1].id === unread.team, needs.slice(0, 3));
      await setLayout({ teamSort: "recent" });
      const recent = (await teamRows()).filter((x) => !x.pinned).map((x) => x.id);
      check(t("Latest activity: aktivitas terbaru dulu"), recent.indexOf(unread.team) < recent.indexOf(approval.team) && recent.indexOf(approval.team) < recent.indexOf(quiet.team), recent.slice(0, 4));
      await setLayout({ teamHideQuiet: true });
      const loud = (await teamRows()).map((x) => x.id);
      check(t("Team sepi tersembunyi, yang menunggu izin, belum dibaca, dan aktif tetap"), loud.includes(approval.team) && loud.includes(unread.team) && loud.includes("umum") && !loud.includes(quiet.team) && loud.length === 3, loud);
      await shot(join(outDir, `sembunyikan-sepi-${tag}.png`));
      await setLayout({ teamPreview: false });
      check(t("tanpa pesan terakhir"), !(await sb(`(r) => r.querySelector('[data-team-list="expanded"]').innerText.includes("Work of team")`)));

      // Recents. Aplikasi memuat 30 percakapan terbaru (batas lama); harapan dihitung dari daftar yang sama.
      await setLayout();
      const listed = await ev(`fetch(window.works.apiBase + "/api/conversations?limit=30", { headers: { Authorization: "Bearer " + window.works.token } }).then((r) => r.json()).then((d) => d.conversations.filter((c) => (c.team_id || "umum") === "umum"))`);
      const titles = (rows) => JSON.stringify(rows.map((c) => (typeof c === "string" ? c : c.title)).sort());
      const newest = [...listed].sort((a, b) => b.last_message_at.localeCompare(a.last_message_at));
      const all = await chatRows();
      check(t("semua chat termuat tampil, saringan kanal ada"), titles(all) === titles(listed) && all.length > 20 && !!(await sb(`(r) => !!r.querySelector('[aria-label="Filter by channel"]')`)), [all.length, listed.length]);
      await sb(`(r) => [...r.querySelectorAll('[aria-label="Filter by channel"] button, [aria-label="Filter by channel"] [role="radio"]')].find((e) => (e.textContent + (e.getAttribute("aria-label") ?? "")).includes("Telegram")).click()`);
      await sleep(600);
      check(t("saringan Telegram: hanya chat Telegram"), titles(await chatRows()) === titles(listed.filter((c) => c.origin_channel === "telegram")), await chatRows());
      await sb(`(r) => r.querySelector('[aria-label="Filter by channel"]').scrollIntoView({ block: "center" })`);
      await shot(join(outDir, `saringan-kanal-${tag}.png`));
      // Pilihan kanal diingat selama sesi; kembalikan ke All sebelum langkah berikutnya.
      await setLayout({ channelFilter: false });
      await setLayout();
      await sb(`(r) => [...r.querySelectorAll('[aria-label="Filter by channel"] button, [aria-label="Filter by channel"] [role="radio"]')].find((e) => e.textContent.includes("All")).click()`);
      await setLayout({ channelFilter: false });
      check(t("saringan dimatikan: semua chat lagi, tanpa tombol"), titles(await chatRows()) === titles(listed) && !(await sb(`(r) => !!r.querySelector('[aria-label="Filter by channel"]')`)), (await chatRows()).length);
      await setLayout({ channelFilter: false, chatGroup: "none", chatLimit: 5, starred: false });
      const few = await chatRows();
      const text = await recentsText();
      check(t("Latest 5 tanpa grup tanggal dan Starred"), titles(few) === titles(newest.slice(0, 5)) && !/Today|Yesterday|Starred|Older/.test(text), [few, text.slice(0, 200)]);
      await shot(join(outDir, `recents-5-${tag}.png`));
      await setLayout({ chatLimit: 20 });
      check(t("Latest 20 + 1 berbintang"), (await chatRows()).length === 21 && /Starred/.test(await recentsText()), [(await chatRows()).length, listed.filter((c) => c.pinned).map((c) => c.title), (await recentsText()).slice(0, 300)]);

      // Klik kanan.
      await setLayout();
      await rightClick(itemEl("tasks"));
      check(t("menu klik kanan sesuai mockup"), JSON.stringify(await menuItems()) === JSON.stringify(["Move up", "Move down", "Hide from sidebar", "Customize sidebar…"]), await menuItems());
      await shot(join(outDir, `klik-kanan-${tag}.png`));
      if (!(await menuItems()).includes("Move up")) console.log("     debug", await center(itemEl("tasks")), await ev(`(() => { const r = ${itemEl("tasks")}.getBoundingClientRect(); return document.elementFromPoint(r.left + 40, r.top + r.height / 2)?.outerHTML.slice(0, 200); })()`));
      await menuItem("Move up");
      await openOverlay();
      check(t("Move up memindah Tasks"), (await stored())?.order.indexOf("tasks") === 4, (await stored())?.order);
      await rightClick(itemEl("tasks"));
      await menuItem("Hide from sidebar");
      check(t("Hide dari klik kanan"), (await stored())?.vis.tasks === "hide", await stored());
      await shot(join(outDir, `urungkan-${tag}.png`));
      check(t("tombol Undo tampil dan bisa diklik"), await click("button", "Undo"));
      check(t("Undo mengembalikan Tasks"), !(await stored())?.vis.tasks, await stored());
      await openOverlay();

      // Keyboard: Shift+F10 pada baris terfokus.
      await setLayout();
      check(t("fokus ke Tasks"), await focus(itemEl("tasks")));
      await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "F10", code: "F10", windowsVirtualKeyCode: 121, modifiers: 8 });
      await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "F10", code: "F10", windowsVirtualKeyCode: 121, modifiers: 8 });
      await sleep(600);
      check(t("Shift+F10 membuka menu"), (await menuItems()).includes("Move up"), await menuItems());
      await press("ArrowDown", 40);
      if ((await ev(`document.activeElement?.textContent.trim()`)) !== "Move up") await press("Home", 36);
      await enter();
      check(t("keyboard Move up, fokus kembali ke Tasks"), (await stored())?.order.indexOf("tasks") === 4 && (await ev(`document.activeElement === ${itemEl("tasks")}`)), [(await stored())?.order, await ev(`document.activeElement?.outerHTML.slice(0, 80)`)]);

      // Menyeret.
      await setLayout();
      const dragged = await drag("tasks", "inbox", tag);
      check(t("seret Tasks ke atas Inbox"), dragged.started && dragged.marker === "before" && (await stored())?.order.indexOf("tasks") === 2, [dragged, (await stored())?.order]);
      await openOverlay();
      const section = await drag("recents", "teams", tag);
      check(t("seret Recents ke atas Teams"), section.started && (await stored())?.order.indexOf("recents") < (await stored())?.order.indexOf("teams"), [section, (await stored())?.order]);

      // Satu area gulir: 30 Team dan 200 chat.
      await setLayout({ order: ["new", "teams", "search", "inbox", "tasks", "memory", "skills", "recents"] });
      check(t("satu area gulir"), JSON.stringify(await scrollers()) === JSON.stringify(["sidebar"]), await scrollers());
      await sb(`(r) => { const s = r.querySelector("[data-sidebar-scroll]"); s.scrollTop = s.scrollHeight; }`);
      await sleep(500);
      check(t("chat terakhir terjangkau, Settings tetap tampil"), await sb(`(r) => { const last = [...r.querySelectorAll("[data-recent-chat]")].at(-1).getBoundingClientRect(); const s = r.querySelector("[data-sidebar-scroll]").getBoundingClientRect(); const set = r.querySelector('a[href*="settings"]').getBoundingClientRect(); return last.bottom <= s.bottom + 1 && last.top >= s.top && set.bottom <= innerHeight; }`));
      await shot(join(outDir, `satu-gulir-bawah-${tag}.png`));
      await sb(`(r) => { r.querySelector("[data-sidebar-scroll]").scrollTop = 0; }`);
      await shot(join(outDir, `satu-gulir-atas-${tag}.png`));

      // Panah membuka Bot, klik Bot membuka chat, nama Team membuka pengaturan.
      await setLayout({ teamSort: "needs" });
      await openOverlay();
      await clickIn(`[data-team-toggle="${approval.team}"]`);
      check(t("panah membuka daftar Bot tanpa pindah halaman"), (await ev(`!!${SB}.querySelector('[data-team-bots="${approval.team}"] [data-bot-row]') && location.hash.startsWith("#/chat")`)));
      await shot(join(outDir, `daftar-bot-${tag}.png`));
      await clickIn(`[data-bot-row="${approval.bot}"]`);
      check(t("klik Bot membuka chat-nya"), await waitFor(`location.hash.startsWith("#/chat") && document.querySelector("main")?.innerText.includes("Run the gateway tests")`, "chat Bot", 10_000));
      await reload(theme);
      await size(width, 800);
      await sleep(900);
      await openOverlay();
      await clickIn(`[data-team-select="${quiet.team}"]`);
      check(t("klik nama Team membuka pengaturannya"), await waitFor(`location.hash.includes("section=teams") && location.hash.includes(${JSON.stringify(quiet.team)})`, "pengaturan Team", 10_000), await ev(`location.hash`));
      await chat();
    }
  }
  check("tanpa galat konsol", consoleErrors.length === 0, consoleErrors.slice(0, 5));
} catch (error) {
  check("skrip selesai", false, String(error?.stack ?? error));
  const log = join(dataDir, "desktop", "logs", "backend.log");
  if (failures.length && existsSync(log)) console.log(readFileSync(log, "utf8").split("\n").filter((l) => !l.includes('"GET ')).slice(-25).join("\n"));
} finally {
  page?.close?.();
  killProcessTree(electron);
  await sleep(1500);
  for (const dir of [dataDir]) {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Windows bisa masih memegang berkas database; folder sementara dibiarkan.
    }
  }
  console.log(failures.length ? `GAGAL: ${failures.length}` : "LULUS", `— screenshot: ${outDir}`);
  process.exit(failures.length ? 1 : 0);
}
