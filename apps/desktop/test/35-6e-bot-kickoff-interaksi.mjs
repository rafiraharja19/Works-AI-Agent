/**
 * Fase 35.6e: uji Electron nyata & screenshot untuk wawancara Bot baru dan kartu usulan (model palsu lokal, folder data sementara).
 *
 * Penggunaan:
 *   node apps/desktop/test/35-6e-bot-kickoff-interaksi.mjs [outDir]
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
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "35-6e-bot-kickoff"));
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
const dataDir = mkdtempSync(join(tmpdir(), "works-35-6e-"));
const workDir = mkdtempSync(join(tmpdir(), "works-35-6e-work-"));
const subDir = join(workDir, "scripts");
mkdirSync(subDir);
let nextArgs = null; // argumen propose_bot_config untuk giliran berikutnya
let toolCalls = 0;
const fake = createHttpServer((req, res) => {
  let raw = "";
  req.on("data", (chunk) => (raw += chunk));
  req.on("end", () => {
    if (!req.url.endsWith("/chat/completions")) {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ data: [] }));
    }
    const body = raw ? JSON.parse(raw) : {};
    const offered = (body.tools ?? []).some((t) => t.function?.name === "propose_bot_config");
    const last = body.messages?.at(-1)?.role;
    let message = { role: "assistant", content: "Here is my suggestion. Check the card and decide." };
    if (offered && nextArgs && last !== "tool") {
      toolCalls += 1;
      message = { role: "assistant", content: "", tool_calls: [{ index: 0, id: `call_${toolCalls}`, type: "function", function: { name: "propose_bot_config", arguments: JSON.stringify(nextArgs) } }] };
      nextArgs = null;
    }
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
const cards = () => ev(`Array.from(document.querySelectorAll("[data-bot-proposal]")).map((el) => ({ id: el.getAttribute("data-bot-proposal"), status: el.getAttribute("data-status") }))`);
const statuses = async () => (await cards()).map((c) => c.status).join(",");
const waitStatuses = async (want) => Boolean(await waitFor(async () => (await statuses()) === want, 30_000));
const say = async (text, args) => {
  nextArgs = args;
  await waitFor(() => ev(`!!(${visible})`));
  await ev(`(${visible}).focus()`);
  await page.send("Input.insertText", { text });
  await sleep(150);
  await key("Enter", "Enter", 13);
};
const card = (id) => `[data-bot-proposal="${id}"]`;
const showCard = async (id) => {
  // Gulir sampai dasar percakapan (kartu terakhir), agar tombol tidak tertutup composer.
  await ev(`(() => { for (let el = document.querySelector(${JSON.stringify(card(id))})?.parentElement; el; el = el.parentElement) if (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) { el.scrollTop = el.scrollHeight; break; } })()`);
  await sleep(400);
};
const lastCard = async () => (await cards()).at(-1)?.id;
// Hanya keyboard: Tab dari composer (mundur) sampai tombol kartu terfokus.
const tabTo = async (id, label) => {
  await ev(`(${visible}).focus()`);
  for (let i = 0; i < 40; i++) {
    await key("Tab", "Tab", 9, 8);
    if (await ev(`document.activeElement?.textContent?.trim() === ${JSON.stringify(label)} && !!document.activeElement.closest(${JSON.stringify(card(id))})`)) return true;
  }
  return false;
};

try {
  page = await waitForPage(port, { urlIncludes: "app://works/", timeout: 90_000 });
  await page.send("Runtime.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }); // jendela tertutup = "hidden": animasi keluar tidak jalan
  let expectConflict = false;
  page.on((evt) => {
    if (evt.method === "Runtime.consoleAPICalled" && evt.params?.type === "error") {
      report.consoleErrors.push((evt.params.args ?? []).map((a) => a.value ?? a.description ?? "").join(" "));
    } else if (evt.method === "Runtime.exceptionThrown") {
      report.consoleErrors.push(evt.params?.exceptionDetails?.text ?? "exceptionThrown");
    }
  });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase && !!window.works.token`), 60_000);
  await viewport(1280, 800);
  const team = await api("/api/bot-teams", "POST", { slug: "video", name: "Video", default_work_mode: "auto", allowed_folders: [workDir], allowed_tools: ["web_search", "calculate"] });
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

  // Bot baru lewat UI: wawancara dimulai sendiri.
  if (!(await exists(`[data-team-new-bot="${teamId}"]`))) await clickSelector(`[data-team-toggle="${teamId}"]`);
  await see(`[data-team-new-bot="${teamId}"]`);
  await clickSelector(`[data-team-new-bot="${teamId}"]`);
  await see("[data-create-bot-modal]");
  await setInputValue('[data-create-bot-modal] input[placeholder="Narrator"]', "Narrator");
  await setInputValue('[data-create-bot-modal] input[placeholder="Script writer"]', "Script writer");
  await clickSelector('[data-create-bot-modal] button[type="submit"]');
  const greeted = () => ev(`document.body.textContent.includes("Hi, I am Narrator")`);
  check("interview greeting appears", Boolean(await waitFor(greeted, 20_000)));
  const skipVisible = () => ev(`Array.from(document.querySelectorAll("button")).some((b) => b.textContent.trim() === "Skip setup")`);
  check("Skip setup is offered", Boolean(await waitFor(skipVisible)));
  check("setup chat is listed in the sidebar", Boolean(await waitFor(() => ev(`document.body.textContent.includes("Narrator setup") && !document.body.textContent.includes("No conversations yet")`), 8000)));
  await shot("interview-light-1280");
  const botId = (await api("/api/bots")).body.bots.find((b) => b.name === "Narrator").id;
  const readBot = async () => (await api(`/api/bots/${botId}`)).body;
  // Pemilik mempersempit ke Manual, agar usulan "auto" terlihat sebagai perluasan akses.
  await api(`/api/bots/${botId}`, "PATCH", { work_mode_override: "manual" });
  const initial = await readBot();

  // Usulan 1: kartu diff, tema terang/gelap, lalu Reject dengan klik.
  await say("I write video scripts. Work in the scripts folder and suggest your setup.", {
    soul: "You write 8 to 10 minute science video scripts.\nCite a source for every fact.\n<b>not bold</b>",
    style: "detailed", work_mode: "auto", tools: ["web_search"], folders: [subDir],
    reason: "Based on what you told me about scripts and sources.",
  });
  check("diff card appears", await waitStatuses("pending"), await cards());
  const first = await lastCard();
  await sleep(600);
  await showCard(first);
  const widened = await ev(`Array.from(document.querySelectorAll("[data-widens]")).map((el) => el.closest("[data-change-field]").getAttribute("data-change-field"))`);
  check("wider access is marked", widened.includes("work_mode"), widened);
  check("model text stays text", await ev(`!document.querySelector("[data-bot-proposal] b") && document.querySelector("[data-bot-proposal]").textContent.includes("<b>not bold</b>")`));
  check("card light 1280 no overflow", !(await overflow()));
  await shot("card-light-1280");
  await setTheme("dark");
  await showCard(first);
  check("card dark 1280 no overflow", !(await overflow()));
  await shot("card-dark-1280");
  await setTheme("light");
  await viewport(720, 800);
  await showCard(first);
  check("card light 720 no overflow", !(await overflow()));
  await shot("card-light-720");
  await viewport(720, 600);
  check("720x600 no overflow", !(await overflow()));
  await viewport(1280, 800);
  await showCard(first);
  await showCard(first);
  await clickText(card(first), "Reject");
  check("Reject marks the card", await waitStatuses("declined"), await statuses());
  check("Reject changes nothing", JSON.stringify((await readBot()).bot) === JSON.stringify(initial.bot));

  // Usulan 2: Approve hanya dengan keyboard.
  await say("Suggest again, shorter this time.", { description: "Writes science video scripts with sources.", style: "short", folders: [subDir], reason: "Shorter answers, as you asked." });
  check("second card pending", await waitStatuses("declined,pending"), await statuses());
  const second = await lastCard();
  await showCard(second);
  check("keyboard reaches Reject", await tabTo(second, "Reject"));
  check("keyboard reaches Approve", await tabTo(second, "Approve"));
  await key("Enter", "Enter", 13);
  check("Approve by keyboard", await waitStatuses("declined,approved"), await statuses());
  const applied = (await readBot()).bot;
  check("approved setup applied", applied.style_override === "short" && JSON.stringify(applied.allowed_folders_override) === JSON.stringify([subDir]), { style: applied.style_override, folders: applied.allowed_folders_override });
  await showCard(second);
  await shot("approved-light-1280");

  // Usulan 3: basi karena pemilik mengubah SOUL.
  await say("One more idea please.", { style: "detailed", reason: "Longer answers." });
  check("third card pending", await waitStatuses("declined,approved,pending"), await statuses());
  const third = await lastCard();
  const edited = await api(`/api/bots/${botId}/docs/soul`, "PUT", { content: "Edited by the owner.", expected_version: (await api(`/api/bots/${botId}/docs/soul`)).body.doc.version });
  check("owner edits SOUL", edited.status === 200, edited.status);
  await showCard(third);
  const errorsBefore = report.consoleErrors.length;
  await clickText(card(third), "Approve");
  check("stale suggestion expires", await waitStatuses("declined,approved,expired"), await statuses());
  check("stale suggestion changes nothing", (await readBot()).bot.style_override === "short");
  await showCard(third);
  await shot("stale-light-1280");
  report.expectedConflictLogs = report.consoleErrors.splice(errorsBefore);

  // Muat ulang: status tetap benar dan wawancara tidak diulang.
  await reload();
  check("cards survive reload", await waitStatuses("declined,approved,expired"), await statuses());
  const greetings = await ev(`document.body.textContent.split("Hi, I am Narrator").length - 1`);
  check("greeting is not repeated", greetings === 1, greetings);
  const again = await api(`/api/bots/${botId}/kickoff/start`, "POST");
  check("kickoff happens once", again.body.conversation_id === null, again.body);
  if (await skipVisible()) {
    await clickText("body", "Skip setup");
    check("Skip setup ends the interview", Boolean(await waitFor(async () => !(await skipVisible()))));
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
  fake.closeAllConnections();
  fake.close();
  for (const dir of [dataDir, workDir]) {
    try { rmSync(dir, { recursive: true, force: true }); } catch {}
  }
  console.log(`\nTotal checks: ${Object.keys(report.checks).length}, failed: ${failures.length}`);
  process.exit(failures.length ? 1 : 0);
}
