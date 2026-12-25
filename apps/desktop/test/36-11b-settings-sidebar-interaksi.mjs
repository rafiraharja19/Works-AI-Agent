/**
 * Fase 36.11b — Uji Electron nyata halaman Settings › Sidebar: terang dan gelap, 1280 dan 720 px, semua lewat keyboard,
 * lalu akibatnya pada sidebar asli. Data contoh di WORKS_DATA_DIR sementara; database asli tidak disentuh.
 *
 * Penggunaan (sesudah `vite build` di apps/ui): node apps/desktop/test/36-11b-settings-sidebar-interaksi.mjs [outDir]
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
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "36-11b-settings-sidebar"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(agentDir, ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend not found (set WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-36-11b-"));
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
    return page.send("Page.captureScreenshot", params, 20_000);
  };
  // Mesin penuh: potret pertama kadang lewat batas waktu.
  const taken = await capture().catch(capture).catch((error) => error);
  if (taken instanceof Error) return check(`potret ${path}`, false, taken.message);
  writeFileSync(path, Buffer.from(taken.data, "base64"));
}

const noOverflow = async (label) => check(`${label}: tanpa gulir mendatar`, !(await ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`)));

const DEFAULT_ORDER = ["new", "search", "inbox", "memory", "skills", "tasks", "teams", "recents"];
const PANE = '[data-testid="sidebar-preview"]';
const stored = () => ev(`JSON.parse(localStorage.getItem("works.sidebarLayout") ?? "null")`);
const width = () => ev(`localStorage.getItem("works.sidebarWidth")`);
const focus = (expr) => ev(`(() => { const el = ${expr}; if (!el) return false; el.scrollIntoView({ block: "center" }); el.focus(); return document.activeElement === el; })()`);
const byLabel = (label) => `document.querySelector('[aria-label="${label}"]')`;
const button = (text) => `[...document.querySelectorAll("button")].find((e) => e.textContent.startsWith(${JSON.stringify(text)}))`;
const switchOf = (label) => `[...document.querySelectorAll('[role="switch"]')].find((e) => (e.getAttribute("aria-label") ?? e.closest("div.mx-5")?.textContent ?? "").includes(${JSON.stringify(label)}))`;
const enter = () => press("Enter", 13, "\r");
const space = () => press(" ", 32, " ");
const heights = () => ev(`(() => { const h = (sel) => { const el = document.querySelector(sel); return el ? Math.round(el.getBoundingClientRect().height) : null; }; return { nav: h('#app-sidebar nav a'), team: h('#app-sidebar [data-team-list="expanded"] .min-h-8'), recents: h('#app-sidebar [data-sidebar-recents] .min-h-\\\\[30px\\\\]') }; })()`);
/** Elemen yang melebar melewati jendela atau wadah gulirnya. */
const overflowing = () => ev(`[...document.querySelectorAll("*")].filter((e) => { const s = getComputedStyle(e); return /auto|scroll/.test(s.overflowX + s.overflowY) && e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0; }).map((e) => e.className.toString().slice(0, 80))`);
/** Daerah seret jendela di 48 px teratas (risiko 3 rencana: logo mati). */
const dragRegions = () => ev(`[...document.querySelectorAll("*")].filter((e) => getComputedStyle(e).webkitAppRegion === "drag" && e.getBoundingClientRect().top < 48 && e.getBoundingClientRect().width > 40).map((e) => Math.round(e.getBoundingClientRect().width))`);

async function go(hash, ready) {
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await waitFor(ready, hash, 15_000);
  await sleep(900);
  await parkMouse();
}
const settings = () => go("#/settings?section=sidebar", `!!document.querySelector('${PANE}') && !!${byLabel("Tasks visibility")}`);
const chat = () => go("#/chat", `!!document.querySelector("#app-sidebar nav")`);

async function reload(theme) {
  await ev(`(() => {
    for (const key of Object.keys(localStorage)) if (key.startsWith("works.workspaceLayout") || key.startsWith("works.sidebar")) localStorage.removeItem(key);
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
  await sleep(1500);
}

/** Potret pane dari atas, lalu bagian bawahnya. */
async function shootPane(name) {
  await ev(`${button("Default")}.scrollIntoView({ block: "center" })`);
  await ev(`for (const e of document.querySelectorAll("*")) if (e.scrollTop > 0) e.scrollTop = 0`);
  await sleep(500);
  await shot(join(outDir, `${name}.png`));
  await ev(`${button("Reset")}.scrollIntoView({ block: "end" })`);
  await sleep(500);
  await shot(join(outDir, `${name}-bawah.png`));
}

try {
  page = await waitForPage(port, { urlIncludes: "app://works/", timeout: 240_000 });
  await page.send("Runtime.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  page.on((evt) => {
    if (evt.method === "Runtime.consoleAPICalled" && evt.params?.type === "error") {
      consoleErrors.push((evt.params.args ?? []).map((a) => a.value ?? a.description ?? "").join(" "));
    } else if (evt.method === "Runtime.exceptionThrown") {
      consoleErrors.push(evt.params?.exceptionDetails?.text ?? "exceptionThrown");
    }
  });
  await waitFor(`typeof window.works === "object" && !!window.works.apiBase && !!window.works.token`, "backend", 60_000);
  await size(1280, 800);
  const ids = await ev(`(async () => {
    const post = async (path, body) => {
      const r = await fetch(window.works.apiBase + path, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + window.works.token }, body: JSON.stringify(body) });
      const data = await r.json();
      if (!r.ok) throw new Error(path + " " + r.status + " " + JSON.stringify(data));
      return data;
    };
    const out = {};
    let order = 1;
    for (const [slug, name, color, botSlug, botName] of [["coding", "Coding", "#0066d6", "backend", "Backend"], ["research", "Research", "#0e7490", "collector", "Collector"]]) {
      const { team } = await post("/api/bot-teams", { slug, name, description: name + " work", color_from: color, color_to: color, pinned: true, sidebar_order: order++, default_work_mode: "manual" });
      const { bot } = await post("/api/bots", { team_id: team.id, slug: botSlug, name: botName, role_tag: botSlug, color_from: color, color_to: color });
      out[slug] = { team: team.id, bot: bot.id };
    }
    return out;
  })()`);

  console.log("langkah: Team dibuat");
  const seed = `
import json, os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(agentDir)})
from store import db
from pending_tool_calls import save_pending_tool_call
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
ids = json.loads(${JSON.stringify(JSON.stringify(ids))})

def conv(title, state, team="umum", bot=None):
    row = {"title": title, "team_id": team, "unread": 1 if state == "unread" else 0,
           "ai_status": "awaiting_input" if state == "approval" else "idle", "ai_status_at": db.now_iso()}
    if bot:
        row["bot_id"] = bot
    c = db.insert("conversations", row)
    m = db.insert("messages", {"conversation_id": c["id"], "role": "user", "content": title})
    db.execute("UPDATE conversations SET active_leaf_id = ?, last_message_at = updated_at WHERE id = ?", (m["id"], c["id"]))
    if state == "approval":
        card = {"kind": "approval", "question": title + "?", "header": "Step", "multiSelect": False, "tool": "run_command", "target": "pytest",
                "options": [{"label": "Allow", "description": "Run it"}, {"label": "Deny", "description": "Skip it"}]}
        save_pending_tool_call(c["id"], "ask_user_question", {"tool_name": "ask_user_question", "contents": [], "model": "gemini-3.1-flash-lite", "tree_parent_id": m["id"], "tree_expected_leaf_id": m["id"]}, questions=[card])

for title, state in [("Grocery list", "idle"), ("Weekly summary", "unread"), ("Apply the file changes", "approval")]:
    conv(title, state)
conv("Run the gateway tests", "approval", ids["coding"]["team"], ids["coding"]["bot"])
`;
  execFileSync(python, ["-c", seed], { env: pyEnv, encoding: "utf8" });


  for (const [theme, suffix] of [["light", "terang"], ["dark", "gelap"]]) {
    console.log(`langkah: ${suffix} bawaan`);
    await size(1280, 800);
    await reload(theme);
    check(`${suffix}: tinggi baris bawaan`, JSON.stringify(await heights()) === JSON.stringify({ nav: 34, team: 39, recents: 30 }), await heights());
    await settings();
    check(`${suffix} 1280: tanpa wadah melebar`, (await overflowing()).length === 0, await overflowing());
    await shootPane(`bawaan-1280-${suffix}`);
    await size(720, 800);
    await sleep(900);
    check(`${suffix} 720: tanpa wadah melebar`, (await overflowing()).length === 0, await overflowing());
    await noOverflow(`${suffix} 720`);
    await shootPane(`bawaan-720-${suffix}`);
    await size(1280, 800);
    await sleep(900);

    console.log(`langkah: ${suffix} titik awal dan urutan lewat keyboard`);
    check(`${suffix}: fokus ke Compact`, await focus(button("Compact")));
    await enter();
    check(`${suffix}: Compact tersimpan`, (await stored())?.row === 28 && (await width()) === "200", [await stored(), await width()]);
    await focus(byLabel("Reorder Tasks"));
    await space();
    await press("ArrowUp", 38);
    await press("ArrowUp", 38);
    await space();
    check(`${suffix}: seret-keyboard memindah Tasks`, (await stored())?.order.indexOf("tasks") === 3, (await stored())?.order);
    await focus(byLabel("Move Search"));
    await enter();
    await enter();
    check(`${suffix}: menu Move up memindah Search`, (await stored())?.order[0] === "search", (await stored())?.order);
    await focus(byLabel("Memory visibility"));
    await enter();
    await press("End", 35);
    await enter();
    check(`${suffix}: Memory disembunyikan lewat keyboard`, (await stored())?.vis.memory === "hide", (await stored())?.vis);
    await sleep(1500);
    await shot(join(outDir, `urungkan-1280-${suffix}.png`));
    await chat();
    check(`${suffix}: tinggi baris kecil`, JSON.stringify(await heights()) === JSON.stringify({ nav: 28, team: 34, recents: 24 }), await heights());
    await shot(join(outDir, `kecil-1280-${suffix}.png`));

    console.log(`langkah: ${suffix} baris besar, tanpa logo, tanpa angka`);
    await settings();
    await focus(byLabel("Row height"));
    await enter();
    await press("End", 35);
    await enter();
    await focus(switchOf("Works logo"));
    await space();
    await focus(switchOf("Show counts"));
    await space();
    await focus(byLabel("Width"));
    await press("ArrowRight", 39);
    check(`${suffix}: ukuran tersimpan`, (await stored())?.row === 40 && (await stored())?.logo === false && (await stored())?.counts === false && (await width()) === "205", [await stored(), await width()]);
    await shootPane(`ubahan-1280-${suffix}`);
    await chat();
    check(`${suffix}: tinggi baris besar`, JSON.stringify(await heights()) === JSON.stringify({ nav: 40, team: 46, recents: 36 }), await heights());
    check(`${suffix}: logo hilang, tombol lipat satu`, await ev(`!document.querySelector("#app-sidebar").textContent.includes("Works") && document.querySelectorAll('#app-sidebar [aria-label="Collapse sidebar"]').length === 1`));
    check(`${suffix}: angka hilang dari baris`, await ev(`!document.querySelector('#app-sidebar nav a [aria-label$=" waiting"]')`));
    check(`${suffix}: jendela masih bisa diseret tanpa logo`, (await dragRegions()).length > 0, await dragRegions());
    console.log(`     daerah seret (lebar px): ${JSON.stringify(await dragRegions())}`);
    await shot(join(outDir, `besar-tanpa-logo-1280-${suffix}.png`));

    console.log(`langkah: ${suffix} More, bentuk ikon, tersembunyi, Reset`);
    await focus(`document.querySelector('#app-sidebar [aria-label^="More, "]')`);
    await enter();
    await shot(join(outDir, `more-1280-${suffix}.png`));
    await press("End", 35);
    await enter();
    check(`${suffix}: Customize sidebar… membuka halaman`, await waitFor(`location.hash.includes("section=sidebar")`, "Settings Sidebar", 5_000));
    await settings();
    await focus(byLabel("Sidebar"));
    await enter();
    await press("End", 35);
    await press("ArrowUp", 38);
    await enter();
    await shootPane(`ikon-1280-${suffix}`);
    await chat();
    check(`${suffix}: bentuk ikon diterapkan, baris tetap 36 px`, await ev(`document.querySelector("#app-sidebar").dataset.sidebarMode === "rail" && Math.round(document.querySelector("#app-sidebar nav a").getBoundingClientRect().height) === 36`), await heights());
    await shot(join(outDir, `ikon-sidebar-1280-${suffix}.png`));
    await settings();
    await focus(byLabel("Sidebar"));
    await enter();
    await press("End", 35);
    await enter();
    await shot(join(outDir, `tersembunyi-1280-${suffix}.png`));
    await focus(button("Reset"));
    await enter();
    check(`${suffix}: Reset kembali ke bawaan`, JSON.stringify(await stored()) === JSON.stringify({ version: 1, order: DEFAULT_ORDER, vis: {} }) && (await width()) === "245", [await stored(), await width()]);
    await chat();
    check(`${suffix}: sidebar kembali bawaan`, JSON.stringify(await heights()) === JSON.stringify({ nav: 34, team: 39, recents: 30 }), await heights());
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
