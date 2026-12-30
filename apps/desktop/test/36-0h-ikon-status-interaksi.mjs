/**
 * Fase 36.0h — Uji Electron nyata ikon status: enam keadaan di sidebar, tab, Recents, dan jendela Activity.
 * Data contoh di WORKS_DATA_DIR sementara; database asli tidak disentuh.
 *
 * Penggunaan: node apps/desktop/test/36-0h-ikon-status-interaksi.mjs [outDir]
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { killProcessTree, waitForPage } from "./cdp.mjs";

const desktopDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = join(desktopDir, "..", "..");
const agentDir = join(repoRoot, "services", "agent");
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "36-0h-ikon-status"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(agentDir, ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend not found (set WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-36-0h-"));
const pyEnv = { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" };

const port = await new Promise((res, rej) => {
  const srv = createServer();
  srv.listen(0, "127.0.0.1", () => {
    const { port: p } = srv.address();
    srv.close(() => res(p));
  });
  srv.on("error", rej);
});
const env = {
  ...pyEnv,
  WORKS_DEBUG_PORT: String(port),
  WORKS_PYTHON: python,
  WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"),
};
delete env.ELECTRON_RUN_AS_NODE;

const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const ev = (expr) => page.evaluate(expr);
const failures = [];
const consoleErrors = [];
const check = (name, ok, detail) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`);
  if (!ok) failures.push(name);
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

async function click(sel) {
  const pos = await ev(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.getBoundingClientRect().width); if (!el) return null;
    el.scrollIntoView({ block: "nearest" }); const r = el.getBoundingClientRect();
    return r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`);
  if (!pos) return false;
  for (const type of ["mousePressed", "mouseReleased"]) {
    await page.send("Input.dispatchMouseEvent", { type, ...pos, button: "left", clickCount: 1 });
  }
  await sleep(300);
  return true;
}

const parkMouse = () => page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 500, y: 500 });
const size = (width, height) => page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });

async function shot(name, sel) {
  const params = { format: "png" };
  if (sel) {
    // Gabungan kotak semua elemen yang cocok, diperbesar 2x.
    const box = await ev(`(() => { const rs = [...document.querySelectorAll(${JSON.stringify(sel)})].map((e) => e.getBoundingClientRect()).filter((r) => r.width);
      if (!rs.length) return null;
      const x = Math.max(0, Math.min(...rs.map((r) => r.left)) - 6), y = Math.max(0, Math.min(...rs.map((r) => r.top)) - 6);
      return { x, y, width: Math.max(...rs.map((r) => r.right)) + 6 - x, height: Math.min(innerHeight, Math.max(...rs.map((r) => r.bottom)) + 6) - y }; })()`);
    if (!box) return check(`potongan ${name}: elemen ada`, false, sel);
    params.clip = { ...box, scale: 2 };
  }
  const { data } = await page.send("Page.captureScreenshot", params);
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
}

const noOverflow = async (label) =>
  check(`${label}: tanpa gulir mendatar`, !(await ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`)));

/** Nama animasi tiap ikon (ikon + turunannya), dikelompokkan per keadaan dan ukuran. */
const animations = () =>
  ev(`[...document.querySelectorAll(".status-icon")].filter((e) => e.getBoundingClientRect().width).map((e) => ({
    state: e.dataset.status,
    size: [...e.classList].find((c) => /--(row|badge-team|badge-bot)$/.test(c)).split("--")[1],
    still: e.classList.contains("status-icon--still"),
    anim: [...new Set([e, ...e.querySelectorAll("*")].map((n) => getComputedStyle(n).animationName).filter((a) => a !== "none"))].join(",") || "none",
  }))`);

async function reload({ theme, rail = "0", layout }) {
  await ev(`(() => {
    for (const key of Object.keys(localStorage)) if (key.startsWith("works.workspaceLayout")) localStorage.removeItem(key);
    localStorage.setItem("works.setup.skipped", "1");
    localStorage.removeItem("works.sidebarOpenTeams");
    localStorage.setItem("works.theme", ${JSON.stringify(theme)});
    window.works.desktop.setTheme(${JSON.stringify(theme)});
    localStorage.setItem("works.sidebarCollapsed", "0");
    localStorage.setItem("works.sidebarRail", ${JSON.stringify(rail)});
    localStorage.setItem("works.activeTeamId.v1", "umum");
    localStorage.setItem("works.workspaceLayout.v1:umum", ${JSON.stringify(JSON.stringify(layout))});
    window.__reloading = true;
    location.hash = "#/chat";
  })()`);
  await page.send("Page.reload");
  await waitFor(`!window.__reloading && document.readyState === "complete" && !!document.querySelector("[data-cross-team-activity-trigger]")`, "aplikasi termuat");
  await waitFor(`document.documentElement.dataset.theme === ${JSON.stringify(theme)}`, `tema ${theme}`, 5_000);
  await waitFor(`!!document.querySelector(".status-icon--approval")`, "ikon status");
  await sleep(800);
  await parkMouse();
}

try {
  page = await waitForPage(port, { urlIncludes: "app://works/", timeout: 90_000 });
  await page.send("Runtime.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  page.on((evt) => {
    if (evt.method === "Runtime.consoleAPICalled" && evt.params?.type === "error") {
      consoleErrors.push((evt.params.args ?? []).map((a) => a.value ?? a.description ?? "").join(" "));
    } else if (evt.method === "Runtime.exceptionThrown") {
      consoleErrors.push(evt.params?.exceptionDetails?.text ?? "exceptionThrown");
    }
  });
  await waitFor(`typeof window.works === "object" && !!window.works.apiBase && !!window.works.token`, "backend", 60_000);
  await size(1280, 800);

  const TEAMS = [
    ["coding", "Coding", "#0066d6", [["backend", "Backend"], ["tester", "Tester"]]],
    ["research", "Research", "#0e7490", [["collector", "Collector"]]],
    ["marketing", "Marketing", "#c2410c", [["writer", "Writer"]]],
    ["video", "Video", "#7c3aed", [["narrator", "Narrator"], ["auditor", "Auditor"]]],
    ["design", "Design", "#187034", [["illustrator", "Illustrator"]]],
    ["ops", "Ops", "#a16207", [["runner", "Runner"]]],
  ];
  const ids = await ev(`(async () => {
    const post = async (path, body) => {
      const r = await fetch(window.works.apiBase + path, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + window.works.token }, body: JSON.stringify(body) });
      const data = await r.json();
      if (!r.ok) throw new Error(path + " " + r.status + " " + JSON.stringify(data));
      return data;
    };
    const out = {};
    let order = 1;
    for (const [slug, name, color, bots] of ${JSON.stringify(TEAMS)}) {
      const { team } = await post("/api/bot-teams", { slug, name, description: name + " work", color_from: color, color_to: color, pinned: true, sidebar_order: order++, default_work_mode: "manual" });
      out[slug] = { team: team.id };
      for (const [botSlug, botName] of bots) {
        const { bot } = await post("/api/bots", { team_id: team.id, slug: botSlug, name: botName, role_tag: botSlug, color_from: color, color_to: color });
        out[slug][botSlug] = bot.id;
      }
    }
    return out;
  })()`);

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
           "ai_status": {"working": "generating", "approval": "awaiting_input", "question": "awaiting_input"}.get(state, "idle"), "ai_status_at": db.now_iso()}
    if bot:
        row["bot_id"] = bot
    c = db.insert("conversations", row)
    m = db.insert("messages", {"conversation_id": c["id"], "role": "user", "content": title})
    db.execute("UPDATE conversations SET active_leaf_id = ?, last_message_at = updated_at WHERE id = ?", (m["id"], c["id"]))
    if state in ("approval", "question"):
        card = {"kind": state, "question": title + "?", "header": "Step", "multiSelect": False, "tool": "run_command", "target": "pytest",
                "options": [{"label": "Allow", "description": "Run it"}, {"label": "Deny", "description": "Skip it"}]}
        save_pending_tool_call(c["id"], "ask_user_question", {"tool_name": "ask_user_question", "contents": [], "model": "gemini-3.1-flash-lite", "tree_parent_id": m["id"], "tree_expected_leaf_id": m["id"]}, questions=[card])
    return c["id"]

general = [[conv(t, s), t] for t, s in [("Apply the file changes", "approval"), ("Pick a report layout", "question"), ("Weekly summary", "unread"), ("Refactor report module", "working"), ("Grocery list", "idle")]]
t = lambda slug: ids[slug]["team"]
conv("Run the gateway tests", "approval", t("coding"), ids["coding"]["backend"])
conv("Which branch to test", "question", t("coding"), ids["coding"]["tester"])
conv("Pick the paper topics", "question", t("research"), ids["research"]["collector"])
conv("Episode 12 script", "unread", t("video"), ids["video"]["narrator"])
conv("Fact check episode 12", "working", t("video"), ids["video"]["auditor"])
conv("Draw the cover", "working", t("design"), ids["design"]["illustrator"])
conv("Clean old logs", "idle", t("ops"), ids["ops"]["runner"])
db.execute("INSERT INTO notifications (event, channel, title, body, team_id, bot_id) VALUES ('budget', 'history', 'Budget limit reached', 'Writer stopped: limit reached.', ?, ?)", (t("marketing"), ids["marketing"]["writer"]))
print(json.dumps(general))
`;
  const general = JSON.parse(execFileSync(python, ["-c", seed], { env: pyEnv, encoding: "utf8" }).trim().split(/\r?\n/).pop());

  const tabs = general.map(([conversationId, title], i) => ({ id: `tab-${i}`, kind: "chat", conversationId, title: title.split(" ")[0], isPinned: false, color: null, status: "idle" }));
  const layout = {
    version: 1,
    root: { type: "leaf", groupId: "g0" },
    groups: { g0: { id: "g0", tabs, activeTabId: tabs[4].id, recentTabIds: [tabs[4].id] } },
    activeGroupId: "g0",
  };

  const expected = { coding: "approval", research: "question", marketing: "failed", video: "unread", design: "working", ops: null };
  const teamRow = (slug) => `[data-team-row="${ids[slug].team}"]`;

  for (const [theme, suffix] of [["dark", "gelap"], ["light", "terang"]]) {
    await size(1280, 800);
    await reload({ theme, layout });
    await waitFor(`!!document.querySelector('${teamRow("marketing")} [data-team-signal-dot="failed"]')`, "Team gagal", 15_000);

    const seen = await ev(`Object.fromEntries(${JSON.stringify(Object.keys(expected))}.map((slug) => [slug, document.querySelector('[data-team-row="' + ${JSON.stringify(ids)}[slug].team + '"] [data-team-signal-dot]')?.dataset.teamSignalDot ?? null]))`);
    check(`${suffix}: enam keadaan di Team`, JSON.stringify(seen) === JSON.stringify(expected), seen);
    const recents = await ev(`[...document.querySelectorAll("[data-recent-chat]")].map((r) => r.querySelector(".status-icon")?.dataset.status ?? "idle").sort()`);
    check(`${suffix}: lima keadaan di Recents`, ["approval", "idle", "question", "unread", "working"].every((s) => recents.includes(s)), recents);
    const tabStates = await ev(`[...document.querySelectorAll("[data-workspace-tab-bar] .status-icon")].map((e) => e.dataset.status)`);
    check(`${suffix}: ikon di tab`, ["approval", "question", "unread", "working"].every((s) => tabStates.includes(s)), tabStates);
    const background = await ev(`getComputedStyle(document.body).backgroundColor`);
    console.log(`     latar ${suffix}: ${background}`);

    const button = await ev(`(() => { const b = document.querySelector("[data-cross-team-activity-trigger]"); const r = b.getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height), text: b.textContent, label: b.getAttribute("aria-label"), title: b.title, icon: b.querySelector(".status-icon")?.dataset.status ?? null }; })()`);
    check(`${suffix}: tombol Activity ikon berangka`, button.h === 28 && button.w <= 56 && /^\d+$/.test(button.text) && button.icon === "approval" && button.title === button.label, button);

    await size(1280, 1000);
    await sleep(400);
    await shot(`01-tutup-${suffix}`);
    await shot(`k1-team-${suffix}`, "[data-team-row]");
    await shot(`k3-recents-${suffix}`, "[data-sidebar-recents]");
    await shot(`k4-tab-${suffix}`, "[data-workspace-tab-bar]");
    await shot(`k5-tombol-${suffix}`, "[data-cross-team-activity-trigger]");

    for (const slug of ["coding", "marketing", "video"]) {
      if (!(await ev(`!!document.querySelector('[data-team-bots="${ids[slug].team}"]')`))) await click(`[data-team-toggle="${ids[slug].team}"]`);
      await waitFor(`!!document.querySelector('[data-team-bots="${ids[slug].team}"]')`, `Team ${slug} terbuka`, 5_000);
    }
    await parkMouse();
    await sleep(500);
    const open = await animations();
    check(`${suffix}: ikon Team terbuka diam, ikon Bot bergerak`,
      open.some((i) => i.size === "badge-team" && i.still && i.anim === "none") && open.some((i) => i.size === "badge-bot" && i.state === "approval" && i.anim === "status-hop"),
      open.filter((i) => i.size !== "row"));
    const motion = Object.fromEntries(open.filter((i) => !i.still).map((i) => [i.state, i.anim]));
    check(`${suffix}: tiap keadaan punya geraknya`,
      motion.approval === "status-hop" && motion.question === "status-tilt" && motion.failed === "status-shake" && motion.unread === "status-beat" && motion.working === "status-slide", motion);
    await shot(`02-buka-${suffix}`);
    await shot(`k2-bot-${suffix}`, "[data-team-row], [data-team-bots]");

    await ev(`document.documentElement.dataset.motion = "reduced"`);
    const reduced = await animations();
    check(`${suffix}: gerak dikurangi (Works) = semua diam`, reduced.length > 0 && reduced.every((i) => i.anim === "none"), reduced.filter((i) => i.anim !== "none"));
    await ev(`delete document.documentElement.dataset.motion`);
    await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    const reducedOs = await animations();
    check(`${suffix}: gerak dikurangi (Windows) = semua diam`, reducedOs.every((i) => i.anim === "none"), reducedOs.filter((i) => i.anim !== "none"));
    await page.send("Emulation.setEmulatedMedia", { features: [] });

    await size(1280, 800);
    check(`${suffix}: tombol Activity diklik`, await click("[data-cross-team-activity-trigger]"));
    await waitFor(`!!document.querySelector("[data-cross-team-activity-popover]")`, "jendela Activity", 5_000);
    await parkMouse();
    await sleep(500);
    await noOverflow(`${suffix} 1280x800`);
    await shot(`03-activity-${suffix}`);

    await reload({ theme, rail: "1", layout });
    await sleep(300);
    await shot(`04-rail-${suffix}`);
    check(`${suffix}: rail memakai ikon Team`, await ev(`document.querySelectorAll('[data-team-rail-item] .status-icon').length >= 5`));
    await shot(`k6-rail-${suffix}`, "[data-team-list=rail]");

    for (const height of [800, 600]) {
      await size(720, height);
      await reload({ theme, layout });
      await noOverflow(`${suffix} 720x${height}`);
      if (height !== 800) continue;
      await shot(`05-720-${suffix}`);
      await click(`button[aria-label="Open navigation"]`);
      await sleep(500);
      await shot(`06-720-nav-${suffix}`);
      if (!(await ev(`!!document.querySelector('[data-team-bots="${ids.coding.team}"]')`))) await click(`[data-team-toggle="${ids.coding.team}"]`);
      await sleep(500);
      check(`${suffix} 720: Team terbuka di navigasi`, await ev(`[...document.querySelectorAll('[data-bot-signal-dot]')].some((e) => e.getBoundingClientRect().width)`));
      await shot(`07-720-nav-buka-${suffix}`);
      await reload({ theme, layout });
      await click("[data-cross-team-activity-trigger]");
      await sleep(500);
      await shot(`08-720-activity-${suffix}`);
    }
  }
  check("tanpa galat konsol", consoleErrors.length === 0, consoleErrors.slice(0, 5));
} catch (error) {
  check("skrip selesai", false, String(error?.stack ?? error));
} finally {
  page?.close?.();
  killProcessTree(electron);
  await sleep(1500);
  try {
    rmSync(dataDir, { recursive: true, force: true });
  } catch {
    // Windows bisa masih memegang berkas database; folder sementara dibiarkan.
  }
  console.log(failures.length ? `GAGAL: ${failures.length}` : "LULUS", `— screenshot: ${outDir}`);
  process.exit(failures.length ? 1 : 0);
}
