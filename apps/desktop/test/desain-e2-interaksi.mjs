/**
 * Uji Electron nyata untuk desain baru tahap E2 (kartu bersama PaneCard, PaneHeading, Row).
 * Foto PNG setinggi isi halaman untuk semua pane Settings, Teams & bots, Inbox, Tasks, Knowledge, ditambah chat dan
 * panel kanan sebagai kontrol "tidak boleh berubah". `after` juga mengukur kartu: radius, garis, jarak judul, jarak kelompok, inset baris.
 *
 *   node apps/desktop/test/desain-e2-interaksi.mjs <before|after> [outDir]
 *
 * E2_ONLY=nama1,nama2 membatasi layar. Isolasi: WORKS_DATA_DIR sementara, NO_PROXY, port bebas, hanya mematikan child
 * Electron sendiri. Butuh `apps/ui/dist` yang sudah dibangun.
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
const phase = process.argv[2] === "before" ? "before" : "after";
const after = phase === "after";
const outDir = process.argv[3] ?? join(repoRoot, "docs", "design", "screenshots", "desain-e2", phase);
mkdirSync(outDir, { recursive: true });
const only = process.env.E2_ONLY?.split(",");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-desain-e2-"));
const allowedDir = mkdtempSync(join(tmpdir(), "works-e2-folder-"));
const seedScript = join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py");
for (const flags of [[], ["--demo"], ["--gerbang"]]) {
  execFileSync(python, ["-I", seedScript, "--data-dir", dataDir, ...flags], { stdio: "pipe", env: { ...process.env, WORKS_DATA_DIR: dataDir } });
}

const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost" };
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
const viewport = (width, height) => page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });

/** Klik nyata di tengah elemen yang dikembalikan `find` (ekspresi JS). */
async function click(find, label) {
  const point = await waitFor(() => ev(`(() => { const el = ${find}; if (!el) return null; el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`), label, 10_000);
  for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x: point.x, y: point.y, button: "left", clickCount: 1 });
  await sleep(500);
}
const byText = (text, scope = "main, [data-settings-page]") =>
  `[...document.querySelectorAll(${JSON.stringify(scope)})].flatMap((s) => [...s.querySelectorAll('button, [role="tab"], [role="radio"]')]).find((b) => b.textContent.trim() === ${JSON.stringify(text)})`;

async function open({ theme, width, hash, ready }) {
  await viewport(width, 800);
  await ev(`(() => {
    for (const key of Object.keys(localStorage)) if (key.startsWith("works.workspaceLayout")) localStorage.removeItem(key);
    localStorage.setItem("works.theme", ${JSON.stringify(theme)});
    window.works.desktop.setTheme(${JSON.stringify(theme)});
    localStorage.setItem("works.sidebarCollapsed", "0");
    localStorage.setItem("works.activeTeamId.v1", "umum");
    localStorage.setItem("works.developerMode", "1");
    window.__worksReloading = true;
    location.hash = ${JSON.stringify(hash)};
  })()`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!window.__worksReloading && document.readyState === "complete" && !!document.querySelector(${JSON.stringify(ready)})`), `${ready} di ${hash}`);
  await waitForStableBox(page, ready);
  await waitFor(() => ev(`document.fonts.status === "loaded"`), "font");
  await sleep(900); // transisi masuk dan data yang menyusul dari API
}

/** Tinggikan viewport sampai penggulir isi tidak perlu digulir, supaya satu PNG memuat seluruh halaman. */
async function fit(width) {
  const extra = await ev(`Math.max(0, ...[...document.querySelectorAll("body *")]
    .filter((el) => !el.closest("#app-sidebar, aside, nav") && /auto|scroll/.test(getComputedStyle(el).overflowY) && el.clientHeight > 300)
    .map((el) => el.scrollHeight - el.clientHeight))`);
  if (extra > 0) {
    await viewport(width, Math.min(800 + Math.ceil(extra), 3600));
    await sleep(500);
  }
}

async function measure(label) {
  const problems = await ev(`(() => {
    const out = [];
    if (document.documentElement.scrollWidth > document.documentElement.clientWidth) out.push("gulir horizontal");
    const visible = (el) => el.getBoundingClientRect().height > 0;
    const name = (el) => (el.closest(".pane-card")?.querySelector("h2")?.textContent ?? el.textContent).trim().slice(0, 30);
    for (const card of [...document.querySelectorAll("[data-card-body]")].filter(visible)) {
      const s = getComputedStyle(card);
      // Layar berskala 125% membulatkan garis 1px ke satu piksel perangkat (0.8px).
      const line = parseFloat(s.borderTopWidth);
      if (s.borderTopLeftRadius !== "14px" || line < 0.5 || line > 1) out.push("kartu " + name(card) + ": radius " + s.borderTopLeftRadius + " garis " + s.borderTopWidth);
      const box = card.getBoundingClientRect();
      if (card.scrollWidth > card.clientWidth) out.push("kartu " + name(card) + ": isi melebar " + (card.scrollWidth - card.clientWidth) + "px");
      for (const row of [...card.querySelectorAll(".card-row")].filter(visible)) {
        const r = row.getBoundingClientRect();
        if (Math.round(r.left - box.left) !== 21 || Math.round(box.right - r.right) !== 21) out.push("baris " + name(card) + ": inset " + Math.round(r.left - box.left) + "/" + Math.round(box.right - r.right));
        if (r.height < 44) out.push("baris " + name(card) + ": tinggi " + r.height);
      }
      const head = card.previousElementSibling;
      if (head?.matches("[data-card-head], .pane-head")) {
        const gap = Math.round(box.top - head.getBoundingClientRect().bottom);
        if (gap !== 12) out.push("kartu " + name(card) + ": jarak judul " + gap);
      }
    }
    for (const group of [...document.querySelectorAll(".pane-group")].filter(visible)) {
      const prev = group.previousElementSibling;
      if (!prev || !visible(prev)) continue;
      const gap = Math.round(group.getBoundingClientRect().top - prev.getBoundingClientRect().bottom);
      if (gap !== 40) out.push("kelompok " + (group.querySelector("h2")?.textContent ?? group.textContent).trim().slice(0, 30) + ": jarak " + gap);
    }
    // Judul kelompok yang terbungkus (bukan saudara langsung) tetap butuh 40px dari kartu di atasnya.
    const cards = [...document.querySelectorAll("[data-card-body]")].filter(visible).map((el) => el.getBoundingClientRect());
    for (const group of [...document.querySelectorAll(".pane-group")].filter(visible)) {
      const box = group.getBoundingClientRect();
      const above = cards.filter((c) => c.bottom <= box.top && c.left < box.right && c.right > box.left);
      const gap = above.length ? Math.round(box.top - Math.max(...above.map((c) => c.bottom))) : 40;
      if (gap < 40) out.push("kelompok " + (group.querySelector("h2")?.textContent ?? group.textContent).trim().slice(0, 30) + ": " + gap + "px di bawah kartu");
    }
    return out;
  })()`);
  problems.forEach((problem) => check(label, false, problem));
}

const settings = (section, extra = "") => ({ hash: () => `#/settings?section=${section}${extra}`, ready: "[data-settings-page]" });
const teams = () => settings("teams");
// Halaman Team lalu halaman Bot, lewat baris daftar.
const openTeam = async () => {
  await click(`document.querySelector("[data-settings-page] .settings-scale .card-link button")`, "baris Team");
};
const openProfile = async () => {
  await openTeam();
  await click(`[...document.querySelectorAll("[data-settings-page] .settings-scale section")].find((s) => s.querySelector("h2")?.textContent.trim() === "Bots")?.querySelector(".card-link button")`, "baris Bot");
};

const SCREENS = [
  { name: "set-chat", ...settings("chat") },
  { name: "set-appearance", ...settings("appearance"), narrow: true },
  { name: "set-notifications", ...settings("notifications") },
  { name: "set-personal", ...settings("personal") },
  { name: "set-models-pm", ...settings("models", "&seg=pm"), narrow: true },
  { name: "set-models-roles", ...settings("models", "&seg=roles") },
  { name: "set-models-keys", ...settings("models", "&seg=keys") },
  { name: "set-models-google", ...settings("models", "&seg=google") },
  { name: "set-usage", ...settings("usage") },
  { name: "set-approvals", ...settings("approvals") },
  { name: "set-access", ...settings("access"), narrow: true },
  { name: "set-automations", ...settings("automations") },
  { name: "set-teams", ...teams() },
  { name: "set-teams-team", ...teams(), prep: openTeam },
  { name: "set-bot-profile", ...teams(), prep: openProfile },
  { name: "set-subagents", ...settings("subagents") },
  { name: "set-external-agents", ...settings("external-agents") },
  { name: "set-browser", ...settings("browser") },
  { name: "set-remote", ...settings("remote"), narrow: true },
  { name: "set-data", ...settings("data"), narrow: true },
  { name: "set-desktop", ...settings("desktop") },
  { name: "set-diagnostics", ...settings("diagnostics"), narrow: true },
  { name: "set-developer", ...settings("developer") },
  { name: "inbox", hash: () => "#/inbox", ready: "main h1" },
  ...["scheduled", "reminders", "workflows", "activity", "audit"].map((tab) => ({ name: `tasks-${tab}`, hash: () => `#/tasks?tab=${tab}`, ready: "main h1" })),
  { name: "know-memory", hash: () => "#/knowledge?tab=memory", ready: "main h1" },
  ...[["installed", ""], ["catalog", "/catalog"], ["waiting", "?section=waiting"], ["sources", "/catalog/sources"]].map(([view, path]) => ({ name: `know-skills-${view}`, hash: () => `#/skills-tools${path}`, ready: "main h1" })),
  // Kontrol: chat dan panel kanan (K3, K4) tidak boleh berubah.
  { name: "chat-card", hash: (ids) => `#/chat?c=${ids.card}`, ready: "[data-question-card]", control: true },
  { name: "chat-rail", hash: (ids) => `#/chat?c=${ids.rail}`, ready: ".chat-prose", control: true, prep: async () => { if (!(await ev(`!!document.querySelector("[data-session-rail]")`))) await click(`document.querySelector('[data-rail-toggle][aria-pressed="false"]')`, "tombol rail"); } },
];

/** Isi daftar supaya kartunya punya baris (seed manual hanya mengisi percakapan). */
async function seedLists() {
  const post = (path, body) =>
    ev(`fetch(window.works.apiBase + ${JSON.stringify(path)}, { method: "POST", headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" }, body: ${JSON.stringify(JSON.stringify(body))} }).then(async (r) => r.ok ? "" : r.status + " " + (await r.text()).slice(0, 200))`);
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString();
  const requests = [
    ["/api/schedule/jobs", { name: "Morning brief", instruction: "Summarize yesterday's notes", schedule_kind: "daily", schedule_spec: { time: "08:00" } }],
    ["/api/schedule/jobs", { name: "Weekly cleanup", instruction: "List stale branches", schedule_kind: "weekly", schedule_spec: { days: [0], time: "09:00" } }],
    ["/api/reminders", { title: "Send invoice", detail: "Client copy attached", due_at: tomorrow, priority: "high" }],
    ["/api/reminders", { title: "Water the plants", priority: "low" }],
    ["/api/memories", { content: "Prefers short answers with code first", kind: "preference", importance: 4 }],
    ["/api/memories", { content: "Deploys happen on Fridays", kind: "fact", importance: 3 }],
    ["/api/workflows", { name: "Release notes", steps: [{ id: "gather", type: "agent", instruction: "Collect merged pull requests" }, { id: "ok", type: "approval", message: "Publish the notes?" }] }],
    ["/api/bots", { team_id: "umum", slug: "researcher", name: "Researcher", role_tag: "Research", description: "Finds sources and summarizes them", soul: "Careful and brief.", memory: "" }],
    ["/api/permissions/folders", { path: allowedDir, access: "readwrite" }],
    ["/api/approval-rules", { action: "allow", tool: "run_shell", pattern: "git status", note: "Read only" }],
  ];
  for (const [path, body] of requests) {
    const error = await post(path, body);
    if (error) console.log(`seed ${path}: ${error}`);
  }
}

try {
  page = await waitForPage(port, { timeout: 90_000 });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  for (const domain of ["Runtime.enable", "Page.enable"]) await page.send(domain);
  const runtimeErrors = [];
  page.on(({ method, params }) => {
    if (method === "Runtime.exceptionThrown") runtimeErrors.push(params?.exceptionDetails?.text || "exception");
  });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), "window.works", 60_000);
  await waitFor(() => ev(`fetch(window.works.apiBase + "/api/conversations?limit=1", { headers: { Authorization: "Bearer " + window.works.token } }).then((r) => r.ok)`), "backend", 60_000);
  await seedLists();
  const conversations = await ev(`(async () => (await (await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } })).json()).conversations)()`);
  const idOf = (title) => {
    const row = conversations.find((item) => item.title === title);
    if (!row) throw new Error(`percakapan seed tidak ada: ${title}`);
    return row.id;
  };
  const ids = { card: idOf("AskUser · persetujuan kode"), rail: idOf("Gerbang · subagen warna violet") };

  for (const theme of ["light", "dark"]) {
    for (const width of [1280, 720]) {
      for (const screen of SCREENS) {
        if ((width === 720 && !screen.narrow) || (only && !only.includes(screen.name))) continue;
        const label = `${theme}-${screen.name}-${width}`;
        try {
          await open({ theme, width, hash: screen.hash(ids), ready: screen.ready });
          await screen.prep?.();
          if (!screen.control) await fit(width);
          if (after && !screen.control) await measure(label);
        } catch (error) {
          check(label, false, error.message);
        }
        await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1 });
        await sleep(150);
        const { data } = await page.send("Page.captureScreenshot", { format: "png" });
        writeFileSync(join(outDir, `${label}.png`), Buffer.from(data, "base64"));
      }
    }
  }
  check("tanpa exception renderer", runtimeErrors.length === 0, runtimeErrors.slice(0, 3).join(" | "));
} catch (error) {
  check("skrip selesai", false, error.stack);
} finally {
  page?.close();
  await killProcessTree(electron);
  for (const dir of [dataDir, allowedDir]) {
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
    } catch {
      /* backend masih memegang folder sementara */
    }
  }
}
console.log(`${phase}: ${failures.length} kegagalan`);
process.exit(failures.length ? 1 : 0);
