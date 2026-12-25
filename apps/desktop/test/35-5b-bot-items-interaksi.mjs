/**
 * Fase 35.5b: uji Electron nyata & screenshot untuk jendela Activity (AC-1 sampai AC-7), chat Bot, klik Team, dan antrean
 * (model palsu lokal, folder data sementara).
 *
 * Penggunaan:
 *   node apps/desktop/test/35-5b-bot-items-interaksi.mjs [outDir]
 *   MINIMIZE_SECONDS=180 (Windows): minimalkan jendela selagi ada antrean, lalu ukur tundanya.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { killProcessTree, waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "35-5b-bot-items"));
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

// Isolated temp WORKS_DATA_DIR: never touch %APPDATA%\\Works\\works.db
const dataDir = mkdtempSync(join(tmpdir(), "works-35-5b-"));
const workDir = mkdtempSync(join(tmpdir(), "works-35-5b-work-"));
let nextArgs = null; // argumen bot_item untuk giliran berikutnya
let toolCalls = 0;
let release = null; // lepaskan giliran yang sedang ditahan ("HOLD")
const received = []; // isi pesan pengguna yang sampai ke model
const calls = []; // { said, system, tools } tiap giliran utama
const STOP_RUNS = 10;
const textOf = (content) => (Array.isArray(content) ? content.map((part) => part.text ?? "").join("") : (content ?? ""));
const fake = createHttpServer((req, res) => {
  let raw = "";
  req.on("data", (chunk) => (raw += chunk));
  req.on("end", async () => {
    if (!req.url.endsWith("/chat/completions")) {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ data: [] }));
    }
    const body = raw ? JSON.parse(raw) : {};
    const main = (body.tools ?? []).length > 0; // abaikan panggilan sampingan (judul dan sejenisnya)
    const offered = (body.tools ?? []).some((t) => t.function?.name === "bot_item");
    const last = body.messages?.at(-1);
    const said = last?.role === "user" ? textOf(last.content) : "";
    if (main && said) {
      received.push(said);
      calls.push({ said, system: textOf(body.messages?.[0]?.content), tools: (body.tools ?? []).map((t) => t.function?.name) });
    }
    let message = { role: "assistant", content: "Noted." };
    if (offered && nextArgs && last?.role !== "tool") {
      toolCalls += 1;
      message = { role: "assistant", content: "", tool_calls: [{ index: 0, id: `call_${toolCalls}`, type: "function", function: { name: "bot_item", arguments: JSON.stringify(nextArgs) } }] };
      nextArgs = null;
    }
    if (main && said.includes("HOLD")) {
      // Giliran yang ditahan lama: header + komentar SSE supaya klien tidak timeout.
      const long = body.stream && said.includes("HOLD minimized"); // tahanan lain tetap seperti semula
      if (long) res.writeHead(200, { "Content-Type": "text/event-stream" });
      const ping = long ? setInterval(() => res.write(": ping\n\n"), 5000) : null;
      await new Promise((r) => (release = r));
      clearInterval(ping);
    }
    if (res.destroyed) return;
    const finish_reason = message.tool_calls ? "tool_calls" : "stop";
    const usage = { prompt_tokens: 5, completion_tokens: 5 };
    if (!body.stream) {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ id: "x", model: "fake-1", choices: [{ index: 0, message, finish_reason }], usage }));
    }
    if (!res.headersSent) res.writeHead(200, { "Content-Type": "text/event-stream" });
    res.write("data: " + JSON.stringify({ id: "x", model: "fake-1", choices: [{ index: 0, delta: message, finish_reason: null }] }) + "\n\n");
    res.write("data: " + JSON.stringify({ id: "x", model: "fake-1", choices: [{ index: 0, delta: {}, finish_reason }], usage }) + "\n\n");
    res.end("data: [DONE]\n\n");
  });
});
await new Promise((r) => fake.listen(0, "127.0.0.1", r));
execFileSync(python, ["-I", join(here, "stop-proses-seed.py"), dataDir, `http://127.0.0.1:${fake.address().port}/v1`, workDir], { encoding: "utf8" });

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

// Jendela uji yang tertutup jendela lain jadi "hidden": React Query berhenti polling dan animasi keluar tidak jalan.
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
    el.scrollIntoView({ block: "nearest" });
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
  })()`);
  if (!pos || pos.w === 0 || pos.h === 0) return false;
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x: pos.x, y: pos.y, button: "left", clickCount: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: pos.x, y: pos.y, button: "left", clickCount: 1 });
  await sleep(250);
  return true;
};

const setInputValue = async (sel, value) => {
  const ok = await ev(`(() => {
    const el = document.querySelector(${JSON.stringify(sel)});
    if (!el) return false;
    const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
    setter.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  })()`);
  await sleep(150);
  return ok;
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

const exists = (sel) => ev(`!!document.querySelector(${JSON.stringify(sel)})`);
const see = async (sel, timeout = 8000) => Boolean(await waitFor(() => exists(sel), timeout));
const gone = async (sel) => Boolean(await waitFor(async () => !(await exists(sel)), 8000));
const overflow = () => ev(`(() => {
  const wide = (el) => el.scrollWidth > el.clientWidth + 1;
  const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'));
  return wide(document.documentElement) || dialogs.some(wide);
})()`);
const viewport = async (width, height) => {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await sleep(300);
};
const clickText = async (scope, text) => {
  await ev(`(() => {
    document.querySelectorAll('[data-test-target]').forEach((el) => el.removeAttribute('data-test-target'));
    Array.from(document.querySelectorAll(${JSON.stringify(scope)} + " button")).find((el) => el.textContent?.trim() === ${JSON.stringify(text)} && !el.disabled)?.setAttribute("data-test-target", "");
  })()`);
  return clickSelector("[data-test-target]");
};
const api = (path, method = "GET", body) =>
  ev(`fetch(window.works.apiBase + ${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" }, body: ${body === undefined ? "undefined" : JSON.stringify(JSON.stringify(body))} }).then(async (r) => ({ status: r.status, body: await r.json() }))`);
const key = async (name, code, vk, modifiers = 0) => {
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: name, code, windowsVirtualKeyCode: vk, modifiers, ...(name === "Enter" ? { text: "\r" } : {}) });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: name, code, windowsVirtualKeyCode: vk, modifiers });
  await sleep(150);
};
const visible = `Array.from(document.querySelectorAll("[data-composer-input]")).find((el) => el.getBoundingClientRect().width > 0)`;
const say = async (text, args) => {
  nextArgs = args ?? null;
  await waitFor(() => ev(`!!(${visible})`));
  await ev(`(${visible}).focus()`);
  await page.send("Input.insertText", { text });
  await sleep(150);
  await key("Enter", "Enter", 13);
};
const has = (text) => ev(`document.body.textContent.includes(${JSON.stringify(text)})`);
const idle = () => waitFor(async () => !(await exists('[aria-label="Stop answer"]')), 30_000);
const turn = async (text, args) => {
  const before = received.length;
  await say(text, args);
  await waitFor(() => received.length > before && nextArgs === null);
  await sleep(600);
  await idle();
};
const got = (part) => received.filter((text) => text.includes(part)).length;
const callFor = (part) => calls.find((call) => call.said.includes(part));
const POP = "[data-cross-team-activity-popover]";
const TRIGGER = "[data-cross-team-activity-trigger]";
const activityOpen = () => exists(POP);
const openActivity = async () => {
  if (!(await activityOpen())) await clickSelector(TRIGGER);
  return see(POP);
};
const closeActivity = async () => {
  if (await activityOpen()) await key("Escape", "Escape", 27);
  return gone(POP);
};
const triggerLabel = () => ev(`document.querySelector("${TRIGGER}")?.getAttribute("aria-label") ?? null`);
const teamFilter = () => ev(`document.querySelector('${POP} [aria-label="Team"]')?.textContent.trim() ?? null`);
const sections = () => ev(`Array.from(document.querySelectorAll('${POP} [data-activity-section]')).map((el) => el.dataset.activitySection)`);
const openCard = async (selector) => {
  if (!(await exists(`${selector} [aria-expanded="true"]`))) await clickSelector(`${selector} button[aria-expanded]`);
};
const unfoldStale = async () => {
  const fold = `${POP} [data-activity-section="stale"] > button`;
  if (await exists(`${fold}[aria-expanded="false"]`)) await clickSelector(fold);
};
/** Teks di jendela yang terpotong; baris tertutup memang boleh elipsis. */
const clipped = () => ev(`Array.from(document.querySelectorAll('${POP} *')).filter((el) => el.clientWidth > 1 && el.scrollWidth > el.clientWidth + 1 && el.childElementCount === 0 && !el.closest('.sr-only') && !el.closest('[aria-expanded="false"]') && el.tagName !== "INPUT").map((el) => el.textContent.trim())`);
const popoverBox = () => ev(`(() => { const el = document.querySelector("${POP}"); if (!el) return null; const r = el.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: innerWidth, height: innerHeight, inFront: el.contains(top) }; })()`);
const inside = (box) => Boolean(box) && box.left >= 0 && box.top >= 0 && box.right <= box.width && box.bottom <= box.height && box.inFront;
/** Gambar gelap dan terang; `widths` 720 hanya untuk jendela Activity. Selalu kembali ke terang 1280x800. */
const shoot = async (name, widths = [1280]) => {
  for (const width of widths) {
    await viewport(width, 800);
    for (const theme of ["dark", "light"]) {
      await setTheme(theme);
      check(`${name} ${theme} ${width} no overflow`, !(await overflow()));
      if (await activityOpen()) {
        const box = await popoverBox();
        check(`${name} ${theme} ${width}: Activity in front, inside the window`, inside(box), box);
      }
      await shot(`${name}-${theme}-${width}`);
    }
  }
  await viewport(1280, 800);
};
const openBot = async (teamId, botId) => {
  if (!(await exists(`[data-bot-row="${botId}"]`))) await clickSelector(`[data-team-toggle="${teamId}"]`);
  await see(`[data-bot-row="${botId}"]`);
  return clickSelector(`[data-bot-row="${botId}"]`);
};
const newChat = () =>
  ev(`(() => { document.querySelectorAll('[data-test-target]').forEach((el) => el.removeAttribute('data-test-target'));
    Array.from(document.querySelectorAll("button")).find((el) => el.querySelector(".nav-label")?.textContent === "New chat")?.setAttribute("data-test-target", ""); })()`).then(() => clickSelector("[data-test-target]"));
const items = async (teamId) => (await api(`/api/bot-teams/${teamId}/items`)).body.items;
const itemEl = async (teamId, title) => `[data-activity-item="item:${(await items(teamId)).find((item) => item.title === title)?.id}"]`;
const statusOf = async (teamId, title) => (await items(teamId)).find((item) => item.title === title)?.status;
const waitStatus = async (teamId, title, want) => Boolean(await waitFor(async () => (await statusOf(teamId, title)) === want, 20_000));
const queueRows = () => ev(`Array.from(document.querySelectorAll('[data-bot-queue] li')).map((li) => li.textContent.replace("Sending", "").trim())`);
const py = (code, ...args) => execFileSync(python, ["-c", code, ...args], { encoding: "utf8", cwd: join(repoRoot, "services", "agent"), env: { ...process.env, WORKS_DATA_DIR: dataDir } });

try {
  page = await waitForPage(port, { urlIncludes: "app://works/", timeout: 90_000 });
  await page.send("Runtime.enable");
  await page.send("Network.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  const trail = []; // jejak permintaan antrean/chat, untuk diagnosis bila Stop gagal
  const reqs = new Map();
  const t0 = Date.now();
  page.on((evt) => {
    const note = (what) => trail.push(`${((Date.now() - t0) / 1000).toFixed(2)} ${what}`);
    if (evt.method === "Network.requestWillBeSent" && evt.params.request.method !== "OPTIONS" && /bot-queue\/|bot-queue$|\/chat|stop|cancel|tasks/.test(evt.params.request.url)) {
      const { method, url } = evt.params.request;
      if (method === "GET") return;
      reqs.set(evt.params.requestId, `${method} ${url.replace(/^.*?\/api/, "")}`);
      note(`> ${reqs.get(evt.params.requestId)}`);
    } else if (evt.method === "Network.responseReceived" && reqs.has(evt.params.requestId)) note(`< ${evt.params.response.status} ${reqs.get(evt.params.requestId)}`);
    else if (evt.method === "Network.loadingFinished" && reqs.has(evt.params.requestId)) note(`done ${reqs.get(evt.params.requestId)}`);
    else if (evt.method === "Network.loadingFailed" && reqs.has(evt.params.requestId)) note(`failed ${evt.params.errorText} ${reqs.get(evt.params.requestId)}`);
  });
  page.on((evt) => {
    if (evt.method === "Runtime.consoleAPICalled" && evt.params?.type === "error") {
      report.consoleErrors.push((evt.params.args ?? []).map((a) => a.value ?? a.description ?? "").join(" "));
    } else if (evt.method === "Runtime.exceptionThrown") {
      report.consoleErrors.push(evt.params?.exceptionDetails?.text ?? "exceptionThrown");
    }
  });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase && !!window.works.token`), 60_000);
  await viewport(1280, 800);
  const made = await api("/api/bot-teams", "POST", { slug: "video", name: "Video", default_work_mode: "auto", allowed_folders: [workDir], allowed_tools: ["calculate"] });
  check("seed team", made.status === 201, made.status);
  const teamOf = async () => (await api("/api/bot-teams")).body.teams.find((team) => team.slug === "video");
  const teamId = (await teamOf()).id;
  const bossId = (await teamOf()).bots.find((bot) => bot.is_boss).id;
  // Team lama tanpa Bot aktif: percakapannya harus tetap terjangkau dari Recents Works biasa.
  await api("/api/bot-teams", "POST", { slug: "old", name: "Old crew" });
  const oldTeamId = (await api("/api/bot-teams")).body.teams.find((team) => team.slug === "old").id;
  const legacyId = py(`import sys
import conversations
from store import bots, db
team, boss, old = sys.argv[1], sys.argv[2], sys.argv[3]
db.execute("UPDATE bots SET archived = 1 WHERE team_id = ?", (old,))
bots.set_bot_doc(boss, "soul", "You are the lead. SOUL-MARKER-7F.", source="owner", summary="test")
row = conversations.get_or_create_conversation(None, team_id=old)
db.execute("UPDATE conversations SET title = 'Old team chat', last_message_at = ? WHERE id = ?", (db.now_iso(), row["id"]))
message = db.new_id()
db.execute("INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES (?, ?, 'user', 'legacy team message', ?)", (message, row["id"], db.now_iso()))
db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (message, row["id"]))
print(row["id"])
`, teamId, bossId, oldTeamId).trim();
  /** bot_id dan team_id percakapan yang memuat pesan pengguna ini. */
  const ownerOf = (text) =>
    JSON.parse(py(`import json, sys
from store import db
print(json.dumps(db.row("SELECT c.id, c.bot_id, c.team_id FROM messages m JOIN conversations c ON c.id = m.conversation_id WHERE m.role = 'user' AND m.content = ?", (sys.argv[1],))))
`, text));
  const reload = async () => {
    await ev(`window.__preReload = true`);
    await page.send("Page.reload");
    await waitFor(() => ev(`!window.__preReload && !!document.querySelector('[data-new-team]')`), 30_000);
    await sleep(500);
  };
  await ev(`localStorage.setItem("works.setup.skipped", "1"); location.hash = "#/chat";`);
  await reload();
  await setTheme("light");

  // Klik Team membuka pengaturan; panahnya membuka dan menutup daftar Bot tanpa memindahkan halaman.
  const toggle = `[data-team-toggle="${teamId}"]`;
  const list = `[data-team-bots="${teamId}"]`;
  const wasOpen = await exists(list);
  const hashBefore = await ev(`location.hash`);
  await clickSelector(toggle);
  check("arrow toggles the bot list", Boolean(await waitFor(async () => (await exists(list)) !== wasOpen)));
  await ev(`document.querySelector(${JSON.stringify(toggle)}).focus()`);
  await key("Enter", "Enter", 13);
  check("arrow works from the keyboard", Boolean(await waitFor(async () => (await exists(list)) === wasOpen)));
  check("arrow does not navigate", (await ev(`location.hash`)) === hashBefore);
  await clickSelector(`[data-team-select="${teamId}"]`);
  check("Team click opens its settings", Boolean(await waitFor(() => ev(`location.hash.includes("settings") && location.hash.includes(${JSON.stringify(teamId)})`))), await ev(`location.hash`));
  check("team notes shown", await see('[aria-label="Team notes"]'));
  check("team settings no overflow", !(await overflow()));
  await shot("team-settings-light-1280");

  // Chat Boss: layar awal, keadaan kosong, lalu pesan pertama masuk percakapan Bot.
  await ev(`location.hash = "#/chat"`);
  await openBot(teamId, bossId);
  check("boss start screen", await see("[data-bot-first-screen]"));
  check("Boss chat has no Items sidebar", !(await exists("[data-bot-items]")));
  check("Activity button is in the Boss chat", await see(TRIGGER));
  check("empty state", (await openActivity()) && Boolean(await waitFor(() => has("Nothing is running and nothing needs you."))));
  check("Activity does not open the session rail", !(await exists("[data-session-rail]")));
  check("empty no overflow", !(await overflow()));
  await shot("empty-light-1280");
  check("Escape closes Activity", await closeActivity());
  await turn("hello boss, first message");
  const first = callFor("hello boss");
  const bossOwner = ownerOf("hello boss, first message");
  check("first message lands in the Boss conversation", bossOwner?.bot_id === bossId && bossOwner?.team_id === teamId, bossOwner);
  check("Boss SOUL applies from the first turn", first?.system.includes("SOUL-MARKER-7F"));
  // New chat tetap Works biasa.
  await newChat();
  await sleep(600);
  await turn("plain works message");
  const plain = callFor("plain works message");
  const plainOwner = ownerOf("plain works message");
  check("New chat stays plain Works", plainOwner !== null && !plainOwner.bot_id && plainOwner.team_id === "umum", plainOwner);
  check("plain chat has no Boss SOUL", !plain?.system.includes("SOUL-MARKER-7F"));
  const extra = (first?.tools ?? []).filter((name) => name !== "bot_item" && !plain?.tools.includes(name));
  check("Boss tool limit applies", first?.tools.length < plain?.tools.length && !first?.tools.includes("write_file"), { boss: first?.tools, plain: plain?.tools.length, extra });

  // Percakapan lama milik Team tanpa Bot tetap bisa dibuka dari Recents.
  await see(`[data-recent-chat="${legacyId}"]`);
  await clickSelector(`[data-recent-chat="${legacyId}"]`);
  check("legacy team chat opens from Recents", Boolean(await waitFor(() => ev(`Array.from(document.querySelectorAll("[data-composer-input]")).length > 0 && document.body.textContent.includes("legacy team message")`))), await ev(`({ hash: location.hash, recent: !!document.querySelector('[data-recent-chat="${legacyId}"]'), text: document.querySelector("main")?.textContent.slice(0, 300) })`));

  // Bot anggota: membuat kartunya sendiri lewat tool bot_item.
  const addBot = async (slug, name) => {
    const res = await api("/api/bots", "POST", { team_id: teamId, slug, name });
    const id = res.body.bot.id;
    const conversation = (await api(`/api/bots/${id}/kickoff/start`, "POST")).body.conversation_id;
    await api(`/api/bots/${id}/kickoff/skip`, "POST");
    return { id, conversation };
  };
  const narrator = await addBot("narrator", "Narrator");
  const editor = await addBot("editor", "Editor");
  await reload();
  await openBot(teamId, narrator.id);
  await waitFor(() => ev(`!!(${visible})`));
  await turn("Ask me about the sources.", { action: "ask", title: "River survey sources", question: "The two sources disagree on the 2025 water level. Which one should the script quote?", options: ["Regional water office (monthly)", "University sensor network (daily)", "Use both and note the gap"] });
  await turn("Ask me about the issue.", { action: "ask", title: "Newsletter issue 7", question: "Any style notes? <b>not bold</b>" });
  await turn("Track the field day.", { action: "create", title: "Plan the spring field day", links: ["https://github.com/acme/video/pull/14"] });
  py(`import sys
from store import bot_items
bot, conversation = sys.argv[1], sys.argv[2]
for title in ("Fix broken links in issue 6", "Compare trail maps", "Publish issue 6 recap"):
    bot_items.bot_create(bot, conversation, title)
`, editor.id, editor.conversation);
  const recap = (await items(teamId)).find((item) => item.title === "Publish issue 6 recap");
  check("recap marked done", (await api(`/api/bot-teams/${teamId}/items/${recap?.id}/done`, "POST")).status === 200);
  const ageEditor = () =>
    py(`import sys
from store import db
old = db.now_iso(-3600 * 100)
db.execute("UPDATE bot_items SET updated_at = ? WHERE bot_id = ?", (old, sys.argv[1]))
db.execute("UPDATE conversations SET last_message_at = ? WHERE id = ?", (old, sys.argv[2]))
`, editor.id, editor.conversation);
  ageEditor();
  check("cards created", Boolean(await waitFor(async () => (await items(teamId)).length === 6)), (await items(teamId)).map((i) => [i.title, i.status]));
  check("stale items are computed", await waitStatus(teamId, "Compare trail maps", "stale"));

  // Activity dari chat biasa: semua Team, keempat bagian, Stale terlipat; X, Escape, dan klik di luar menutup.
  await newChat();
  await sleep(600);
  check("count covers every Team", Boolean(await waitFor(async () => (await triggerLabel()) === "Activity, 2 have a question for you")), await triggerLabel());
  await openActivity();
  check("plain chat shows all teams", (await teamFilter()) === "All teams", await teamFilter());
  const title = await ev(`(() => { const h = document.querySelector("${POP} h2"); return h && { w: h.clientWidth, sw: h.scrollWidth, text: h.textContent }; })()`);
  check("window title is fully visible", title?.text === "Activity" && title.w > 0 && title.sw <= title.w + 1, title);
  check("four sections in order", Boolean(await waitFor(async () => (await sections()).join() === "needs_you,working,stale,done")), await sections());
  check("Stale starts folded", await exists(`${POP} [data-activity-section="stale"] > button[aria-expanded="false"]`));
  check("session rail stays closed", !(await exists("[data-session-rail]")));
  await shoot("activity-all", [1280, 720]);
  await clickSelector(`${POP} [aria-label="Close"]`);
  check("X closes Activity", await gone(POP));
  await openActivity();
  check("Escape closes Activity again", await closeActivity());
  await openActivity();
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x: 420, y: 420, button: "left", clickCount: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: 420, y: 420, button: "left", clickCount: 1 });
  check("outside click closes Activity", await gone(POP));

  // Dari chat Bot: tersaring ke Team Bot itu.
  await openBot(teamId, narrator.id);
  await waitFor(() => ev(`!!(${visible})`));
  await openActivity();
  check("Bot chat filters to its Team", (await teamFilter()) === "Video", await teamFilter());
  await shoot("activity-bot", [1280, 720]);
  await closeActivity();

  // Di atas terminal.
  await clickSelector('[data-workspace-tab-bar] [aria-label="New tab"]');
  await clickSelector('[data-new-tab-create="terminal:pwsh"]');
  check("terminal tab opens", await see(".xterm", 20_000));
  await sleep(2500);
  await openActivity();
  check("terminal tab shows all teams", (await teamFilter()) === "All teams", await teamFilter());
  await shoot("activity-terminal", [1280]);
  await closeActivity();

  await openBot(teamId, narrator.id);
  await waitFor(() => ev(`!!(${visible})`));

  // Antrean di Bot anggota.
  const idleBot = async () => { await sleep(1000); await idle(); };
  await idleBot();
  release = null;
  await say("HOLD while you think.");
  await see('[aria-label="Stop answer"]');
  await waitFor(() => release);
  await say("first follow-up");
  await say("second follow-up");
  await say("third follow-up");
  check("three queued", Boolean(await waitFor(async () => (await queueRows()).length === 3)), await queueRows());
  await clickSelector('[data-bot-queue] li:nth-child(2) [aria-label="Edit queued follow-up"]');
  await setInputValue('input[aria-label="Edit queued follow-up"]', "second follow-up, edited");
  await clickText("[data-bot-queue]", "Save");
  check("edit", Boolean(await waitFor(async () => (await queueRows())[1] === "second follow-up, edited")), await queueRows());
  await clickSelector('[data-bot-queue] li:nth-child(3) [aria-label="Delete queued follow-up"]');
  check("delete", Boolean(await waitFor(async () => (await queueRows()).length === 2)), await queueRows());
  check("queue waits while the bot works", got("follow-up") === 0);
  await shoot("queue");
  release();
  check("queue drains in order", Boolean(await waitFor(() => got("second follow-up, edited") === 1, 30_000)) && received.findIndex((t) => t.includes("first follow-up")) < received.findIndex((t) => t.includes("second follow-up")));
  check("deleted follow-up is never sent", got("third follow-up") === 0);
  check("each follow-up sent once", got("first follow-up") === 1 && got("second follow-up") === 1);

  // Stop menahan antrean, STOP_RUNS kali berturut-turut tanpa percobaan ulang.
  const stops = [];
  for (let run = 1; run <= STOP_RUNS; run += 1) {
    const text = `after stop #${run}#`;
    await idleBot();
    release = null;
    await say(`HOLD run ${run}.`);
    await see('[aria-label="Stop answer"]');
    await waitFor(() => release);
    await say(text);
    const queued = Boolean(await waitFor(async () => (await queueRows()).includes(text)));
    const stopped = await clickSelector('[aria-label="Stop answer"]');
    release?.();
    const paused = Boolean(await waitFor(() => has("The queue is paused; nothing was lost."), 8000));
    await sleep(3500); // lebih dari dua putaran penguras antrean (1,5 dtk)
    const unsent = got(text) === 0 && (await queueRows()).includes(text);
    await clickText("[data-bot-queue]", "Send again");
    const resent = Boolean(await waitFor(() => got(text) === 1, 30_000));
    const ok = queued && stopped && paused && unsent && resent;
    stops.push({ run, ok, queued, stopped, paused, unsent, resent, visibility: await ev(`document.visibilityState`) });
    if (!ok) console.log("TRAIL", JSON.stringify({ tail: trail.slice(-40), queue: py(`from store import db; print([(r["content"], r["status"]) for r in db.rows("SELECT content, status FROM bot_item_queue ORDER BY position")])`).trim(), busy: await exists('[aria-label="Stop answer"]') }, null, 1));
    console.log(`  stop run ${run}: ${ok ? "pass" : "FAIL"} ${JSON.stringify(stops.at(-1))}`);
  }
  const passed = stops.filter((s) => s.ok).length;
  report.stop = { runs: STOP_RUNS, passed, failed: STOP_RUNS - passed, detail: stops };
  check("Stop holds the queue", passed === STOP_RUNS, `${passed} pass, ${STOP_RUNS - passed} fail`);
  await idleBot();

  // Jendela diminimalkan selagi ada antrean: apakah tetap terkirim, dan berapa lama tertunda.
  const minimizeSeconds = Number(process.env.MINIMIZE_SECONDS ?? 0);
  if (minimizeSeconds) {
    const win = (show) =>
      execFileSync("powershell", ["-NoProfile", "-Command", `$w = Add-Type -PassThru -Name W -Namespace U -MemberDefinition '[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c); [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);'; $h = (Get-Process -Id ${electron.pid}).MainWindowHandle; if (${show} -ge 0) { $null = $w::ShowWindow($h, ${show}) }; Start-Sleep -Milliseconds 500; $w::IsIconic($h)`], { encoding: "utf8" }).trim();
    release = null;
    await say("HOLD minimized.");
    await see('[aria-label="Stop answer"]');
    await waitFor(() => release);
    const texts = ["minimized follow-up A", "minimized follow-up B"];
    for (const text of texts) await say(text);
    const queued = Boolean(await waitFor(async () => (await queueRows()).length === 2));
    await page.send("Emulation.setFocusEmulationEnabled", { enabled: false }); // emulasi fokus memaksa halaman "visible"
    const iconic = win(6);
    const visibilityStart = await ev(`document.visibilityState`);
    await sleep(minimizeSeconds * 1000);
    const sentEarly = texts.filter((text) => got(text) > 0);
    const visibilityEnd = await ev(`document.visibilityState`);
    const releasedAt = Date.now();
    release?.();
    const delays = [];
    for (const text of texts) delays.push((await waitFor(() => got(text) === 1, 180_000)) ? (Date.now() - releasedAt) / 1000 : null);
    const stillIconic = win(-1); // -1: hanya baca keadaan jendela
    report.minimized = { seconds: minimizeSeconds, queued, iconic, stillIconic, visibilityStart, visibilityEnd, sentEarly, delaysAfterReleaseSeconds: delays, queue: await queueRows() };
    console.log("MINIMIZED", JSON.stringify(report.minimized));
    check("queue drains while minimized", iconic === "True" && delays.every((d) => d !== null), report.minimized);
    win(9);
    await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
    await idleBot();
  }

  // Chat Boss tanpa sidebar Items; angka di baris Boss dan di tombol Activity.
  await openBot(teamId, bossId);
  const badge = () => ev(`document.querySelector('[data-bot-row="${bossId}"] [data-needs-you] [aria-hidden]')?.textContent ?? null`);
  check("Boss row shows the count", Boolean(await waitFor(async () => (await badge()) === "2")), await badge());
  check("Activity button shows the same count", (await triggerLabel()) === "Activity, 2 have a question for you", await triggerLabel());
  check("no Items sidebar in the Boss chat", !(await exists("[data-bot-items]")));
  await shoot("boss");
  await openActivity();
  check("model text stays text", Boolean(await waitFor(async () => { await openCard(await itemEl(teamId, "Newsletter issue 7")); return ev(`!document.querySelector("${POP} b") && document.querySelector("${POP}").textContent.includes("<b>not bold</b>")`); })));
  await openCard(await itemEl(teamId, "Plan the spring field day"));
  check("pull request link", Boolean(await waitFor(() => ev(`document.querySelector('${POP} a')?.textContent === "Pull request #14"`))));
  const sourcesCard = await itemEl(teamId, "River survey sources");
  await openCard(sourcesCard);
  await see(`${sourcesCard} input`);
  check("question, options, and titles are not cut", (await clipped()).length === 0, await clipped());
  await shoot("activity-answer", [1280, 720]);
  await viewport(720, 600);
  check("720x600 no overflow", !(await overflow()));
  check("720x600: Activity inside the window", inside(await popoverBox()), await popoverBox());
  await viewport(1280, 800);

  // Jawab lewat pilihan dan teks bebas; jawaban masuk ke chat asal (Narrator), bukan chat Boss.
  await openActivity();
  const sources = await itemEl(teamId, "River survey sources");
  await openCard(sources);
  await clickText(sources, "Use both and note the gap");
  check("option answer returns to Working", await waitStatus(teamId, "River survey sources", "working"));
  check("option answer reaches the bot once", Boolean(await waitFor(() => got("Use both and note the gap") === 1, 30_000)), got("Use both and note the gap"));
  const issue = await itemEl(teamId, "Newsletter issue 7");
  await openActivity();
  await openCard(issue);
  await setInputValue(`${issue} input`, "Keep it short");
  await clickText(issue, "Send");
  check("typed answer returns to Working", await waitStatus(teamId, "Newsletter issue 7", "working"));
  check("typed answer reaches the bot once", Boolean(await waitFor(() => got("Keep it short") === 1, 30_000)));
  const answered = received.find((t) => t.includes("Keep it short"));
  check("answer lands in the origin chat", ownerOf(answered)?.id === narrator.conversation || ownerOf(answered)?.bot_id === narrator.id, ownerOf(answered));

  // Stale terlipat: Resume dan Mark done.
  await openActivity();
  await unfoldStale();
  const maps = await itemEl(teamId, "Compare trail maps");
  await openCard(maps);
  await clickText(maps, "Resume");
  check("Resume returns to Working", await waitStatus(teamId, "Compare trail maps", "working"));
  check("Resume reaches the bot", Boolean(await waitFor(() => got('resume the work on "Compare trail maps"') === 1, 30_000)));
  await sleep(2500);
  ageEditor();
  const links = await itemEl(teamId, "Fix broken links in issue 6");
  await openActivity();
  await unfoldStale();
  await see(`${POP} [data-activity-section="stale"] ${links}`);
  await openCard(links);
  await clickText(links, "Mark done");
  check("Mark done", await waitStatus(teamId, "Fix broken links in issue 6", "done"));
  await closeActivity();

  // Keadaan gagal: permintaan Items diblokir, lalu dipulihkan lewat Retry.
  await page.send("Network.enable");
  await page.send("Network.setBlockedURLs", { urls: ["*/items*"] });
  const errorsBefore = report.consoleErrors.length;
  await reload();
  await openBot(teamId, bossId);
  await openActivity();
  check("failed state", Boolean(await waitFor(() => has("Items could not be loaded. Your bots keep running."), 30_000)));
  check("failed no overflow", !(await overflow()));
  await shot("failed-light-1280");
  await page.send("Network.setBlockedURLs", { urls: [] });
  await clickText(POP, "Retry");
  check("Retry recovers", Boolean(await waitFor(() => exists(`${POP} [data-activity-item^="item:"]`), 20_000)));
  report.expectedBlockedLogs = report.consoleErrors.splice(errorsBefore);

  check("0 console errors", report.consoleErrors.length === 0, report.consoleErrors);
  await page.send("Emulation.clearDeviceMetricsOverride");
} catch (error) {
  console.error(error);
  check("script ran without exception", false, String(error));
} finally {
  writeFileSync(join(outDir, "hasil.json"), JSON.stringify(report, null, 2));
  try { page?.close?.(); } catch {}
  killProcessTree(electron);
  fake.closeAllConnections();
  fake.close();
  for (const dir of [dataDir, workDir]) {
    try { rmSync(dir, { recursive: true, force: true }); } catch {}
  }
  console.log(`\nTotal checks: ${Object.keys(report.checks).length}, failed: ${failures.length}`);
  process.exit(failures.length ? 1 : 0);
}
