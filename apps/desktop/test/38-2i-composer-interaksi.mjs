/**
 * 38.2i bukti Electron: lebar composer (New chat, satu/dua panel, streaming, Bot) dan letak tombol mode; light + dark.
 *   node apps/desktop/test/38-2i-composer-interaksi.mjs docs/design/screenshots/38-2i-composer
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
const outDir = process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "38-2i-composer");
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-38-2i-"));
const seedScript = join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py");
if (existsSync(seedScript)) {
  execFileSync(python, ["-I", seedScript, "--data-dir", dataDir], { stdio: "pipe" });
}

// Server openai_compat lokal agar giliran berjalan deterministik tanpa API key nyata atau jaringan luar.
let releaseHold = null;
const mockLlm = createServer(async (req, res) => {
  if (req.method === "GET" && (req.url ?? "").includes("/models")) {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ object: "list", data: [{ id: "qwen-local-3417f", object: "model" }] }));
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
  const model = body.model || "qwen-local-3417f";
  if (!body.stream) {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({
      id: "chatcmpl-nonstream",
      object: "chat.completion",
      model,
      choices: [{ index: 0, message: { role: "assistant", content: "OK" }, finish_reason: "stop" }],
      usage: { prompt_tokens: 4, completion_tokens: 1 },
    }));
    return;
  }
  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  res.write(`data: ${JSON.stringify({ id: "chatcmpl-3417f", object: "chat.completion.chunk", model, choices: [{ index: 0, delta: { content: "Working..." }, finish_reason: null }] })}\n\n`);
  await new Promise((resolve) => {
    releaseHold = resolve;
    const timer = setTimeout(resolve, 10_000);
    res.once("close", () => {
      clearTimeout(timer);
      resolve();
    });
  });
  releaseHold = null;
  if (!res.destroyed && !res.writableEnded) {
    res.write(`data: ${JSON.stringify({ id: "chatcmpl-3417f", object: "chat.completion.chunk", model, choices: [{ index: 0, delta: { content: " Done." }, finish_reason: "stop" }], usage: { prompt_tokens: 4, completion_tokens: 4 } })}\n\n`);
    res.write("data: [DONE]\n\n");
    res.end();
  }
});
await new Promise((resolve) => mockLlm.listen(0, "127.0.0.1", resolve));
const mockPort = mockLlm.address().port;

execFileSync(
  python,
  ["-c", `
import os, sys
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
import provider_router
db.reset()
db.execute("UPDATE providers SET enabled = 0")
provider_router.upsert_provider("ollama", "openai_compat", "Ollama", f"http://127.0.0.1:${mockPort}/v1", None, True)
provider_router.upsert_model("qwen-local-3417f", "ollama", "qwen-local-3417f", {"tools": True})
for role in ("agent_step", "light", "balanced", "deep", "vision", "subagent", "default"):
    provider_router.set_role_route(role, ["qwen-local-3417f"])
db.close()
`],
  { stdio: "pipe", env: { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" } },
);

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
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? "OK   " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};

const shot = async (name) => {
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

async function openWorkspace({ theme, width, height, model, hash = "#/chat", sidebarRail = "0", sidebarWidth = "245" }) {
  await page.send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await ev(`(() => {
    window.__worksReloading = true;
    localStorage.setItem("works.theme", ${JSON.stringify(theme)});
    window.works.desktop.setTheme(${JSON.stringify(theme)});
    localStorage.setItem("works.uiSize", "default");
    localStorage.setItem("works.sidebarRail", ${JSON.stringify(sidebarRail)});
    localStorage.setItem("works.sidebarCollapsed", "0");
    localStorage.setItem("works.sidebarWidth", ${JSON.stringify(sidebarWidth)});
    ${model ? `localStorage.setItem("works.workspaceLayout.v1:umum", ${JSON.stringify(JSON.stringify(model))});` : ""}
    location.hash = ${JSON.stringify(hash)};
    location.reload();
  })()`);
  if (hash.startsWith("#/chat")) {
    await waitFor(
      () => ev(`!window.__worksReloading && document.readyState === "complete" && !!document.querySelector('[data-workspace-tab-bar]')`),
      25_000,
    );
    await waitForStableBox(page, "[data-workspace-tab-bar]");
  } else {
    await waitFor(() => ev(`!window.__worksReloading && document.readyState === "complete" && !!document.querySelector("main")`), 25_000);
  }
  await sleep(250);
}


const chatTab = (id, conv) => ({ id, kind: "chat", title: id, isPinned: false, color: null, status: "idle", providerId: "anthropic", ...(conv ? { conversationId: conv } : {}) });
const group = (id, tab) => ({ id, tabs: [tab], activeTabId: tab.id, recentTabIds: [tab.id] });
const single = (conv) => ({ version: 1, root: { type: "leaf", groupId: "g0" }, groups: { g0: group("g0", chatTab("t0", conv)) }, activeGroupId: "g0", preset: "1", filledGroupId: null });
const dual = (c0, c1) => ({
  version: 1,
  root: { type: "split", direction: "horizontal", ratios: [0.5, 0.5], children: [{ type: "leaf", groupId: "g0" }, { type: "leaf", groupId: "g1" }] },
  groups: { g0: group("g0", chatTab("t0", c0)), g1: group("g1", chatTab("t1", c1)) },
  activeGroupId: "g0", preset: "2x1", filledGroupId: null,
});
const info = (sel) => ev(`(() => { const s = document.querySelector(${JSON.stringify(sel)}); if (!s) return null; return { compact: s.dataset.compact, w: Math.round(s.getBoundingClientRect().width) }; })()`);
const measure = async (sel) => { await sleep(500); return info(sel); };
const click = async (sel) => {
  const p = await ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!p) return false;
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x: p.x, y: p.y, button: "left", clickCount: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: p.x, y: p.y, button: "left", clickCount: 1 });
  await sleep(300);
  return true;
};
const key = async (k, code, vk, modifiers = 0) => {
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: k, code, windowsVirtualKeyCode: vk, modifiers });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk, modifiers });
  await sleep(300);
};
const ph = (pane) => `${pane ? `[data-workspace-pane="${pane}"] ` : ""}.composer-shell:not([data-side-composer]) [data-composer-strip-placeholder]`;
const sh = (pane) => `${pane ? `[data-workspace-pane="${pane}"] ` : ""}.composer-shell:not([data-side-composer])`;

// shell + geometri: rasio lebar terhadap wadah, urutan kontrol, dan menu di dalam layar.
const read = (sel) => ev(`(() => {
  const s = document.querySelector(${JSON.stringify(sel)}); if (!s) return null;
  const w = s.parentElement, cs = getComputedStyle(w);
  const room = w.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const column = parseFloat(getComputedStyle(s).maxWidth);
  const box = (q) => { const e = s.querySelector(q); if (!e) return null; const r = e.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top) }; };
  return { compact: s.dataset.compact, w: Math.round(s.getBoundingClientRect().width), room: Math.round(room), column: Math.round(column),
    attach: box('[data-composer-controls] button'), mode: box('[data-mode-picker]'), model: box('[data-model-picker]'),
    send: box('button[type="submit"]'), overflow: document.documentElement.scrollWidth - innerWidth };
})()`);
const settled = async (sel) => { await sleep(500); return read(sel); };
const full = (m) => m && m.compact === "false" && Math.abs(m.w - Math.min(m.room, m.column)) <= 2 && m.overflow <= 0;
const modeNext = (m) => m?.mode && m.attach && m.mode.l - m.attach.r >= 0 && m.mode.l - m.attach.r <= 8 && (!m.model || m.model.l > m.mode.r);
const expectFull = async (name, sel = sh()) => {
  const m = await settled(sel);
  check(`${name}: 100%`, full(m), JSON.stringify(m));
  return m;
};
const api = (path, method = "GET", body) => ev(`(async () => {
  const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" }${body ? `, body: ${JSON.stringify(JSON.stringify(body))}` : ""} });
  return { status: r.status, body: await r.json().catch(() => null) };
})()`);
const many = (conv) => {
  const m = single(conv);
  m.groups.g0.tabs.push(chatTab("t1", null), chatTab("t2", null), chatTab("t3", null));
  return m;
};

try {
  page = await waitForPage(port, { timeout: 90_000 });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const conv = (await api("/api/conversations?limit=10")).body;
  const convIds = (conv.conversations ?? conv.items ?? conv).map((c) => c.id);
  const bots = (await api("/api/bots")).body;
  const bot = (bots.bots ?? bots.items ?? bots)?.[0];
  const ready = () => waitFor(() => ev(`!!document.querySelector('.composer-shell [data-mode-picker], .composer-shell')`), 15_000);
  const blur = () => click("[data-workspace-tab-bar]");
  const focusBox = async () => { await ev(`document.querySelector('.composer-shell [data-composer-input]').focus()`); await sleep(200); };

  for (const theme of ["light", "dark"]) {
    for (const width of [1280, 1600, 720]) {
      const tag = `${theme}-${width}`;
      console.log(`\n=== ${tag} ===`);
      const open = async (model, panes = 1) => {
        await openWorkspace({ theme, width, height: 800, model, sidebarRail: width < 900 ? "1" : "0" });
        await waitFor(() => ev(`document.querySelectorAll(".composer-shell").length === ${panes}`), 15_000);
        await sleep(400);
      };

      await open(single(null));
      await blur();
      let m = await expectFull(`${tag} New chat`);
      check(`${tag} New chat: mode di kanan lampiran (lipat)`, modeNext(m), JSON.stringify(m));
      await shot(`${tag}-1-new-chat`);
      await click(ph());
      m = await expectFull(`${tag} New chat mengetik`);
      check(`${tag} New chat: mode di kanan lampiran (terbuka)`, modeNext(m), JSON.stringify(m));

      await open(single(convIds[0]));
      await blur();
      await expectFull(`${tag} satu panel satu tab`);
      await open(many(convIds[0]));
      await blur();
      m = await expectFull(`${tag} satu panel banyak tab`);
      check(`${tag} percakapan: mode di kanan lampiran`, modeNext(m), JSON.stringify(m));
      check(`${tag} banyak tab terpasang`, await ev(`document.querySelectorAll('[data-workspace-tab-bar] [role="tab"]').length >= 4`));
      await shot(`${tag}-2-satu-panel-banyak-tab`);

      await open(dual(convIds[0], convIds[1]), 2);
      await blur();
      const idle = await settled(sh("g0"));
      const narrowIdle = idle && Math.abs(idle.w - Math.min(idle.room, idle.column)) <= 2 && idle.overflow <= 0;
      check(`${tag} dua panel diam: ringkas 70% (panel sempit terisi penuh)`, idle?.compact === "true" && narrowIdle, JSON.stringify(idle));
      check(`${tag} dua panel: mode di kanan lampiran`, modeNext(idle) || (idle?.mode && idle.attach && idle.mode.t > idle.attach.t), JSON.stringify(idle));
      await shot(`${tag}-3-dua-panel`);
      await click(ph("g0"));
      await page.send("Input.insertText", { text: "Make it shorter" });
      const typing = await settled(sh("g0"));
      check(`${tag} dua panel mengetik: 100%`, full(typing), JSON.stringify(typing));
      await shot(`${tag}-4-dua-panel-mengetik`);
    }

    console.log(`\n=== ${theme} keyboard, menu, streaming, Full access, Bot ===`);
    const open = async (model) => { await openWorkspace({ theme, width: 1280, height: 800, model }); await ready(); await sleep(400); };
    await open(single(convIds[0]));
    await click(ph());
    await ev(`document.querySelector('.composer-shell [data-composer-controls] button').focus()`);
    const order = [];
    for (let i = 0; i < 4; i++) {
      order.push(await ev(`document.activeElement?.getAttribute("aria-label") ?? ""`));
      await key("Tab", "Tab", 9);
    }
    check(`${theme} urutan Tab: lampiran, mode, model, suara`, /attach/i.test(order[0]) && order[1].startsWith("Work mode") && order[2].startsWith("Model") && order[3] === "Voice input", JSON.stringify(order));

    await click("[data-mode-picker]");
    const menu = await ev(`(() => { const e = document.querySelector('[role="menu"]'); if (!e) return null; const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, w: innerWidth }; })()`);
    check(`${theme} menu mode tidak terpotong`, menu && menu.l >= 0 && menu.r <= menu.w && menu.t >= 0, JSON.stringify(menu));
    await shot(`${theme}-5-menu-mode`);
    await key("Escape", "Escape", 27);

    await focusBox();
    await page.send("Input.insertText", { text: "/" });
    await sleep(400);
    const slash = await ev(`(() => { const l = document.querySelector('.composer-shell [role="listbox"]'); if (!l) return null; return { w: l.getBoundingClientRect().width, shell: l.closest('.composer-shell').getBoundingClientRect().width }; })()`);
    check(`${theme} menu / selebar kotak`, slash && Math.abs(slash.w - slash.shell) <= 2, JSON.stringify(slash));
    await key("Backspace", "Backspace", 8);

    await page.send("Input.insertText", { text: "Halo" });
    await sleep(250);
    await key("Enter", "Enter", 13);
    const running = await waitFor(() => ev(`!!document.querySelector('.composer-shell button[aria-label="Stop answer"]')`), 10_000);
    check(`${theme} giliran berjalan tertangkap`, running);
    await expectFull(`${theme} streaming`);
    await shot(`${theme}-6-streaming`);
    releaseHold?.();
    await sleep(800);

    const put = await api(`/api/conversations/${convIds[1]}/mode`, "PUT", { mode: "full_access" });
    await open(single(convIds[1]));
    await blur();
    const fa = await expectFull(`${theme} Full access`);
    const label = await ev(`document.querySelector('[data-mode-picker]')?.textContent`);
    check(`${theme} Full access di kanan lampiran`, put.status === 200 && label === "Full access" && modeNext(fa), JSON.stringify({ put: put.status, label }));
    await shot(`${theme}-7-full-access`);
    await api(`/api/conversations/${convIds[1]}/mode`, "PUT", { mode: "manual" });

    if (bot) {
      const model = single(null);
      model.groups.g0.tabs = [{ id: "t0", kind: "bot-chat", title: bot.name, isPinned: false, color: null, status: "idle", botId: bot.id }];
      await open(model);
      await blur();
      const b = await expectFull(`${theme} layar pertama Bot`);
      check(`${theme} Bot: mode di kanan lampiran`, modeNext(b), JSON.stringify(b));
      await shot(`${theme}-8-bot`);
    } else check(`${theme} seed punya Bot`, false);
  }
} catch (error) {
  console.error(error);
  check("skrip tidak galat", false, String(error));
} finally {
  releaseHold?.();
  mockLlm.close();
  try { page?.close?.(); } catch {}
  killProcessTree(electron);
  try { rmSync(dataDir, { recursive: true, force: true }); } catch {}
  const bad = results.filter((r) => !r.ok).length;
  console.log(`\nTotal cek: ${results.length}, gagal: ${bad}`);
  process.exit(bad ? 1 : 0);
}
