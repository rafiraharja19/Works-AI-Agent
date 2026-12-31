/**
 * 38.2c bukti Electron: chip di pesan terkirim dan baris kecil perubahan mode/model, 1280 dan 720 px, terang dan gelap,
 * Plain dan Bubble, sesudah muat ulang. Backend asli + model tiruan, data di folder sementara.
 *   node apps/desktop/test/38-2c-transkrip-interaksi.mjs [folder-screenshot]
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage, waitForStableBox } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.argv[2] ?? join(tmpdir(), "chip-pesan-terkirim", "screenshots");
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-38-2c-"));
const MODELS = ["qwen-local-382c", "qwen-strong-382c"];
const STRONG = MODELS[1];

const mockLlm = createServer(async (req, res) => {
  if (req.method === "GET" && (req.url ?? "").includes("/models")) {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ object: "list", data: MODELS.map((id) => ({ id, object: "model" })) }));
    return;
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  let body = {};
  try {
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    body = {};
  }
  const content = "Done. The summary is ready.";
  const model = body.model || MODELS[0];
  if (!body.stream) {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ id: "c1", object: "chat.completion", model, choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }], usage: { prompt_tokens: 4, completion_tokens: 4 } }));
    return;
  }
  res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache", Connection: "keep-alive" });
  res.write(`data: ${JSON.stringify({ id: "c1", object: "chat.completion.chunk", model, choices: [{ index: 0, delta: { content }, finish_reason: "stop" }], usage: { prompt_tokens: 4, completion_tokens: 4 } })}\n\n`);
  res.write("data: [DONE]\n\n");
  res.end();
});
await new Promise((resolve) => mockLlm.listen(0, "127.0.0.1", resolve));

execFileSync(
  python,
  ["-c", `
import json, pathlib, sys
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
import provider_router, plugin_store, skills_store
db.reset()
db.execute("UPDATE providers SET enabled = 0")
provider_router.upsert_provider("ollama", "openai_compat", "Ollama", "http://127.0.0.1:${mockLlm.address().port}/v1", None, True)
for model in ${JSON.stringify(MODELS)}:
    provider_router.upsert_model(model, "ollama", model, {"tools": True})
for role in ("agent_step", "light", "balanced", "deep", "vision", "subagent", "default"):
    provider_router.set_role_route(role, [${JSON.stringify(MODELS[0])}])
seed = pathlib.Path(${JSON.stringify(join(dataDir, "seed"))})
for name, description in (("pdf-reports", "Build a formatted PDF report from notes"), ("meeting-notes", "Turn a transcript into decisions and actions")):
    folder = seed / name
    folder.mkdir(parents=True)
    (folder / "SKILL.md").write_text(f"---\\nname: {name}\\ndescription: {description}\\n---\\nMARKER-{name}\\n", encoding="utf-8")
    skills_store.stage(folder, source="folder")
    skills_store.approve(name)
db.close()
`],
  { stdio: "pipe", env: { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" } },
);

const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"), NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;

const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const ev = (expr) => page.evaluate(expr);
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? "OK   " : "GAGAL"} ${name}${detail && !ok ? ` — ${detail}` : ""}`);
};

const shot = async (name) => {
  await sleep(350); // transisi composer 180 ms
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
};

async function waitFor(fn, timeout = 25_000) {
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
  return null;
}

const EDITOR = ".composer-shell [data-composer-input]";
const LIST = '[role="listbox"]:is([aria-label="Type / for quick commands"], [aria-label="Choose a model"])';
const tab = (conversationId) => ({ id: "t0", kind: "chat", title: "t0", isPinned: false, color: null, status: "idle", providerId: "anthropic", ...(conversationId && { conversationId }) });
const layout = (conversationId) => ({ version: 1, root: { type: "leaf", groupId: "g0" }, groups: { g0: { id: "g0", tabs: [tab(conversationId)], activeTabId: "t0", recentTabIds: ["t0"] } }, activeGroupId: "g0", preset: "1", filledGroupId: null });

async function openChat({ theme = "light", width = 1280, height = 800, answers = "plain", conversation } = {}) {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await ev(`(() => {
    window.__worksReloading = true;
    localStorage.setItem("works.appearance", ${JSON.stringify(JSON.stringify({ answers }))});
    localStorage.setItem("works.theme", ${JSON.stringify(theme)});
    window.works.desktop.setTheme(${JSON.stringify(theme)});
    localStorage.setItem("works.sidebarRail", ${JSON.stringify(width < 900 ? "1" : "0")});
    localStorage.setItem("works.sidebarCollapsed", "0");
    localStorage.setItem("works.auto-mode-warned", "1");
    localStorage.setItem("works.workspaceLayout.v1:umum", ${JSON.stringify(JSON.stringify(layout(conversation)))});
    location.hash = "#/chat";
    location.reload();
  })()`);
  await waitFor(() => ev(`!window.__worksReloading && document.readyState === "complete" && !!document.querySelector(${JSON.stringify(EDITOR)})`));
  await waitForStableBox(page, ".composer-shell");
  if (conversation) await waitFor(() => ev(`document.body.innerText.includes("The summary is ready")`));
  await ev(`document.querySelector(${JSON.stringify(EDITOR)}).focus()`);
}

const key = async (name, code, modifiers = 0) => {
  const event = { key: name, code: name, windowsVirtualKeyCode: code, modifiers };
  if (name === "Enter") await page.send("Input.dispatchKeyEvent", { type: "keyDown", ...event, text: "\r", unmodifiedText: "\r" });
  else await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...event });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", ...event });
  await sleep(200);
};
async function typeKeys(text, onKey) {
  for (const char of text) {
    await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: char, text: char, unmodifiedText: char });
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: char });
    await sleep(40);
    if (onKey) await onKey();
  }
  await sleep(250);
}
const ENTER = () => key("Enter", 13);
const ESC = () => key("Escape", 27);
const BACKSPACE = () => key("Backspace", 8);

const api = (path, init) => ev(`(async () => {
  const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { ...${JSON.stringify(init ?? {})}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" } });
  return { status: r.status, body: await r.json().catch(() => null) };
})()`);
/** Satu giliran di New chat, lalu id percakapannya. */
async function newConversation() {
  await openChat();
  await typeKeys("List the files");
  await ENTER();
  await waitFor(() => ev(`document.body.innerText.includes("The summary is ready")`), 40_000);
  const listed = (await api("/api/conversations?limit=10")).body;
  return (listed.conversations ?? listed.items ?? listed)[0].id;
}

/** Ketik `/plan /model <kuat>` lewat menu. */
async function settingsChips(mode = "plan") {
  await typeKeys(`/${mode} `);
  await typeKeys("/model ");
  await waitFor(async () => (await state()).label === "Choose a model");
  await typeKeys("strong");
  await ENTER();
}
async function skill(name) {
  await typeKeys(`/${name}`);
  await waitFor(async () => (await state()).names.includes("pdf-reports") || (await state()).names.includes("meeting-notes"));
  await ENTER();
}
const idle = () => waitFor(() => ev(`!document.querySelector('.composer-shell [aria-label="Stop"]')`), 30_000);


const transcript = () => ev(`(() => ({
  chips: [...document.querySelectorAll("[data-message-chip]")].map((c) => c.textContent),
  chipHeights: [...document.querySelectorAll("[data-message-chip]")].map((c) => Math.round(c.getBoundingClientRect().height)),
  lines: [...document.querySelectorAll("[data-setting-change]")].map((l) => l.textContent),
  theme: document.documentElement.dataset.theme,
  answers: document.documentElement.getAttribute("data-answers") ?? "plain",
  overflow: document.documentElement.scrollWidth - innerWidth,
}))()`);

async function run() {
  const conv = await newConversation();
  await openChat({ conversation: conv });

  // Mode + model lewat perintah, pesan dengan skill.
  await settingsChips("plan");
  await typeKeys("summarize ");
  await skill("meet");
  await ENTER();
  await waitFor(async () => (await transcript()).lines.length === 1);
  await idle();
  let t = await transcript();
  check("chip skill di pesan terkirim", JSON.stringify(t.chips) === '["Skill: meeting-notes"]', JSON.stringify(t));
  check("satu baris gabungan mode + model", JSON.stringify(t.lines) === JSON.stringify([`Mode changed to Plan \u00b7 Model changed to ${STRONG}`]), JSON.stringify(t.lines));

  // Teks biasa berisi /auto: tanpa chip, tanpa baris baru.
  await typeKeys("Please explain /auto to me");
  await ESC();
  await ENTER();
  await sleep(1500);
  await idle();
  t = await transcript();
  check("teks berisi /auto tidak berchip", t.chips.length === 1 && t.lines.length === 1, JSON.stringify(t));

  // Goal: pesan mulai otomatis harus tampil sebagai gelembung pengguna berchip.
  await typeKeys("/goal ");
  await typeKeys("ship the report");
  await ENTER();
  await waitFor(async () => (await transcript()).chips.includes("Command: goal"), 30_000);
  t = await transcript();
  check("chip goal di gelembung pesan mulai goal", t.chips.includes("Command: goal"), JSON.stringify(t.chips));
  await idle();

  // Perubahan lewat pemilik setelan sesudah pesan terakhir; nilai bolak-balik tidak membuat baris.
  await api(`/api/conversations/${conv}/mode`, { method: "PUT", body: JSON.stringify({ mode: "auto" }) });
  await api(`/api/conversations/${conv}/model`, { method: "PUT", body: JSON.stringify({ model: null }) });

  for (const theme of ["light", "dark"]) {
    for (const [width, height] of [[1280, 800], [720, 600]]) {
      for (const answers of ["plain", "bubble"]) {
        const tag = `${theme}-${width}-${answers}`;
        await openChat({ theme, width, height, answers, conversation: conv });
        await waitFor(async () => (await transcript()).lines.length >= 2);
        t = await transcript();
        check(`${tag}: tema dan gaya terpasang`, t.theme === theme && t.answers === answers, JSON.stringify(t));
        check(`${tag}: chip sesudah muat ulang`, t.chips.includes("Skill: meeting-notes") && t.chips.includes("Command: goal") && t.chipHeights.every((h) => h <= 20), JSON.stringify(t));
        check(`${tag}: baris sesudah muat ulang`, t.lines.length === 2 && t.lines[1] === "Mode changed to Auto \u00b7 Model changed to Auto", JSON.stringify(t.lines));
        check(`${tag}: tidak meluber`, t.overflow <= 0, String(t.overflow));
        await ev(`document.querySelector("[data-message-chip]").scrollIntoView({ block: "center" })`);
        await shot(tag);
        await ev(`[...document.querySelectorAll("[data-setting-change]")].at(-1).scrollIntoView({ block: "center" })`);
        await shot(`${tag}-goal`);
      }
    }
  }
}

try {
  page = await waitForPage(port, { timeout: 90_000 });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await run();
} catch (error) {
  console.error(error);
  check("skrip tidak galat", false, String(error?.stack ?? error));
} finally {
  mockLlm.close();
  try { page?.close?.(); } catch {}
  killProcessTree(electron);
  await sleep(1500);
  try { rmSync(dataDir, { recursive: true, force: true }); } catch {}
  const bad = results.filter((r) => !r.ok).length;
  console.log(`\nTotal cek: ${results.length}, gagal: ${bad}`);
  process.exit(bad ? 1 : 0);
}
