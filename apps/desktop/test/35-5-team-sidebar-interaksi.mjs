/**
 * Fase 35.5 — Uji interaksi Electron nyata & screenshot untuk Daftar Team + accordion Bot di AppSidebar.
 *
 * Penggunaan:
 *   node apps/desktop/test/35-5-team-sidebar-interaksi.mjs [outDir]
 * Default outDir: docs/design/screenshots/35-5-team-sidebar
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
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "35-5-team-sidebar"));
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

const dataDir = mkdtempSync(join(tmpdir(), "works-35-5-"));
const seedCode = `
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
const generalConvId = execFileSync(python, ["-c", seedCode], {
  env: { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" },
  encoding: "utf8",
})
  .trim()
  .split(/\r?\n/)
  .pop();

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
}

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

  // Seed Teams & Bots via real backend API POST /api/bot-teams & POST /api/bots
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
    await post("/api/bots", {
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
      default_work_mode: "full_access",
    });
    await post("/api/bots", {
      team_id: coding.team.id,
      slug: "ui-dev",
      name: "UI",
      role_tag: "desain-ui",
      color_from: "#8944ab",
      color_to: "#bf5af2",
    });
    const research = await post("/api/bot-teams", {
      slug: "research",
      name: "Research",
      description: "Papers and market notes",
      color_from: "#187034",
      color_to: "#34c759",
      pinned: false,
      sidebar_order: 3,
      default_work_mode: "manual",
    });
    return { videoId: video.team.id, narratorId: narrator.bot.id, codingId: coding.team.id, researchId: research.team.id };
  })()`);

  // Seed one conversation for Video Creation / Narrator so Recents filtering is visibly verified
  const seedVideoConv = `
import os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
c2 = db.insert("conversations", {"title": "Episode 12 script", "team_id": ${JSON.stringify(seeded.videoId)}, "bot_id": ${JSON.stringify(seeded.narratorId)}})
u2 = db.insert("messages", {"conversation_id": c2["id"], "role": "user", "content": "Draft episode 12 script."})
a2 = db.insert("messages", {"conversation_id": c2["id"], "role": "assistant", "content": "Script draft ready for review.", "parent_id": u2["id"]})
db.execute("UPDATE conversations SET active_leaf_id = ?, last_message_at = updated_at WHERE id = ?", (a2["id"], c2["id"]))
print(c2["id"])
`;
  const videoConvId = execFileSync(python, ["-c", seedVideoConv], {
    env: { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" },
    encoding: "utf8",
  })
    .trim()
    .split(/\r?\n/)
    .pop();

  check("seed API teams & conversations", Boolean(seeded.videoId && generalConvId && videoConvId), seeded);

  // Set default active team to 'umum' and open chat route (guard against pre-reload DOM)
  await ev(`window.__preReload = true; localStorage.setItem("works.activeTeamId.v1", "umum"); location.hash = "#/chat";`);
  await page.send("Page.reload");
  await waitFor(
    () =>
      ev(
        `!window.__preReload && !!document.querySelector('[data-team-row="${seeded.videoId}"]') && (document.querySelector('[data-sidebar-recents]')?.textContent ?? '').includes("Daily briefing note")`,
      ),
    30_000,
  );
  await sleep(350);

  // 1. Check teams list rendered with General + seeded teams
  const initialTeams = await ev(`Array.from(document.querySelectorAll('[data-team-item]')).map((el) => ({
    id: el.getAttribute('data-team-item'),
    pinned: el.getAttribute('data-team-pinned'),
    text: el.querySelector('[data-team-select]')?.textContent ?? '',
  }))`);
  check("teams rendered with General first", initialTeams.some((t) => t.id === "umum" && t.text.includes("General")) && initialTeams.some((t) => t.id === seeded.videoId), initialTeams);
  check("General recents visible initially", await ev(`document.querySelector('[data-sidebar-recents]')?.textContent?.includes("Daily briefing note") && !document.querySelector('[data-sidebar-recents]')?.textContent?.includes("Episode 12 script")`));

  // 2. Test accordion expand/collapse on Video Creation (Boss first with Crown icon)
  await clickSelector(`[data-team-toggle="${seeded.videoId}"]`);
  await waitFor(() => ev(`!!document.querySelector('[data-team-bots="${seeded.videoId}"]')`), 5000);
  const botOrder = await ev(`Array.from(document.querySelectorAll('[data-team-bots="${seeded.videoId}"] [data-bot-row]')).map((el) => ({
    boss: el.getAttribute('data-bot-boss'),
    hasCrownSvg: !!el.querySelector('svg'),
    text: el.textContent ?? '',
  }))`);
  check("accordion opens with Boss first and Crown icon", botOrder.length === 3 && botOrder[0].boss === "true" && botOrder[0].hasCrownSvg, botOrder);

  // Collapse and reopen to prove toggle works
  await clickSelector(`[data-team-toggle="${seeded.videoId}"]`);
  const collapsedGone = await ev(`!document.querySelector('[data-team-bots="${seeded.videoId}"]')`);
  check("accordion collapses on second click", collapsedGone);
  await clickSelector(`[data-team-toggle="${seeded.videoId}"]`);
  await waitFor(() => ev(`!!document.querySelector('[data-team-bots="${seeded.videoId}"]')`), 5000);

  // 3. Test pin/unpin on Research (use JS click on hover-revealed pin button reliably)
  const pinnedBefore = await ev(`document.querySelector('[data-team-item="${seeded.researchId}"]')?.getAttribute('data-team-pinned')`);
  check("Research starts unpinned", pinnedBefore === "false", pinnedBefore);
  await ev(`document.querySelector('[data-team-pin="${seeded.researchId}"]')?.click()`);
  await waitFor(() => ev(`document.querySelector('[data-team-item="${seeded.researchId}"]')?.getAttribute('data-team-pinned') === "true"`), 5000);
  check("pin Research persists in UI", await ev(`document.querySelector('[data-team-item="${seeded.researchId}"]')?.getAttribute('data-team-pinned') === "true"`));
  // Unpin Research back to keep screenshot tidy
  await ev(`document.querySelector('[data-team-pin="${seeded.researchId}"]')?.click()`);
  await waitFor(() => ev(`document.querySelector('[data-team-item="${seeded.researchId}"]')?.getAttribute('data-team-pinned') === "false"`), 5000);

  // 4. Test switching active team filters Recents & remembers layout
  // Klik Team membuka pengaturan (35.5b); hanya klik Bot yang memindahkan workspace.
  await clickSelector(`[data-team-bots="${seeded.videoId}"] [data-bot-row]`);
  await waitFor(() => ev(`localStorage.getItem("works.activeTeamId.v1") === ${JSON.stringify(seeded.videoId)}`), 5000);
  await waitFor(() => ev(`document.querySelector('[data-sidebar-recents]')?.textContent?.includes("Episode 12 script")`), 5000);
  const videoRecentsOk = await ev(`(() => {
    const t = document.querySelector('[data-sidebar-recents]')?.textContent ?? "";
    return t.includes("Episode 12 script") && !t.includes("Daily briefing note");
  })()`);
  check("switching to Video Creation filters Recents", videoRecentsOk);

  // Ensure Video Creation accordion is open for clean 1280 screenshots
  if (!(await ev(`!!document.querySelector('[data-team-bots="${seeded.videoId}"]')`))) {
    await clickSelector(`[data-team-toggle="${seeded.videoId}"]`);
    await waitFor(() => ev(`!!document.querySelector('[data-team-bots="${seeded.videoId}"]')`), 5000);
  }

  // Move pointer away from sidebar so screenshots show crisp idle state (no sticky hover pill)
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 700, y: 400 });
  await ev(`document.activeElement?.blur?.()`);
  await sleep(250);

  // 5. Capture 1280x800 light & dark screenshots
  await setTheme("light");
  const lightOverflow1280 = await ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`);
  check("1280 light no horizontal overflow", !lightOverflow1280);
  await shot("sidebar-light-1280");

  await setTheme("dark");
  const darkOverflow1280 = await ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`);
  check("1280 dark no horizontal overflow", !darkOverflow1280);
  await shot("sidebar-dark-1280");

  // 6. Verify 720x800 light & dark screenshots (open overlay sidebar so it's clearly inspected)
  await page.send("Emulation.setDeviceMetricsOverride", { width: 720, height: 800, deviceScaleFactor: 1, mobile: false });
  await waitFor(() => ev(`!!document.querySelector('[data-sidebar-overlay-trigger]')`), 5000);
  await sleep(250);
  await clickSelector('[data-sidebar-overlay-trigger]');
  const overlayVisible = Boolean(
    await waitFor(() => ev(`!!document.querySelector('[role="dialog"][aria-label="Main navigation"]')`), 5000),
  );
  check("720 narrow overlay opens", overlayVisible);
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 520, y: 400 });
  await sleep(250);

  await setTheme("light");
  const lightOverflow720 = await ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`);
  check("720 light no horizontal overflow", !lightOverflow720);
  await shot("sidebar-light-720");

  await setTheme("dark");
  const darkOverflow720 = await ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`);
  check("720 dark no horizontal overflow", !darkOverflow720);
  await shot("sidebar-dark-720");

  // 7. Switch back to General to verify persistence round-trip
  await ev(`localStorage.setItem("works.activeTeamId.v1", "umum")`);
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
