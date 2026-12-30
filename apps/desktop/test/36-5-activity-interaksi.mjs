/**
 * 36.5 di Electron nyata lewat CDP: baris dan halaman Activity insights; data SEMENTARA penuh, sedikit, kosong;
 * terang dan gelap, 1280 dan 720 px, papan ketik, dan "Open Activity".
 *
 *   node test/36-5-activity-interaksi.mjs   (butuh `npm run build` di apps/ui; BUKTI_DIR = folder tangkapan layar)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const agentDir = join(desktopDir, "..", "..", "services", "agent");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(agentDir, ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");
const outDir = process.env.BUKTI_DIR ?? join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });

const seed = `
import sys, uuid
from datetime import datetime, time, timedelta, timezone
sys.path.insert(0, sys.argv[1])
import conversations
from store import db

def stamp(days_ago, hour):
    day = datetime.now().date() - timedelta(days=days_ago)
    local = datetime.combine(day, time(0, 0)).astimezone() + timedelta(hours=hour)
    return min(local.astimezone(timezone.utc), datetime.now(timezone.utc)).strftime("%Y-%m-%dT%H:%M:%S.%f+00:00")

def insert(table, **values):
    values.setdefault("id", str(uuid.uuid4()))
    db.insert(table, values)
    return values["id"]

def talk(bot, channel, days_ago, hour, count, status="done"):
    cid = insert("conversations", origin_channel=channel, title="Seed", bot_id=bot)
    for i in range(count):
        insert("messages", conversation_id=cid, role="user", content="q%d %s" % (i, cid), created_at=stamp(days_ago, hour))
        insert("messages", conversation_id=cid, role="assistant", content="a", final_status=status, created_at=stamp(days_ago, hour))

mode = sys.argv[2]
if mode == "few":
    talk(None, "desktop", 0, 0, 2)
if mode == "full":
    insert("bots", id="researcher", team_id="umum", slug="researcher", name="Researcher")
    insert("bots", id="old", team_id="umum", slug="old", name="Weekly writer", archived=1)
    for d in range(30):
        if d % 4 != 3:
            talk(["researcher", None][d % 2], "desktop", d, 9 + d % 9, 1 + (d * 7) % 11)
    talk("old", "telegram", 3, 21, 14)
    talk("gone", "whatsapp", 8, 6, 9, "stopped")
    talk("researcher", "web-remote", 2, 13, 5, "failed")
    job = insert("scheduled_jobs", name="Digest", instruction="x", schedule_kind="interval", schedule_spec={"minutes": 60})
    for status in ["completed"] * 12 + ["failed"] * 2 + ["cancelled"]:
        insert("job_runs", job_id=job, status=status, created_at=stamp(2, 8))
    insert("job_runs", job_id=job, status="needs_approval", created_at=stamp(1, 8))
`;

let failed = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log("  " + (ok ? "OK   " : "GAGAL") + " " + name + (detail ? " — " + detail : ""));
};
async function waitFor(fn, timeout = 45_000, step = 250) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {
      /* ulangi */
    }
    await sleep(step);
  }
  return null;
}

async function run(mode, themes) {
  console.log(`\n== ${mode} ==`);
  const dataDir = mkdtempSync(join(tmpdir(), "works-activity-"));
  execFileSync(python, ["-c", seed, agentDir, mode], { env: { ...process.env, WORKS_DATA_DIR: dataDir }, cwd: agentDir });
  const port = await freePort();
  const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost" };
  delete env.ELECTRON_RUN_AS_NODE;
  const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
  let page;
  try {
    page = await waitFor(() => connectPage(port), 120_000);
    if (!page) throw new Error("halaman app://works tidak muncul dalam 120 dtk");
    await page.send("Runtime.enable");
    await page.send("Page.enable");
    await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
    const ev = (expression) => page.evaluate(expression);
    const size = (width, height) => page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    const key = async (name, vk, text) => {
      await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", key: name, code: name, windowsVirtualKeyCode: vk, text });
      await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: name, code: name, windowsVirtualKeyCode: vk });
    };
    const text = () => ev("document.body.innerText");
    const has = (needle) => waitFor(async () => (await text()).includes(needle));
    const shot = async (name) => {
      await sleep(400);
      writeFileSync(join(outDir, name + ".png"), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
    };
    const overflow = () =>
      ev(`[document.documentElement, ...document.querySelectorAll('.pane-card, .pane-card *:not(.sr-only):not(.truncate)')].filter((el) => el.clientWidth > 1 && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).textOverflow !== 'ellipsis' && getComputedStyle(el).overflowX !== 'visible').map((el) => el.tagName + '.' + el.className).slice(0, 5)`);
    const rowButton = `[...document.querySelectorAll('button, [role="button"]')].find((el) => el.textContent.includes('Activity insights'))`;
    const backgrounds = [];
    await waitFor(() => ev("!!window.works?.desktop"));

    for (const theme of themes) {
      await size(1280, 800);
      await ev(`(localStorage.setItem('works.theme', '${theme}'), window.works.desktop.setTheme('${theme}'), location.hash = '#/settings?section=usage')`);
      await page.send("Page.reload");
      check(`${theme}: baris tampil`, !!(await waitFor(() => ev(`!!(${rowButton})`))));
      check(`${theme}: tema terpasang`, !!(await waitFor(() => ev(`document.documentElement.dataset.theme === '${theme}'`))));
      backgrounds.push(await ev("getComputedStyle(document.body).backgroundColor"));
      const summary = { full: "active", few: "2 messages · active 1 of 30 days", empty: "Nothing yet" }[mode];
      check(`${theme}: ringkasan baris`, !!(await has(summary)), summary);
      await ev(`(${rowButton}).scrollIntoView({ block: 'center' })`);
      await shot(`${mode}-entry-${theme}-1280`);

      await ev(`(${rowButton}).focus()`);
      await key("Enter", 13, "\r");
      check(`${theme}: Enter membuka halaman`, !!(await waitFor(() => ev("location.hash.includes('page=activity')"))));
      check(`${theme}: isi halaman`, !!(await has(mode === "empty" ? "No activity in this period yet" : "How work ended")));
      for (const width of [1280, 720]) {
        await size(width, 800);
        await sleep(500);
        const wide = await overflow();
        check(`${theme} ${width}: tanpa gulir mendatar`, wide.length === 0, JSON.stringify(wide));
        const height = await ev(`Math.max(800, ...[...document.querySelectorAll('*')].filter((el) => /auto|scroll/.test(getComputedStyle(el).overflowY)).map((el) => el.scrollHeight - el.clientHeight + window.innerHeight))`);
        await size(width, Math.ceil(height));
        await shot(`${mode}-page-${theme}-${width}`);
      }
      await size(720, 600);
      await sleep(500);
      check(`${theme} 720x600: tanpa gulir mendatar`, (await overflow()).length === 0);
      await size(1280, 800);

      if (mode === "full") {
        await ev(`document.querySelector('[aria-label="Period"]').focus()`);
        await key("Enter", 13, "\r");
        await waitFor(() => ev(`!!document.querySelector('[role="listbox"]')`));
        await key("ArrowUp", 38);
        await key("Enter", 13, "\r");
        check(`${theme}: periode 7 hari lewat papan ketik`, !!(await has("of 7")));
        await ev(`[...document.querySelectorAll('summary')].find((el) => el.textContent.includes('Show as table')).focus()`);
        await key("Enter", 13, "\r");
        check(`${theme}: tabel padanan terbuka`, !!(await waitFor(() => ev(`document.querySelector('details').open`))));
      }
      await ev("document.activeElement?.blur()");
      await key("Escape", 27);
      check(`${theme}: Esc kembali ke Usage & budget`, !!(await waitFor(() => ev("location.hash.includes('section=usage') && !location.hash.includes('page=')"))));

      if (mode === "full") {
        await ev("location.hash = '#/settings?section=usage&page=activity'");
        const open = `[...document.querySelectorAll('button')].find((el) => el.textContent === 'Open Activity')`;
        await waitFor(() => ev(`!!(${open})`));
        await ev(`(${open}).click()`);
        check(`${theme}: Open Activity membuka jendela Activity`, !!(await waitFor(() => ev(`location.hash.startsWith('#/chat') && !!document.querySelector('[role="dialog"]')`))));
        await shot(`${mode}-window-${theme}-1280`);
        await key("Escape", 27);
      }
    }
    if (themes.length > 1) check("latar benar-benar berganti", backgrounds[0] !== backgrounds[1], backgrounds.join(" vs "));
  } finally {
    page?.close();
    electron.kill();
    await sleep(2500);
    try {
      rmSync(dataDir, { recursive: true, force: true });
    } catch {
      /* dipakai proses yang belum selesai; folder sementara */
    }
  }
}

for (const mode of (process.env.MODES ?? "full,few,empty").split(",")) await run(mode, ["light", "dark"]);
console.log(failed ? `\n${failed} pemeriksaan gagal` : "\nsemua pemeriksaan lulus");
process.exit(failed ? 1 : 0);
