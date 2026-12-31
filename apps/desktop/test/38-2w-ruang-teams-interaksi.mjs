/**
 * Slice 38.2w — Electron nyata: Teams memakai ruang kosong di bawah Recents. Tinggi dan jumlah Bot terlihat, `main` vs branch.
 * Satu backend dan data; dist `main` dan dist branch ditukar di folder UI sementara.
 *
 * Penggunaan (bangun `apps/ui/dist` branch dulu):
 *   node apps/desktop/test/38-2w-ruang-teams-interaksi.mjs <dist-main> [outDir]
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
const outDir = resolve(process.argv[3] ?? join(repoRoot, "docs", "design", "screenshots", "ruang-teams"));
mkdirSync(outDir, { recursive: true });
if (!process.argv[2]) throw new Error("Usage: <dist-main> [outDir]");
const DIST = { main: resolve(process.argv[2]), branch: join(repoRoot, "apps", "ui", "dist") };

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
const dataDir = mkdtempSync(join(tmpdir(), "works-38-2w-"));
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

cpSync(DIST.branch, join(dataDir, "ui"), { recursive: true });
const port = await freePort();
const env = {
  ...process.env,
  WORKS_DATA_DIR: dataDir,
  WORKS_DEBUG_PORT: String(port),
  WORKS_PYTHON: python,
  WORKS_UI_DIR: join(dataDir, "ui"),
  NO_PROXY: "127.0.0.1,localhost",
};
delete env.ELECTRON_RUN_AS_NODE;

const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir, "--disable-features=CalculateNativeWinOcclusion"], { env, stdio: "ignore" });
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

try {
  page = await waitForPage(port, { urlIncludes: "app://works/", timeout: 90_000 });
  await page.send("Runtime.enable");
  page.on((evt) => {
    if (evt.method === "Runtime.consoleAPICalled" && evt.params?.type === "error") report.consoleErrors.push((evt.params.args ?? []).map((a) => a.value ?? a.description ?? "").join(" "));
    else if (evt.method === "Runtime.exceptionThrown") report.consoleErrors.push(evt.params?.exceptionDetails?.text ?? "exceptionThrown");
  });
  const size = async ([width, height]) => {
    await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    await sleep(500);
    // Di bawah 900 px sidebar berupa overlay yang dibuka dari toolbar.
    if (width < 900) await ev(`document.querySelector('[role="dialog"][aria-label="Main navigation"]') || document.querySelector('[aria-label="Open navigation"]')?.click()`);
    await sleep(700);
  };
  const setTheme = async (theme) => {
    await ev(`(() => { localStorage.setItem("works.theme", ${JSON.stringify(theme)}); document.documentElement.dataset.theme = ${JSON.stringify(theme)}; window.works?.desktop?.setTheme?.(${JSON.stringify(theme)}); })()`);
    await sleep(500);
  };
  const reload = async () => {
    await ev(`window.__preReload = true`);
    await page.send("Page.reload", { ignoreCache: true });
    await waitFor(() => ev(`!window.__preReload && !!document.querySelector('aside, [aria-label="Open navigation"]')`), 30_000);
    await sleep(2500);
  };
  let loaded = "branch";
  const use = async (build) => {
    loaded = build;
    rmSync(join(dataDir, "ui"), { recursive: true, force: true });
    cpSync(DIST[build], join(dataDir, "ui"), { recursive: true });
    await size([1280, 800]);
    await reload();
  };
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase && !!window.works.token`), 60_000);
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await ev(`localStorage.setItem("works.setup.skipped", "1"); localStorage.setItem("works.activeTeamId.v1", "umum"); localStorage.setItem("works.sidebarOpenTeams", JSON.stringify({ umum: true })); location.hash = "#/chat";`);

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

  const measure = () => ev(`(() => {
    const root = document.querySelector('[role="dialog"][aria-label="Main navigation"]') ?? document.querySelector("aside");
    const q = (s) => root.querySelector(s);
    const h = (e) => e ? Math.round(e.getBoundingClientRect().height) : null;
    const list = q("[data-team-list]");
    const box = list?.getBoundingClientRect();
    const scroller = q("[data-sidebar-recents] .overflow-y-auto");
    const area = q("[data-sidebar-scroll]") ?? q('[data-sidebar-section]')?.parentElement;
    return {
      teams: h(q('[data-sidebar-section="teams"]')),
      teamList: h(list),
      teamScrolls: list ? list.scrollHeight > list.clientHeight + 1 : null,
      botsFull: box ? [...list.querySelectorAll("[data-bot-row]")].filter((e) => { const r = e.getBoundingClientRect(); return r.top >= box.top - 0.5 && r.bottom <= box.bottom + 0.5; }).length : null,
      recents: h(q('[data-sidebar-section="recents"]')),
      recentsScrolls: scroller ? scroller.scrollHeight > scroller.clientHeight + 1 : null,
      chatRows: root.querySelectorAll("[data-sidebar-recents] .group\\\\/history-row").length,
      area: h(area),
      areaOverflow: area ? area.scrollHeight - area.clientHeight : null,
      xOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  })()`);
  const grab = async () => {
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 600, y: 300 });
    await ev(`document.activeElement?.blur()`);
    await sleep(300);
    const clip = await ev(`(() => { const r = (document.querySelector('[role="dialog"][aria-label="Main navigation"]') ?? document.querySelector("aside")).getBoundingClientRect(); return { x: r.x, y: r.y, width: Math.ceil(r.width), height: Math.ceil(r.height) }; })()`);
    const { data } = await page.send("Page.captureScreenshot", { format: "png", clip: { ...clip, scale: 1 } });
    return Buffer.from(data, "base64");
  };
  // Gambar berdampingan sebelum (main) | sesudah (branch).
  const pair = (name, a, b) => {
    writeFileSync(join(dataDir, "a.png"), a);
    writeFileSync(join(dataDir, "b.png"), b);
    execFileSync(python, ["-I", "-c", "import sys\nfrom PIL import Image, ImageDraw\na, b = (Image.open(p).convert('RGB') for p in sys.argv[1:3])\nc = Image.new('RGB', (a.width + b.width + 24, a.height + 24), (128, 128, 128))\nc.paste(a, (0, 24)); c.paste(b, (a.width + 24, 24))\nd = ImageDraw.Draw(c)\nd.text((8, 6), 'BEFORE (main)', fill=(0, 0, 0)); d.text((a.width + 32, 6), 'AFTER (38.2w)', fill=(0, 0, 0))\nc.save(sys.argv[3])", join(dataDir, "a.png"), join(dataDir, "b.png"), join(outDir, name)], { encoding: "utf8" });
  };

  const SIZES = [[1280, 800], [1280, 1080], [720, 600]];
  const rows = [];
  const PICS = new Set(["3c-2b-1280x800", "3c-15b-1280x800", "3c-15b-1280x1080", "15c-15b-1280x800", "15c-15b-1280x1080", "3c-15b-720x600", "15c-15b-720x600"]);
  const scenario = async (nChats, nBots) => {
    const got = {};
    const png = {};
    for (const build of ["main", "branch"]) {
      await use(build);
      for (const s of SIZES) {
        await size(s);
        const id = `${nChats}c-${nBots}b-${s.join("x")}`;
        got[`${build} ${id}`] = await measure();
        if (PICS.has(id)) for (const theme of ["light", "dark"]) {
          await setTheme(theme);
          png[`${build} ${id} ${theme}`] = await grab();
        }
      }
    }
    for (const s of SIZES) {
      const id = `${nChats}c-${nBots}b-${s.join("x")}`;
      const a = got[`main ${id}`], b = got[`branch ${id}`];
      rows.push({ id, before: a, after: b });
      check(`${id} Team list never smaller`, b.teamList >= a.teamList - 1, [a.teamList, b.teamList, "bots", a.botsFull, b.botsFull]);
      check(`${id} no page or panel overflow`, b.xOverflow === 0 && b.areaOverflow <= 1, [b.xOverflow, b.areaOverflow]);
      // Keduanya panjang: Recents tidak lebih kecil daripada di main, dan keduanya bisa digulir.
      if (b.teamScrolls && b.recentsScrolls) check(`${id} both long: Recents as tall as before`, b.recents >= a.recents - 1, [a.recents, b.recents]);
      else if (b.teamScrolls) check(`${id} Teams long: Recents shows all its chats`, b.recentsScrolls === false, b);
      for (const theme of ["light", "dark"]) if (png[`main ${id} ${theme}`]) pair(`${id}-${theme}.png`, png[`main ${id} ${theme}`], png[`branch ${id} ${theme}`]);
    }
  };

  // Susunan lain, hanya build branch: tanpa lompatan atau tumpang tindih.
  const variant = async (name, storage, s = [1280, 800]) => {
    await ev(`(() => { for (const k of ["works.sidebarLayout", "works.sidebarSections"]) localStorage.removeItem(k); for (const [k, v] of Object.entries(${JSON.stringify(storage)})) localStorage.setItem(k, JSON.stringify(v)); })()`);
    await size(s);
    await reload();
    await size(s);
    const m = await measure();
    rows.push({ id: name, after: m });
    check(`${name} no page overflow`, m.xOverflow === 0, m);
    writeFileSync(join(outDir, `susunan-${name}.png`), await grab());
    return m;
  };

  await use("branch");
  await botsUpTo(2);
  const empty = await variant("tanpa-chat", {});
  check("no chats: nothing scrolls", !empty.teamScrolls && !empty.recentsScrolls && empty.areaOverflow <= 1, empty);
  await ev(`localStorage.removeItem("works.sidebarSections")`);
  chatsUpTo(3);
  await scenario(3, 2);
  await botsUpTo(15);
  await scenario(3, 15);
  chatsUpTo(15);
  await scenario(15, 15);
  await use("branch");
  const order = (ids) => ({ "works.sidebarLayout": { version: 1, order: ["new", "search", "inbox", "memory", "skills", "tasks", ...ids] } });
  const closedRecents = await variant("recents-dilipat", { "works.sidebarSections": { teams: true, recents: false } });
  check("Recents collapsed: Teams takes the space", closedRecents.areaOverflow <= 1 && closedRecents.recents >= 34 && closedRecents.teamList > 380, closedRecents);
  const closedTeams = await variant("teams-dilipat", { "works.sidebarSections": { teams: false, recents: true } });
  check("Teams collapsed: Recents fills the area", closedTeams.recents > closedTeams.area - 60, closedTeams);
  const swapped = await variant("recents-di-atas", order(["recents", "teams"]));
  check("Recents first is one scroll list", swapped.teamScrolls === false && swapped.recentsScrolls === null, swapped);
  await variant("tanpa-team", { "works.sidebarLayout": { version: 1, vis: { teams: "hide" } } });
  chatsUpTo(15);
  const narrow = await variant("overlay-lipat-recents", { "works.sidebarSections": { teams: true, recents: false } }, [720, 600]);
  check("overlay, Recents collapsed: header not squashed", narrow.areaOverflow <= 1 && narrow.recents >= 34, narrow);
  await ev(`localStorage.removeItem("works.sidebarSections")`);
  await size([1280, 800]);
  await reload();
  await ev(`document.querySelector('[aria-label="Collapse sidebar"]').click()`);
  await sleep(1000);
  writeFileSync(join(outDir, "susunan-rail.png"), await grab());
  check("rail renders", await ev(`!!document.querySelector('aside [data-team-list="rail"]')`));
  report.rows = rows;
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
