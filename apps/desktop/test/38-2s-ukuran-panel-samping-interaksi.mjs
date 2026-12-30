/**
 * Slice 38.2s — Electron nyata: tepi memudar hilang; ukuran baris Team/Bot sama persis dengan `main`.
 * Satu backend dan data; dist `main` dan dist branch ditukar di folder UI sementara.
 *
 * Penggunaan (bangun `apps/ui/dist` branch dulu):
 *   node apps/desktop/test/38-2s-ukuran-panel-samping-interaksi.mjs <dist-main> [outDir]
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
const outDir = resolve(process.argv[3] ?? join(repoRoot, "docs", "design", "screenshots", "ukuran-panel-samping"));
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
const dataDir = mkdtempSync(join(tmpdir(), "works-38-2s-"));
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

const PANEL = '[data-team-list="expanded"]';
try {
  page = await waitForPage(port, { urlIncludes: "app://works/", timeout: 90_000 });
  await page.send("Runtime.enable");
  page.on((evt) => {
    if (evt.method === "Runtime.consoleAPICalled" && evt.params?.type === "error") report.consoleErrors.push((evt.params.args ?? []).map((a) => a.value ?? a.description ?? "").join(" "));
    else if (evt.method === "Runtime.exceptionThrown") report.consoleErrors.push(evt.params?.exceptionDetails?.text ?? "exceptionThrown");
  });
  const setTheme = async (theme) => {
    await ev(`(() => { localStorage.setItem("works.theme", ${JSON.stringify(theme)}); document.documentElement.dataset.theme = ${JSON.stringify(theme)}; window.works?.desktop?.setTheme?.(${JSON.stringify(theme)}); })()`);
    await sleep(500);
  };
  let seeded = false;
  const reload = async () => {
    await ev(`window.__preReload = true`);
    await page.send("Page.reload", { ignoreCache: true });
    await waitFor(() => ev(`!window.__preReload && !!document.querySelector('aside [data-team-list]')`), 30_000);
    if (seeded) await waitFor(() => ev(`!!document.querySelector('aside [data-bot-signal-dot], aside [data-team-signal-dot]')`), 8000);
    await sleep(2000);
  };
  const use = async (build) => {
    rmSync(join(dataDir, "ui"), { recursive: true, force: true });
    cpSync(DIST[build], join(dataDir, "ui"), { recursive: true });
    await reload();
  };
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase && !!window.works.token`), 60_000);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await ev(`localStorage.setItem("works.setup.skipped", "1"); localStorage.setItem("works.activeTeamId.v1", "umum"); localStorage.setItem("works.sidebarOpenTeams", JSON.stringify({ umum: true })); location.hash = "#/chat";`);
  await reload();

  const api = (method, path, body) => ev(`(async () => {
    const res = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" }, body: ${JSON.stringify(body ? JSON.stringify(body) : null)} });
    return { status: res.status, body: await res.json().catch(() => null) };
  })()`);
  const REFS = ["01-luna", "02-zest", "05-acorn", "07-gourd", "09-shell", "13-shroom", "30-ghost", "31-star", "32-moon", "34-toadstool", "38-prickle", "39-mug", "41-cupcake", "42-waddle", "00-truffle"];
  const addBot = async (i) => (await api("POST", "/api/bots", { team_id: "umum", slug: `bot${i}`, name: `Bot ${REFS[i].slice(3)}`, avatar_kind: "preset", avatar_ref: `bot-avatar-${REFS[i]}` })).status;
  check("first bot created", (await addBot(0)) === 201);
  await api("PATCH", "/api/bot-teams/umum", { avatar_kind: "preset", avatar_ref: "bot-avatar-15-cactus" });
  execFileSync(python, ["-c", `
import sys, time
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db, bots
now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
bid = {b["slug"]: b["id"] for b in bots.list_bots(team_id="umum")}["bot0"]
c = db.insert("conversations", {"title": "Weekly report", "team_id": "umum", "bot_id": bid, "unread": 1, "ai_status": "awaiting_input", "ai_status_at": now})
m = db.insert("messages", {"conversation_id": c["id"], "role": "assistant", "content": "Seed."})
db.execute("UPDATE conversations SET active_leaf_id = ?, last_message_at = updated_at WHERE id = ?", (m["id"], c["id"]))
`], { env: { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" }, encoding: "utf8" });
  seeded = true;

  const measure = () => ev(`(() => [...document.querySelectorAll("aside [data-team-row], aside [data-bot-row], aside [data-bot-avatar], aside [data-team-new-bot]")].map((e) => { const r = e.getBoundingClientRect(); return [e.getAttribute("data-bot-row") ?? e.getAttribute("data-team-row") ?? e.tagName, r.x, r.y, r.width, r.height, getComputedStyle(e).fontSize]; }))()`);
  const grab = async () => {
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 900, y: 500 });
    await ev(`document.activeElement?.blur()`);
    const clip = await ev(`(() => { const r = document.querySelector("aside").getBoundingClientRect(); return { x: r.x, y: r.y, width: Math.ceil(r.width), height: Math.ceil(r.height) }; })()`);
    const { data } = await page.send("Page.captureScreenshot", { format: "png", clip: { ...clip, scale: 1 } });
    return Buffer.from(data, "base64");
  };
  // Kotak beda (null = identik piksel demi piksel).
  const pixelDiff = (a, b) => {
    writeFileSync(join(dataDir, "a.png"), a);
    writeFileSync(join(dataDir, "b.png"), b);
    return execFileSync(python, ["-I", "-c", "import sys\nfrom PIL import Image, ImageChops\na, b = (Image.open(p).convert('RGB') for p in sys.argv[1:3])\nprint(a.size if a.size != b.size else ImageChops.difference(a, b).getbbox())", join(dataDir, "a.png"), join(dataDir, "b.png")], { encoding: "utf8" }).trim();
  };
  const snapshot = async (build) => {
    await use(build);
    const faded = await ev(`!!document.querySelector("aside .scroll-fade")`);
    check(`${build} build is loaded`, faded === (build === "main"), { faded });
    const out = {};
    for (const theme of ["light", "dark"]) {
      await setTheme(theme);
      out[theme] = { boxes: await measure(), png: await grab(), bg: await ev(`getComputedStyle(document.querySelector("aside")).backgroundColor`) };
      if (build === "main") {
        // Mask memaksa lapisan komposit sendiri (antialias teks beda); matikan untuk membuktikan hanya itu bedanya.
        await ev(`document.head.insertAdjacentHTML("beforeend", '<style id="nofade">.scroll-fade{mask-image:none!important;animation:none!important}</style>')`);
        await sleep(400);
        out[theme].unmasked = await grab();
        await ev(`document.getElementById("nofade").remove()`);
        await sleep(400);
      }
    }
    return out;
  };
  const rail = async (on) => {
    await ev(`document.querySelector('[aria-label="${on ? "Collapse" : "Expand"} sidebar"]').click()`);
    await sleep(1000);
  };
  const compare = async (name, { pixels }) => {
    const main = await snapshot("main");
    const branch = await snapshot("branch");
    check(`${name} theme really changes`, branch.light.bg !== branch.dark.bg, [branch.light.bg, branch.dark.bg]);
    for (const theme of ["light", "dark"]) {
      const a = main[theme].boxes, b = branch[theme].boxes;
      const off = a.length === b.length ? a.filter((v, i) => JSON.stringify(v) !== JSON.stringify(b[i])).length : -1;
      check(`${name} ${theme}: every row and avatar identical to main`, a.length > 0 && off === 0, { elements: a.length, different: off, heights: [...new Set(a.map((v) => v[4]))] });
      if (pixels) {
        const raw = pixelDiff(main[theme].png, branch[theme].png);
        const diff = pixelDiff(main[theme].unmasked, branch[theme].png);
        check(`${name} ${theme}: pixels identical to main with its mask switched off`, diff === "None", { maskOff: diff, raw });
        writeFileSync(join(outDir, `${name}-${theme}.png`), branch[theme].png);
        writeFileSync(join(outDir, `${name}-${theme}-main.png`), main[theme].png);
      }
    }
  };

  // Daftar muat (tidak tergulir): piksel harus identik.
  await compare("tidak-tergulir", { pixels: true });
  await rail(true);
  await compare("rail", { pixels: true });
  await rail(false);
  await ev(`localStorage.setItem("works.sidebarLayout", JSON.stringify({ version: 1, teamPreview: false }))`);
  await compare("tanpa-pesan", { pixels: true });
  await ev(`localStorage.removeItem("works.sidebarLayout")`);

  // 15 Bot: ukuran tetap sama, dan daftar panjang terpotong rapi tanpa mask.
  let made = 1;
  for (let i = 1; i < 15; i += 1) if ((await addBot(i)) === 201) made += 1;
  check("15 bots", made === 15, made);
  await compare("lima-belas-bot", { pixels: false });
  for (const theme of ["light", "dark"]) {
    await setTheme(theme);
    const mid = await ev(`(() => { const l = document.querySelector('${PANEL}'); l.scrollTop = (l.scrollHeight - l.clientHeight) / 2 + 17; return { top: l.scrollTop, max: l.scrollHeight - l.clientHeight, masks: [...document.querySelectorAll("aside *")].filter((e) => getComputedStyle(e).maskImage.includes("linear-gradient")).length }; })()`);
    await sleep(400);
    check(`${theme} partly scrolled, no fading mask`, mid.top > 0 && mid.top < mid.max && mid.masks === 0, mid);
    writeFileSync(join(outDir, `tergulir-sebagian-${theme}-245.png`), await grab());
    const end = await ev(`(() => { const l = document.querySelector('${PANEL}'); l.scrollTop = l.scrollHeight; const last = [...l.querySelectorAll("[data-team-new-bot], [data-bot-row], [data-team-row]")].at(-1); return { left: l.scrollHeight - l.clientHeight - l.scrollTop, under: l.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom }; })()`);
    check(`${theme} scrolls to the last item`, end.left < 1 && end.under >= -0.5, end);
  }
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
