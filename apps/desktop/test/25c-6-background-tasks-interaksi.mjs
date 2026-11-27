/**
 * 25c.6 Background tasks (T6 keadaan latar: proses run_shell tampil di Background tasks dengan perintah,
 * waktu jalan, tombol Stop, dan hilang saat selesai; Files bersih dari "Processing"):
 * uji interaksi Electron nyata di light, dark, tasku-light, ukuran 1280x800, 720x800, 720x600.
 * Memakai WORKS_DATA_DIR terisolasi; tidak menyentuh %APPDATA%\Works\works.db.
 *   node apps/desktop/test/25c-6-background-tasks-interaksi.mjs docs/status/komparasi/bukti/fase-25c-6
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "status", "komparasi", "bukti", "fase-25c-6"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

function freePort() {
  return new Promise((res, rej) => {
    const srv = createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const p = typeof addr === "object" && addr ? addr.port : 19256;
      srv.close(() => res(p));
    });
    srv.on("error", rej);
  });
}

const dataDir = join(repoRoot, ".tmp-works-data", `electron-25c-6-${Date.now()}`);
mkdirSync(dataDir, { recursive: true });

const seedCode = `
import os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import audit, checkpoints, db
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()

ws = Path(os.environ["WORKS_DATA_DIR"]) / "workspace"
ws.mkdir(parents=True, exist_ok=True)
db.insert("allowed_folders", {"path": audit.normalize(str(ws)), "access": "readwrite"})

conv = db.insert("conversations", {"title": "Kalkulator Python"})
cid = conv["id"]

calc = ws / "kalkulator.py"
checkpoints.snapshot([calc], tool="write_file", conversation_id=cid, task_id="turn-1", channel="desktop")
calc.write_text("print('ready')\\n", encoding="utf-8")

u = db.insert("messages", {"conversation_id": cid, "role": "user", "content": "Buatkan kalkulator Python lalu jalankan server lokal"})
asst = db.insert("messages", {
    "conversation_id": cid,
    "role": "assistant",
    "content": "Server berjalan di latar.",
    "parent_id": u["id"],
})
db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (asst["id"], cid))
print(cid)
`;

const convId = execFileSync(python, ["-c", seedCode], {
  env: { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" },
  encoding: "utf8",
}).trim().split(/\r?\n/).pop();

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

const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const ev = (expr) => page.evaluate(expr);
const report = { checks: {}, themes: {}, geometry: {} };
const failures = [];
const consoleErrors = [];

const check = (name, ok, detail) => {
  report.checks[name] = { ok: Boolean(ok), detail };
  console.log(`  ${ok ? "OK   " : "GAGAL"} ${name}${detail !== undefined ? ` — ${JSON.stringify(detail)}` : ""}`);
  if (!ok) failures.push(`${name}: ${JSON.stringify(detail ?? ok)}`);
};

const shot = async (name) => {
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
};

async function waitFor(fn, timeout = 30000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      // ulangi
    }
    await sleep(150);
  }
  return null;
}

const mouse = (type, x, y, buttons = 1) =>
  page.send("Input.dispatchMouseEvent", {
    type,
    x,
    y,
    button: type === "mouseMoved" && !buttons ? "none" : "left",
    buttons,
    clickCount: 1,
  });

async function clickCenter(sel) {
  const pt = await ev(`(() => {
    const el = ${sel};
    if (!el) return null;
    el.scrollIntoView?.({ block: "center" });
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
  if (!pt) return false;
  await mouse("mouseMoved", pt.x, pt.y, 0);
  await mouse("mousePressed", pt.x, pt.y);
  await mouse("mouseReleased", pt.x, pt.y, 0);
  return true;
}

async function setWindowSize(width, height) {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await waitFor(() => ev(`window.innerWidth === ${width}`), 5000);
  await sleep(250);
}

async function setTheme(theme) {
  await ev(`(async () => {
    document.documentElement.dataset.theme = ${JSON.stringify(theme)};
    localStorage.setItem('works.theme', ${JSON.stringify(theme)});
    await window.works?.desktop?.setTheme?.(${JSON.stringify(theme)});
  })()`);
  await sleep(150);
  return ev(`({
    theme: document.documentElement.getAttribute('data-theme'),
    bg: getComputedStyle(document.body).backgroundColor,
  })`);
}

async function bgMetrics() {
  return ev(`(() => {
    const rail = document.querySelector('[data-session-rail]');
    if (!rail) return null;
    const bgCard = rail.querySelector('section[aria-label="Background tasks"]');
    const filesCard = rail.querySelector('section[aria-label="Files"]');
    return {
      hScroll: document.documentElement.scrollWidth > window.innerWidth,
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      hasBgCard: Boolean(bgCard),
      bgState: bgCard?.getAttribute('data-state') ?? null,
      bgText: bgCard?.textContent ?? '',
      hasStopBtn: Boolean(bgCard && Array.from(bgCard.querySelectorAll('button')).some((b) => (b.textContent || '').trim() === 'Stop')),
      filesText: filesCard?.textContent ?? '',
      filesHasProcessing: (filesCard?.textContent ?? '').includes('Processing'),
    };
  })()`);
}

try {
  const target = await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 60000);
  if (!target) throw new Error("Target halaman app://works/ Electron tidak muncul");
  page = await connectPage(port);
  await page.send("Page.enable");
  await page.send("Runtime.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  page.on((evt) => {
    if (evt.method === "Runtime.consoleAPICalled" && evt.params?.type === "error") {
      consoleErrors.push(evt.params.args?.map((a) => a.value ?? a.description).join(" ") ?? "error");
    }
    if (evt.method === "Runtime.exceptionThrown") {
      consoleErrors.push(evt.params?.exceptionDetails?.text ?? "exception");
    }
  });

  await waitFor(() => ev("typeof window.works === 'object' && !!window.works.apiBase"), 60000);

  // 1. Verifikasi endpoint backend nyata (GET /api/background/processes & POST .../stop 404 lintas/tidak ada)
  const liveApiCheck = await ev(`(async () => {
    const base = window.works.apiBase;
    const headers = { Authorization: 'Bearer ' + window.works.token, 'Content-Type': 'application/json' };
    const rList = await fetch(base + '/api/background/processes?conversation_id=' + encodeURIComponent(${JSON.stringify(convId)}), { headers });
    const listJson = await rList.json();
    const rStop = await fetch(base + '/api/background/processes/p999/stop', {
      method: 'POST',
      headers,
      body: JSON.stringify({ conversation_id: ${JSON.stringify(convId)} }),
    });
    return { listStatus: rList.status, processes: listJson.processes, stopStatus: rStop.status };
  })()`);
  check("backend_live_processes_route_ok", liveApiCheck.listStatus === 200 && Array.isArray(liveApiCheck.processes) && liveApiCheck.stopStatus === 404, liveApiCheck);

  // 2. Pasang simulasikan proses run_shell latar berjalan di fetch sebelum navigasi ke chat
  await page.send("Page.addScriptToEvaluateOnNewDocument", {
    source: `(() => {
      window.__bgProcRunning = true;
      window.__bgStopCalls = [];
      const startedAt = Math.floor(Date.now() / 1000) - 24;
      const origFetch = window.fetch.bind(window);
      window.fetch = async (input, init) => {
        const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
        if (url.includes('/api/background/processes?')) {
          const body = {
            processes: [{
              id: 'p1',
              command: 'python -m http.server 8000',
              label: 'python',
              status: window.__bgProcRunning ? 'running' : 'stopped',
              exit_code: window.__bgProcRunning ? null : 0,
              started_at: startedAt,
              finished_at: window.__bgProcRunning ? null : Math.floor(Date.now() / 1000),
            }],
          };
          return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        if (url.includes('/api/background/processes/p1/stop') && (init?.method || 'GET').toUpperCase() === 'POST') {
          window.__bgProcRunning = false;
          window.__bgStopCalls.push(init?.body ?? null);
          const body = {
            id: 'p1',
            command: 'python -m http.server 8000',
            label: 'python',
            status: 'stopped',
            exit_code: 0,
            started_at: startedAt,
            finished_at: Math.floor(Date.now() / 1000),
          };
          return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        return origFetch(input, init);
      };
    })();`,
  });

  await ev(`(() => {
    localStorage.setItem('works.setup.skipped', '1');
    localStorage.setItem('works.sessionRail', '1');
    location.hash = '#/chat?c=' + ${JSON.stringify(convId)};
  })()`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete"`), 15000);
  await setWindowSize(1280, 800);

  const ready = await waitFor(
    () => ev(`Boolean(document.querySelector('[data-session-rail] section[aria-label="Background tasks"]') && document.querySelector('[data-session-rail] section[aria-label="Files"]'))`),
    25000,
  );
  check("rail_background_tasks_and_files_visible", Boolean(ready));

  // Buka kartu Background tasks dan Files
  await clickCenter(`document.querySelector('[data-session-rail] section[aria-label="Background tasks"] > div > button')`);
  await clickCenter(`document.querySelector('[data-session-rail] section[aria-label="Files"] > div > button')`);
  await waitFor(() => ev(`(() => {
    const bg = document.querySelector('[data-session-rail] section[aria-label="Background tasks"]');
    const f = document.querySelector('[data-session-rail] section[aria-label="Files"]');
    return bg?.getAttribute('data-state') === 'open' && f?.getAttribute('data-state') === 'open' && (bg.textContent || '').includes('python -m http.server 8000');
  })()`), 10000);
  await sleep(300);

  // 3. Cek tiga tema di 1280x800
  const themeBgs = {};
  for (const theme of ["light", "dark", "tasku-light"]) {
    const info = await setTheme(theme);
    themeBgs[theme] = info.bg;
    report.themes[theme] = info;
    const m = await bgMetrics();
    report.geometry[`${theme}_1280`] = m;
    check(`theme_${theme}_applied`, info.theme === theme, info);
    check(`hscroll_0_${theme}_1280`, m && !m.hScroll, { innerWidth: m?.innerWidth, scrollWidth: m?.scrollWidth });
    if (theme === "light") {
      check("bg_card_shows_command_running_duration_stop", Boolean(m && m.bgText.includes("1 running") && m.bgText.includes("python -m http.server 8000") && /\d+[smh]/.test(m.bgText) && m.hasStopBtn), m);
      check("files_card_clean_of_processing", Boolean(m && !m.filesHasProcessing && m.filesText.includes("kalkulator.py")), m?.filesText);
    }
    await shot(`bg-${theme}-1280`);
  }
  check("themes_distinct_bg", new Set(Object.values(themeBgs)).size === 3, themeBgs);

  // 4. Cek lebar 720 (720x800 tiga tema + 720x600 light)
  await setWindowSize(720, 800);
  const railOpen720 = await ev(`Boolean(document.querySelector('[data-session-rail]'))`);
  if (!railOpen720) {
    await clickCenter(`document.querySelector('[data-rail-toggle]')`);
    await waitFor(() => ev(`Boolean(document.querySelector('[data-session-rail] section[aria-label="Background tasks"]'))`), 5000);
  }
  await sleep(300);
  for (const theme of ["light", "dark", "tasku-light"]) {
    await setTheme(theme);
    const m = await bgMetrics();
    report.geometry[`${theme}_720x800`] = m;
    check(`hscroll_0_${theme}_720x800`, m && !m.hScroll, { innerWidth: m?.innerWidth, scrollWidth: m?.scrollWidth });
    await shot(`bg-${theme}-720`);
  }

  await setWindowSize(720, 600);
  await setTheme("light");
  const m600 = await bgMetrics();
  report.geometry["light_720x600"] = m600;
  check("hscroll_0_light_720x600", m600 && !m600.hScroll, { innerWidth: m600?.innerWidth, scrollWidth: m600?.scrollWidth });

  // 5. Kembali ke 1280x800 light dan uji klik tombol Stop nyata -> proses hilang & kartu tersembunyi
  await setWindowSize(1280, 800);
  await setTheme("light");
  await waitFor(() => ev(`Boolean(document.querySelector('[data-session-rail] section[aria-label="Background tasks"]'))`), 5000);
  const clickedStop = await clickCenter(`Array.from(document.querySelectorAll('[data-session-rail] section[aria-label="Background tasks"] button')).find((b) => (b.textContent || '').trim() === 'Stop')`);
  check("stop_button_clicked", clickedStop);
  const gone = await waitFor(() => ev(`!document.querySelector('[data-session-rail] section[aria-label="Background tasks"]')`), 8000);
  const stopCalls = await ev(`window.__bgStopCalls`);
  check("bg_card_hidden_after_stop", Boolean(gone && Array.isArray(stopCalls) && stopCalls.length === 1), { gone, stopCalls });
  await sleep(250);
  await shot("bg-after-stop-light-1280");

  report.consoleErrors = consoleErrors;
  check("no_console_errors", consoleErrors.length === 0, consoleErrors);
  writeFileSync(join(outDir, "hasil.json"), JSON.stringify(report, null, 2));
  const total = Object.keys(report.checks).length;
  console.log(`\nRingkasan: ${total - failures.length}/${total} lulus`);
  if (failures.length > 0) {
    console.error("Gagal:\n" + failures.join("\n"));
    process.exitCode = 1;
  }
} finally {
  try {
    page?.close();
  } catch {
    // abaikan
  }
  try {
    electron.kill();
  } catch {
    // abaikan
  }
  await sleep(500);
  try {
    rmSync(dataDir, { recursive: true, force: true });
  } catch {
    // folder temp boleh dibersihkan nanti
  }
}
