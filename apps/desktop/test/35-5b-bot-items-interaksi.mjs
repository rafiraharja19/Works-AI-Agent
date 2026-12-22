/**
 * Fase 35.5b: uji Electron nyata & screenshot untuk papan Item dan antrean Bot (model palsu lokal, folder data sementara).
 *
 * Penggunaan:
 *   node apps/desktop/test/35-5b-bot-items-interaksi.mjs [outDir]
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
    if (main && said) received.push(said);
    let message = { role: "assistant", content: "Noted." };
    if (offered && nextArgs && last?.role !== "tool") {
      toolCalls += 1;
      message = { role: "assistant", content: "", tool_calls: [{ index: 0, id: `call_${toolCalls}`, type: "function", function: { name: "bot_item", arguments: JSON.stringify(nextArgs) } }] };
      nextArgs = null;
    }
    if (main && said.includes("HOLD")) await new Promise((r) => (release = r));
    if (res.destroyed) return;
    const finish_reason = message.tool_calls ? "tool_calls" : "stop";
    const usage = { prompt_tokens: 5, completion_tokens: 5 };
    if (!body.stream) {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ id: "x", model: "fake-1", choices: [{ index: 0, message, finish_reason }], usage }));
    }
    res.writeHead(200, { "Content-Type": "text/event-stream" });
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
const view = (label) => clickText("body", label);
const openItems = async () =>
  // Retry: a closing dialog can swallow the first click.
  Boolean(await waitFor(async () => {
    if (await exists("[data-bot-items]")) return true;
    await ev(`(() => { document.querySelectorAll('[data-test-target]').forEach((el) => el.removeAttribute('data-test-target'));
      Array.from(document.querySelectorAll("button")).find((el) => el.textContent.trim().startsWith("Items"))?.setAttribute("data-test-target", ""); })()`);
    await clickSelector("[data-test-target]");
    return see("[data-bot-items]", 1000);
  }, 20_000));
const items = async (teamId) => (await api(`/api/bot-teams/${teamId}/items`)).body.items;
const itemEl = async (teamId, title) => `[data-bot-item="${(await items(teamId)).find((item) => item.title === title)?.id}"]`;
const statusOf = async (teamId, title) => (await items(teamId)).find((item) => item.title === title)?.status;
const waitStatus = async (teamId, title, want) => Boolean(await waitFor(async () => (await statusOf(teamId, title)) === want, 20_000));
const queueRows = () => ev(`Array.from(document.querySelectorAll('[data-bot-queue] li')).map((li) => li.textContent.replace("Sending", "").trim())`);
const py = (code, ...args) => execFileSync(python, ["-c", code, ...args], { encoding: "utf8", cwd: join(repoRoot, "services", "agent"), env: { ...process.env, WORKS_DATA_DIR: dataDir } });

try {
  page = await waitForPage(port, { urlIncludes: "app://works/", timeout: 90_000 });
  await page.send("Runtime.enable");
  page.on((evt) => {
    if (evt.method === "Runtime.consoleAPICalled" && evt.params?.type === "error") {
      report.consoleErrors.push((evt.params.args ?? []).map((a) => a.value ?? a.description ?? "").join(" "));
    } else if (evt.method === "Runtime.exceptionThrown") {
      report.consoleErrors.push(evt.params?.exceptionDetails?.text ?? "exceptionThrown");
    }
  });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase && !!window.works.token`), 60_000);
  await viewport(1280, 800);
  const team = await api("/api/bot-teams", "POST", { slug: "video", name: "Video", default_work_mode: "auto", allowed_folders: [workDir], allowed_tools: ["calculate"] });
  const teamId = team.body.id ?? team.body.team?.id;
  check("seed team", team.status === 201, team.status);
  const reload = async () => {
    await ev(`window.__preReload = true`);
    await page.send("Page.reload");
    await waitFor(() => ev(`!window.__preReload && !!document.querySelector('[data-new-team]')`), 30_000);
    await sleep(500);
  };
  await ev(`localStorage.setItem("works.setup.skipped", "1"); localStorage.setItem("works.activeTeamId.v1", ${JSON.stringify(teamId)}); location.hash = "#/chat";`);
  await reload();
  await setTheme("light");
  if (!(await exists(`[data-team-new-bot="${teamId}"]`))) await clickSelector(`[data-team-item="${teamId}"]`);
  await see(`[data-team-new-bot="${teamId}"]`);
  await clickSelector(`[data-team-new-bot="${teamId}"]`);
  await see("[data-create-bot-modal]");
  await setInputValue('[data-create-bot-modal] input[placeholder="Narrator"]', "Narrator");
  await setInputValue('[data-create-bot-modal] input[placeholder="Script writer"]', "Script writer");
  await clickSelector('[data-create-bot-modal] button[type="submit"]');
  check("bot chat opens", Boolean(await waitFor(() => has("Hi, I am Narrator"), 20_000)));
  await waitFor(() => ev(`Array.from(document.querySelectorAll("button")).some((b) => b.textContent.trim() === "Skip setup")`));
  await clickText("body", "Skip setup");

  await gone('[data-create-bot-modal]');

  // Keadaan kosong.
  check("Items tab opens", await openItems());
  check("empty state", Boolean(await waitFor(() => has("No items yet"))));
  await shot("empty-light-1280");
  await clickText("[data-bot-items]", "Open chat");

  // Bot menulis kartunya sendiri lewat tool bot_item.
  await turn("Ask me about the gauge.", { action: "ask", title: "Station model gauge", question: "Which gauge should the station use?", options: ["North gauge", "South gauge"] });
  await turn("Ask me about the map.", { action: "ask", title: "Trail map style", question: "Any style notes for the map? <b>not bold</b>" });
  await turn("Track the script.", { action: "create", title: "Episode 4 script", links: ["https://github.com/acme/video/pull/14"] });
  check("bot created three cards", (await items(teamId)).length === 3, (await items(teamId)).map((i) => [i.title, i.status]));

  // Bot kedua yang sudah lama diam, untuk keadaan Stale (umur diatur langsung di DB sementara).
  const editor = await api("/api/bots", "POST", { team_id: teamId, slug: "editor", name: "Editor" });
  const editorId = editor.body.bot.id;
  const editorChat = (await api(`/api/bots/${editorId}/kickoff/start`, "POST")).body.conversation_id;
  await api(`/api/bots/${editorId}/kickoff/skip`, "POST");
  py(`import sys
from store import bot_items, db
bot, conversation = sys.argv[1], sys.argv[2]
for title in ("Thumbnail batch", "Old captions"):
    bot_items.bot_create(bot, conversation, title)
old = db.now_iso(-3600 * 100)
db.execute("UPDATE bot_items SET updated_at = ? WHERE bot_id = ?", (old, bot))
db.execute("UPDATE conversations SET last_message_at = ? WHERE id = ?", (old, conversation))
`, editorId, editorChat);

  await openItems();
  check("needs-you count on the tab", Boolean(await waitFor(() => has("Items · 2 need you"))));
  check("stale items are computed", await waitStatus(teamId, "Thumbnail batch", "stale"));
  check("model text stays text", await ev(`!document.querySelector("[data-bot-items] b") && document.querySelector("[data-bot-items]").textContent.includes("<b>not bold</b>")`));
  check("pull request link", await ev(`document.querySelector('[data-bot-items] a')?.textContent === "Pull request #14"`));
  await see('[data-bot-item][data-status="stale"]');
  check("board light 1280 no overflow", !(await overflow()));
  await shot("board-light-1280");
  await setTheme("dark");
  check("board dark 1280 no overflow", !(await overflow()));
  await shot("board-dark-1280");
  await setTheme("light");
  await viewport(720, 800);
  check("board light 720 no overflow", !(await overflow()));
  await shot("board-light-720");
  await viewport(720, 600);
  check("720x600 no overflow", !(await overflow()));
  await viewport(1280, 800);

  // Resume dan Mark done.
  await clickText(await itemEl(teamId, "Thumbnail batch"), "Resume");
  check("Resume returns to Working", await waitStatus(teamId, "Thumbnail batch", "working"));
  check("Resume reaches the bot", Boolean(await waitFor(() => got('resume the work on "Thumbnail batch"') === 1, 20_000)));
  // Pesan Resume menyegarkan percakapan Editor, jadi tuakan lagi untuk Mark done.
  await sleep(2500);
  py(`import sys
from store import db
old = db.now_iso(-3600 * 100)
db.execute("UPDATE bot_items SET updated_at = ? WHERE bot_id = ?", (old, sys.argv[1]))
db.execute("UPDATE conversations SET last_message_at = ? WHERE id = ?", (old, sys.argv[2]))
`, editorId, editorChat);
  await see(`${await itemEl(teamId, "Old captions")}[data-status="stale"]`);
  await clickText(await itemEl(teamId, "Old captions"), "Mark done");
  check("Mark done", await waitStatus(teamId, "Old captions", "done"));

  // Jawab lewat pilihan dan teks bebas.
  await clickText(await itemEl(teamId, "Station model gauge"), "North gauge");
  check("option answer returns to Working", await waitStatus(teamId, "Station model gauge", "working"));
  check("option answer reaches the bot once", Boolean(await waitFor(() => got("North gauge") === 1, 20_000)), got("North gauge"));
  const mapCard = await itemEl(teamId, "Trail map style");
  await setInputValue(`${mapCard} input`, "Use contour lines");
  await clickText(mapCard, "Send");
  check("typed answer returns to Working", await waitStatus(teamId, "Trail map style", "working"));
  check("typed answer reaches the bot once", Boolean(await waitFor(() => got("Use contour lines") === 1, 20_000)));

  // Antrean: giliran ditahan, dua lanjutan diantrekan, satu diubah, satu dihapus.
  await view("Chat");
  await sleep(500);
  await idle();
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
  check("queue light 1280 no overflow", !(await overflow()));
  await shot("queue-light-1280");
  release();
  check("queue drains in order", Boolean(await waitFor(() => got("second follow-up, edited") === 1, 30_000)) && received.findIndex((t) => t.includes("first follow-up")) < received.findIndex((t) => t.includes("second follow-up")));
  check("deleted follow-up is never sent", got("third follow-up") === 0);
  check("each follow-up sent once", got("first follow-up") === 1 && got("second follow-up") === 1);

  // Stop menahan antrean.
  await sleep(1000);
  await idle();
  release = null;
  await say("HOLD again.");
  await waitFor(() => release);
  await say("after stop");
  await waitFor(async () => (await queueRows()).length === 1);
  const stopClicked = await clickSelector('[aria-label="Stop answer"]');
  check("Stop button clicked", stopClicked);
  release();
  check("Stop holds the queue", Boolean(await waitFor(() => has("The queue is paused; nothing was lost."))));
  await sleep(4000);
  check("held follow-up is not sent", got("after stop") === 0 && (await queueRows()).length === 1);
  await clickText("[data-bot-queue]", "Send again");
  check("Send again releases", Boolean(await waitFor(() => got("after stop") === 1, 30_000)));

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
