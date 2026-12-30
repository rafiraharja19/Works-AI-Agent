/**
 * 38.2m bukti Electron: bentuk composer dan pemilih project di New chat (backend asli, model tiruan); light + dark.
 *   node apps/desktop/test/38-2m-composer-interaksi.mjs docs/design/screenshots/composer-new-chat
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
const outDir = process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "composer-new-chat");
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-38-2m-"));
const seedScript = join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py");
if (existsSync(seedScript)) {
  execFileSync(python, ["-I", seedScript, "--data-dir", dataDir], { stdio: "pipe" });
}

// Folder project contoh (sementara, dihapus di akhir).
const projectRoot = join(repoRoot, ".tmp-works-data", "projects-38-2m"); // di luar AppData: folder di sana dilindungi

// Server openai_compat lokal agar giliran berjalan deterministik tanpa API key nyata atau jaringan luar.
let releaseHold = null;
const sent = []; // badan permintaan ke model tiruan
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
  sent.push(JSON.stringify(body));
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
from store import audit
for name in ("Toko", "Blog", "Lama"):
    folder = os.path.join(${JSON.stringify(projectRoot)}, name)
    os.makedirs(folder, exist_ok=True)
    audit.add_folder(folder, "readwrite")
os.rmdir(os.path.join(${JSON.stringify(projectRoot)}, "Lama"))  # contoh folder hilang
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
const api = (path) => ev(`(async () => {
  const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { headers: { Authorization: "Bearer " + window.works.token } });
  return { status: r.status, body: await r.json().catch(() => null) };
})()`);
// Klik sungguhan di tengah elemen yang cocok (selector + teks opsional).
const click = async (selector, text = "") => {
  const p = await waitFor(() => ev(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(selector)})].find((n) => n.textContent.includes(${JSON.stringify(text)})); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`), 10_000);
  if (!p) return false;
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x: p.x, y: p.y, button: "left", clickCount: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: p.x, y: p.y, button: "left", clickCount: 1 });
  await sleep(350);
  return true;
};
const state = () => ev(`(() => {
  const shells = [...document.querySelectorAll(".composer-shell:not([data-side-composer])")];
  const s = shells[0]; if (!s) return null;
  const strip = document.querySelector("[data-composer-strip] [role=group]");
  const box = (e) => e && e.getBoundingClientRect();
  const send = s.querySelector('button[type="submit"]');
  return {
    composer: s.dataset.composerState, radius: getComputedStyle(s).borderTopLeftRadius, send: send ? Math.round(box(send).width) : 0,
    strips: document.querySelectorAll("[data-composer-strip]").length, stripText: strip?.textContent ?? "",
    under: strip ? Math.round(box(strip).bottom - box(s).bottom) : 0, narrower: strip ? Math.round(box(s).width - box(strip).width) : 0,
    theme: document.documentElement.dataset.theme, bg: getComputedStyle(document.body).backgroundColor,
    overflow: document.documentElement.scrollWidth - innerWidth,
  };
})()`);
const menuBox = () => ev(`(() => { const l = document.querySelector('[role="listbox"][aria-label="Projects"]'); if (!l) return null; const r = l.parentElement.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: innerWidth, h: innerHeight, text: l.textContent }; })()`);

try {
  page = await waitForPage(port, { timeout: 90_000 });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const listed = (await api("/api/conversations?limit=10")).body;
  const convIds = (listed.conversations ?? listed.items ?? listed).map((c) => c.id);
  const bots = (await api("/api/bots")).body;
  const bot = (bots.bots ?? bots.items ?? bots)?.[0];
  const recent = (await api("/api/work-folders/recent")).body;
  check("API folder terakhir: Toko, Blog, Lama (hilang)", recent?.folders?.length === 3 && recent.folders.filter((f) => f.missing).length === 1, JSON.stringify(recent));
  const backgrounds = {};

  const open = async (theme, width, model, panes = 1) => {
    await openWorkspace({ theme, width, height: 800, model, sidebarRail: width < 900 ? "1" : "0" });
    await waitFor(() => ev(`document.querySelectorAll(".composer-shell").length === ${panes}`), 15_000);
    await sleep(500);
  };

  for (const theme of ["light", "dark"]) {
    for (const width of [1280, 720]) {
      const tag = `${theme}-${width}`;
      console.log(`\n=== ${tag} ===`);
      await open(theme, width, single(null));
      let s = await state();
      backgrounds[theme] = s?.bg;
      check(`${tag} tema terpasang`, s?.theme === theme, JSON.stringify(s));
      check(`${tag} New chat: terbuka, radius 28, Send 36, strip di bawah dan lebih sempit`, s.composer === "open" && s.radius === "28px" && s.send === 36 && s.under > 0 && s.narrower >= 24 && s.overflow <= 0, JSON.stringify(s));
      check(`${tag} strip: Select project + This computer, tanpa Plugins/Skills`, s.stripText.includes("Select project") && s.stripText.includes("This computer") && !/Plugins|Skills/.test(s.stripText), s.stripText);
      await shot(`${tag}-1-new-chat`);

      await click("[data-composer-strip] button");
      const menu = await waitFor(async () => { const m = await menuBox(); return m?.text.includes("Toko") ? m : null; });
      check(`${tag} menu terbuka utuh di layar, folder hilang diberi alasan`, menu && menu.l >= 0 && menu.r <= menu.w && menu.t >= 0 && menu.b <= menu.h && menu.text.includes("Folder not found"), JSON.stringify(menu));
      await shot(`${tag}-2-menu`);

      await click('[role="option"]', "Blog");
      s = await state();
      check(`${tag} folder terpilih tampil di strip`, s.stripText.includes("Blog") && !(await menuBox()), s.stripText);
      await shot(`${tag}-3-terpilih`);

      await open(theme, width, dual(null, null), 2);
      s = await state();
      check(`${tag} dua panel: dua strip, tanpa gulir mendatar`, s.strips === 2 && s.overflow <= 0, JSON.stringify(s));
      await shot(`${tag}-4-dua-panel`);

      // Giliran pertama sungguhan di folder pilihan.
      await open(theme, width, single(null));
      await click("[data-composer-strip] button");
      await click('[role="option"]', "Toko");
      await ev(`document.querySelector('.composer-shell [data-composer-input]').focus()`);
      await page.send("Input.insertText", { text: "List the files" });
      await sleep(300);
      const before = sent.length;
      await click('.composer-shell button[type="submit"]');
      await waitFor(() => sent.length > before);
      await sleep(800);
      releaseHold?.();
      const conv = await waitFor(async () => {
        const all = (await api("/api/conversations?limit=1")).body;
        return (all.conversations ?? all.items ?? all)[0];
      });
      const folder = (await api(`/api/conversations/${conv.id}/work-folder`)).body;
      check(`${tag} server menyimpan folder Toko untuk percakapan baru`, JSON.stringify(folder).includes("Toko"), JSON.stringify(folder));
      check(`${tag} model menerima folder Toko pada giliran pertama`, sent.slice(before).some((b) => b.includes("Toko")));
      await sleep(1200);
      await click("[data-workspace-tab-bar]");
      await sleep(500);
      s = await state();
      check(`${tag} percakapan: strip hilang, composer melipat`, s.strips === 0 && s.composer === "collapsed" && s.overflow <= 0, JSON.stringify(s));
      if (width >= 900) {
        await click('[data-rail-toggle][aria-label="Show session rail"]');
        await click("button", "Environment");
        await sleep(500);
        check(`${tag} kartu Environment memuat Toko`, await waitFor(() => ev(`[...document.querySelectorAll("button, span, p, div")].some((n) => n.childElementCount === 0 && n.textContent === "Toko" && n.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && n.getBoundingClientRect().height > 0)`), 8_000));
        await shot(`${tag}-5b-environment`);
        await click('[data-rail-toggle][aria-label="Hide session rail"]');
      }
      await shot(`${tag}-5-percakapan-lipat`);
      await click(".composer-shell [data-composer-strip-placeholder]");
      s = await state();
      check(`${tag} percakapan: composer terbuka`, s.composer === "open", JSON.stringify(s));
      await shot(`${tag}-6-percakapan-terbuka`);

      if (bot) {
        const model = single(null);
        model.groups.g0.tabs = [{ id: "t0", kind: "bot-chat", title: bot.name, isPinned: false, color: null, status: "idle", botId: bot.id }];
        await open(theme, width, model);
        s = await state();
        check(`${tag} Bot: terbuka tanpa baris pilihan`, s.composer === "open" && s.strips === 0 && s.overflow <= 0, JSON.stringify(s));
        await shot(`${tag}-7-bot`);
      } else check(`${tag} seed punya Bot`, false);
    }
  }
  check("latar terang dan gelap berbeda", backgrounds.light && backgrounds.light !== backgrounds.dark, JSON.stringify(backgrounds));
} catch (error) {
  console.error(error);
  check("skrip tidak galat", false, String(error));
} finally {
  releaseHold?.();
  mockLlm.close();
  try { page?.close?.(); } catch {}
  killProcessTree(electron);
  try { rmSync(dataDir, { recursive: true, force: true }); } catch {}
  try { rmSync(projectRoot, { recursive: true, force: true }); } catch {}
  const bad = results.filter((r) => !r.ok).length;
  console.log(`\nTotal cek: ${results.length}, gagal: ${bad}`);
  process.exit(bad ? 1 : 0);
}
