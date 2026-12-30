/**
 * 38.2u bukti Electron: garis composer di semua kondisi pada skala 100/125/150%, terang + gelap, plus lembar banding.
 *   node apps/desktop/test/38-2u-garis-interaksi.mjs
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage, waitForStableBox } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = join(repoRoot, "docs", "design", "screenshots", "garis-composer");
mkdirSync(outDir, { recursive: true });

const SCALE = Number(process.argv[2] ?? 1.25); // jalankan 1.5, 1, lalu 1.25 (yang terakhir menyusun lembar banding)
const cropFile = join(tmpdir(), "garis-composer-crops.json");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-38-2u-"));
const seedScript = join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py");
if (existsSync(seedScript)) {
  execFileSync(python, ["-I", seedScript, "--data-dir", dataDir], { stdio: "pipe" });
}

// Folder project contoh (sementara, dihapus di akhir).
const projectRoot = join(repoRoot, ".tmp-works-data", "projects-38-2u"); // di luar AppData: folder di sana dilindungi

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

const cardId = execFileSync(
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
conv = db.insert("conversations", {"title": "Kartu"})
cid = str(conv["id"])
user = db.insert("messages", {"conversation_id": cid, "role": "user", "content": "Ask me"})
db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (user["id"], cid))
import pending_tool_calls
question = {"question": "Which one?", "header": "Pick", "options": [{"label": "Alpha"}, {"label": "Beta"}]}
state = {"tool_name": "ask_user_question", "contents": [{"role": "user", "parts": [{"text": "Ask me"}]}], "model": "qwen-local-3417f", "fallback_model": None, "system_instruction": "uji", "max_output_tokens": 1000, "quality_gate": None, "ask_round": 0, "tree_parent_id": user["id"], "tree_expected_leaf_id": user["id"]}
pending_tool_calls.save_pending_tool_call(cid, "ask_user_question", state, questions=[question])
print(cid)
db.close()
`],
  { stdio: "pipe", env: { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" } },
).toString().trim().split(/\r?\n/).pop();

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

const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir, `--force-device-scale-factor=${SCALE}`], { env, stdio: "ignore" });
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

async function openWorkspace({ theme, width, height, model, hash = "#/chat", sidebarRail = "0", sidebarWidth = "245", scale = 1 }) {
  await page.send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 0,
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
// "sekarang" = aturan 38.2u dimatikan (kembali ke hairline); "tebal" = satu tingkat di atas pilihan.
const VARIANTS = {
  sekarang: ".composer-shell,.composer-tray{outline:none!important;border-color:var(--border-strong)!important}.composer-tray{border-color:var(--border)!important}",
  pilihan: "",
  "lebih-tebal": ".composer-shell,.composer-tray{--composer-line:3px!important}",
};
const variant = (name) => ev("(() => { let s = document.getElementById(\"v\"); if (!s) { s = document.createElement(\"style\"); s.id = \"v\"; document.head.append(s); } s.textContent = " + JSON.stringify(VARIANTS[name]) + "; })()");
const lines = () => ev("[...document.querySelectorAll(\".composer-shell, .composer-tray\")].map((e) => { const c = getComputedStyle(e); return { el: e.matches(\".composer-tray\") ? \"tray\" : e.hasAttribute(\"data-side-composer\") ? \"side\" : \"main\", state: e.dataset.composerState ?? \"\", w: c.outlineWidth, style: c.outlineStyle, color: c.outlineColor, border: c.borderTopColor }; })");
const geometry = () => ev("JSON.stringify([...document.querySelectorAll(\".composer-shell, .composer-shell *, .composer-tray, .composer-tray *\")].map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height, getComputedStyle(e).borderTopLeftRadius]; }))");
const png = async (clip) => (await page.send("Page.captureScreenshot", { format: "png", ...(clip ? { clip: { ...clip, scale: 1 } } : {}) })).data;
// Piksel layar yang berbeda dari latar luar dan dalam pada satu kolom yang melintasi garis atas composer.
const devicePixels = async () => {
  const at = await ev("(() => { const r = document.querySelector(\".composer-shell\").getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: r.y }; })()");
  const data = await png({ x: at.x, y: at.y - 3, width: 4, height: 9 });
  return ev("(async () => { const i = new Image(); i.src = \"data:image/png;base64," + data + "\"; await i.decode(); const c = document.createElement(\"canvas\"); c.width = i.width; c.height = i.height; const g = c.getContext(\"2d\"); g.drawImage(i, 0, 0); const col = Array.from({ length: i.height }, (_, y) => g.getImageData(1, y, 1, 1).data.slice(0, 3).join()); return { line: col.filter((p) => p !== col[0] && p !== col.at(-1)).length, col }; })()");
};

const seen = new Set();
const measure = async (tag, name) => {
  await sleep(400);
  const l = await lines();
  const shells = l.filter((x) => x.el !== "tray");
  check(tag + " " + name + ": garis 2px", l.length && shells.length && l.every((x) => x.style === "solid" && Math.abs(parseFloat(x.w) - Math.floor(2 * SCALE) / SCALE) < 0.01 && x.w === l[0].w && x.border === "rgba(0, 0, 0, 0)"), JSON.stringify(l));
  const after = await geometry();
  await variant("sekarang");
  const before = await geometry();
  await variant("pilihan");
  check(tag + " " + name + ": kotak, teks, sudut tidak bergeser", before === after);
  seen.add(name);
};
const focusInput = () => ev("document.querySelector(\".composer-shell:not([data-side-composer]) [data-composer-input]\").focus()");
const type = async (text) => { await focusInput(); await page.send("Input.insertText", { text }); await sleep(300); };
const waitShell = (n) => waitFor(() => ev("document.querySelectorAll(\".composer-shell\").length === " + n), 15_000);
const crops = SCALE === 1.5 || !existsSync(cropFile) ? [] : JSON.parse(readFileSync(cropFile, "utf8"));
const backgrounds = {};

try {
  page = await waitForPage(port, { timeout: 90_000 });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev("typeof window.works === \"object\" && !!window.works.apiBase"), 60_000);
  const bots = (await api("/api/bots")).body;
  const bot = (bots.bots ?? bots.items ?? bots)?.[0];

  for (const theme of ["light", "dark"]) {
    for (const scale of [SCALE]) {
      const tag = theme + "-" + Math.round(scale * 100);
      console.log("\n=== " + tag + " ===");
      const open = async (model, panes = 1) => {
        await openWorkspace({ theme, width: 1280, height: 800, model, scale });
        await waitShell(panes);
        await variant("pilihan");
        await sleep(400);
      };
      await open(single(null));
      const env0 = await ev("({ dpr: devicePixelRatio, theme: document.documentElement.dataset.theme, bg: getComputedStyle(document.body).backgroundColor })");
      backgrounds[theme] = env0.bg;
      const size = Buffer.from(await png(), "base64").readUInt32BE(16);
      check(tag + " tema dan skala berganti", env0.theme === theme && Math.abs(env0.dpr - scale) < 0.001 && size === 1280 * scale, JSON.stringify({ ...env0, size }));

      await measure(tag, "new-chat");
      if (scale < 1.5) {
        const r = await ev("(() => { const r = document.querySelector(\".composer-shell\").getBoundingClientRect(); return { x: r.x - 6, y: r.y - 6 }; })()");
        const tray = await ev("(() => { const r = document.querySelector(\".composer-tray\").getBoundingClientRect(); const s = document.querySelector(\".composer-shell\").getBoundingClientRect(); return r.bottom - s.y + 6; })()");
        const px = {};
        for (const name of Object.keys(VARIANTS)) {
          await variant(name);
          await sleep(300);
          px[name] = (await devicePixels()).line;
          crops.push({ tag, name, px: px[name], data: await png({ x: r.x, y: r.y, width: 150, height: tray + 6 }) });
        }
        await variant("pilihan");
        check(tag + " piksel layar garis bertambah", px.pilihan > px.sekarang && px["lebih-tebal"] > px.pilihan, JSON.stringify(px));
        await shot(tag + "-new-chat");
      } else {
        const px = {};
        for (const name of Object.keys(VARIANTS)) { await variant(name); await sleep(300); px[name] = (await devicePixels()).line; }
        await variant("pilihan");
        check(tag + " piksel layar garis bertambah", px.pilihan > px.sekarang && px["lebih-tebal"] > px.pilihan, JSON.stringify(px));
      }
      await type("A draft line");
      await measure(tag, "new-chat-fokus-draf");
      await ev("document.activeElement.blur()");
      await measure(tag, "new-chat-tanpa-fokus");
      await ev("(() => { const dt = new DataTransfer(); dt.items.add(new File([\"x\"], \"a.txt\")); document.querySelector(\".composer-shell\").dispatchEvent(new DragEvent(\"dragover\", { dataTransfer: dt, bubbles: true, cancelable: true })); })()");
      await measure(tag, "seret-berkas");
      await ev("(() => { const dt = new DataTransfer(); dt.items.add(new File([\"hello\"], \"note.txt\", { type: \"text/plain\" })); document.querySelector(\".composer-shell\").dispatchEvent(new DragEvent(\"drop\", { dataTransfer: dt, bubbles: true, cancelable: true })); })()");
      await sleep(700);
      check(tag + " lampiran tampil", await ev("document.querySelector(\".composer-shell\").textContent.includes(\"note\")"));
      await measure(tag, "lampiran");

      await open(single(null));
      await type("Say something");
      await click(".composer-shell button[type=\"submit\"]");
      await sleep(900);
      await click("[data-workspace-tab-bar]");
      await variant("pilihan");
      await measure(tag, "chat-bekerja");
      releaseHold?.();
      await sleep(1500);
      await click("[data-workspace-tab-bar]");
      await measure(tag, "chat-terlipat");
      check(tag + " percakapan terlipat", (await lines())[0].state === "collapsed");
      if (scale < 1.5) await shot(tag + "-chat-berjalan");
      await click(".composer-shell [data-composer-strip-placeholder]");
      await measure(tag, "chat-terbuka-fokus");
      let side = false;
      for (let attempt = 0; attempt < 3 && !side; attempt++) {
        await focusInput();
        for (const type of ["rawKeyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key: ";", code: "Semicolon", windowsVirtualKeyCode: 186, modifiers: 2 });
        side = await waitFor(() => ev("!!document.querySelector(\".composer-shell[data-side-composer]\")"), 8_000);
      }
      check(tag + " side chat terbuka", side, await ev("document.activeElement?.outerHTML.slice(0, 120)"));
      await measure(tag, "side-chat");

      await open(single(cardId));
      check(tag + " kartu pertanyaan tampil", await waitFor(() => ev("document.body.textContent.includes(\"Which one?\")"), 15_000));
      if (scale < 1.5) await shot(tag + "-kartu-jawaban");
      await measure(tag, "kartu-jawaban");

      const model = single(null);
      model.groups.g0.tabs = [{ id: "t0", kind: "bot-chat", title: bot.name, isPinned: false, color: null, status: "idle", botId: bot.id }];
      await open(model);
      await measure(tag, "bot");
    }
  }
  writeFileSync(cropFile, JSON.stringify(crops));
  check("latar terang dan gelap berbeda", backgrounds.light !== backgrounds.dark, JSON.stringify(backgrounds));

  // Lembar banding, diperbesar 2x tanpa penghalusan.
  for (const theme of SCALE === 1.25 ? ["light", "dark"] : []) {
    await page.send("Emulation.setDeviceMetricsOverride", { width: 1300, height: 800, deviceScaleFactor: 0, mobile: false });
    const rows = ["100", "125"].map((sc) => "<h3>Skala " + sc + "%</h3><div style=\"display:flex;gap:16px\">" + crops.filter((c) => c.tag === theme + "-" + sc).map((c) => "<figure style=\"margin:0\"><figcaption>" + { sekarang: "Sekarang (0,5px)", pilihan: "Pilihan (2px)", "lebih-tebal": "Lebih tebal (3px)" }[c.name] + " · " + c.px + " piksel layar</figcaption><img data-w src=\"data:image/png;base64," + c.data + "\" style=\"image-rendering:pixelated\"></figure>").join("") + "</div>").join("");
    const height = await ev("(async () => { document.body.innerHTML = " + JSON.stringify("<div id=\"sheet\" style=\"position:fixed;left:0;top:0;width:max-content;padding:16px;background:#888;color:#000;font:14px sans-serif;z-index:99999\">" + rows + "</div>") + "; for (const i of document.querySelectorAll(\"[data-w]\")) { await i.decode(); i.style.maxWidth = \"none\"; i.style.width = i.naturalWidth * 2 / devicePixelRatio + \"px\"; } const r = document.getElementById(\"sheet\").getBoundingClientRect(); return { width: r.width, height: r.height }; })()");
    await page.send("Emulation.setDeviceMetricsOverride", { width: Math.ceil(height.width), height: Math.ceil(height.height), deviceScaleFactor: 0, mobile: false });
    await sleep(400);
    await shot("banding-" + theme);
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
  try { rmSync(projectRoot, { recursive: true, force: true }); } catch {}
  const bad = results.filter((r) => !r.ok).length;
  console.log("\nKondisi terukur: " + [...seen].join(", "));
  console.log("Total cek: " + results.length + ", gagal: " + bad);
  process.exit(bad ? 1 : 0);
}
