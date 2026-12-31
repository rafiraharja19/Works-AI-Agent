/**
 * Slice 38.2y — Electron nyata: pembatas Teams/Recents. Seret sungguhan (CDP mouse), batas, tinggi jendela, buka ulang, papan ketik, tema.
 *
 * Penggunaan (bangun `apps/ui/dist` dulu): node apps/desktop/test/38-2y-pembatas-panel-interaksi.mjs [outDir]
 */
import { execFileSync, spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { killProcessTree, waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "pembatas-panel"));
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend not found (set WORKS_PYTHON)");

function freePort() {
  return new Promise((res, rej) => {
    const srv = createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const p = typeof addr === "object" && addr ? addr.port : 19280;
      srv.close(() => res(p));
    });
    srv.on("error", rej);
  });
}

// Isolated temp WORKS_DATA_DIR — never touch %APPDATA%\Works\works.db
const dataDir = mkdtempSync(join(tmpdir(), "works-38-2y-"));
execFileSync(
  python,
  [
    "-c",
    `
import os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
print("seeded")
`,
  ],
  {
    env: { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" },
    encoding: "utf8",
  },
);

const env = {
  ...process.env,
  WORKS_DATA_DIR: dataDir,
  WORKS_PYTHON: python,
  NO_PROXY: "127.0.0.1,localhost",
};
delete env.ELECTRON_RUN_AS_NODE;

let page;
const ev = (expr) => page.evaluate(expr);
const report = { checks: {}, consoleErrors: [] };
const failures = [];

const check = (name, ok, detail) => {
  report.checks[name] = { ok: Boolean(ok), detail };
  console.log(`  ${ok ? "OK   " : "FAIL "} ${name}${detail !== undefined ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`);
  if (!ok) failures.push(`${name}: ${JSON.stringify(detail ?? ok)}`);
};

async function waitFor(fn, timeout = 25000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      // retry
    }
    await sleep(150);
  }
  return null;
}


let electron;
const boot = async () => {
  const port = await freePort();
  electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir, "--disable-features=CalculateNativeWinOcclusion"], { env: { ...env, WORKS_DEBUG_PORT: String(port) }, stdio: "ignore" });
  page = await waitForPage(port, { urlIncludes: "app://works/", timeout: 90_000 });
  await page.send("Runtime.enable");
  page.on((evt) => {
    if (evt.method === "Runtime.consoleAPICalled" && evt.params?.type === "error") report.consoleErrors.push((evt.params.args ?? []).map((a) => a.value ?? a.description ?? "").join(" "));
    else if (evt.method === "Runtime.exceptionThrown") report.consoleErrors.push(evt.params?.exceptionDetails?.text ?? "exceptionThrown");
  });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase && !!window.works.token`), 60_000);
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
};
// Tutup jendela seperti pengguna: taskkill membuang tulisan localStorage yang belum sampai disk.
const quit = async () => {
  const exited = new Promise((done) => electron.once("exit", () => done(true)));
  await ev(`setTimeout(() => window.close(), 0)`);
  check("app closes gracefully", await Promise.race([exited, sleep(20_000).then(() => false)]));
  page.close();
  killProcessTree(electron);
  await sleep(2500);
};
const size = async (width, height) => {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await sleep(700);
};
const reload = async () => {
  await ev(`window.__preReload = true`);
  await page.send("Page.reload", { ignoreCache: true });
  await waitFor(() => ev(`!window.__preReload && !!document.querySelector('aside [data-bot-row]') && !!document.querySelector('aside .group\\\\/history-row')`), 30_000);
  await sleep(1500);
};
const setTheme = async (theme) => {
  await ev(`(() => { localStorage.setItem("works.theme", ${JSON.stringify(theme)}); document.documentElement.dataset.theme = ${JSON.stringify(theme)}; window.works?.desktop?.setTheme?.(${JSON.stringify(theme)}); })()`);
  await sleep(500);
};
const measure = () => ev(`(() => {
  const root = document.querySelector("aside");
  const q = (s) => root.querySelector(s);
  const h = (e) => e ? Math.round(e.getBoundingClientRect().height) : null;
  const full = (box, rows) => box ? [...rows].filter((e) => { const r = e.getBoundingClientRect(), b = box.getBoundingClientRect(); return r.top >= b.top - 0.5 && r.bottom <= b.bottom + 0.5; }).length : null;
  const teams = q('[data-sidebar-section="teams"]'), recents = q('[data-sidebar-section="recents"]');
  const area = teams.parentElement;
  const sep = q("[data-sidebar-split]");
  return {
    teams: h(teams), recents: h(recents), area: h(area), areaOverflow: area.scrollHeight - area.clientHeight,
    xOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    bots: full(q("[data-team-list]"), root.querySelectorAll("[data-bot-row]")),
    teamRows: full(q("[data-team-list]"), root.querySelectorAll("[data-team-row]")),
    chats: full(q("[data-sidebar-recents] .overflow-y-auto"), root.querySelectorAll("[data-sidebar-recents] .group\\\\/history-row")),
    y: sep ? Math.round(sep.getBoundingClientRect().y + 4) : null,
    x: sep ? Math.round(sep.getBoundingClientRect().x + sep.getBoundingClientRect().width / 2) : null,
    now: sep?.getAttribute("aria-valuenow") ?? null, text: sep?.getAttribute("aria-valuetext") ?? null,
    cursor: sep ? getComputedStyle(sep).cursor : null,
    selected: String(getSelection()),
    share: JSON.parse(localStorage.getItem("works.sidebarLayout") ?? "{}").teamsShare ?? null,
  };
})()`);
const mouse = (type, x, y, extra = {}) => page.send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1, ...extra });
const png = async () => {
  const { data } = await page.send("Page.captureScreenshot", { format: "png", clip: { ...(await ev(`(() => { const r = document.querySelector("aside").getBoundingClientRect(); return { x: r.x, y: r.y, width: Math.ceil(r.width), height: Math.ceil(r.height) }; })()`)), scale: 1 } });
  return Buffer.from(data, "base64");
};
const shot = async (name) => writeFileSync(join(outDir, name), await png());
const frames = [];
const frame = async () => {
  const file = join(dataDir, `frame-${String(frames.length).padStart(3, "0")}.png`);
  writeFileSync(file, await png());
  frames.push(file);
};
const drag = async (toY, { record = false, steps = 8 } = {}) => {
  const { x, y } = await measure();
  await mouse("mouseMoved", x, y, { buttons: 0 });
  await mouse("mousePressed", x, y);
  for (let i = 1; i <= steps; i += 1) {
    await mouse("mouseMoved", x, Math.round(y + ((toY - y) * i) / steps));
    if (record) await frame();
  }
  const during = await measure();
  await mouse("mouseReleased", x, toY);
  await sleep(500);
  return during;
};
const key = async (name, code) => {
  for (const type of ["keyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key: name, code: name, windowsVirtualKeyCode: code, ...(name === "Enter" && type === "keyDown" ? { text: "\r" } : {}) });
  await sleep(400);
};
const ratio = (m) => m.teams / (m.teams + m.recents);

try {
  await boot();
  await ev(`localStorage.setItem("works.setup.skipped", "1"); localStorage.setItem("works.activeTeamId.v1", "umum"); localStorage.setItem("works.sidebarOpenTeams", JSON.stringify({ umum: true })); location.hash = "#/chat";`);
  await size(1280, 800);
  const api = (method, path, body) => ev(`(async () => {
    const res = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" }, body: ${JSON.stringify(body ? JSON.stringify(body) : null)} });
    return res.status;
  })()`);
  const REFS = ["01-luna", "02-zest", "05-acorn", "07-gourd", "09-shell", "13-shroom", "30-ghost", "31-star", "32-moon", "34-toadstool", "38-prickle", "39-mug", "41-cupcake", "42-waddle", "00-truffle"];
  let bots = 0;
  const botsUpTo = async (n) => {
    for (; bots < n; bots += 1) check(`bot ${bots} created`, (await api("POST", "/api/bots", { team_id: "umum", slug: `bot${bots}`, name: `Bot ${REFS[bots].slice(3)}`, avatar_kind: "preset", avatar_ref: `bot-avatar-${REFS[bots]}` })) === 201);
  };
  let chats = 0;
  const chatsUpTo = (n) => {
    execFileSync(python, ["-c", `
import sys
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
for i in range(${chats}, ${n}):
    c = db.insert("conversations", {"title": f"Chat number {i + 1}", "team_id": "umum"})
    m = db.insert("messages", {"conversation_id": c["id"], "role": "assistant", "content": "Seed."})
    db.execute("UPDATE conversations SET active_leaf_id = ?, last_message_at = updated_at WHERE id = ?", (m["id"], c["id"]))
`], { env: { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" }, encoding: "utf8" });
    chats = n;
  };
  await botsUpTo(15);
  chatsUpTo(15);
  await reload();

  const auto = await measure();
  check("separator present, automatic", auto.y !== null && auto.share === null && auto.text.startsWith("Automatic") && auto.cursor === "ns-resize", auto);
  for (const theme of ["light", "dark"]) {
    await setTheme(theme);
    await mouse("mouseMoved", 700, 100, { buttons: 0 });
    await sleep(400);
    await shot(`bawaan-${theme}.png`);
    const m = await measure();
    await mouse("mouseMoved", m.x, m.y, { buttons: 0 });
    await sleep(400);
    await shot(`ditunjuk-${theme}.png`);
  }
  await setTheme("light");

  // Seret sungguhan: turun (Teams membesar) lalu naik.
  await frame();
  const down = await drag(auto.y + 80, { record: true });
  const after = await measure();
  check("drag down grows Teams live and saves a share", Math.abs(down.teams - auto.teams - 80) <= 2 && after.teams === down.teams && after.share > 0 && down.share === null, [auto.teams, down.teams, after.teams, after.share]);
  check("drag selects no text, nothing overflows", after.selected === "" && after.areaOverflow <= 1 && after.xOverflow === 0, after);
  await drag(after.y - 190, { record: true });
  const up = await measure();
  check("drag up shrinks Teams", Math.abs(up.teams - after.teams + 190) <= 2, [after.teams, up.teams]);
  await frame();

  await drag(10);
  const min = await measure();
  check("lower limit: one Team and one Bot stay whole", min.teamRows >= 1 && min.bots >= 1 && min.teams <= 132, min);
  await shot("batas-teams-light.png");
  await drag(790);
  const max = await measure();
  check("upper limit: Recents keeps its title and two chats", max.chats >= 2 && max.recents <= 132 && max.areaOverflow <= 1, max);
  await shot("batas-recents-light.png");

  await drag(auto.y + 60);
  const chosen = await measure();
  for (const height of [1080, 600, 500] /* 500 = MIN_WINDOW.height */) {
    await size(1280, height);
    const m = await measure();
    check(`window height ${height}: no overflow`, m.areaOverflow <= 1 && m.xOverflow === 0, m);
    check(`window height ${height}: stored share untouched`, m.share === chosen.share);
    if (height === 1080) check("taller window keeps the ratio", Math.abs(ratio(m) - chosen.share) < 0.02, [ratio(m), chosen.share]);
    if (height === 500) await shot("jendela-pendek-light.png");
  }
  await size(1280, 800);

  await size(720, 600);
  await ev(`document.querySelector('[aria-label="Open navigation"]').click()`);
  await sleep(1200);
  check("720x600 overlay has no separator", await ev(`!!document.querySelector('[role="dialog"][aria-label="Main navigation"]') && !document.querySelector('[role="dialog"] [data-sidebar-split]')`));
  const overlay = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, "overlay-720x600.png"), Buffer.from(overlay.data, "base64"));
  await ev(`document.querySelector('[aria-label="Close navigation"]').click()`);
  await size(1280, 800);

  await quit();
  await boot();
  await size(1280, 800);
  await ev(`location.hash = "#/chat"`);
  await reload();
  const reopened = await measure();
  check("app restart keeps the share", reopened.share === chosen.share && Math.abs(reopened.teams - chosen.teams) <= 2, [chosen.teams, reopened.teams, reopened.share]);

  // Klik ganda: kembali otomatis.
  for (const clickCount of [1, 2]) {
    await mouse("mousePressed", reopened.x, reopened.y, { clickCount });
    await mouse("mouseReleased", reopened.x, reopened.y, { clickCount });
  }
  await sleep(500);
  const reset = await measure();
  check("double-click returns to automatic", reset.share === null && reset.teams === auto.teams, [reset.teams, auto.teams, reset.share]);

  for (const theme of ["light", "dark"]) {
    await setTheme(theme);
    await ev(`document.querySelector("aside [data-sidebar-split]").focus()`);
    const start = await measure();
    await key("ArrowDown", 40);
    const stepped = await measure();
    check(`${theme} ArrowDown`, Math.abs(stepped.teams - start.teams - 16) <= 1 && stepped.text.startsWith("Teams "), [start.teams, stepped.teams, stepped.text]);
    await key("ArrowUp", 38);
    check(`${theme} ArrowUp`, Math.abs((await measure()).teams - start.teams) <= 1);
    await key("Home", 36);
    check(`${theme} Home`, (await measure()).teams <= 132);
    await key("End", 35);
    check(`${theme} End`, (await measure()).recents <= 132);
    await shot(`fokus-${theme}.png`);
    await key("Enter", 13);
    const back = await measure();
    check(`${theme} Enter returns to automatic`, back.share === null && back.teams === auto.teams, back);
    await ev(`document.activeElement.blur()`);
  }

  // Pilihan pengguna dihormati walau isinya pendek.
  await setTheme("dark");
  await ev(`localStorage.setItem("works.sidebarOpenTeams", JSON.stringify({ umum: false }))`);
  await reload();
  const short = await measure();
  await drag(short.y + 100);
  const roomy = await measure();
  check("chosen space is kept although Teams content is short", roomy.teams > short.teams + 80, [short.teams, roomy.teams]);
  await shot("isi-pendek-dark.png");

  // Jendela lain.
  await ev(`(() => { const l = JSON.parse(localStorage.getItem("works.sidebarLayout")); l.teamsShare = "rusak"; localStorage.setItem("works.sidebarLayout", JSON.stringify(l)); })()`);
  await reload();
  check("broken stored share falls back to automatic", (await measure()).text.startsWith("Automatic"));

  execFileSync(python, ["-I", "-c", "import sys\nfrom PIL import Image\nf = [Image.open(p).convert('RGB') for p in sys.argv[2:]]\nf[0].save(sys.argv[1], save_all=True, append_images=f[1:], duration=[600] + [140] * (len(f) - 2) + [900], loop=0)", join(outDir, "seret-pembatas.gif"), ...frames]);
  check("0 console errors", report.consoleErrors.length === 0, report.consoleErrors);
} catch (error) {
  console.error(error);
  check("script ran without exception", false, String(error));
} finally {
  writeFileSync(join(outDir, "hasil.json"), JSON.stringify(report, null, 2));
  try { page?.close?.(); } catch {}
  killProcessTree(electron);
  try { rmSync(dataDir, { recursive: true, force: true }); } catch {}
  console.log(`\nTotal checks: ${Object.keys(report.checks).length}, failed: ${failures.length}`);
  process.exit(failures.length ? 1 : 0);
}
