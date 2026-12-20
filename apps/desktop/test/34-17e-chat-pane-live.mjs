/**
 * Uji E2E Electron 34.17e tahap 3–4: chat penuh di setiap pane tanpa "Read-only preview",
 * streaming SSE serentak dua pane dari backend FastAPI nyata, cermin O-B (satu percakapan di dua pane),
 * penolakan O-A (`main_chat_busy_folder`) dari backend nyata, regresi chat tunggal + side chat,
 * serta screenshot terang dan gelap (1280x800 & 720x800).
 *
 * Memakai folder data SEMENTARA terisolasi (`WORKS_DATA_DIR`) dan server provider `openai_compat` lokal
 * di `127.0.0.1` — tidak pernah menyentuh `%APPDATA%\Works\works.db` atau Windows Credential Manager.
 *   node apps/desktop/test/34-17e-chat-pane-live.mjs [folder-screenshot]
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "34-17e-chat-pane");
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const runRoot = mkdtempSync(join(tmpdir(), "works-3417e-e2e-"));
const dataDir = join(runRoot, "data");
const workDir = join(runRoot, "workspace");
mkdirSync(dataDir, { recursive: true });
mkdirSync(workDir, { recursive: true });
writeFileSync(join(workDir, "notes.txt"), "Works split pane O-A test fixture.\n", "utf8");

// 1. Server LLM lokal 127.0.0.1 (protokol OpenAI-compat SSE nyata + tool_calls untuk O-A)
const blockedTarget = join(workDir, "blocked-b.txt");
let activeStreams = 0;
let peakConcurrentStreams = 0;
let oaToolCallSawBusyError = false;

function extractLastUserText(messages = []) {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i];
    if (m?.role !== "user") continue;
    if (typeof m.content === "string") return m.content;
    if (Array.isArray(m.content)) {
      return m.content.map((p) => (typeof p === "string" ? p : p?.text ?? "")).join(" ");
    }
  }
  return "";
}

async function streamTextChunks(res, model, chunks, delayMs) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  for (const text of chunks) {
    if (res.destroyed || res.writableEnded) return;
    res.write(
      `data: ${JSON.stringify({
        id: "chatcmpl-e2e",
        object: "chat.completion.chunk",
        model,
        choices: [{ index: 0, delta: { content: text }, finish_reason: null }],
      })}\n\n`,
    );
    if (delayMs > 0) await sleep(delayMs);
  }
  if (res.destroyed || res.writableEnded) return;
  res.write(
    `data: ${JSON.stringify({
      id: "chatcmpl-e2e",
      object: "chat.completion.chunk",
      model,
      choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
      usage: { prompt_tokens: 18, completion_tokens: chunks.length * 4 },
    })}\n\n`,
  );
  res.write("data: [DONE]\n\n");
  res.end();
}

const mockLlm = createServer(async (req, res) => {
  const url = req.url ?? "/";
  if (req.method === "GET" && url.includes("/models")) {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ object: "list", data: [{ id: "qwen-local-e2e", object: "model" }] }));
    return;
  }
  const bodyChunks = [];
  for await (const chunk of req) bodyChunks.push(chunk);
  let body = {};
  try {
    body = JSON.parse(Buffer.concat(bodyChunks).toString("utf8"));
  } catch {
    body = {};
  }
  const model = body.model || "qwen-local-e2e";
  const messages = Array.isArray(body.messages) ? body.messages : [];
  const lastUser = extractLastUserText(messages);
  const toolMsgs = messages.filter((m) => m?.role === "tool");

  if (!body.stream) {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        id: "chatcmpl-nonstream",
        object: "chat.completion",
        model,
        choices: [{ index: 0, message: { role: "assistant", content: "OK" }, finish_reason: "stop" }],
        usage: { prompt_tokens: 10, completion_tokens: 2 },
      }),
    );
    return;
  }

  activeStreams += 1;
  if (activeStreams > peakConcurrentStreams) peakConcurrentStreams = activeStreams;
  const done = () => {
    activeStreams = Math.max(0, activeStreams - 1);
  };
  res.once("close", done);
  res.once("finish", done);

  try {
    if (/OA_WRITE_BLOCKED/i.test(lastUser)) {
      if (toolMsgs.length === 0) {
        res.writeHead(200, {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache",
          Connection: "keep-alive",
        });
        res.write(
          `data: ${JSON.stringify({
            id: "chatcmpl-tool",
            object: "chat.completion.chunk",
            model,
            choices: [
              {
                index: 0,
                delta: {
                  tool_calls: [
                    {
                      index: 0,
                      id: "call_oa_write_1",
                      type: "function",
                      function: {
                        name: "write_file",
                        arguments: JSON.stringify({ path: blockedTarget, content: "blocked" }),
                      },
                    },
                  ],
                },
                finish_reason: null,
              },
            ],
          })}\n\n`,
        );
        res.write(
          `data: ${JSON.stringify({
            id: "chatcmpl-tool",
            object: "chat.completion.chunk",
            model,
            choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }],
            usage: { prompt_tokens: 20, completion_tokens: 12 },
          })}\n\n`,
        );
        res.write("data: [DONE]\n\n");
        res.end();
        return;
      }
      const toolPayload = JSON.stringify(toolMsgs);
      if (toolPayload.includes("main_chat_busy_folder")) oaToolCallSawBusyError = true;
      await streamTextChunks(
        res,
        model,
        [
          "Write to blocked-b.txt was blocked because ",
          "another main chat is currently working in this folder. ",
          "Please try again once it finishes.",
        ],
        40,
      );
      return;
    }

    if (/OA_HOLD_FOLDER/i.test(lastUser)) {
      const chunks = Array.from({ length: 30 }, (_, i) => `Step ${i + 1}: analyzing workspace notes. `);
      await streamTextChunks(res, model, chunks, 220);
      return;
    }

    if (/OCEAN_STREAM/i.test(lastUser)) {
      const facts = [
        "1. The Gulf Stream carries warm water across the North Atlantic.\n",
        "2. The Kuroshio Current warms Japan and the western Pacific.\n",
        "3. The Antarctic Circumpolar Current flows uninterrupted around Antarctica.\n",
        "4. The Humboldt Current brings nutrient-rich cold water along South America.\n",
        "5. The Canary Current cools northwestern Africa.\n",
        "6. The Benguela Current drives coastal upwelling off southern Africa.\n",
        "7. The Agulhas Current flows southward along southeast Africa.\n",
        "8. The California Current brings cool Pacific water southward.\n",
        "9. Thermohaline circulation connects surface and deep ocean layers.\n",
        "10. Ocean summary verified: 84.",
      ];
      await streamTextChunks(res, model, facts, 280);
      return;
    }

    if (/MOUNTAIN_STREAM/i.test(lastUser)) {
      const facts = [
        "1. The Himalayas rise where the Indian plate collides with Eurasia.\n",
        "2. The Andes form the longest continental mountain range on Earth.\n",
        "3. The Rocky Mountains stretch from Canada to New Mexico.\n",
        "4. The Alps shape watersheds across central Europe.\n",
        "5. The Urals mark a traditional boundary between Europe and Asia.\n",
        "6. The Atlas Mountains separate the Sahara from the Mediterranean coast.\n",
        "7. The Cascades feature active volcanic peaks in the Pacific Northwest.\n",
        "8. The Karakoram hosts K2 and vast high-altitude glaciers.\n",
        "9. Orographic lift increases rainfall on windward mountain slopes.\n",
        "10. Mountain summary verified: 91.",
      ];
      await streamTextChunks(res, model, facts, 280);
      return;
    }

    if (/MIRROR_OB/i.test(lastUser)) {
      await streamTextChunks(
        res,
        model,
        ["Shared runtime reply mirrored across both panes: ", "95."],
        80,
      );
      return;
    }

    if (/SIDE_E2E/i.test(lastUser)) {
      await streamTextChunks(res, model, ["Side chat answer verified: ", "67."], 50);
      return;
    }

    await streamTextChunks(res, model, ["Single chat answer verified: ", "42."], 50);
  } catch {
    if (!res.writableEnded) res.end();
  }
});

await new Promise((resolve) => mockLlm.listen(0, "127.0.0.1", resolve));
const mockPort = mockLlm.address().port;
console.log(`mock openai_compat LLM: http://127.0.0.1:${mockPort}/v1`);

// 2. Seed DB sementara terisolasi (tanpa menyentuh %APPDATA%\Works\works.db atau Credential Manager)
const seedScript = `
import json, os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db, chat_data, audit
import provider_router
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()

# Konfigurasi provider lokal openai_compat (Ollama) ke server 127.0.0.1
db.execute("UPDATE providers SET enabled = 0")
provider_router.upsert_provider("ollama", "openai_compat", "Ollama", f"http://127.0.0.1:${mockPort}/v1", None, True)
provider_router.upsert_model("qwen-local-e2e", "ollama", "qwen-local-e2e", {"tools": True})
for role in ("agent_step", "light", "balanced", "deep", "vision", "subagent", "default"):
    provider_router.set_role_route(role, ["qwen-local-e2e"])

work_dir = os.path.realpath(${JSON.stringify(workDir)})
audit.add_folder(work_dir, "readwrite")
def seed_conv(title, work_mode, work_folder=None, intro="Ready."):
    c = db.insert("conversations", {"title": title, "work_mode": work_mode})
    u = db.insert("messages", {"conversation_id": c["id"], "role": "user", "content": f"Open {title}"})
    a = db.insert("messages", {"conversation_id": c["id"], "role": "assistant", "content": intro, "parent_id": u["id"]})
    db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (a["id"], c["id"]))
    if work_folder:
        chat_data.set_work_folder(c["id"], work_folder)
    return c

single = seed_conv("Single chat check", "manual", None, "Single chat ready.")
conv_a = seed_conv("Alpha workspace", "auto", work_dir, "Alpha workspace ready.")
conv_b = seed_conv("Beta workspace", "auto", work_dir, "Beta workspace ready.")
db.close()
print(json.dumps({"single": single["id"], "a": conv_a["id"], "b": conv_b["id"], "workDir": work_dir}))
`;
const ids = JSON.parse(
  execFileSync(python, ["-c", seedScript], {
    encoding: "utf8",
    env: { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" },
  })
    .trim()
    .split(/\r?\n/)
    .pop(),
);
console.log(`seeded isolated DB: single=${ids.single}, a=${ids.a}, b=${ids.b}`);

// 3. Ambil slot Electron secara atomik (slot1 / slot2)
const slotRoot = "C:/Users/user/AppData/Local/Temp/orch/electron-slots";
mkdirSync(slotRoot, { recursive: true });
let slot = null;
while (!slot) {
  for (const s of ["slot1", "slot2"]) {
    try {
      mkdirSync(join(slotRoot, s));
      slot = join(slotRoot, s);
      writeFileSync(join(slot, "owner.txt"), String(process.pid));
      break;
    } catch {
      /* slot terpakai */
    }
  }
  if (!slot) {
    console.log("slot Electron penuh, tunggu 30 dtk...");
    await sleep(30_000);
  }
}
console.log(`slot Electron: ${slot}`);

const port = await freePort();
const env = {
  ...process.env,
  WORKS_DATA_DIR: dataDir,
  WORKS_DEBUG_PORT: String(port),
  WORKS_PYTHON: python,
  WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"),
  NO_PROXY: "127.0.0.1,localhost",
};
for (const k of Object.keys(env)) if (k.startsWith("WORKS_TEST_")) delete env[k];
delete env.ELECTRON_RUN_AS_NODE;

const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? "OK   " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const ev = (expr) => page.evaluate(expr);

async function waitFor(fn, timeout = 30_000, interval = 120) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {
      /* ulang */
    }
    await sleep(interval);
  }
  return null;
}

async function setViewport(width, height) {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await sleep(350);
}

async function setTheme(theme) {
  await ev(`(() => {
    localStorage.setItem("works.theme", ${JSON.stringify(theme)});
    document.documentElement.setAttribute("data-theme", ${JSON.stringify(theme)});
    document.documentElement.style.colorScheme = ${JSON.stringify(theme === "dark" ? "dark" : "light")};
    window.works?.desktop?.setTheme?.(${JSON.stringify(theme)});
  })()`);
  await sleep(350);
  return ev(`({ theme: document.documentElement.dataset.theme, bg: getComputedStyle(document.body).backgroundColor })`);
}

async function shot(name) {
  await sleep(250);
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
  const overflow = await ev(`document.documentElement.scrollWidth - window.innerWidth`);
  console.log(`  shot ${name}.png (overflow=${overflow}px)`);
  return overflow;
}

function makeSplit2x1Layout(convLeft, titleLeft, convRight, titleRight) {
  return {
    version: 1,
    activeGroupId: "g0",
    preset: "2x1",
    filledGroupId: null,
    root: {
      type: "split",
      direction: "horizontal",
      ratios: [0.5, 0.5],
      children: [
        { type: "leaf", groupId: "g0" },
        { type: "leaf", groupId: "g1" },
      ],
    },
    groups: {
      g0: {
        id: "g0",
        activeTabId: "t0",
        recentTabIds: ["t0"],
        tabs: [{ id: "t0", kind: "chat", title: titleLeft, conversationId: convLeft, status: "idle", isPinned: false, color: null }],
      },
      g1: {
        id: "g1",
        activeTabId: "t1",
        recentTabIds: ["t1"],
        tabs: [{ id: "t1", kind: "chat", title: titleRight, conversationId: convRight, status: "idle", isPinned: false, color: null }],
      },
    },
  };
}

function makeSingleLayout(convId, title) {
  return {
    version: 1,
    activeGroupId: "g0",
    preset: "1",
    filledGroupId: null,
    root: { type: "leaf", groupId: "g0" },
    groups: {
      g0: {
        id: "g0",
        activeTabId: "t0",
        recentTabIds: ["t0"],
        tabs: [{ id: "t0", kind: "chat", title, conversationId: convId, status: "idle", isPinned: false, color: null }],
      },
    },
  };
}

async function mouseClick(selectorExpr) {
  const rect = await ev(`(() => {
    const el = ${selectorExpr};
    if (!el) return null;
    el.scrollIntoView?.({ block: "nearest" });
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return null;
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
  if (!rect) return false;
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: rect.x, y: rect.y, button: "none", buttons: 0, clickCount: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x: rect.x, y: rect.y, button: "left", buttons: 1, clickCount: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: rect.x, y: rect.y, button: "left", buttons: 0, clickCount: 1 });
  return true;
}

async function loadLayout(layout, hash = "#/chat") {
  await ev(`localStorage.setItem("works.workspaceLayout.v1", ${JSON.stringify(JSON.stringify(layout))})`);
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await page.send("Page.reload");
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await waitFor(() => ev(`document.querySelectorAll("[data-pane-group]").length >= 1`), 30_000);
  await sleep(650);
}

async function sendInPane(groupId, text) {
  const ok = await ev(`(() => {
    const pane = document.querySelector('[data-pane-group="${groupId}"]');
    const editor = pane?.querySelector('[data-composer-input]');
    if (!editor) return false;
    editor.focus();
    const sel = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(editor);
    sel?.removeAllRanges();
    sel?.addRange(range);
    return true;
  })()`);
  if (!ok) throw new Error(`Composer tidak ditemukan di pane ${groupId}`);
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Backspace", code: "Backspace" });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Backspace", code: "Backspace" });
  await page.send("Input.insertText", { text });
  await sleep(120);
  const clicked = await ev(`(() => {
    const pane = document.querySelector('[data-pane-group="${groupId}"]');
    const btn = pane?.querySelector('button[aria-label="Send"]');
    if (!btn || btn.disabled) return false;
    btn.click();
    return true;
  })()`);
  if (!clicked) throw new Error(`Tombol Send nonaktif di pane ${groupId}`);
}

const isPaneStreaming = (groupId) =>
  ev(`Boolean(document.querySelector('[data-pane-group="${groupId}"] button[aria-label="Stop answer"]'))`);

const paneText = (groupId) =>
  ev(`document.querySelector('[data-pane-group="${groupId}"]')?.innerText ?? ""`);

const hasProviderError = () =>
  ev(`/provider rejected the API key|No model provider set up|not connected to an AI provider/i.test(document.body.innerText)`);

try {
  page = await waitForPage(port, { timeout: 90_000 });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await setViewport(1280, 800);
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await ev(`(window.__errs = [], addEventListener("error", (e) => window.__errs.push(String(e.message))), addEventListener("unhandledrejection", (e) => window.__errs.push(String(e.reason))))`);

  // ==== SKENARIO 1: Regresi chat tunggal & side chat ====
  console.log("\n== Skenario 1: Regresi chat tunggal + side chat ==");
  await setTheme("light");
  await loadLayout(makeSingleLayout(ids.single, "Single chat check"));
  await waitFor(() => ev(`Boolean(document.querySelector('[data-pane-group="g0"] [data-composer-input]'))`), 25_000);
  await sendInPane("g0", "SINGLE_E2E check single chat response.");
  const singleReplied = await waitFor(
    async () => !(await isPaneStreaming("g0")) && /\b42\b/.test(await paneText("g0")),
    30_000,
    150,
  );
  check("1a: chat tunggal membalas 42 lewat SSE backend nyata", singleReplied && !(await hasProviderError()));

  // Buka Side Chat lewat New Tab Menu
  const openedMenu = await mouseClick(`document.querySelector('[data-pane-group="g0"] button[aria-label="New tab"]')`);
  const menuReady = openedMenu
    ? await waitFor(() => ev(`Boolean(document.querySelector('[data-new-tab-menu]'))`), 5_000)
    : false;
  let clickedSideChat = false;
  if (menuReady) {
    clickedSideChat = await mouseClick(
      `[...document.querySelectorAll('[data-new-tab-menu] button')].find((b) => /Side chat/i.test(b.textContent ?? ""))`,
    );
  }
  const sidePaneReady = clickedSideChat
    ? await waitFor(() => ev(`Boolean(document.querySelector('[data-side-chat-tab-pane] [data-composer-input], [data-side-chat-tab-pane] textarea'))`), 20_000)
    : false;
  check("1b: side chat terbuka dari menu New tab", sidePaneReady, `opened=${openedMenu} menu=${menuReady} clicked=${clickedSideChat}`);
  if (sidePaneReady) {
    await ev(`(() => {
      const el = document.querySelector('[data-side-chat-tab-pane] [data-composer-input], [data-side-chat-tab-pane] textarea');
      el?.focus();
    })()`);
    await page.send("Input.insertText", { text: "SIDE_E2E check side chat response." });
    await sleep(150);
    await ev(`(() => {
      const pane = document.querySelector('[data-side-chat-tab-pane]');
      const btn = pane?.querySelector('button[aria-label="Send"], button[type="submit"]');
      btn?.click();
    })()`);
    const sideReplied = await waitFor(
      () => ev(`/\\b67\\b/.test(document.querySelector('[data-side-chat-tab-pane]')?.innerText ?? "")`),
      30_000,
      150,
    );
    check("1c: side chat membalas 67 lewat SSE backend nyata", sideReplied && !(await hasProviderError()));
  }

  // ==== SKENARIO 2: Dua pane streaming bersamaan + isolasi composer + hotkey `/` + screenshot ====
  console.log("\n== Skenario 2: Dua pane interaktif & streaming serentak ==");
  await loadLayout(makeSplit2x1Layout(ids.a, "Alpha workspace", ids.b, "Beta workspace"));
  await waitFor(
    () => ev(`document.querySelectorAll('[data-pane-group] [data-composer-input]').length === 2`),
    30_000,
  );
  const splitDom = await ev(`({
    composers: document.querySelectorAll('[data-chat-composer]').length,
    inactivePanes: document.querySelectorAll('[data-inactive-chat-pane]').length,
    hasReadOnlyCopy: /Read-only preview|Click pane to focus/i.test(document.body.innerText),
    g0Group: Boolean(document.querySelector('[data-pane-group="g0"] [data-composer-input]')),
    g1Group: Boolean(document.querySelector('[data-pane-group="g1"] [data-composer-input]')),
  })`);
  check(
    "2a: dua pane punya composer sendiri & tanpa WorkspaceInactiveChatPane/copy lama",
    splitDom.composers === 2 && splitDom.inactivePanes === 0 && !splitDom.hasReadOnlyCopy && splitDom.g0Group && splitDom.g1Group,
    JSON.stringify(splitDom),
  );

  // Hotkey `/` mengikuti pane aktif
  await ev(`document.querySelector('[data-pane-group="g1"]')?.click()`);
  await sleep(120);
  await ev(`document.activeElement?.blur?.()`);
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "/", code: "Slash", text: "/" });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "/", code: "Slash" });
  await sleep(120);
  const focusedG1 = await ev(`Boolean(document.activeElement?.closest('[data-pane-group="g1"] [data-chat-composer]'))`);
  await ev(`document.querySelector('[data-pane-group="g0"]')?.click()`);
  await sleep(120);
  await ev(`document.activeElement?.blur?.()`);
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "/", code: "Slash", text: "/" });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "/", code: "Slash" });
  await sleep(120);
  const focusedG0 = await ev(`Boolean(document.activeElement?.closest('[data-pane-group="g0"] [data-chat-composer]'))`);
  check("2b: hotkey / memfokuskan composer di pane aktif (g1 lalu g0)", focusedG1 && focusedG0, `g1=${focusedG1} g0=${focusedG0}`);

  // Isolasi draf per pane
  await ev(`document.querySelector('[data-pane-group="g0"] [data-composer-input]')?.focus()`);
  await page.send("Input.insertText", { text: "Draft only pane A" });
  await sleep(120);
  const g1Draft = await ev(`(document.querySelector('[data-pane-group="g1"] [data-composer-input]')?.textContent ?? "").trim()`);
  check("2c: draf di pane g0 tidak bocor ke pane g1", g1Draft === "", JSON.stringify(g1Draft));

  // Streaming SSE serentak nyata di kedua pane
  await sendInPane("g0", "OCEAN_STREAM list ocean currents.");
  await sleep(150);
  await sendInPane("g1", "MOUNTAIN_STREAM list mountain ranges.");
  const bothStreaming = await waitFor(
    async () => (await isPaneStreaming("g0")) && (await isPaneStreaming("g1")),
    15_000,
    80,
  );
  check("2d: kedua pane streaming SSE bersamaan secara nyata", bothStreaming && peakConcurrentStreams >= 2, `uiBoth=${bothStreaming} peakBackendStreams=${peakConcurrentStreams}`);
  if (bothStreaming) {
    await shot("split-2pane-streaming-light-1280");
  }
  const bothDone = await waitFor(
    async () =>
      !(await isPaneStreaming("g0")) &&
      !(await isPaneStreaming("g1")) &&
      /\b84\b/.test(await paneText("g0")) &&
      /\b91\b/.test(await paneText("g1")),
    45_000,
    200,
  );
  check("2e: kedua pane selesai streaming dengan jawaban terpisah nyata (84 & 91)", bothDone && !(await hasProviderError()));

  // Screenshot terang & gelap (1280x800 & 720x800)
  const lightTheme = await setTheme("light");
  await setViewport(1280, 800);
  const ovLight1280 = await shot("split-2pane-light-1280");
  await setViewport(720, 800);
  const ovLight720 = await shot("split-2pane-light-720");

  const darkTheme = await setTheme("dark");
  await setViewport(1280, 800);
  const ovDark1280 = await shot("split-2pane-dark-1280");
  await setViewport(720, 800);
  const ovDark720 = await shot("split-2pane-dark-720");
  check(
    "2f: tema terang & gelap berganti nyata tanpa overflow horizontal",
    lightTheme.theme === "light" &&
      darkTheme.theme === "dark" &&
      lightTheme.bg !== darkTheme.bg &&
      ovLight1280 <= 0 &&
      ovLight720 <= 0 &&
      ovDark1280 <= 0 &&
      ovDark720 <= 0,
    `light=${JSON.stringify(lightTheme)} dark=${JSON.stringify(darkTheme)} ov=[${ovLight1280},${ovLight720},${ovDark1280},${ovDark720}]`,
  );

  // ==== SKENARIO 3: O-B satu percakapan di dua pane ====
  console.log("\n== Skenario 3: O-B cermin satu percakapan di dua pane ==");
  await setViewport(1280, 800);
  await setTheme("light");
  await loadLayout(makeSplit2x1Layout(ids.a, "Alpha workspace", ids.a, "Alpha workspace"));
  await waitFor(
    async () => /\b84\b/.test(await paneText("g0")) && /\b84\b/.test(await paneText("g1")),
    25_000,
    150,
  );
  await sendInPane("g0", "MIRROR_OB verify shared runtime transcript.");
  const obMirrored = await waitFor(
    async () =>
      !(await isPaneStreaming("g0")) &&
      !(await isPaneStreaming("g1")) &&
      /\b95\b/.test(await paneText("g0")) &&
      /\b95\b/.test(await paneText("g1")),
    30_000,
    150,
  );
  check("3a: O-B satu kirim dari g0 mencerminkan balasan 95 ke g0 dan g1", obMirrored && !(await hasProviderError()));
  await shot("o-b-mirror-light-1280");
  await setTheme("dark");
  await shot("o-b-mirror-dark-1280");

  // ==== SKENARIO 4: O-A penolakan main_chat_busy_folder dari backend nyata ====
  console.log("\n== Skenario 4: O-A penolakan folder sibuk (main_chat_busy_folder) ==");
  await setTheme("light");
  await loadLayout(makeSplit2x1Layout(ids.a, "Alpha workspace", ids.b, "Beta workspace"));
  await waitFor(
    () => ev(`document.querySelectorAll('[data-pane-group] [data-composer-input]').length === 2`),
    30_000,
  );
  await sendInPane("g0", "OA_HOLD_FOLDER hold working folder active.");
  const g0Busy = await waitFor(() => isPaneStreaming("g0"), 15_000, 80);
  await sleep(600);
  await sendInPane("g1", "OA_WRITE_BLOCKED write blocked-b.txt now.");
  const oaBlockedUi = await waitFor(
    () =>
      ev(
        `Boolean(document.querySelector('[data-pane-group="g1"] [data-chat-busy-folder]')) || /Folder is in use by another chat|Another chat is currently working in this folder/i.test(document.querySelector('[data-pane-group="g1"]')?.innerText ?? "")`,
      ),
    30_000,
    150,
  );
  await waitFor(async () => !(await isPaneStreaming("g1")), 30_000, 150);
  const auditText = await ev(
    `fetch(window.works.apiBase + "/api/audit?limit=50", { headers: { Authorization: "Bearer " + window.works.token } }).then((r) => r.text())`,
  );
  const blockedFileExists = existsSync(blockedTarget);
  check(
    "4a: O-A backend menolak tulis conv-b dengan pesan UI + audit main_chat_busy_folder",
    g0Busy && oaBlockedUi && oaToolCallSawBusyError && /main_chat_busy_folder/.test(auditText) && !blockedFileExists,
    `g0Busy=${g0Busy} ui=${oaBlockedUi} toolResultBusy=${oaToolCallSawBusyError} audit=${/main_chat_busy_folder/.test(auditText)} fileExists=${blockedFileExists}`,
  );
  await shot("o-a-busy-folder-light-1280");
  await setTheme("dark");
  await shot("o-a-busy-folder-dark-1280");
  await ev(`document.querySelector('[data-pane-group="g0"] button[aria-label="Stop answer"]')?.click()`).catch(() => {});
  await waitFor(async () => !(await isPaneStreaming("g0")), 15_000, 150);

  const errs = await ev(`window.__errs ?? []`);
  check("5: tanpa galat runtime halaman tak tertangani", errs.length === 0, JSON.stringify(errs));
} catch (error) {
  check("skrip berjalan tanpa galat", false, String(error?.stack || error));
} finally {
  page?.close?.();
  mockLlm.close();
  killProcessTree(electron);
  await sleep(1500);
  try {
    if (slot) rmSync(slot, { recursive: true, force: true });
  } catch {
    /* abaikan */
  }
  try {
    rmSync(runRoot, { recursive: true, force: true });
  } catch {
    /* abaikan */
  }
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
