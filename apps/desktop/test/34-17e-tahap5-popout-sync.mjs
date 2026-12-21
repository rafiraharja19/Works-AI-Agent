/**
 * Uji E2E Electron 34.17e tahap 5:
 *   a. Sinkronisasi /chat?c= (replace saat pindah pane aktif, pane tidak aktif tidak mengubah URL, deep link membuka di pane aktif).
 *   b. Pop out pane chat -> pane asal dormant dengan "Open in window", jendela pop out menampilkan percakapan;
 *      konflik stream HTTP 409 (`conversation_busy`) dari backend nyata menampilkan pesan sibuk berbahasa Inggris jelas.
 *   c. `send_to_main` dari side chat saat percakapan induk berada di pane split tidak aktif -> kartu tampil di pane induk,
 *      bukan pane aktif lain.
 *   d. 0 horizontal overflow di 1280x800 dan 720x800, mode terang dan gelap.
 *
 * Memakai folder data SEMENTARA terisolasi (`WORKS_DATA_DIR`) dan provider `openai_compat` lokal di `127.0.0.1`.
 * Tidak pernah menyentuh `%APPDATA%\Works\works.db` atau Windows Credential Manager.
 *   node apps/desktop/test/34-17e-tahap5-popout-sync.mjs [folder-screenshot]
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort, killProcessTree, waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "34-17e-tahap5");
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const runRoot = mkdtempSync(join(tmpdir(), "works-3417e-t5-"));
const dataDir = join(runRoot, "data");
const workDir = join(runRoot, "workspace");
mkdirSync(dataDir, { recursive: true });
mkdirSync(workDir, { recursive: true });

// 1. Server LLM lokal 127.0.0.1 (protokol OpenAI-compat SSE nyata)
let releaseHold = null;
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
        id: "chatcmpl-t5",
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
      id: "chatcmpl-t5",
      object: "chat.completion.chunk",
      model,
      choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
      usage: { prompt_tokens: 12, completion_tokens: chunks.length * 3 },
    })}\n\n`,
  );
  res.write("data: [DONE]\n\n");
  res.end();
}

const mockLlm = createServer(async (req, res) => {
  const url = req.url ?? "/";
  if (req.method === "GET" && url.includes("/models")) {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ object: "list", data: [{ id: "qwen-local-t5", object: "model" }] }));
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
  const model = body.model || "qwen-local-t5";
  const lastUser = extractLastUserText(Array.isArray(body.messages) ? body.messages : []);

  if (!body.stream) {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        id: "chatcmpl-nonstream",
        object: "chat.completion",
        model,
        choices: [{ index: 0, message: { role: "assistant", content: "OK" }, finish_reason: "stop" }],
        usage: { prompt_tokens: 8, completion_tokens: 2 },
      }),
    );
    return;
  }

  try {
    if (/HOLD_STREAM_409/i.test(lastUser)) {
      res.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      });
      res.write(
        `data: ${JSON.stringify({
          id: "chatcmpl-hold",
          object: "chat.completion.chunk",
          model,
          choices: [{ index: 0, delta: { content: "Holding stream active..." }, finish_reason: null }],
        })}\n\n`,
      );
      await new Promise((resolve) => {
        releaseHold = resolve;
        setTimeout(resolve, 15_000);
        res.once("close", resolve);
      });
      releaseHold = null;
      if (!res.destroyed && !res.writableEnded) {
        res.write(
          `data: ${JSON.stringify({
            id: "chatcmpl-hold",
            object: "chat.completion.chunk",
            model,
            choices: [{ index: 0, delta: { content: " Done." }, finish_reason: "stop" }],
            usage: { prompt_tokens: 10, completion_tokens: 6 },
          })}\n\n`,
        );
        res.write("data: [DONE]\n\n");
        res.end();
      }
      return;
    }

    await streamTextChunks(res, model, ["Tahap 5 verified response: ", "55."], 40);
  } catch {
    if (!res.writableEnded) res.end();
  }
});

await new Promise((resolve) => mockLlm.listen(0, "127.0.0.1", resolve));
const mockPort = mockLlm.address().port;
console.log(`mock openai_compat LLM: http://127.0.0.1:${mockPort}/v1`);

// 2. Seed DB sementara terisolasi
const seedScript = `
import json, os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db, chat_data, audit
import provider_router
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()

db.execute("UPDATE providers SET enabled = 0")
provider_router.upsert_provider("ollama", "openai_compat", "Ollama", f"http://127.0.0.1:${mockPort}/v1", None, True)
provider_router.upsert_model("qwen-local-t5", "ollama", "qwen-local-t5", {"tools": True})
for role in ("agent_step", "light", "balanced", "deep", "vision", "subagent", "default"):
    provider_router.set_role_route(role, ["qwen-local-t5"])

work_dir = os.path.realpath(${JSON.stringify(workDir)})
audit.add_folder(work_dir, "readwrite")

def seed_conv(title, intro):
    c = db.insert("conversations", {"title": title, "work_mode": "manual"})
    u = db.insert("messages", {"conversation_id": c["id"], "role": "user", "content": f"Open {title}"})
    a = db.insert("messages", {"conversation_id": c["id"], "role": "assistant", "content": intro, "parent_id": u["id"]})
    db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (a["id"], c["id"]))
    return c, a

conv_a, ans_a = seed_conv("Parent Alpha", "Alpha ready for side chat handoff.")
conv_b, _ = seed_conv("Other Beta", "Beta active workspace pane.")
conv_c, _ = seed_conv("Deep Link Gamma", "Gamma deep link conversation.")
db.close()
print(json.dumps({"a": conv_a["id"], "ansA": ans_a["id"], "b": conv_b["id"], "c": conv_c["id"]}))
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
console.log(`seeded DB: a=${ids.a}, b=${ids.b}, c=${ids.c}`);

// 3. Ambil slot Electron (slot1 / slot2 / slot3)
const slotRoot = "C:/Users/user/AppData/Local/Temp/orch/electron-slots";
mkdirSync(slotRoot, { recursive: true });
let slot = null;
while (!slot) {
  for (const s of ["slot1", "slot2", "slot3"]) {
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
    console.log("slot Electron penuh, tunggu 15 dtk...");
    await sleep(15_000);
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
let popoutPage;
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? "OK   " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const ev = (expr, target = page) => target.evaluate(expr);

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
  await sleep(300);
}

async function setTheme(theme) {
  await ev(`(() => {
    localStorage.setItem("works.theme", ${JSON.stringify(theme)});
    document.documentElement.setAttribute("data-theme", ${JSON.stringify(theme)});
    document.documentElement.style.colorScheme = ${JSON.stringify(theme === "dark" ? "dark" : "light")};
    window.works?.desktop?.setTheme?.(${JSON.stringify(theme)});
  })()`);
  await sleep(300);
  return ev(`({ theme: document.documentElement.dataset.theme, bg: getComputedStyle(document.body).backgroundColor })`);
}

async function shot(name, target = page) {
  if (target === page) {
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 10, y: 400, button: "none", buttons: 0, clickCount: 0 });
  }
  await sleep(300);
  const { data } = await target.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
  const overflow = await ev(`document.documentElement.scrollWidth - window.innerWidth`, target);
  console.log(`  shot ${name}.png (overflow=${overflow}px)`);
  return overflow;
}

async function findTarget(matchFn, timeout = 20_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const found = list.find(matchFn);
      if (found) return found;
    } catch {
      /* ulang */
    }
    await sleep(200);
  }
  return null;
}

function makeSplit2x1(leftConv, leftTitle, rightConv, rightTitle, activeGroupId = "g0") {
  return {
    version: 1,
    activeGroupId,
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
        tabs: [{ id: "t0", kind: "chat", title: leftTitle, conversationId: leftConv, status: "idle", isPinned: false, color: null }],
      },
      g1: {
        id: "g1",
        activeTabId: "t1",
        recentTabIds: ["t1"],
        tabs: [{ id: "t1", kind: "chat", title: rightTitle, conversationId: rightConv, status: "idle", isPinned: false, color: null }],
      },
    },
  };
}

try {
  page = await waitForPage(port, { timeout: 90_000 });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await setViewport(1280, 800);
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await ev(`(window.__errs = [], addEventListener("error", (e) => window.__errs.push(String(e.message))), addEventListener("unhandledrejection", (e) => window.__errs.push(String(e.reason))))`);

  // ==== A. Sinkronisasi /chat?c= (replace) & deep link ====
  console.log("\n== A: /chat?c= sync (replace) & deep link ==");
  await setTheme("light");
  const startUrl = await ev(`location.href`);
  await ev(`localStorage.setItem("works.workspaceLayout.v1", ${JSON.stringify(JSON.stringify(makeSplit2x1(ids.a, "Parent Alpha", ids.b, "Other Beta", "g0")))})`);
  console.log("  A startUrl:", startUrl, "storedKeys:", await ev(`Object.keys(JSON.parse(localStorage.getItem("works.workspaceLayout.v1") || "{}").groups || {})`));
  await ev(`location.hash = "#/chat"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const twoPanes = await waitFor(() => ev(`document.querySelectorAll('[data-pane-group] [data-composer-input]').length === 2`), 30_000);
  console.log("  A afterReload url:", await ev(`location.href`), "twoPanes:", Boolean(twoPanes), "groups:", await ev(`Object.keys(JSON.parse(localStorage.getItem("works.workspaceLayout.v1") || "{}").groups || {})`));
  await waitFor(() => ev(`location.hash.includes(${JSON.stringify(ids.a)})`), 15_000);
  const histBefore = await ev(`history.length`);

  await ev(`document.querySelector('[data-pane-group="g1"]')?.click()`);
  const syncedToB = await waitFor(() => ev(`location.hash.includes(${JSON.stringify(ids.b)})`), 10_000);
  const histAfter = await ev(`history.length`);
  const a1Diag = await ev(`({ hash: location.hash, active: JSON.parse(localStorage.getItem("works.workspaceLayout.v1") || "{}").activeGroupId, domActive: document.querySelector('[data-pane-group="g1"]')?.getAttribute("data-active-pane"), errs: window.__errs })`);
  check(
    "A1: pindah pane aktif ke g1 memperbarui /chat?c= memakai replace",
    Boolean(syncedToB) && histAfter === histBefore,
    `synced=${syncedToB} hist=${histBefore}->${histAfter} diag=${JSON.stringify(a1Diag)}`,
  );

  // Deep link /chat?c=ids.c membuka di pane aktif (g1) tanpa menghapus g0 (ids.a)
  await ev(`location.hash = "#/chat?c=${ids.c}"`);
  const deepOk = await waitFor(
    () =>
      ev(`(() => {
        const raw = localStorage.getItem("works.workspaceLayout.v1");
        const m = raw ? JSON.parse(raw) : null;
        if (!m) return false;
        const g0HasA = m.groups.g0?.tabs?.some((t) => t.conversationId === ${JSON.stringify(ids.a)});
        const g1HasC = m.groups.g1?.tabs?.some((t) => t.conversationId === ${JSON.stringify(ids.c)});
        return m.activeGroupId === "g1" && g0HasA && g1HasC;
      })()`),
    15_000,
  );
  const a2Diag = await ev(`({ hash: location.hash, active: JSON.parse(localStorage.getItem("works.workspaceLayout.v1") || "{}").activeGroupId, g0: JSON.parse(localStorage.getItem("works.workspaceLayout.v1") || "{}").groups?.g0?.tabs?.map(t=>t.conversationId), g1: JSON.parse(localStorage.getItem("works.workspaceLayout.v1") || "{}").groups?.g1?.tabs?.map(t=>t.conversationId) })`);
  check("A2: deep link /chat?c=<id> membuka di pane aktif tanpa merusak pane lain", Boolean(deepOk), JSON.stringify(a2Diag));

  // ==== B. Pop out chat tab -> dormant "Open in window" + 409 busy ====
  console.log("\n== B: Pop out chat tab + dormant + 409 busy ==");
  await ev(`localStorage.setItem("works.workspaceLayout.v1", ${JSON.stringify(JSON.stringify(makeSplit2x1(ids.a, "Parent Alpha", ids.b, "Other Beta", "g0")))})`);
  await ev(`location.hash = "#/chat"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelectorAll('[data-pane-group] [data-composer-input]').length === 2`), 30_000);

  // Klik kanan tab g0 -> Pop out to window
  const tabRect = await ev(`(() => {
    const el = document.querySelector('[data-pane-group="g0"] [data-tab-id="t0"]');
    const r = el?.getBoundingClientRect();
    return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
  })()`);
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x: tabRect.x, y: tabRect.y, button: "right", buttons: 2, clickCount: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: tabRect.x, y: tabRect.y, button: "right", buttons: 0, clickCount: 1 });
  const popOutReady = await waitFor(() => ev(`Boolean(document.querySelector('[data-tab-ctx-pop-out]'))`), 10_000);
  if (popOutReady) await ev(`document.querySelector('[data-tab-ctx-pop-out]')?.click()`);

  const dormantOk = await waitFor(
    () =>
      ev(`(() => {
        const host = document.querySelector('[data-pane-group="g0"] [data-workspace-dormant="chat"]');
        return Boolean(host && /Open in window/i.test(host.innerText));
      })()`),
    15_000,
  );
  const popoutTarget = await findTarget((t) => t.type === "page" && String(t.url).includes("side-chat-window"), 15_000);
  check("B1: pop out membuat pane asal dormant dengan tautan 'Open in window' & membuka jendela pop out", Boolean(dormantOk) && Boolean(popoutTarget));

  if (popoutTarget) {
    popoutPage = await connectPage(port, { urlIncludes: "side-chat-window" });
    await waitFor(() => ev(`Boolean(document.querySelector('[data-chat-popout-window] [data-composer-input]'))`, popoutPage), 25_000);
    const popoutHasText = await ev(`/Alpha ready for side chat handoff/i.test(document.body.innerText)`, popoutPage);
    check("B2: jendela pop out memuat percakapan nyata dari backend", Boolean(popoutHasText));

    // Konflik stream 409 nyata: mulai stream dari API lalu kirim dari jendela pop out
    const holdPromise = ev(`(async () => {
      const fd = new FormData();
      fd.append("conversation_id", ${JSON.stringify(ids.a)});
      fd.append("message", "HOLD_STREAM_409 keep stream busy");
      fd.append("user_name", "User");
      const res = await fetch(window.works.apiBase + "/api/chat/stream", {
        method: "POST",
        headers: { Authorization: "Bearer " + window.works.token },
        body: fd,
      });
      await res.text();
      return res.status;
    })()`);
    await waitFor(() => Boolean(releaseHold), 10_000, 100);

    // Kirim kedua dari jendela pop out -> wajib menerima 409 conversation_busy dan menampilkan banner sibuk jelas
    const status409 = await ev(`(async () => {
      const fd = new FormData();
      fd.append("conversation_id", ${JSON.stringify(ids.a)});
      fd.append("message", "Concurrent send should get 409");
      fd.append("user_name", "User");
      const res = await fetch(window.works.apiBase + "/api/chat/stream", {
        method: "POST",
        headers: { Authorization: "Bearer " + window.works.token },
        body: fd,
      });
      const body = await res.json().catch(() => ({}));
      return { status: res.status, code: body?.detail?.code ?? null };
    })()`, popoutPage);

    await ev(`(() => {
      const editor = document.querySelector('[data-chat-popout-window] [data-composer-input]');
      editor?.focus();
    })()`, popoutPage);
    await popoutPage.send("Input.insertText", { text: "Try while busy" });
    await sleep(100);
    await ev(`document.querySelector('[data-chat-popout-window] button[aria-label="Send"]')?.click()`, popoutPage);
    const busyBanner = await waitFor(
      () => ev(`document.querySelector('[data-chat-popout-window] [data-conversation-busy]')?.innerText ?? ""`, popoutPage),
      10_000,
      100,
    );
    check(
      "B3: konflik stream mengembalikan HTTP 409 conversation_busy & menampilkan pesan sibuk di UI",
      status409.status === 409 && status409.code === "conversation_busy" && /still running/i.test(busyBanner ?? ""),
      `http=${JSON.stringify(status409)} banner=${JSON.stringify(busyBanner)}`,
    );

    releaseHold?.();
    await holdPromise.catch(() => {});
  }

  // Screenshot state dormant (terang & gelap, 1280x800 & 720x800)
  const lightTheme = await setTheme("light");
  await setViewport(1280, 800);
  const ovL1280 = await shot("popout-dormant-light-1280");
  await setViewport(720, 800);
  const ovL720 = await shot("popout-dormant-light-720");

  const darkTheme = await setTheme("dark");
  await setViewport(1280, 800);
  const ovD1280 = await shot("popout-dormant-dark-1280");
  await setViewport(720, 800);
  const ovD720 = await shot("popout-dormant-dark-720");
  check(
    "D1: tema terang & gelap berganti nyata tanpa horizontal overflow (1280x800 & 720x800)",
    lightTheme.theme === "light" &&
      darkTheme.theme === "dark" &&
      lightTheme.bg !== darkTheme.bg &&
      ovL1280 <= 0 &&
      ovL720 <= 0 &&
      ovD1280 <= 0 &&
      ovD720 <= 0,
    `ov=[${ovL1280},${ovL720},${ovD1280},${ovD720}]`,
  );

  // Tutup jendela pop out -> pane asal bangun kembali
  if (popoutPage) {
    await popoutPage.send("Page.close").catch(() => {});
    popoutPage.close?.();
    popoutPage = null;
  }
  const wokeUp = await waitFor(
    () => ev(`Boolean(document.querySelector('[data-pane-group="g0"] [data-composer-input]'))`),
    15_000,
  );
  check("B4: menutup jendela pop out membangunkan kembali pane asal", Boolean(wokeUp));

  // ==== C. send_to_main dari side chat saat induk ada di pane split tidak aktif ====
  console.log("\n== C: send_to_main ke pane induk tidak aktif ==");
  const sideCreated = await ev(`(async () => {
    const res = await fetch(window.works.apiBase + "/api/conversations/${ids.a}/side-chats", {
      method: "POST",
      headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" },
      body: JSON.stringify({ anchor_message_id: ${JSON.stringify(ids.ansA)}, messages: [], title: "Side Handoff" }),
    });
    const data = await res.json();
    return data.side_chat?.id ?? null;
  })()`);
  const splitWithSide = makeSplit2x1(ids.a, "Parent Alpha", ids.b, "Other Beta", "g1");
  splitWithSide.groups.g1.tabs.push({
    id: "t-side",
    kind: "side-chat",
    title: "Side Handoff",
    conversationId: ids.a,
    sideChatId: sideCreated,
    status: "idle",
    isPinned: false,
    color: null,
  });
  splitWithSide.groups.g1.activeTabId = "t-side";
  splitWithSide.groups.g1.recentTabIds.push("t-side");

  await setViewport(1280, 800);
  await setTheme("light");
  await ev(`localStorage.setItem("works.workspaceLayout.v1", ${JSON.stringify(JSON.stringify(splitWithSide))})`);
  await ev(`location.hash = "#/chat"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`Boolean(document.querySelector('[data-pane-group="g0"] [data-composer-input]')) && Boolean(document.querySelector('[data-side-chat-tab-pane]'))`), 30_000);

  // Buat proposal manual lalu tekan Send di SideProposalCard
  await ev(`(async () => {
    await fetch(window.works.apiBase + "/api/conversations/${ids.a}/side-chats/${sideCreated}/proposals", {
      method: "POST",
      headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Handoff Alpha Card", content: "Delivered to inactive parent pane." }),
    });
  })()`);
  await page.send("Page.reload");
  await waitFor(() => ev(`Boolean(document.querySelector('[data-side-proposal]'))`), 25_000);
  await ev(`(() => {
    const btns = [...document.querySelectorAll('[data-side-proposal] button')];
    btns.find((b) => b.textContent?.trim() === "Send")?.click();
  })()`);

  const cardInParent = await waitFor(
    () => ev(`Boolean(document.querySelector('[data-pane-group="g0"] [data-from-side-chat]')) && /Delivered to inactive parent pane/i.test(document.querySelector('[data-pane-group="g0"]')?.innerText ?? "")`),
    15_000,
  );
  const notInOther = await ev(`!document.querySelector('[data-pane-group="g1"] [data-from-side-chat]') && !/Delivered to inactive parent pane/i.test(document.querySelector('[data-pane-group="g1"]')?.innerText ?? "")`);
  const c1Diag = await ev(`({ g0Cards: document.querySelectorAll('[data-pane-group="g0"] [data-from-side-chat]').length, g1Cards: document.querySelectorAll('[data-pane-group="g1"] [data-from-side-chat]').length, g0Text: (document.querySelector('[data-pane-group="g0"]')?.innerText || "").slice(0, 260) })`);
  check(
    "C1: send_to_main menampilkan kartu di pane induk (g0 tidak aktif), bukan di pane aktif (g1)",
    Boolean(cardInParent) && Boolean(notInOther),
    `inParent=${Boolean(cardInParent)} notInOther=${Boolean(notInOther)} ${JSON.stringify(c1Diag)}`,
  );

  await shot("send-to-main-light-1280");
  await setTheme("dark");
  await shot("send-to-main-dark-1280");
} catch (error) {
  check("skrip E2E berjalan tanpa galat", false, String(error?.stack || error));
} finally {
  popoutPage?.close?.();
  page?.close?.();
  releaseHold?.();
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
