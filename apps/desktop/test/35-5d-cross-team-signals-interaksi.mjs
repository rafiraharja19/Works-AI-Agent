/**
 * Fase 35.5d — Uji interaksi Electron nyata & screenshot untuk Sinyal lintas Team
 * (ikon status per Team: question > unread > working, toast lintas Team + Switch, popover Activity).
 *
 * Penggunaan:
 *   node apps/desktop/test/35-5d-cross-team-signals-interaksi.mjs [outDir]
 * Default outDir: docs/design/screenshots/35-5d-cross-team-signals
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { killProcessTree, waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "35-5d-cross-team-signals"));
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

const dataDir = mkdtempSync(join(tmpdir(), "works-35-5d-"));

function runSeed(pyCode) {
  return execFileSync(python, ["-c", pyCode], {
    env: { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" },
    encoding: "utf8",
  })
    .trim()
    .split(/\r?\n/)
    .pop();
}

const seedGeneral = `
import os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
c1 = db.insert("conversations", {"title": "Daily briefing note", "team_id": "umum"})
u1 = db.insert("messages", {"conversation_id": c1["id"], "role": "user", "content": "Give me today's briefing."})
a1 = db.insert("messages", {"conversation_id": c1["id"], "role": "assistant", "content": "Here is your morning briefing.", "parent_id": u1["id"]})
db.execute("UPDATE conversations SET active_leaf_id = ?, last_message_at = updated_at WHERE id = ?", (a1["id"], c1["id"]))
print(c1["id"])
`;
runSeed(seedGeneral);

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
const report = { checks: {}, consoleErrors: [] };
const failures = [];

const check = (name, ok, detail) => {
  report.checks[name] = { ok: Boolean(ok), detail };
  console.log(`  ${ok ? "OK   " : "FAIL "} ${name}${detail !== undefined ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`);
  if (!ok) failures.push(`${name}: ${JSON.stringify(detail ?? ok)}`);
};

const shot = async (name) => {
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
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

const clickSelector = async (sel) => {
  const pos = await ev(`(() => {
    const el = document.querySelector(${JSON.stringify(sel)});
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
  })()`);
  if (!pos || pos.w === 0 || pos.h === 0) return false;
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x: pos.x, y: pos.y, button: "left", clickCount: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: pos.x, y: pos.y, button: "left", clickCount: 1 });
  await sleep(250);
  return true;
};

const setTheme = async (theme) => {
  await ev(`(() => {
    localStorage.setItem("works.theme", ${JSON.stringify(theme)});
    document.documentElement.dataset.theme = ${JSON.stringify(theme)};
    if (window.works?.desktop?.setTheme) window.works.desktop.setTheme(${JSON.stringify(theme)});
    return document.documentElement.dataset.theme;
  })()`);
  await sleep(300);
};

try {
  page = await waitForPage(port, { urlIncludes: "app://works/", timeout: 90_000 });
  await page.send("Runtime.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }); // jendela tertutup = "hidden": animasi keluar tidak jalan
  page.on((evt) => {
    if (evt.method === "Runtime.consoleAPICalled" && evt.params?.type === "error") {
      const msg = (evt.params.args ?? []).map((a) => a.value ?? a.description ?? "").join(" ");
      report.consoleErrors.push(msg);
    } else if (evt.method === "Runtime.exceptionThrown") {
      report.consoleErrors.push(evt.params?.exceptionDetails?.text ?? "exceptionThrown");
    }
  });

  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase && !!window.works.token`), 60_000);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`localStorage.setItem("works.setup.skipped", "1")`);

  // Seed Teams & Bots via real backend API
  const seeded = await ev(`(async () => {
    const base = window.works.apiBase;
    const headers = {
      "Content-Type": "application/json",
      Authorization: "Bearer " + window.works.token,
    };
    const post = async (path, body) => {
      const r = await fetch(base + path, { method: "POST", headers, body: JSON.stringify(body) });
      const data = await r.json();
      if (!r.ok) throw new Error(path + " " + r.status + " " + JSON.stringify(data));
      return data;
    };
    const video = await post("/api/bot-teams", {
      slug: "video",
      name: "Video Creation",
      description: "Educational YouTube videos",
      color_from: "#c2410c",
      color_to: "#fb923c",
      pinned: true,
      sidebar_order: 1,
      default_work_mode: "auto",
    });
    const narrator = await post("/api/bots", {
      team_id: video.team.id,
      slug: "narrator",
      name: "Narrator",
      role_tag: "narator",
      color_from: "#7c3aed",
      color_to: "#c084fc",
    });
    const auditor = await post("/api/bots", {
      team_id: video.team.id,
      slug: "auditor",
      name: "Auditor",
      role_tag: "auditor",
      color_from: "#a16207",
      color_to: "#facc15",
    });
    const coding = await post("/api/bot-teams", {
      slug: "coding",
      name: "Coding",
      description: "Works app development",
      color_from: "#0066d6",
      color_to: "#5aaaff",
      pinned: true,
      sidebar_order: 2,
      default_work_mode: "auto",
      muted: true,
    });
    const backend = await post("/api/bots", {
      team_id: coding.team.id,
      slug: "backend",
      name: "Backend",
      role_tag: "backend",
      color_from: "#187034",
      color_to: "#34c759",
    });
    const research = await post("/api/bot-teams", {
      slug: "research",
      name: "Research",
      description: "Papers and market notes",
      color_from: "#0e7490",
      color_to: "#22d3ee",
      pinned: true,
      sidebar_order: 3,
      default_work_mode: "manual",
    });
    const collector = await post("/api/bots", {
      team_id: research.team.id,
      slug: "collector",
      name: "Collector",
      role_tag: "riset",
      color_from: "#0e7490",
      color_to: "#22d3ee",
    });
    return {
      videoId: video.team.id,
      narratorId: narrator.bot.id,
      auditorId: auditor.bot.id,
      codingId: coding.team.id,
      backendId: backend.bot.id,
      researchId: research.team.id,
      collectorId: collector.bot.id,
    };
  })()`);

  // Seed conversations & background run in isolated SQLite DB:
  // - Video Creation: Narrator unread + Auditor generating -> team dot MUST be `unread` (unread > working)
  // - Coding (muted): Backend awaiting_input + unread -> team dot MUST be `question` (question > unread)
  // - Research: Collector generating + background run -> team dot MUST be `working`
  const seedSignals = `
import os, sys, json
from datetime import datetime, timezone
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
now = datetime.now(timezone.utc).isoformat()

c_vid_u = db.insert("conversations", {"title": "Episode 12 script", "team_id": ${JSON.stringify(seeded.videoId)}, "bot_id": ${JSON.stringify(seeded.narratorId)}, "unread": 1, "ai_status": "idle", "ai_status_at": now})
m1 = db.insert("messages", {"conversation_id": c_vid_u["id"], "role": "assistant", "content": "Script draft ready."})
db.execute("UPDATE conversations SET active_leaf_id = ?, last_message_at = updated_at WHERE id = ?", (m1["id"], c_vid_u["id"]))

c_vid_w = db.insert("conversations", {"title": "Fact check ep. 12", "team_id": ${JSON.stringify(seeded.videoId)}, "bot_id": ${JSON.stringify(seeded.auditorId)}, "unread": 0, "ai_status": "generating", "ai_status_at": now})
m2 = db.insert("messages", {"conversation_id": c_vid_w["id"], "role": "user", "content": "Fact check 14 claims."})
db.execute("UPDATE conversations SET active_leaf_id = ?, last_message_at = updated_at WHERE id = ?", (m2["id"], c_vid_w["id"]))

c_cod = db.insert("conversations", {"title": "Fix WA approval hang", "team_id": ${JSON.stringify(seeded.codingId)}, "bot_id": ${JSON.stringify(seeded.backendId)}, "unread": 1, "ai_status": "awaiting_input", "ai_status_at": now})
m3 = db.insert("messages", {"conversation_id": c_cod["id"], "role": "user", "content": "Run pytest for WA gateway."})
db.execute("UPDATE conversations SET active_leaf_id = ?, last_message_at = updated_at WHERE id = ?", (m3["id"], c_cod["id"]))

c_res = db.insert("conversations", {"title": "AI papers digest", "team_id": ${JSON.stringify(seeded.researchId)}, "bot_id": ${JSON.stringify(seeded.collectorId)}, "unread": 0, "ai_status": "generating", "ai_status_at": now})
m4 = db.insert("messages", {"conversation_id": c_res["id"], "role": "user", "content": "Summarize recent papers."})
db.execute("UPDATE conversations SET active_leaf_id = ?, last_message_at = updated_at WHERE id = ?", (m4["id"], c_res["id"]))

print(json.dumps({"c_vid_u": c_vid_u["id"], "c_cod": c_cod["id"], "c_res": c_res["id"]}))
`;
  const convIds = JSON.parse(runSeed(seedSignals));
  check("seed cross-team signals", Boolean(convIds.c_vid_u && convIds.c_cod && convIds.c_res), seeded);

  // Start on General team and reload cleanly
  await ev(`window.__preReload = true; localStorage.setItem("works.activeTeamId.v1", "umum"); location.hash = "#/chat";`);
  await page.send("Page.reload");
  await waitFor(
    () =>
      ev(
        `!window.__preReload && !!document.querySelector('[data-team-row="${seeded.codingId}"] [data-team-signal-dot="question"]') && !!document.querySelector('[data-team-row="${seeded.videoId}"] [data-team-signal-dot="unread"]') && !!document.querySelector('[data-team-row="${seeded.researchId}"] [data-team-signal-dot="working"]')`,
      ),
    30_000,
  );
  await sleep(300);

  // 1. Verify single priority dot per Team row (question > unread > working)
  const dots = await ev(`({
    coding: Array.from(document.querySelectorAll('[data-team-row="${seeded.codingId}"] [data-team-signal-dot]')).map(e => e.getAttribute('data-team-signal-dot')),
    video: Array.from(document.querySelectorAll('[data-team-row="${seeded.videoId}"] [data-team-signal-dot]')).map(e => e.getAttribute('data-team-signal-dot')),
    research: Array.from(document.querySelectorAll('[data-team-row="${seeded.researchId}"] [data-team-signal-dot]')).map(e => e.getAttribute('data-team-signal-dot')),
    general: Array.from(document.querySelectorAll('[data-team-row="umum"] [data-team-signal-dot]')).map(e => e.getAttribute('data-team-signal-dot')),
  })`);
  check(
    "priority dots question > unread > working (1 dot each)",
    dots.coding.length === 1 && dots.coding[0] === "question" &&
    dots.video.length === 1 && dots.video[0] === "unread" &&
    dots.research.length === 1 && dots.research[0] === "working" &&
    dots.general.length === 0,
    dots,
  );

  // Open Video Creation accordion to verify per-bot dots (Narrator unread, Auditor working)
  await clickSelector(`[data-team-toggle="${seeded.videoId}"]`);
  await waitFor(() => ev(`!!document.querySelector('[data-team-bots="${seeded.videoId}"]')`), 5000);
  const botDots = await ev(`({
    narrator: document.querySelector('[data-bot-row="${seeded.narratorId}"] [data-bot-signal-dot]')?.getAttribute('data-bot-signal-dot') ?? null,
    auditor: document.querySelector('[data-bot-row="${seeded.auditorId}"] [data-bot-signal-dot]')?.getAttribute('data-bot-signal-dot') ?? null,
  })`);
  check("expanded Video bots show individual dots", botDots.narrator === "unread" && botDots.auditor === "working", botDots);

  // 2. Open Activity popover & capture 1280x800 light/dark screenshots
  const triggerOk = await clickSelector('[data-cross-team-activity-trigger]');
  const popVisible = Boolean(await waitFor(() => ev(`!!document.querySelector('[data-cross-team-activity-popover]')`), 5000));
  check("Activity popover opens", triggerOk && popVisible);

  const popText = await ev(`document.querySelector('[data-cross-team-activity-popover]')?.textContent ?? ''`);
  check(
    "Activity popover lists items across teams",
    popText.includes("Coding") && popText.includes("Research") && popText.includes("Fix WA approval hang"),
    popText.slice(0, 200),
  );

  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 640, y: 400 });
  await sleep(250);

  await setTheme("light");
  check("1280 light no horizontal overflow", !(await ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`)));
  await shot("signals-light-1280");

  await setTheme("dark");
  check("1280 dark no horizontal overflow", !(await ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`)));
  await shot("signals-dark-1280");

  // 3. Click item inside Activity popover -> switches activeTeamId to Research
  await clickSelector(`[data-activity-open="conv-run:${convIds.c_res}"]`);
  const switchedToResearch = Boolean(
    await waitFor(() => ev(`localStorage.getItem("works.activeTeamId.v1") === ${JSON.stringify(seeded.researchId)}`), 5000),
  );
  check("clicking Activity item switches Team", switchedToResearch);

  // Switch back to General so next live event from Coding is in the background
  // Klik Team hanya membuka pengaturan (35.5b); Team aktif pindah lewat klik Bot.
  if (!(await ev(`!!document.querySelector('[data-team-bots="umum"]')`))) await clickSelector('[data-team-toggle="umum"]');
  await clickSelector('[data-team-bots="umum"] [data-bot-row]');
  await waitFor(() => ev(`localStorage.getItem("works.activeTeamId.v1") === "umum"`), 5000);
  await sleep(300);

  // 4. Insert a brand-new awaiting_input conversation in Coding (muted team, essential MUST break through!)
  const seedLiveToast = `
import os, sys
from datetime import datetime, timezone
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
now = datetime.now(timezone.utc).isoformat()
c = db.insert("conversations", {"title": "Approve migration 0086", "team_id": ${JSON.stringify(seeded.codingId)}, "bot_id": ${JSON.stringify(seeded.backendId)}, "unread": 0, "ai_status": "awaiting_input", "ai_status_at": now})
m = db.insert("messages", {"conversation_id": c["id"], "role": "user", "content": "Approve migration 0086."})
db.execute("UPDATE conversations SET active_leaf_id = ?, last_message_at = updated_at WHERE id = ?", (m["id"], c["id"]))
print(c["id"])
`;
  runSeed(seedLiveToast);

  // Wait for 4s poll + Sonner toast with Switch button
  const toastFound = Boolean(
    await waitFor(
      () =>
        ev(`(() => {
          const toasts = Array.from(document.querySelectorAll('[data-sonner-toast]'));
          return toasts.some(t => (t.textContent || '').includes('Coding') && (t.textContent || '').includes('Switch'));
        })()`),
      15_000,
    ),
  );
  check("cross-team toast appears for muted team essential attention", toastFound);

  // Capture 720x800 light & dark screenshots showing sidebar/header & toast
  await page.send("Emulation.setDeviceMetricsOverride", { width: 720, height: 800, deviceScaleFactor: 1, mobile: false });
  await sleep(250);
  await clickSelector('[data-cross-team-activity-trigger]');
  await waitFor(() => ev(`!!document.querySelector('[data-cross-team-activity-popover]')`), 5000);
  await sleep(200);

  await setTheme("light");
  check("720 light no horizontal overflow", !(await ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`)));
  await shot("signals-light-720");

  await setTheme("dark");
  check("720 dark no horizontal overflow", !(await ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`)));
  await shot("signals-dark-720");

  // Re-trigger toast if expired or click Switch directly
  const switchClicked = await ev(`(() => {
    const btns = Array.from(document.querySelectorAll('[data-sonner-toast] button'));
    const sw = btns.find(b => (b.textContent || '').trim() === 'Switch');
    if (sw) { sw.click(); return true; }
    return false;
  })()`);
  if (switchClicked) {
    const switchedToCoding = Boolean(
      await waitFor(() => ev(`localStorage.getItem("works.activeTeamId.v1") === ${JSON.stringify(seeded.codingId)}`), 5000),
    );
    check("toast Switch button changes activeTeamId", switchedToCoding);
  } else {
    // Re-insert second event if 8s toast dismissed during screenshots
    const seedLiveToast2 = `
import os, sys
from datetime import datetime, timezone
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
db.reset()
now = datetime.now(timezone.utc).isoformat()
c = db.insert("conversations", {"title": "Confirm rollback plan", "team_id": ${JSON.stringify(seeded.codingId)}, "bot_id": ${JSON.stringify(seeded.backendId)}, "unread": 0, "ai_status": "awaiting_input", "ai_status_at": now})
m = db.insert("messages", {"conversation_id": c["id"], "role": "user", "content": "Confirm rollback plan."})
db.execute("UPDATE conversations SET active_leaf_id = ?, last_message_at = updated_at WHERE id = ?", (m["id"], c["id"]))
print(c["id"])
`;
    runSeed(seedLiveToast2);
    const toast2 = Boolean(
      await waitFor(
        () => ev(`Array.from(document.querySelectorAll('[data-sonner-toast] button')).some(b => (b.textContent || '').trim() === 'Switch')`),
        20_000,
      ),
    );
    check("toast Switch button clicked", toast2 && (await ev(`(() => {
      const sw = Array.from(document.querySelectorAll('[data-sonner-toast] button')).find(b => (b.textContent || '').trim() === 'Switch');
      if (sw) { sw.click(); return true; }
      return false;
    })()`)));
    const switchedToCoding = Boolean(
      await waitFor(() => ev(`localStorage.getItem("works.activeTeamId.v1") === ${JSON.stringify(seeded.codingId)}`), 5000),
    );
    check("toast Switch button changes activeTeamId", switchedToCoding);
  }

  check("0 console errors", report.consoleErrors.length === 0, report.consoleErrors);
  await page.send("Emulation.clearDeviceMetricsOverride");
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
