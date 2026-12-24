/**
 * Fase 35.6d: uji Electron nyata & screenshot untuk Team dari deskripsi (model palsu lokal OpenAI-compat, folder data sementara).
 *
 * Penggunaan:
 *   node apps/desktop/test/35-6d-team-draft-interaksi.mjs [outDir]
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
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "35-6d-team-draft"));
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
const dataDir = mkdtempSync(join(tmpdir(), "works-35-6d-"));
const workDir = mkdtempSync(join(tmpdir(), "works-35-6d-videos-"));
const draftBot = (name, role_tag, soul, extra = {}) => ({ name, role_tag, description: soul, soul, style: "balanced", work_mode: "auto", engine: "works", tools: ["web_search"], skills: [], mcp: [], folders: [], ...extra });
const DRAFT = {
  team: { name: "Science Videos", description: "Science videos for high school students." },
  bots: [
    draftBot("Narrator", "writer", "Writes 8 to 10 minute scripts and cites a source for every fact.", { folders: [workDir] }),
    draftBot("Video editor", "editor", "Cuts footage and builds the timeline from the script.", { tools: ["web_search", "premiere_mcp"] }),
    draftBot("Auditor", "auditor", "Checks facts and sources before upload. Reads only.", { work_mode: "full_access" }),
  ],
};
let modelMode = "ok"; // ok | error | hang
let modelCalls = 0;
const fake = createHttpServer((req, res) => {
  let raw = "";
  req.on("data", (chunk) => (raw += chunk));
  req.on("end", () => {
    if (!req.url.endsWith("/chat/completions")) {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ data: [] }));
    }
    modelCalls += 1;
    if (modelMode === "hang") return setTimeout(() => res.destroy(), 15_000);
    if (modelMode === "error") {
      res.writeHead(400, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: { message: "nope" } }));
    }
    const body = raw ? JSON.parse(raw) : {};
    const message = { role: "assistant", content: JSON.stringify(DRAFT) };
    const usage = { prompt_tokens: 5, completion_tokens: 5 };
    if (!body.stream) {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ id: "x", model: "fake-1", choices: [{ index: 0, message, finish_reason: "stop" }], usage }));
    }
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    res.write("data: " + JSON.stringify({ id: "x", model: "fake-1", choices: [{ index: 0, delta: message, finish_reason: null }] }) + "\n\n");
    res.write("data: " + JSON.stringify({ id: "x", model: "fake-1", choices: [{ index: 0, delta: {}, finish_reason: "stop" }], usage }) + "\n\n");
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
try {
  page = await waitForPage(port, { urlIncludes: "app://works/", timeout: 90_000 });
  await page.send("Runtime.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }); // jendela tertutup = "hidden": animasi keluar tidak jalan
  page.on((evt) => {
    if (evt.method === "Runtime.consoleAPICalled" && evt.params?.type === "error") {
      report.consoleErrors.push((evt.params.args ?? []).map((a) => a.value ?? a.description ?? "").join(" "));
    } else if (evt.method === "Runtime.exceptionThrown") {
      report.consoleErrors.push(evt.params?.exceptionDetails?.text ?? "exceptionThrown");
    }
  });

  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase && !!window.works.token`), 60_000);
  await viewport(1280, 800);
  await ev(`window.__preReload = true; localStorage.setItem("works.setup.skipped", "1"); localStorage.setItem("works.activeTeamId.v1", "umum"); location.hash = "#/chat";`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!window.__preReload && !!document.querySelector('[data-new-team]')`), 30_000);
  await sleep(400);
  await setTheme("light");

  const M = "[data-create-team-modal]";
  const GOAL = `${M} textarea`;
  const text = (sel) => ev(`document.querySelector(${JSON.stringify(sel)})?.textContent ?? ""`);
  const teamNames = () => ev(`fetch(window.works.apiBase + "/api/bot-teams", { headers: { Authorization: "Bearer " + window.works.token } }).then((r) => r.json()).then((b) => b.teams.map((t) => t.name))`);
  const scrollDialog = (top) => ev(`document.querySelector(${JSON.stringify(M)}).scrollTop = ${top}`);

  await clickSelector("[data-new-team]");
  check("New team dialog opens", await see(M));
  await clickText(M, "Describe it insteadWorks drafts the team for you");
  check("description mode shows the goal box", await see(GOAL));
  await setInputValue(GOAL, `Make science videos for high school students. One bot writes, one edits in ${workDir}, one checks facts.`);
  check("description light 1280 no overflow", !(await overflow()));
  await shot("describe-light-1280");

  modelMode = "error";
  await clickText(M, "Draft team");
  check("model failure shows a friendly error", Boolean(await waitFor(async () => (await text(`${M} [role="alert"]`)).length > 0)), await text(`${M} [role="alert"]`));
  check("description survives the error", (await ev(`document.querySelector(${JSON.stringify(GOAL)}).value`)).startsWith("Make science videos"));
  await shot("describe-error-light-1280");

  modelMode = "hang";
  await clickText(M, "Draft team");
  check("loading state can be stopped", Boolean(await waitFor(async () => (await text(M)).includes("Stop drafting"))));
  await clickText(M, "Stop drafting");
  check("stop returns to the description", Boolean(await waitFor(async () => !(await text(M)).includes("Stop drafting"))) && !(await exists(`${M} [role="alert"]`)));

  modelMode = "ok";
  const before = await teamNames();
  await clickText(M, "Draft team");
  check("review opens", await see("[data-team-draft-review]", 30_000));
  check("three bots drafted", (await ev(`document.querySelectorAll("[data-draft-bot]").length`)) === 3);
  const warnings = await ev(`Array.from(document.querySelectorAll("[data-draft-warning]")).map((el) => el.textContent)`);
  check("missing tool warning is visible", warnings.some((w) => w.includes("premiere_mcp")), warnings);
  check("Full access is lowered with a warning", warnings.some((w) => w.includes("starts in Auto")), warnings);
  check("review never offers Full access", !(await text(M)).includes("Full access"));
  check("nothing is saved before Save", JSON.stringify(await teamNames()) === JSON.stringify(before));
  await sleep(400);
  check("review light 1280 no overflow", !(await overflow()));
  await shot("review-light-1280");
  await scrollDialog(100000);
  await shot("review-bottom-light-1280");
  await scrollDialog(0);
  await setTheme("dark");
  check("review dark 1280 no overflow", !(await overflow()));
  await shot("review-dark-1280");
  await setTheme("light");
  await viewport(720, 800);
  check("review light 720x800 no overflow", !(await overflow()));
  await shot("review-light-720");
  await viewport(720, 600);
  check("review 720x600 fits, no overflow", (await ev(`(() => { const r = document.querySelector(${JSON.stringify(M)}).getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })()`)) && !(await overflow()));
  await viewport(1280, 800);

  await clickSelector('[aria-label="Edit Video editor"]');
  check("bot fields open", await see('[aria-label="Done editing Video editor"]'));
  await ev(`document.querySelector('[aria-label="Done editing Video editor"]').closest("li").scrollIntoView({ block: "start" })`);
  await sleep(200);
  check("edit form no overflow", !(await overflow()));
  await shot("review-edit-light-1280");

  const callsBefore = modelCalls;
  await clickText(M, "Save team and 3 bots");
  check("dialog closes after Save", await gone(M));
  const after = await teamNames();
  check("exactly one new team", after.length === before.length + 1 && after.includes("Science Videos"), after);
  check("Save does not call the model", modelCalls === callsBefore);
  check("sidebar shows the new team", Boolean(await waitFor(async () => (await text("body")).includes("Science Videos"))));
  await sleep(500);
  await shot("saved-light-1280");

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
