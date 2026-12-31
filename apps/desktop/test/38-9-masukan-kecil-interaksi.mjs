/**
 * Slice 38.9, 38.10, 38.11 — Electron nyata, `main` vs branch dengan data sementara dan Ollama tiruan di port 11434.
 *
 * Penggunaan (bangun `apps/ui/dist` branch dulu): node apps/desktop/test/38-9-masukan-kecil-interaksi.mjs <dist-main> <outDir>
 */
import { execFileSync, spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer as createHttp } from "node:http";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { killProcessTree, waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
if (!process.argv[3]) throw new Error("Usage: <dist-main> <outDir>");
const DIST = { sebelum: resolve(process.argv[2]), sesudah: join(repoRoot, "apps", "ui", "dist") };
const outDir = resolve(process.argv[3]);
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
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

let ollama = null;
const setOllama = async (on) => {
  if (on && !ollama) {
    ollama = createHttp((req, res) => res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ models: [] })));
    await new Promise((res, rej) => ollama.once("error", rej).listen(11434, "127.0.0.1", res));
  } else if (!on && ollama) {
    ollama.closeAllConnections();
    await new Promise((res) => ollama.close(res));
    ollama = null;
  }
};

const failures = [];
const check = (name, ok, detail) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`);
  if (!ok) failures.push(name);
};

let page, electron, dataDir;
const ev = (expr) => page.evaluate(expr);
async function waitFor(expr, timeout = 30_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await ev(expr);
      if (value) return value;
    } catch {
      // halaman sedang dimuat
    }
    await sleep(150);
  }
  return null;
}
const api = (method, path, body) =>
  ev(`(async () => {
    const res = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" }, body: ${JSON.stringify(body ? JSON.stringify(body) : null)} });
    return { status: res.status, body: await res.json().catch(() => null) };
  })()`);
const shot = async (name) => {
  await sleep(500);
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
};
const reload = async (hash) => {
  await ev(`window.__old = true; location.hash = ${JSON.stringify(hash)}`);
  await page.send("Page.reload", { ignoreCache: true });
  await waitFor(`!window.__old && !!window.works?.token`);
  await sleep(2500);
};
const setTheme = async (theme) => {
  await ev(`(() => { localStorage.setItem("works.theme", ${JSON.stringify(theme)}); document.documentElement.dataset.theme = ${JSON.stringify(theme)}; document.documentElement.style.colorScheme = ${JSON.stringify(theme)}; window.works?.desktop?.setTheme?.(${JSON.stringify(theme)}); })()`);
  await sleep(400);
};
const key = async (code, vk, modifiers) => {
  for (const type of ["rawKeyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key: code === "KeyW" ? "w" : "\\", code, windowsVirtualKeyCode: vk, modifiers });
  await sleep(600);
};
const clickCenter = async (expr, button = "left") => {
  const at = await ev(`(() => { const el = ${expr}; if (!el) return null; el.scrollIntoView({ block: "nearest" }); const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  if (!at) throw new Error(`not found: ${expr}`);
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, ...at, button, clickCount: 1 });
  await sleep(600);
};
const layout = () => ev(`(() => { const l = JSON.parse(localStorage.getItem("works.workspaceLayout.v1:umum")); const walk = (n) => n.type === "split" ? (n.children ?? [n.first, n.second]).flatMap(walk) : [n.groupId]; return walk(l.root).map((id) => l.groups[id].tabs.map((t) => t.title)); })()`);
const BOSS_ROW = `document.querySelector("aside [data-bot-row]")`;
const CLOSE = `[...document.querySelectorAll('[aria-label="Close tab"]')].at(-1)`;

async function twoPanes() {
  await ev(`Object.keys(localStorage).filter((k) => k.startsWith("works.workspaceLayout")).forEach((k) => localStorage.removeItem(k))`);
  await reload("#/chat");
  await clickCenter(BOSS_ROW);
  await key("Backslash", 220, 4);
}

async function run(label) {
  const after = label === "sesudah";
  dataDir = mkdtempSync(join(tmpdir(), "works-masukan-kecil-"));
  const childEnv = { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" };
  execFileSync(python, ["-c", `
import os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
`], { env: childEnv, encoding: "utf8" });
  cpSync(DIST[label], join(dataDir, "ui"), { recursive: true });
  const port = await freePort();
  const env = { ...childEnv, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: join(dataDir, "ui") };
  delete env.ELECTRON_RUN_AS_NODE;
  await setOllama(false);
  electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir, "--disable-features=CalculateNativeWinOcclusion"], { env, stdio: "ignore" });
  page = await waitForPage(port, { urlIncludes: "app://works/", timeout: 90_000 });
  electron.once("exit", (code) => console.log("electron exit", code));
  const errors = [];
  await page.send("Runtime.enable");
  await page.send("Page.bringToFront");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  page.on((evt) => {
    if (evt.method === "Runtime.exceptionThrown") errors.push(evt.params?.exceptionDetails?.text ?? "exception");
  });
  await waitFor(`!!window.works?.apiBase && !!window.works?.token`, 60_000);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });

  await api("PUT", "/api/providers/ollama", { kind: "openai_compat", name: "Ollama", base_url: "http://127.0.0.1:11434/v1", api_key_ref: null, extra_key_refs: [], key_strategy: "round_robin", enabled: true, daily_request_limit: null });
  await api("PUT", "/api/models/demo-model", { provider_id: "ollama", remote_name: "demo-model", capabilities: {}, input_usd_per_mtok: 0, output_usd_per_mtok: 0 });
  await ev(`localStorage.setItem("works.setup.skipped", "1"); localStorage.setItem("works.activeTeamId.v1", "umum"); localStorage.setItem("works.sidebarOpenTeams", JSON.stringify({ umum: true }))`);
  await setTheme("dark");

  // 38.11: Ollama mati lalu hidup.
  for (const state of ["mati", "hidup"]) {
    await setOllama(state === "hidup");
    await reload("#/settings?section=models");
    await setTheme("dark");
    await waitFor(`!!document.querySelector('#ollama-catalog-card input')`);
    for (const [name, sel] of [["models", `document.querySelector('[aria-label="Search models"]')`], ["ollama", `document.getElementById("ollama-catalog-card")`]]) {
      await ev(`${sel}.scrollIntoView({ block: "center" })`);
      await shot(`${label}-${name}-ollama-${state}-dark`);
    }
    const gaps = await ev(`(() => {
      const gap = (card, el) => Math.round(el.getBoundingClientRect().top - card.getBoundingClientRect().top);
      const catalog = document.querySelector('#ollama-catalog-card input[type="search"]');
      const section = catalog.closest("#ollama-catalog-card");
      const banner = section.querySelector('[role="status"]');
      const body = (el) => { let box = el; while (box && !getComputedStyle(box).borderTopLeftRadius.match(/[1-9]/)) box = box.parentElement; return box; };
      const search = document.querySelector('[aria-label="Search models"]');
      return { models: gap(body(search.parentElement), search), catalog: gap(body((banner ?? catalog).parentElement), banner ?? catalog) };
    })()`);
    if (after) check(`top gap, Ollama ${state}`, gaps.models >= 8 && gaps.models <= 14 && gaps.catalog >= 8 && gaps.catalog <= 14, gaps);
    else console.log("before gaps", state, JSON.stringify(gaps));
  }
  if (after) {
    await setTheme("light");
    await ev(`document.querySelector('[aria-label="Search models"]').scrollIntoView({ block: "center" })`);
    await shot(`${label}-models-light`);
    await setOllama(false);
    await reload("#/settings?section=models");
    await setTheme("light");
    await waitFor(`!!document.querySelector('#ollama-catalog-card [role="status"]')`);
    await ev(`document.getElementById("ollama-catalog-card").scrollIntoView({ block: "center" })`);
    await shot(`${label}-ollama-mati-light`);
    await setTheme("dark");
  }

  // 38.9: tombol, menu, pintasan.
  for (const way of after ? ["tombol", "menu", "pintasan"] : ["pintasan"]) {
    await twoPanes();
    const before = await layout();
    if (way === "pintasan") {
      await shot(`${label}-panel-awal-dark`);
      await key("KeyW", 87, 2);
    } else if (way === "tombol") {
      await ev(`${CLOSE}.click()`);
    } else {
      await clickCenter(`${CLOSE}.parentElement`, "right");
      await clickCenter(`[...document.querySelectorAll('[role="menuitem"]')].find((e) => /^Close( tab)?(Ctrl|$)/.test(e.textContent.trim()))`);
    }
    await sleep(600);
    const now = await layout();
    check(`${label} ${way}: ${after ? "pane closes" : "pane stays empty"}`, before.length === 2 && now.length === (after ? 1 : 2), { before, now });
    if (way === "pintasan") await shot(`${label}-panel-ditutup-dark`);
  }
  if (after) {
    for (let i = 0; i < 4; i += 1) await key("KeyW", 87, 2);
    check("last pane stays", (await layout()).length === 1, await layout());
    await setTheme("light");
    await shot(`${label}-panel-terakhir-light`);
    await setTheme("dark");
  }

  // 38.10
  const teams = (await api("GET", "/api/bot-teams")).body;
  const boss = (Array.isArray(teams) ? teams : teams.teams).find((t) => t.id === "umum").bots.find((b) => b.is_boss);
  await ev(`Object.keys(localStorage).filter((k) => k.startsWith("works.workspaceLayout")).forEach((k) => localStorage.removeItem(k))`);
  await reload("#/chat");
  await clickCenter(BOSS_ROW);
  await reload(`#/settings?section=teams&team=umum&bot=${boss.id}`);
  await waitFor(`!!document.querySelector('textarea[aria-label="Soul"]')`);
  await shot(`${label}-bot-profile-dark`);
  if (after) {
    // Dua evaluate: React harus sempat merender draf sebelum blur.
    const type = async (value) => {
      await ev(`(() => { const el = document.getElementById("bot-name"); el.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event("input", { bubbles: true })); })()`);
      await sleep(300);
      await ev(`document.getElementById("bot-name").blur()`);
      await sleep(300);
    };
    await type("   ");
    check("empty name rejected", await waitFor(`document.body.innerText.includes("Name cannot be empty.")`), await ev(`[document.getElementById("bot-name")?.value, document.getElementById("bot-name")?.closest("section")?.innerText.slice(0, 200)]`));
    await shot(`${label}-bot-name-kosong-dark`);
    await type("Ranger");
    check("breadcrumb shows new name", await waitFor(`document.querySelector("[data-settings-page]").parentElement.parentElement.innerText.includes("Ranger")`));
    await shot(`${label}-bot-renamed-dark`);
    await setTheme("light");
    await shot(`${label}-bot-renamed-light`);
    await setTheme("dark");
    await reload("#/chat");
    const titles = (await layout()).flat();
    check("sidebar shows new name", await waitFor(`document.querySelector("aside").innerText.includes("Ranger")`));
    check("open tab retitled and persisted", titles.some((t) => t.startsWith("Ranger")) && !titles.some((t) => t.includes(boss.name)), titles);
    await shot(`${label}-tab-renamed-dark`);
  }
  check(`${label}: no uncaught exceptions`, errors.length === 0, errors);
}

const shutdown = async () => {
  try { page?.close(); } catch {}
  killProcessTree(electron);
  await sleep(2500);
  try { rmSync(dataDir, { recursive: true, force: true }); } catch {}
};

try {
  for (const label of ["sebelum", "sesudah"]) {
    try {
      await run(label);
    } finally {
      await shutdown();
    }
  }
} catch (error) {
  console.error(error);
  failures.push(String(error));
} finally {
  await setOllama(false);
  console.log(`failed: ${failures.length}`);
  process.exit(failures.length ? 1 : 0);
}
