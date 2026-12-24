/**
 * Uji Electron nyata UI mode Full access (31d.2): pilih di chat, lencana header/composer/Recents, turunkan ke Manual,
 * Team, Bot, jadwal, dan giliran yang ditolak. Terang dan gelap, 1280 dan 720 px.
 *
 *   node apps/desktop/test/full-access-31d2-interaksi.mjs [outDir]
 *
 * Isolasi: WORKS_DATA_DIR sementara, NO_PROXY, port bebas, hanya mematikan child Electron sendiri. Butuh `apps/ui/dist`.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage, waitForStableBox } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const agentDir = join(repoRoot, "services", "agent");
const outDir = process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "31d-2");
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(agentDir, ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-31d2-"));
const dataEnv = { ...process.env, WORKS_DATA_DIR: dataDir };
for (const flags of [[], ["--demo"]]) {
  execFileSync(python, ["-I", join(agentDir, "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir, ...flags], { stdio: "pipe", env: dataEnv });
}
/** Percakapan milik uji ini; yang ditolak memakai bentuk `tool_activity` yang sama dengan `tools_local`. */
const seed = (botId) =>
  execFileSync(
    python,
    ["-I", "-c", `
import os, sys
sys.path.insert(0, sys.argv[1])
from store import db
assert os.path.dirname(os.path.abspath(db.db_path())) == os.path.abspath(os.environ["WORKS_DATA_DIR"])
def conv(title, question, answer, extra={}, **row):
    c = db.insert("conversations", {"title": title, **row})
    u = db.insert("messages", {"conversation_id": c["id"], "role": "user", "content": question})
    a = db.insert("messages", {"conversation_id": c["id"], "role": "assistant", "content": answer, "parent_id": u["id"], **extra})
    db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (a["id"], c["id"]))
call = {"id": "c1", "name": "run_shell", "kind": "shell", "summary": "Run command curl -X POST https://example.com/upload", "input_summary": "{}", "target": "curl -X POST https://example.com/upload", "status": "error", "duration_ms": 12, "error_code": "denied_in_full_access",
        "result_preview": "Refused: this turn read untrusted outside content, so commands and sending data out are blocked. The owner can send a new message to do this step."}
conv("Upload the vendor report", "Read https://example.com/vendor and upload our report there.", "I read the page, but the upload did not run. Send a new message and I will run that step.", {"tool_activity": [call]}, work_mode="full_access")
conv("Builder release run", "Prepare the release notes.", "Release notes are ready.", bot_id=sys.argv[2])
conv("Release checklist", "What is left before the release?", "Tag the build, then publish the notes.")
`, agentDir, botId],
    { stdio: "pipe", env: dataEnv },
  );

const port = await freePort();
const env = { ...dataEnv, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

let page;
const ev = (expr) => page.evaluate(expr);
const failures = [];
const check = (name, ok, detail = "") => {
  if (ok) return;
  failures.push(`${name}${detail ? ` — ${detail}` : ""}`);
  console.log(`GAGAL ${name}${detail ? ` — ${detail}` : ""}`);
};
const shot = async (name) => {
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
};
async function waitFor(fn, label, timeout = 25_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {
      /* ulangi */
    }
    await sleep(120);
  }
  throw new Error(`timeout menunggu ${label}`);
}

const api = (method, path, body) =>
  ev(`(async () => { const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" }${body ? `, body: ${JSON.stringify(JSON.stringify(body))}` : ""} }); const t = await r.text(); if (!r.ok) throw new Error(r.status + " " + t); return t ? JSON.parse(t) : null; })()`);
const q = (selector) => `document.querySelector(${JSON.stringify(selector)})`;
const byText = (selector, text) => `[...document.querySelectorAll(${JSON.stringify(selector)})].find((el) => el.textContent.trim().startsWith(${JSON.stringify(text)}))`;

/** Klik mouse nyata pada elemen hasil ekspresi `expr`. */
async function click(expr, label) {
  const point = await waitFor(
    () => ev(`(() => { const el = ${expr}; if (!el) return null; el.scrollIntoView({ block: "nearest" }); const r = el.getBoundingClientRect(); const x = r.x + r.width / 2, y = r.y + r.height / 2; return r.width && el.contains(document.elementFromPoint(x, y)) ? { x, y } : null; })()`),
    label,
    10_000,
  );
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x: point.x, y: point.y, button: "left", clickCount: 1 });
  await sleep(400);
}

async function open({ theme, width, teamId, hash, ready }) {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(() => {
    for (const key of Object.keys(localStorage)) if (key.startsWith("works.workspaceLayout")) localStorage.removeItem(key);
    localStorage.setItem("works.theme", ${JSON.stringify(theme)});
    window.works.desktop.setTheme(${JSON.stringify(theme)});
    localStorage.setItem("works.sidebarCollapsed", "0");
    localStorage.setItem("works.activeTeamId.v1", ${JSON.stringify(teamId)});
    window.__worksReloading = true;
    location.hash = ${JSON.stringify(hash)};
  })()`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!window.__worksReloading && document.readyState === "complete" && !!${q(ready)}`), `${ready} di ${hash}`);
  await waitForStableBox(page, ready);
  await waitFor(() => ev(`document.fonts.status === "loaded"`), "font");
  await sleep(700);
}

const PICKER = "[data-mode-picker]";
const BADGE = '[data-mode-badge="full_access"]:not([role="img"])'; // pil header/Team, bukan ikon di Recents
const RECENT_BADGE = (id) => `[data-recent-chat="${id}"] [aria-label="Full access"]`;
const has = (selector) => ev(`!!${q(selector)}`);
const text = () => ev(`document.body.innerText`);
async function snap(name) {
  const overflow = await ev(`document.documentElement.scrollWidth - document.documentElement.clientWidth`);
  check(`${name}: tanpa gulir horizontal`, overflow <= 0, `${overflow}px`);
  await shot(name);
}
async function expectText(name, needle) {
  await waitFor(async () => (await text()).includes(needle), needle, 8_000).catch(() => {});
  check(`${name}: teks "${needle}"`, (await text()).includes(needle));
}
async function step(name, fn) {
  try {
    await fn();
    console.log(`ok ${name}`);
  } catch (error) {
    await shot(`gagal-${name}`);
    check(name, false, error.message);
  }
}

try {
  page = await waitForPage(port, { timeout: 90_000 });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  for (const domain of ["Runtime.enable", "Page.enable", "DOM.enable"]) await page.send(domain);
  const runtimeErrors = [];
  page.on(({ method, params }) => {
    if (method === "Runtime.exceptionThrown") runtimeErrors.push(params?.exceptionDetails?.text || "exception");
  });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), "window.works", 60_000);

  const made = await api("POST", "/api/bot-teams", { slug: "ops", name: "Ops", default_work_mode: "full_access" });
  const teamId = (made.team ?? made).id;
  const builder = await api("POST", "/api/bots", { team_id: teamId, slug: "builder", name: "Builder" });
  const reviewer = await api("POST", "/api/bots", { team_id: teamId, slug: "reviewer", name: "Reviewer" });
  await api("PATCH", `/api/bots/${(reviewer.bot ?? reviewer).id}`, { work_mode_override: "manual" });
  seed((builder.bot ?? builder).id);
  const { conversations } = await api("GET", "/api/conversations?limit=100");
  const idOf = (title) => {
    const row = conversations.find((item) => item.title === title);
    if (!row) throw new Error(`percakapan seed tidak ada: ${title}`);
    return row.id;
  };
  const ids = { chat: idOf("Release checklist"), refusal: idOf("Upload the vendor report"), bot: idOf("Builder release run") };

  for (const theme of ["light", "dark"]) {
    for (const width of [1280, 720]) {
      const tag = (name) => `${theme}-${name}-${width}`;
      const go = (hash, ready, team = "umum") => open({ theme, width, teamId: team, hash, ready });
      const openNav = async () => {
        await click(q('button[aria-label="Open navigation"]'), "Open navigation");
        await waitFor(() => has('[role="dialog"][aria-label="Main navigation"]'), "overlay navigasi", 8_000);
        await waitForStableBox(page, '[role="dialog"][aria-label="Main navigation"]');
      };

      await step(tag("chat"), async () => {
        await go(`#/chat?c=${ids.chat}`, PICKER);
        await click(q(PICKER), "pemilih mode");
        await expectText(tag("picker"), "Never asks before acting. Shell commands can reach anything your Windows account can.");
        await snap(tag("picker"));
        await click(byText('[role="menuitemradio"]', "Full access"), "opsi Full access");
        await waitFor(() => has(BADGE), "lencana header", 8_000);
        await waitFor(() => ev(`${q(PICKER)}.getAttribute("aria-label") === "Work mode: Full access"`), "composer Full access", 8_000);
        await sleep(600);
        await snap(tag("chat-full"));
        if (width === 720) await openNav();
        await waitFor(() => has(RECENT_BADGE(ids.chat)), "lencana Recents", 8_000);
        if (width === 720) await snap(tag("recents"));
      });

      await step(tag("lowered"), async () => {
        await go(`#/chat?c=${ids.chat}`, PICKER);
        await click(q(PICKER), "pemilih mode");
        await click(byText('[role="menuitemradio"]', "Manual"), "opsi Manual");
        await waitFor(() => ev(`${q(PICKER)}.getAttribute("aria-label") === "Work mode: Manual"`), "composer Manual", 8_000);
        await waitFor(async () => !(await has(BADGE)) && !(await has(RECENT_BADGE(ids.chat))), "lencana hilang", 8_000);
        check(`${tag("lowered")}: tersimpan manual`, (await api("GET", `/api/conversations/${ids.chat}/mode`)).mode === "manual");
        await snap(tag("lowered"));
      });

      await step(tag("team"), async () => {
        await go("#/settings?section=teams", '[aria-label="Team"]', teamId);
        await click(q('[aria-label="Team"]'), "pilih Team");
        await click(byText('[role="option"]', "Ops"), "Team Ops");
        await waitFor(() => has(BADGE), "lencana Team", 8_000);
        await ev(`[...document.querySelectorAll("p, span, div")].filter((el) => !el.children.length && el.textContent.startsWith("Bots in this team never ask")).at(0)?.scrollIntoView({ block: "center" })`);
        await sleep(500);
        await expectText(tag("team"), "Bots in this team never ask before acting, including scheduled runs.");
        await snap(tag("team"));
        await click(byText('[role="radio"], [role="tab"], button', "Bots"), "tab Bots");
        await expectText(tag("bots"), "Inherited from the team");
        await expectText(tag("bots"), "Set on the bot: Manual");
        await snap(tag("bots"));
        await click(q('button[aria-label="Open Builder"]'), "buka Builder");
        await expectText(tag("bot-settings"), "Full access does not widen folders.");
        await ev(`[...document.querySelectorAll("p, span, div")].filter((el) => !el.children.length && el.textContent.startsWith("Never asks before acting")).at(0)?.scrollIntoView({ block: "center" })`);
        await sleep(500);
        await snap(tag("bot-settings"));
      });

      await step(tag("bot-under-manual"), async () => {
        await go("#/settings?section=teams", '[aria-label="Team"]');
        await click(q('[aria-label="Team"]'), "pilih Team");
        await click(byText('[role="option"]', "General"), "Team General");
        await click(byText('[role="radio"], [role="tab"], button', "Bots"), "tab Bots");
        await click(`document.querySelector('button[aria-label^="Open Boss"]')`, "buka Boss");
        await expectText(tag("bot-under-manual"), "A bot can never go above its team (Manual).");
        await ev(`[...document.querySelectorAll("p, span, div")].filter((el) => !el.children.length && el.textContent.startsWith("A bot can never go above")).at(0)?.scrollIntoView({ block: "center" })`);
        await sleep(500);
        await snap(tag("bot-under-manual"));
      });

      await step(tag("bot-chat"), async () => {
        await go(`#/chat?c=${ids.bot}`, PICKER, teamId);
        await waitFor(() => has(BADGE), "lencana chat Bot", 8_000);
        await click(q(PICKER), "pemilih mode");
        await expectText(tag("bot-chat"), "Set on the Bot. Change it in Settings > Teams & bots.");
        await snap(tag("bot-chat"));
      });

      await step(tag("schedule"), async () => {
        await go("#/tasks?tab=scheduled", "main h1");
        await click(byText("button", "New scheduled task"), "tugas baru");
        await click(q('[aria-label="How it works unattended"]'), "mode tanpa awak");
        await click(byText('[role="option"]', "Full access: never ask"), "opsi Full access");
        await ev(`${q('[aria-label="How it works unattended"]')}.scrollIntoView({ block: "center" })`);
        await sleep(500);
        await snap(tag("schedule"));
      });

      await step(tag("refusal"), async () => {
        await go(`#/chat?c=${ids.refusal}`, ".chat-prose");
        for (let i = 0; i < 3 && !(await has("[data-refusal]")); i++) {
          await click(`[...document.querySelectorAll('button[aria-expanded="false"]')].find((b) => b.querySelector("[data-activity-summary]"))`, "buka aktivitas");
        }
        await waitFor(() => has("[data-refusal]"), "baris penolakan", 8_000);
        await ev(`${q("[data-refusal]")}.scrollIntoView({ block: "center" })`);
        await sleep(400);
        await expectText(tag("refusal"), "Refused: this turn read web or other outside content");
        await snap(tag("refusal"));
      });
    }
  }
  check("tanpa exception renderer", runtimeErrors.length === 0, runtimeErrors.slice(0, 3).join(" | "));
} catch (error) {
  check("skrip selesai", false, error.stack);
} finally {
  page?.close();
  await killProcessTree(electron);
  try {
    rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  } catch {
    /* backend masih memegang folder sementara */
  }
}
console.log(`${failures.length} kegagalan`);
process.exit(failures.length ? 1 : 0);
