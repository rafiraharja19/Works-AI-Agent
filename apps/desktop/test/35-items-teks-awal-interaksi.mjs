/**
 * Fase 35 — Uji Electron nyata & screenshot: kartu Items di halaman Bot, dan teks layar pertama Bot yang ikut ke
 * percakapan setup. Data sementara (WORKS_DATA_DIR), model palsu lokal; `/kickoff/start` ditahan di `fetch` halaman
 * supaya pengguna bisa mengetik atau mengirim sebelum jawabannya datang.
 *
 * Penggunaan:
 *   node apps/desktop/test/35-items-teks-awal-interaksi.mjs [outDir]
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "35-items-teks-awal"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend not found (set WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-35-items-"));
const workDir = mkdtempSync(join(tmpdir(), "works-35-items-work-"));

const fake = createHttpServer((req, res) => {
  let raw = "";
  req.on("data", (chunk) => (raw += chunk));
  req.on("end", () => {
    if (!req.url.endsWith("/chat/completions")) {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ data: [] }));
    }
    const body = raw ? JSON.parse(raw) : {};
    const message = { role: "assistant", content: "Got it. I will start on that." };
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
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"), NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;

const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const ev = (expr) => page.evaluate(expr);
const report = { checks: {}, consoleErrors: [] };
const failures = [];
const check = (name, ok, detail) => {
  report.checks[name] = { ok: Boolean(ok), detail };
  if (!ok) failures.push(name);
  console.log(ok ? "ok  " : "FAIL", name, ok ? "" : JSON.stringify(detail ?? ""));
};
async function waitFor(expr, timeout = 15_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await ev(expr);
      if (value) return value;
    } catch {}
    await sleep(100);
  }
  return false;
}
const api = (method, path, body) =>
  ev(`(async () => {
    const c = window.works;
    const r = await fetch(c.apiBase + ${JSON.stringify(path)}, {
      method: ${JSON.stringify(method)},
      headers: { Authorization: "Bearer " + c.token, "Content-Type": "application/json" },
      body: ${body ? JSON.stringify(JSON.stringify(body)) : "undefined"},
    });
    const data = await r.json().catch(() => null);
    if (!r.ok) throw new Error(r.status + " " + JSON.stringify(data));
    return data;
  })()`);

const q = (sel) => `document.querySelector(${JSON.stringify(sel)})`;
const byText = (sel, text) => `[...document.querySelectorAll(${JSON.stringify(sel)})].find((el) => el.textContent.trim() === ${JSON.stringify(text)})`;
const has = (text) => `document.body.innerText.includes(${JSON.stringify(text)})`;
const composer = `[...document.querySelectorAll("[data-composer-input]")].find((el) => el.getBoundingClientRect().width > 0)`;
const composerText = () => ev(`(() => { const el = ${composer}; return el ? (el.value ?? el.textContent) : null; })()`);

async function click(expr) {
  const pos = await waitFor(`(() => { const el = ${expr}; if (!el || el.disabled) return null; el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect(); return r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`);
  if (!pos) throw new Error(`not clickable: ${expr}`);
  for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, ...pos, button: "left", clickCount: 1 });
  await sleep(200);
}
const KEYS = { Tab: 9, Enter: 13, ArrowDown: 40 };
async function press(key) {
  const base = { key, code: key, windowsVirtualKeyCode: KEYS[key] };
  const text = key === "Enter" ? "\r" : undefined;
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", ...base, text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
  await sleep(250);
}
const setTheme = async (theme) => {
  await ev(`(() => { localStorage.setItem("works.theme", ${JSON.stringify(theme)}); document.documentElement.dataset.theme = ${JSON.stringify(theme)}; window.works?.desktop?.setTheme?.(${JSON.stringify(theme)}); })()`);
  await sleep(300);
};
const viewport = async (width, height) => {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await sleep(350);
};
const capture = async (file, clip) => {
  const { data } = await page.send("Page.captureScreenshot", { format: "png", ...(clip ? { clip } : {}) });
  writeFileSync(join(outDir, `${file}.png`), Buffer.from(data, "base64"));
};
/** Terang dan gelap, 1280 dan 720 px, seluruh jendela. */
const shots = async (name) => {
  for (const theme of ["light", "dark"]) {
    for (const width of [1280, 720]) {
      await setTheme(theme);
      await viewport(width, 800);
      await capture(`${name}-${theme}-${width}`);
    }
  }
  await setTheme("light");
  await viewport(1280, 800);
};

const row = (name) => `[...document.querySelectorAll("[data-settings-page] .settings-scale button")].find((b) => b.querySelector("span.font-medium")?.textContent === ${JSON.stringify(name)})`;
const itemsCard = `(${byText("h2", "Items")})?.closest("section")`;
const staleTrigger = q('[aria-label="Stale after"]');
const itemsShot = async (name, theme, width) => {
  await setTheme(theme);
  await viewport(width, 2000);
  await ev(`${itemsCard}.scrollIntoView({ block: "center" })`);
  await sleep(300);
  const clip = await ev(`(() => { const r = ${itemsCard}.getBoundingClientRect(); return { x: r.left - 16, y: r.top - 8, width: r.width + 32, height: r.height + 24, scale: 1 }; })()`);
  await capture(`${name}-${theme}-${width}`, clip);
  await setTheme("light");
  await viewport(1280, 800);
};
const overflow = () =>
  ev(`(() => {
    let pane = 0;
    for (let el = ${itemsCard}; el && el !== document.body; el = el.parentElement) pane = Math.max(pane, el.scrollWidth - el.clientWidth);
    return { doc: document.documentElement.scrollWidth - document.documentElement.clientWidth, pane };
  })()`);

const reload = async () => {
  await ev(`window.__preReload = true`);
  await page.send("Page.reload", {});
  if (!(await waitFor(`!window.__preReload && !!window.works?.apiBase`, 30_000))) throw new Error("reload failed");
  await sleep(1200);
};
const openSettings = async (name) => {
  await reload();
  await ev(`location.hash = "#/settings?section=teams"`);
  await click(row("Marketing"));
  await click(row(name));
  if (!(await waitFor(`!!${itemsCard}`, 30_000))) throw new Error("bot page did not load");
};

try {
  page = await waitForPage(port, { urlIncludes: "app://works/", timeout: 90_000 });
  await page.send("Runtime.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  page.on((evt) => {
    if (evt.method === "Runtime.consoleAPICalled" && evt.params?.type === "error") report.consoleErrors.push((evt.params.args ?? []).map((a) => a.value ?? a.description ?? "").join(" "));
    else if (evt.method === "Runtime.exceptionThrown") report.consoleErrors.push(evt.params?.exceptionDetails?.text ?? "exceptionThrown");
  });
  await viewport(1280, 800);
  console.log("waiting for backend");
  if (!(await waitFor(`fetch(window.works.apiBase + "/api/bot-teams", { headers: { Authorization: "Bearer " + window.works.token }, signal: AbortSignal.timeout(3000) }).then((r) => r.ok)`, 180_000))) throw new Error("backend not ready");
  console.log("backend ready");

  const team = await api("POST", "/api/bot-teams", { slug: "marketing", name: "Marketing", description: "Campaigns and copy." });
  const teamId = (team.team ?? team).id;
  const makeBot = async (name) => {
    const created = await api("POST", "/api/bots", { team_id: teamId, slug: name.toLowerCase(), name, role_tag: "researcher" });
    return (created.bot ?? created).id;
  };
  const scout = await makeBot("Scout");
  const bots = { Typer: await makeBot("Typer"), Starter: await makeBot("Starter"), Sender: await makeBot("Sender") };

  // Kartu Items.
  const staleHours = async () => (await api("GET", `/api/bots/${scout}`)).bot.stale_after_hours;
  await openSettings("Scout");
  check("default is 3 days (72 h)", (await waitFor(`${staleTrigger}.textContent.includes("3 days")`)) && (await staleHours()) === 72, await staleHours());
  check("description names Working items only", await ev(has("Applies to this bot’s Working items.")));
  await itemsShot("items", "light", 1280);
  await itemsShot("items", "dark", 1280);
  await itemsShot("items", "light", 720);
  await itemsShot("items", "dark", 720);
  for (const [width, height] of [[1280, 800], [720, 800], [720, 600]]) {
    await viewport(width, height);
    const size = await overflow();
    check(`no horizontal overflow ${width}x${height}`, size.doc <= 0 && size.pane <= 0, size);
  }
  await viewport(1280, 800);

  await ev(`${staleTrigger}.focus()`);
  await press("Enter");
  await press("ArrowDown");
  await press("Enter");
  check("keyboard picks 1 day", (await waitFor(`${staleTrigger}.textContent.includes("1 day")`)) && (await staleHours()) === 24, await staleHours());

  await waitFor(`!${staleTrigger}.disabled`);
  await click(staleTrigger);
  await click(byText('[role="option"]', "Custom…"));
  const hoursInput = q('input[aria-label="Hours"]');
  check("Custom shows Hours", await waitFor(`!!${hoursInput}`));
  const typeHours = async (value) => {
    await waitFor(`!${hoursInput}.disabled`);
    await ev(`(() => { const el = ${hoursInput}; el.focus(); el.select(); })()`);
    await page.send("Input.insertText", { text: value });
    await press("Tab");
    await sleep(500);
  };
  await typeHours("721");
  check("721 is rejected", (await waitFor(has("Enter a whole number of hours from 1 to 720."))) && (await staleHours()) === 24, await staleHours());
  await itemsShot("items-custom-error", "light", 1280);
  await typeHours("200");
  check("200 is saved", (await staleHours()) === 200, await staleHours());
  await openSettings("Scout");
  check("custom value survives reload", await waitFor(`${hoursInput}?.value === "200"`));
  await itemsShot("items-custom", "light", 1280);
  await itemsShot("items-custom", "dark", 720);

  // Layar pertama Bot.
  const allUserMessages = async () => {
    const found = [];
    for (const { id, bot_id } of (await api("GET", "/api/conversations")).conversations) {
      for (const m of (await api("GET", `/api/conversations/${id}/messages`)).messages) if (m.role === "user") found.push({ conversation: id, bot_id, content: m.content });
    }
    return found;
  };
  await ev(`localStorage.setItem("works.setup.skipped", "1"); localStorage.setItem("works.activeTeamId.v1", ${JSON.stringify(teamId)}); location.hash = "#/chat";`);
  /** Buka layar pertama Bot dengan jawaban kickoff ditahan sampai `release()`. */
  const openFirstScreen = async (name) => {
    await reload();
    await ev(`(() => { const real = window.fetch; window.__held = []; window.__posts = []; window.fetch = (input, init) => { const url = String(input?.url ?? input); if ((init?.method ?? "GET") === "POST") window.__posts.push(url); if (url.endsWith("/kickoff/start")) return new Promise((done) => window.__held.push(() => done(real(input, init)))); return real(input, init); }; })()`);
    const botRow = q(`[data-bot-row="${bots[name]}"]`);
    await waitFor(`!!${q(`[data-team-toggle="${teamId}"]`)}`);
    if (!(await ev(`!!${botRow}`))) await click(q(`[data-team-toggle="${teamId}"]`));
    await click(botRow);
    if (!(await waitFor(`!!document.querySelector("[data-bot-first-screen]") && !!${composer} && window.__held.length === 1`))) throw new Error(`first screen of ${name} not ready`);
  };
  const release = () => ev(`window.__held.forEach((go) => go())`);
  const inSetupChat = (name) => waitFor(`!document.querySelector("[data-bot-first-screen]") && ${has(`Hi, I am ${name}`)}`, 30_000);
  const type = async (text) => {
    await ev(`(${composer}).focus()`);
    await page.send("Input.insertText", { text });
    await sleep(200);
  };

  const unsent = "Summarize the survey files";
  await openFirstScreen("Typer");
  await type(unsent);
  await shots("layar-pertama-sebelum");
  await release();
  check("typed text: setup chat opens", await inSetupChat("Typer"));
  await sleep(800);
  check("typed text: still in the composer", (await composerText()) === unsent, await composerText());
  check("typed text: nothing sent", (await allUserMessages()).length === 0, await allUserMessages());
  await shots("layar-pertama-sesudah");

  await openFirstScreen("Starter");
  await click(q("[data-bot-first-screen] [data-starter-prompt]"));
  const starter = await waitFor(`(() => { const el = ${composer}; return el && (el.value ?? el.textContent); })()`);
  await release();
  check("starter prompt: setup chat opens", await inSetupChat("Starter"));
  await sleep(800);
  check("starter prompt: still in the composer", Boolean(starter) && (await composerText()) === starter, { starter, after: await composerText() });
  check("starter prompt: nothing sent", (await allUserMessages()).length === 0, await allUserMessages());

  const sent = "Plan the first week";
  await openFirstScreen("Sender");
  await type(sent);
  await press("Enter");
  await sleep(500);
  check("send before kickoff: nothing sent yet", (await allUserMessages()).length === 0);
  await release();
  check("send before kickoff: setup chat shows greeting and reply", (await inSetupChat("Sender")) && (await waitFor(has("I will start on that"), 30_000)));
  await sleep(2000);
  const messages = await allUserMessages();
  check("send before kickoff: sent exactly once", messages.length === 1 && messages[0].content === sent, messages);
  check("send before kickoff: into the setup chat", messages[0]?.bot_id === bots.Sender && (await ev(`!window.__posts.some((url) => url.endsWith("/conversation"))`)), await ev(`window.__posts`));
  check("send before kickoff: composer is empty", !(await composerText()), await composerText());
  await shots("kirim-sesudah");

  check("0 console errors", report.consoleErrors.length === 0, report.consoleErrors);
} catch (error) {
  console.error(error);
  check("script ran without exception", false, String(error));
  try {
    await capture("_failure");
  } catch {}
} finally {
  writeFileSync(join(outDir, "hasil.json"), JSON.stringify(report, null, 2));
  try { page?.close?.(); } catch {}
  killProcessTree(electron);
  fake.close();
  for (const dir of [dataDir, workDir]) try { rmSync(dir, { recursive: true, force: true }); } catch {}
  console.log(`\nTotal checks: ${Object.keys(report.checks).length}, failed: ${failures.length}`);
  process.exit(failures.length ? 1 : 0);
}
