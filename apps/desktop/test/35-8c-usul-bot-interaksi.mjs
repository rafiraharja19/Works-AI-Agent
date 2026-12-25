/**
 * Fase 35.8c: uji Electron nyata & screenshot untuk kartu usulan Bot baru (model palsu lokal, folder data sementara).
 *
 * Penggunaan:
 *   node apps/desktop/test/35-8c-usul-bot-interaksi.mjs [outDir]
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
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "35-8c-usul-bot"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend not found (set WORKS_PYTHON)");

const freePort = () =>
  new Promise((res, rej) => {
    const srv = createServer();
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => res(port));
    });
    srv.on("error", rej);
  });

// Isolated temp WORKS_DATA_DIR: never touch %APPDATA%\\Works\\works.db
const dataDir = mkdtempSync(join(tmpdir(), "works-35-8c-"));
const workDir = mkdtempSync(join(tmpdir(), "works-35-8c-work-"));
let nextArgs = null; // argumen propose_bot untuk giliran berikutnya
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
    const offered = (body.tools ?? []).some((t) => t.function?.name === "propose_bot");
    let message = { role: "assistant", content: "Here is my suggestion. Check the card and decide." };
    if (offered && nextArgs && body.messages?.at(-1)?.role !== "tool") {
      toolCalls += 1;
      message = { role: "assistant", content: "", tool_calls: [{ index: 0, id: `call_${toolCalls}`, type: "function", function: { name: "propose_bot", arguments: JSON.stringify(nextArgs) } }] };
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
const report = { checks: {}, heights: {}, consoleErrors: [] };
const failures = [];

const check = (name, ok, detail) => {
  report.checks[name] = { ok: Boolean(ok), detail };
  console.log(`  ${ok ? "OK   " : "FAIL "} ${name}${detail !== undefined ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`);
  if (!ok) failures.push(name);
};

const shot = async (name, clip) => {
  const { data } = await page.send("Page.captureScreenshot", { format: "png", ...(clip ? { clip } : {}) });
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

const setTheme = async (theme) => {
  await ev(`(() => {
    localStorage.setItem("works.theme", ${JSON.stringify(theme)});
    document.documentElement.dataset.theme = ${JSON.stringify(theme)};
    window.works?.desktop?.setTheme?.(${JSON.stringify(theme)});
  })()`);
  await sleep(300);
};
const background = () => ev(`getComputedStyle(document.body).backgroundColor`);
const overflow = () => ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth + 1`);
const viewport = async (width, height) => {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await sleep(300);
};
const api = (path, method = "GET", body) =>
  ev(`fetch(window.works.apiBase + ${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" }, body: ${body === undefined ? "undefined" : JSON.stringify(JSON.stringify(body))} }).then(async (r) => ({ status: r.status, body: await r.json() }))`);
const key = async (name, code, vk, modifiers = 0) => {
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: name, code, windowsVirtualKeyCode: vk, modifiers, ...(name === "Enter" ? { text: "\r" } : {}) });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: name, code, windowsVirtualKeyCode: vk, modifiers });
  await sleep(150);
};
const clickText = async (scope, text) => {
  const pos = await ev(`(() => {
    const el = Array.from(document.querySelectorAll(${JSON.stringify(scope)} + " button")).find((b) => b.textContent?.trim() === ${JSON.stringify(text)} && !b.disabled);
    if (!el) return null;
    el.scrollIntoView({ block: "center" });
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
  if (!pos) return false;
  for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, ...pos, button: "left", clickCount: 1 });
  await sleep(250);
  return true;
};
const composer = `Array.from(document.querySelectorAll("[data-composer-input]")).find((el) => el.getBoundingClientRect().width > 0)`;
const cards = () => ev(`Array.from(document.querySelectorAll("[data-bot-proposal]")).map((el) => ({ id: el.getAttribute("data-bot-proposal"), status: el.getAttribute("data-status") }))`);
const statuses = async () => (await cards()).map((c) => c.status).join(",");
const waitStatuses = async (want) => Boolean(await waitFor(async () => (await statuses()) === want, 30_000));
const say = async (text, args) => {
  nextArgs = args;
  await waitFor(() => ev(`!!(${composer})`));
  await ev(`(${composer}).focus()`);
  await page.send("Input.insertText", { text });
  await sleep(150);
  await key("Enter", "Enter", 13);
};
const card = (id) => `[data-bot-proposal="${id}"]`;
const lastCard = async () => (await cards()).at(-1)?.id;
const showCard = async (id, block = "center") => {
  await ev(`document.querySelector(${JSON.stringify(card(id))})?.scrollIntoView({ block: ${JSON.stringify(block)} })`);
  await sleep(400);
};
const cardRect = (id) => ev(`(() => { const r = document.querySelector(${JSON.stringify(card(id))}).getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`);
// Terang dan gelap, 1280 dan 720: screenshot, tinggi kartu, tanpa gulir mendatar.
const capture = async (id, name) => {
  for (const theme of ["light", "dark"]) {
    await setTheme(theme);
    for (const width of [1280, 720]) {
      await viewport(width, 800);
      await showCard(id);
      const rect = await cardRect(id);
      report.heights[`${name}-${width}`] = Math.round(rect.height);
      check(`${name} ${theme} ${width} no overflow`, !(await overflow()));
      const at = await layout(id);
      if (at) check(`${name} ${theme} ${width} buttons`, at.height === (width === 1280 ? 32 : 40) && // 720: aturan target sentuh halaman chat
         at.right === 15 && (at.width >= 520 ? name === "long-desc" || !at.below : at.width > 440 || at.below), at);
      await shot(`${name}-${theme}-${width}`);
      if (theme === "light" && width === 1280) await shot(`clip-${name}`, { ...rect, scale: 1 });
    }
  }
  await setTheme("light");
  await viewport(1280, 800);
  await showCard(id);
};
const textOf = (id) => ev(`document.querySelector(${JSON.stringify(card(id))}).innerText`);
const link = (id) => ev(`(() => { const b = document.querySelector(${JSON.stringify(card(id) + " [aria-expanded]")}); return b && { text: b.textContent.trim(), expanded: b.getAttribute("aria-expanded"), focused: document.activeElement === b }; })()`);
// Tombol sebaris dengan nama; di bawah lebar kartu sekitar 480 px turun ke baris berikutnya, rata kanan.
const layout = (id) => ev(`(() => {
  const root = document.querySelector(${JSON.stringify(card(id))});
  const create = Array.from(root.querySelectorAll("button")).find((b) => b.textContent.trim() === "Create bot");
  if (!create) return null;
  const c = root.getBoundingClientRect(), b = create.getBoundingClientRect(), t = root.querySelector("h3").parentElement.getBoundingClientRect();
  return { width: Math.round(c.width), below: b.top >= t.bottom - 1, right: Math.round(c.right - b.right), height: Math.round(b.height) };
})()`);
// Ukuran dan bobot huruf yang benar-benar dirender, plus kontras terendah terhadap latar di bawahnya (AA 4,5:1).
const typography = (id) => ev(`(() => {
  const root = document.querySelector(${JSON.stringify(card(id))});
  const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const rgba = (color) => { canvas.clearRect(0, 0, 1, 1); canvas.fillStyle = color; canvas.fillRect(0, 0, 1, 1); return Array.from(canvas.getImageData(0, 0, 1, 1).data); };
  const over = (top, under) => under.slice(0, 3).map((v, i) => top[i] * (top[3] / 255) + v * (1 - top[3] / 255));
  const background = (el) => {
    const layers = [];
    for (let node = el; node; node = node.parentElement) layers.unshift(rgba(getComputedStyle(node).backgroundColor));
    return layers.reduce((under, top) => over(top, under), [255, 255, 255]);
  };
  const luminance = (c) => c.slice(0, 3).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const sizes = new Set(), weights = new Set();
  let ratio = 99, worst = "";
  for (const el of [root, ...root.querySelectorAll("*")]) {
    if (!Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    const style = getComputedStyle(el);
    sizes.add(style.fontSize); weights.add(style.fontWeight);
    const bg = background(el);
    const [a, b] = [luminance(over(rgba(style.color), bg)), luminance(bg)].sort((x, y) => y - x);
    if ((a + 0.05) / (b + 0.05) < ratio) { ratio = (a + 0.05) / (b + 0.05); worst = el.textContent.trim().slice(0, 40); }
  }
  return { sizes: [...sizes].sort(), weights: [...weights].sort(), ratio: Math.round(ratio * 100) / 100, worst };
})()`);
const checkTypography = async (id, name) => {
  for (const theme of ["light", "dark"]) {
    await setTheme(theme);
    const t = await typography(id);
    check(`${name} ${theme} type: <=3 sizes, <=3 weights, AA`, t.sizes.length <= 3 && t.weights.length <= 3 && t.ratio >= 4.5, t);
  }
  await setTheme("light");
};
// Hanya keyboard: Tab mundur dari composer sampai tombol kartu terfokus.
const tabTo = async (id, label) => {
  await ev(`(${composer}).focus()`);
  for (let i = 0; i < 40; i++) {
    await key("Tab", "Tab", 9, 8);
    if (await ev(`document.activeElement?.textContent?.trim() === ${JSON.stringify(label)} && !!document.activeElement.closest(${JSON.stringify(card(id))})`)) return true;
  }
  return false;
};

try {
  page = await waitForPage(port, { urlIncludes: "app://works/", timeout: 90_000 });
  await page.send("Runtime.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  page.on((evt) => {
    if (evt.method === "Runtime.consoleAPICalled" && evt.params?.type === "error") {
      report.consoleErrors.push((evt.params.args ?? []).map((a) => a.value ?? a.description ?? "").join(" "));
    } else if (evt.method === "Runtime.exceptionThrown") {
      report.consoleErrors.push(evt.params?.exceptionDetails?.text ?? "exceptionThrown");
    }
  });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase && !!window.works.token`), 60_000);
  await viewport(1280, 800);
  // Mesin penuh: backend bisa baru siap setelah lebih dari satu timeout CDP.
  check("backend ready", Boolean(await waitFor(async () => (await api("/api/bots")).status === 200, 240_000)));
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

  // Bot pengusul dibuat lewat UI agar percakapannya langsung terbuka.
  if (!(await ev(`!!document.querySelector('[data-team-new-bot="${teamId}"]')`))) await ev(`document.querySelector('[data-team-toggle="${teamId}"]').click()`);
  await waitFor(() => ev(`!!document.querySelector('[data-team-new-bot="${teamId}"]')`));
  await ev(`document.querySelector('[data-team-new-bot="${teamId}"]').click()`);
  await waitFor(() => ev(`!!document.querySelector("[data-create-bot-modal]")`));
  for (const [placeholder, value] of [["Narrator", "Narrator"], ["Script writer", "Script writer"]]) {
    await ev(`document.querySelector('[data-create-bot-modal] input[placeholder=${JSON.stringify(placeholder)}]').focus()`);
    await page.send("Input.insertText", { text: value });
  }
  await ev(`document.querySelector('[data-create-bot-modal] button[type="submit"]').click()`);
  check("bot chat opens", Boolean(await waitFor(() => ev(`document.body.textContent.includes("Hi, I am Narrator")`), 20_000)));
  const bots = async () => (await api("/api/bots")).body.bots;
  const before = (await bots()).length;

  const soul = "You check facts in science video scripts.\nCite a source for every claim.\n<b>not bold</b>";
  const lastRule = "Final rule: never publish without the owner.";
  const longSoul = ["You check facts in science video scripts.", "Read the whole script before commenting.", "Cite a source for every claim.", "Prefer primary sources over summaries.", "Mark claims you cannot verify.", "Keep numbers and units exact.", "Say when experts disagree.", "Never invent a quote.", "List open questions at the end.", lastRule].join("\n");
  const offer = (name, text = soul) => ({ name, description: "Checks every claim in a script against sources.", role_tag: "fact checking", soul: text });
  await say("I keep getting facts wrong. Is there a bot that could help?", offer("Fact Checker"));
  check("new bot card appears", await waitStatuses("pending"), await statuses());
  const first = await lastCard();
  check("suggestion creates nothing", (await bots()).length === before);
  await clickText(card(first), "Read its instructions (3 lines)");
  check("model text stays text", await ev(`!document.querySelector("[data-bot-proposal] b") && document.querySelector("[data-bot-proposal]").textContent.includes("<b>not bold</b>")`));
  await clickText(card(first), "Hide instructions");
  check("no suggestion counter", await ev(`!document.querySelector("[data-bot-proposal]").textContent.includes("suggestions today")`));
  check("instructions closed by default", (await link(first))?.text === "Read its instructions (3 lines)" && (await link(first)).expanded === "false" && !(await textOf(first)).includes("Cite a source"));
  check("card has only name, description, choices", await ev(`!/Suggested by|fact checking|permission|Full access|Video/.test(document.querySelector(${JSON.stringify(card(first))}).textContent)`));
  await setTheme("light");
  const lightBg = await background();
  await setTheme("dark");
  check("dark theme changes background", (await background()) !== lightBg);
  await capture(first, "short");
  await viewport(720, 600);
  check("720x600 no overflow", !(await overflow()));
  await viewport(1280, 800);
  await showCard(first);
  check("Not now is clickable", await clickText(card(first), "Not now"));
  check("Not now marks the card", await waitStatuses("declined"), await statuses());
  check("Not now creates nothing", (await bots()).length === before);
  await capture(first, "declined");
  await checkTypography(first, "declined");

  await say("On second thought, suggest it again.", offer("Fact Checker", longSoul));
  check("second card pending", await waitStatuses("declined,pending"), await statuses());
  const second = await lastCard();
  await showCard(second);
  check("link counts the lines", (await link(second))?.text === "Read its instructions (10 lines)");
  await capture(second, "long-closed");
  await checkTypography(second, "long-closed");
  check("link is clickable", await clickText(card(second), "Read its instructions (10 lines)"));
  const opened = await link(second);
  check("opened: all text, focus stays", opened.text === "Hide instructions" && opened.expanded === "true" && opened.focused && (await textOf(second)).includes(lastRule), opened);
  await capture(second, "long-open");
  await checkTypography(second, "long-open");
  check("keyboard reaches Not now", await tabTo(second, "Not now"));
  check("keyboard reaches Create bot", await tabTo(second, "Create bot"));
  await key("Enter", "Enter", 13);
  check("Create bot by keyboard", await waitStatuses("declined,approved"), await statuses());
  const made = (await bots()).find((b) => b.name === "Fact Checker");
  check("the shown bot exists", made && made.team_id === teamId && made.role_tag === "fact checking" && made.work_mode_override == null, made && { team: made.team_id, role: made.role_tag, mode: made.work_mode_override });
  await capture(second, "created");

  // Basi: nama keburu dipakai setelah kartu dibuat.
  await say("One more: an editor.", offer("Editor"));
  check("third card pending", await waitStatuses("declined,approved,pending"), await statuses());
  const third = await lastCard();
  const taken = await api("/api/bots", "POST", { team_id: teamId, slug: "editor", name: "Editor" });
  check("owner takes the name", taken.status === 201, taken.status);
  const count = (await bots()).length;
  const errorsBefore = report.consoleErrors.length;
  await showCard(third);
  await clickText(card(third), "Create bot");
  check("stale suggestion expires", await waitStatuses("declined,approved,expired"), await statuses());
  check("stale suggestion creates nothing", (await bots()).length === count);
  await capture(third, "expired");
  report.expectedConflictLogs = report.consoleErrors.splice(errorsBefore);

  // Tidak ada batas harian: usulan keempat dan kelima tetap muncul.
  const setMode = async (mode) => {
    const res = await api(`/api/bot-teams/${teamId}`, "PATCH", { default_work_mode: mode });
    check(`team mode ${mode}`, res.status === 200, res);
  };
  await setMode("full_access");
  await say("And a fourth one.", offer("Thumbnail Maker"));
  check("fourth suggestion appears", await waitStatuses("declined,approved,expired,pending"), await statuses());
  const fourth = await lastCard();
  await showCard(fourth);
  check("Full access team says Auto", (await textOf(fourth)).includes("Starts in Auto, not Full access."));
  await capture(fourth, "full-access");
  await checkTypography(fourth, "full-access");
  await clickText(card(fourth), "Not now");
  check("fourth suggestion declined", await waitStatuses("declined,approved,expired,declined"), await statuses());
  await setMode("auto");

  const longText = "Checks every claim in a science video script against primary sources and flags what it cannot verify. ".repeat(5).slice(0, 500);
  await say("A very thorough one.", { ...offer("Senior Scientific Script Fact Checking and Source Verification Editor"), description: longText });
  check("fifth suggestion appears", await waitStatuses("declined,approved,expired,declined,pending"), await statuses());
  const fifth = await lastCard();
  await showCard(fifth);
  check("500-character description is whole", longText.length === 500 && (await textOf(fifth)).includes(longText.trim()));
  await capture(fifth, "long-desc");
  // Kartu di bawah 480 px: tombol turun ke baris berikutnya, rata kanan.
  await viewport(480, 800);
  await showCard(fifth);
  const narrow = await layout(fifth);
  check("narrow card wraps buttons to the right", narrow.width < 480 && narrow.below && narrow.right === 15 && !(await overflow()), narrow);
  await shot("narrow-light-480", { ...(await cardRect(fifth)), scale: 1 });
  await viewport(1280, 800);
  await clickText(card(fifth), "Not now");
  check("fifth suggestion declined", await waitStatuses("declined,approved,expired,declined,declined"), await statuses());

  await reload();
  check("cards survive reload", await waitStatuses("declined,approved,expired,declined,declined"), await statuses());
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
