/**
 * Beban panel samping saat diam: CPU seluruh proses Electron milik skrip ini, 25 Bot, data sementara.
 *
 *   node apps/desktop/test/beban-panel-samping.mjs diagnosa <outDir> [uiDist]
 *   node apps/desktop/test/beban-panel-samping.mjs banding <outDir> <uiDistSebelum> <uiDistSesudah>
 *   node apps/desktop/test/beban-panel-samping.mjs rekam <outDir> <uiDistSebelum> <uiDistSesudah>   (GIF + beda piksel)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { connectBrowser, freePort, killProcessTree, waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const [mode = "diagnosa", out = join(tmpdir(), "beban-panel-samping"), ...dists] = process.argv.slice(2);
const outDir = resolve(out);
mkdirSync(outDir, { recursive: true });
const ROUNDS = Number(process.env.ROUNDS ?? 3);
const SECONDS = Number(process.env.SECONDS ?? 10);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend not found (set WORKS_PYTHON)");

// Isolated temp WORKS_DATA_DIR — never touch %APPDATA%\Works\works.db
const dataDir = mkdtempSync(join(tmpdir(), "works-beban-"));
const dbEnv = { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" };
const py = (code) => execFileSync(python, ["-c", `
import os, sys, time
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db, bots
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
${code}
`], { env: dbEnv, encoding: "utf8" });
py("db.reset()");

/** `icons` Bot bergantian question/unread; `working` menambah satu Bot Working. */
const seed = (icons, working = false) => {
  const rows = Array.from({ length: icons }, (_, i) => [i, i % 2 ? "awaiting_input" : "idle", 1]);
  return seedRows(working ? [...rows, [24, "generating", 0]] : rows);
};
/** Baris [nomor Bot, ai_status, unread]. */
const seedRows = (rows) => py(`
db.execute("DELETE FROM messages"); db.execute("DELETE FROM conversations")
now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
ids = {b["slug"]: b["id"] for b in bots.list_bots(team_id="umum")}
for n, status, unread in ${JSON.stringify(rows)}:
    c = db.insert("conversations", {"title": f"Seed bot{n}", "team_id": "umum", "bot_id": ids[f"bot{n}"], "unread": unread, "ai_status": status, "ai_status_at": now})
    m = db.insert("messages", {"conversation_id": c["id"], "role": "assistant", "content": "Seed."})
    db.execute("UPDATE conversations SET active_leaf_id = ?, last_message_at = updated_at WHERE id = ?", (m["id"], c["id"]))
`);

const PREFS = `localStorage.setItem("works.setup.skipped", "1"); localStorage.setItem("works.activeTeamId.v1", "umum"); localStorage.setItem("works.theme", "light")`;
let electron, page, browser;
const ev = (expr) => page.evaluate(expr);
// Lebih lama dari batas CDP (60 dtk): Runtime.evaluate yang terkirim saat reload bisa tidak pernah dijawab.
async function waitFor(fn, timeout = 150_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      if (await fn()) return;
    } catch {
      // retry
    }
    await sleep(150);
  }
  throw new Error("waitFor timeout");
}
const reload = async () => {
  await ev(`window.__preReload = true; location.hash = "#/chat"; localStorage.clear(); ${PREFS}`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!window.__preReload && !!document.querySelector('[data-new-team]')`));
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 1600, deviceScaleFactor: 1, mobile: false });
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 900, y: 500 });
  await sleep(800);
};
async function launch(uiDir) {
  const port = await freePort();
  const env = { ...dbEnv, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: uiDir };
  delete env.ELECTRON_RUN_AS_NODE;
  electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir, "--disable-features=CalculateNativeWinOcclusion"], { env, stdio: "ignore" });
  page = await waitForPage(port, { urlIncludes: "app://works/", timeout: 90_000 });
  browser = await connectBrowser(port);
  await waitFor(() => ev(`!!window.works?.apiBase && !!window.works.token`));
    await reload();
}
const quit = async () => {
  page?.close();
  browser?.close();
  if (electron) killProcessTree(electron);
  await sleep(2000);
};
const makeBots = async () => {
  const n = await ev(`(async () => { let n = 0; for (let i = 0; i < 25; i++) { const r = await fetch(window.works.apiBase + "/api/bots", { method: "POST", headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" }, body: JSON.stringify({ team_id: "umum", slug: "bot" + i, name: "Bot " + i, avatar_kind: "preset", avatar_ref: "bot-avatar-01-luna" }) }); if (r.status === 201) n++; } return n; })()`);
  if (n !== 25) throw new Error(`hanya ${n} Bot dibuat`);
};

// Detik CPU per jenis proses (browser, renderer, gpu-process, utility) + beban seluruh komputer.
const usage = () => JSON.parse(execFileSync("powershell", ["-NoProfile", "-Command", `
  $all = Get-CimInstance Win32_Process -Filter "Name='electron.exe'"
  $ids = @(${electron.pid}); do { $new = @($all | ? { $ids -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId } | % ProcessId); $ids += $new } while ($new.Count)
  $by = @{}
  foreach ($p in ($all | ? { $ids -contains $_.ProcessId })) {
    $type = if ($p.CommandLine -match '--type=([\\w-]+)') { $matches[1] } else { 'browser' }
    $g = Get-Process -Id $p.ProcessId -ErrorAction SilentlyContinue
    $by[$type] = [double]$by[$type] + $g.CPU
  }
  @{ by = $by; at = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds(); load = (Get-CimInstance Win32_Processor).LoadPercentage } | ConvertTo-Json -Compress
`], { encoding: "utf8" }));

const running = () => ev(`JSON.stringify(document.getAnimations().filter((a) => a.playState === "running").reduce((n, a) => { const k = a.animationName || a.transitionProperty || "script"; n[k] = (n[k] || 0) + 1; return n; }, {}))`);

async function measure() {
  await sleep(4000);
  const a = usage();
  await sleep(SECONDS * 1000);
  const b = usage();
  const secs = (b.at - a.at) / 1000;
  const by = Object.fromEntries(Object.keys(b.by).map((k) => [k, Math.round(((b.by[k] - (a.by[k] ?? 0)) / secs) * 1000) / 10]));
  return { cpu: Math.round(Object.values(by).reduce((s, v) => s + v, 0) * 10) / 10, by, machineLoad: [a.load, b.load], animations: await running(), hidden: await ev("document.hidden") };
}

async function collect(categories, during) {
  const events = [];
  let done;
  const complete = new Promise((r) => (done = r));
  browser.on((m) => {
    if (m.method === "Tracing.dataCollected") events.push(...m.params.value);
    if (m.method === "Tracing.tracingComplete") done();
  });
  await browser.send("Tracing.start", { traceConfig: { includedCategories: categories }, transferMode: "ReportEvents" });
  await during();
  await browser.send("Tracing.end");
  await complete;
  return events;
}

/** Trace 3 detik semua proses: jumlah dan ms per detik tiap tahap. */
async function trace() {
  const events = await collect(["devtools.timeline", "cc", "viz", "gpu"], () => sleep(3000));
  const names = /^(UpdateLayoutTree|Layout|PrePaint|Paint|Layerize|UpdateLayer|Commit|RasterTask|DrawFrame|BeginMainThreadFrame|FireAnimationFrame|Display::DrawAndSwap|SkiaRenderer::SwapBuffers|DirectRenderer::DrawFrame|GPUTask|Scheduler::BeginFrame)$/;
  const sum = {};
  for (const e of events) {
    if (!names.test(e.name) || e.ph === "E") continue;
    const s = (sum[e.name] ??= { perSec: 0, msPerSec: 0 });
    s.perSec += 1 / 3;
    s.msPerSec += (e.dur ?? 0) / 1000 / 3;
  }
  for (const s of Object.values(sum)) (s.perSec = Math.round(s.perSec)), (s.msPerSec = Math.round(s.msPerSec * 10) / 10);
  return sum;
}

/** Alasan animasi tidak di-composite (bit `compositeFailed` Blink, 0 = di compositor). */
async function compositing() {
  const events = await collect(["blink.animations", "devtools.timeline"], async () => {
    await inject2("*, *::before, *::after { animation: none !important }");
    await sleep(100);
    await inject2("");
    await sleep(1000);
  });
  const names = {};
  const out = {};
  for (const e of events) {
    const d = e.args?.data;
    if (e.name !== "Animation" || !d) continue;
    const id = e.id2?.local ?? e.id;
    if (d.displayName || d.name) names[id] = `${d.displayName || d.name} ${d.nodeName ?? ""}`;
    if (d.compositeFailed !== undefined) out[`${names[id] ?? id} compositeFailed=${d.compositeFailed} ${(d.unsupportedProperties ?? []).join(",")}`.trim()] = true;
  }
  return Object.keys(out);
}

const OFF = {
  "semua-hidup": "",
  "tanpa-tilt": ".status-icon--question svg, .status-icon--question .status-icon__glyph { animation: none !important }",
  "tanpa-beat": ".status-icon__dot { animation: none !important }",
  "tanpa-scroll-fade": ".scroll-fade { animation-name: none !important }",
  "tanpa-mask": ".scroll-fade { mask-image: none !important }",
  "semua-mati": "*, *::before, *::after { animation: none !important }",
};
const inject2 = (css) => ev(`(() => { let s = document.getElementById("beban-ulang"); if (!s) { s = document.createElement("style"); s.id = "beban-ulang"; document.head.append(s); } s.textContent = ${JSON.stringify(css)}; document.body.offsetWidth; })()`);
const inject = (css) => ev(`(() => { let s = document.getElementById("beban"); if (!s) { s = document.createElement("style"); s.id = "beban"; document.head.append(s); } s.textContent = ${JSON.stringify(css)}; })()`);

const shot = async (file, clip) => {
  const { data } = await page.send("Page.captureScreenshot", { format: "png", clip: { ...clip, scale: 1 } });
  writeFileSync(file, Buffer.from(data, "base64"));
};
const setTheme = async (theme) => {
  await ev(`(() => { localStorage.setItem("works.theme", "${theme}"); document.documentElement.dataset.theme = "${theme}"; window.works.desktop?.setTheme?.("${theme}"); })()`);
  await sleep(500);
};

/**
 * Sebelum vs sesudah: animasi status dibekukan pada waktu yang sama (tiap 100 ms dari satu periode 2,4 dtk),
 * tepi memudar pada tiga posisi gulir. Keluaran: GIF dan PNG berdampingan, serta jumlah piksel berbeda.
 */
async function record_visual() {
  if (dists.length !== 2) throw new Error("rekam butuh <uiDistSebelum> <uiDistSesudah>");
  const rec = join(dataDir, "rec");
  mkdirSync(rec, { recursive: true });
  let made = false;
  const masks = {};
  for (const [i, label] of ["sebelum", "sesudah"].entries()) {
    await launch(resolve(dists[i]));
    if (!made) await makeBots();
    made = true;
    // Baris teratas daftar (urut nama): 0, 1, 10, 11, 12, 13.
    seedRows([[0, "idle", 1], [1, "awaiting_input", 1], [10, "awaiting_input", 1], [11, "awaiting_input", 1], [12, "generating", 0]]);
    await reload();
    await waitFor(() => ev(`document.querySelectorAll('[data-team-bots="umum"] [data-bot-row] .status-icon').length >= 5`));
    // Persetujuan dan gagal tidak bisa di-seed lewat DB; kelas gerak diganti di DOM (bentuk tetap "?").
    await ev(`(() => { const rows = [...document.querySelectorAll('[data-team-bots="umum"] [data-bot-row]')]; for (const [name, state] of [["Bot 10", "approval"], ["Bot 11", "failed"]]) { const el = rows.find((r) => r.textContent.includes(name)).querySelector(".status-icon"); el.classList.replace("status-icon--question", "status-icon--" + state); } })()`);
    const listSel = '[data-team-list="expanded"]';
    const box = await ev(`(() => { const r = document.querySelector('${listSel}').getBoundingClientRect(); return { x: 0, y: Math.floor(r.top), width: Math.ceil(r.right) + 8, height: Math.ceil(r.height) }; })()`);
    const scrollTo = async (fromEnd) => {
      await ev(`(() => { const el = document.querySelector('${listSel}'); el.scrollTop = ${fromEnd === null ? 0 : `el.scrollHeight - el.clientHeight - ${fromEnd}`}; })()`);
      await sleep(1500);
    };
    const freezeAt = (t) => ev(`(async () => { for (const a of document.getAnimations()) if (a.animationName?.startsWith("status")) { a.pause(); a.currentTime = ${t}; } await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); })()`);
    for (const theme of ["light", "dark"]) {
      await setTheme(theme);
      await scrollTo(null);
      for (let f = 0; f < 24; f += 1) {
        await freezeAt(f * 100);
        await shot(join(rec, `${label}-${theme}-anim-${String(f).padStart(2, "0")}.png`), box);
      }
      await freezeAt(0);
      for (const [name, fromEnd] of [["atas", null], ["hampir-bawah", 14], ["bawah", 0]]) {
        await scrollTo(fromEnd);
        await shot(join(rec, `${label}-${theme}-fade-${name}.png`), box);
      }
      masks[`${label} ${theme}`] = await ev(`[...document.querySelectorAll(".scroll-fade")].map((e) => e.clientHeight + "/" + e.scrollHeight + " " + (getComputedStyle(e).maskImage === "none" ? "tanpa mask" : "mask " + getComputedStyle(e).getPropertyValue("--scroll-fade")))`);
    }
    await quit();
  }
  console.log(JSON.stringify(masks, null, 1));
  console.log(execFileSync(python, ["-I", "-c", `
import sys
from PIL import Image, ImageChops, ImageDraw
rec, out = sys.argv[1], sys.argv[2]
def pair(theme, name):
    a, b = (Image.open(f"{rec}/{l}-{theme}-{name}.png").convert("RGB") for l in ("sebelum", "sesudah"))
    d = ImageChops.difference(a, b)
    n = sum(1 for p in d.getdata() if max(p) > 8)
    w, h = a.size
    c = Image.new("RGB", (w * 2 + 12, h + 18), (128, 128, 128))
    c.paste(a, (0, 18)); c.paste(b, (w + 12, 18))
    t = ImageDraw.Draw(c); t.text((4, 3), "sebelum", fill=(0, 0, 0)); t.text((w + 16, 3), "sesudah", fill=(0, 0, 0))
    return c, n, max(max(e) for e in d.getextrema()), d.getbbox()
for theme in ("light", "dark"):
    frames = []
    for f in range(24):
        c, n, m, box = pair(theme, f"anim-{f:02d}")
        frames.append(c)
        print(theme, "anim", f * 100, "ms: piksel beda", n, "maks", m, box)
    frames[0].save(f"{out}/status-{theme}.gif", save_all=True, append_images=frames[1:], duration=100, loop=0)
    fades = []
    for name in ("atas", "hampir-bawah", "bawah"):
        c, n, m, box = pair(theme, "fade-" + name)
        fades.append(c)
        print(theme, "fade", name, ": piksel beda", n, "maks", m, box)
    w, h = fades[0].size
    sheet = Image.new("RGB", (w, h * 3 + 16), (255, 0, 255))
    for i, c in enumerate(fades): sheet.paste(c, (0, i * (h + 8)))
    sheet.save(f"{out}/fade-{theme}.png")
`, rec, outDir], { encoding: "utf8" }));
}

const report = { mode, rounds: ROUNDS, secondsPerSample: SECONDS, samples: [], trace: {} };
const record = async (name, round) => {
  const sample = { name, round, ...(await measure()) };
  report.samples.push(sample);
  console.log(name, round, sample.cpu, JSON.stringify(sample.by), "load", sample.machineLoad.join("/"), sample.animations);
  writeFileSync(join(outDir, `${mode}.json`), JSON.stringify(report, null, 2));
};
const environment = async () => {
  const info = await browser.send("SystemInfo.getInfo");
  report.gpu = { featureStatus: info.gpu.featureStatus, devices: info.gpu.devices.map((d) => `${d.vendorString} ${d.deviceString} ${d.driverVersion}`) };
  report.rafPerSec = await ev(`new Promise((r) => { let n = 0; const t = performance.now(); const f = () => { n++; performance.now() - t < 2000 ? requestAnimationFrame(f) : r(n / 2); }; requestAnimationFrame(f); })`);
  report.list = await ev(`[...document.querySelectorAll(".scroll-fade")].map((e) => ({ client: e.clientHeight, scroll: e.scrollHeight }))`);
  report.listNames = await ev(`[...document.querySelectorAll(".scroll-fade")].map((e) => (e.dataset.teamList ?? e.className.slice(0, 40)) + " " + e.clientHeight + "/" + e.scrollHeight)`);
  console.log("daftar", JSON.stringify(report.listNames));
  console.log("gpu", JSON.stringify(report.gpu), "raf/s", report.rafPerSec, "scroll-fade", JSON.stringify(report.list));
};

try {
  if (mode === "rekam") {
    await record_visual();
  } else if (mode === "banding") {
    if (dists.length !== 2) throw new Error("banding butuh <uiDistSebelum> <uiDistSesudah>");
    let made = false;
    for (let round = 1; round <= ROUNDS; round += 1) {
      for (const [i, label] of ["sebelum", "sesudah"].entries()) {
        await launch(resolve(dists[i]));
        if (!made) await makeBots();
        made = true;
        for (const [name, icons, working] of [["ikon-3", 3], ["ikon-25", 25], ["ikon-3+working", 3, true]]) {
          seed(icons, working);
          await reload();
          if (round === 1 && name === "ikon-3") await environment();
          await record(`${label} ${name}`, round);
          if (round === 1) report.trace[`${label} ${name}`] = await trace();
        }
        await quit();
      }
    }
  } else {
    await launch(resolve(dists[0] ?? join(repoRoot, "apps", "ui", "dist")));
    await makeBots();
    seed(3);
    await reload();
    await environment();
    for (let round = 1; round <= ROUNDS; round += 1) {
      for (const [name, css] of Object.entries(OFF)) {
        await inject(css);
        await record(name, round);
        if (round === 1) report.trace[name] = await trace();
        if (round === 1 && name === "semua-hidup") report.compositing = await compositing();
      }
      seed(3, true);
      await reload();
      await record("ikon-working", round);
      if (round === 1) (report.trace["ikon-working"] = await trace()), (report.compositingWorking = await compositing());
      for (const icons of [0, 1, 5, 25]) {
        seed(icons);
        await reload();
        await record(`ikon-${icons}`, round);
      }
      seed(3);
      await reload();
    }
  }
} catch (error) {
  console.error(error);
  const shot = await page?.send("Page.captureScreenshot", { format: "png" }).catch(() => null);
  if (shot) writeFileSync(join(outDir, "gagal.png"), Buffer.from(shot.data, "base64"));
  if (page) console.error(await ev(`location.href + " " + document.body.innerText.slice(0, 500)`).catch(String));
  process.exitCode = 1;
} finally {
  writeFileSync(join(outDir, `${mode}.json`), JSON.stringify(report, null, 2));
  await quit();
  try { rmSync(dataDir, { recursive: true, force: true }); } catch {}
}
process.exit(process.exitCode ?? 0);
