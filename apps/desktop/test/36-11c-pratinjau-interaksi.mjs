/**
 * Fase 36.11c — Pratinjau Settings › Sidebar berisi contoh Teams dan Recents: bawaan, tiap titik awal, pilihan diubah,
 * dan bentuk ikon; terang dan gelap, 1280 dan 720 px. Data di WORKS_DATA_DIR sementara; database asli tidak disentuh.
 *
 * Penggunaan (sesudah `vite build` di apps/ui): node apps/desktop/test/36-11c-pratinjau-interaksi.mjs [outDir]
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage } from "./cdp.mjs";

const desktopDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = join(desktopDir, "..", "..");
const agentDir = join(repoRoot, "services", "agent");
const uiDist = join(repoRoot, "apps", "ui", "dist");
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "36-11c-teams-recents"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(agentDir, ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend not found (set WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-36-11c-pratinjau-"));
const pyEnv = { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" };
const port = await freePort();
const env = { ...pyEnv, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: uiDist };
delete env.ELECTRON_RUN_AS_NODE;

const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const failures = [];
const consoleErrors = [];
const check = (name, ok, detail) => {
  console.log(`${ok ? "  ok " : "GAGAL"} ${name}${ok || detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`);
  if (!ok) failures.push(name);
};

const ev = async (expression) => {
  const { result, exceptionDetails } = await page.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
};

async function waitFor(expr, label, timeout = 30_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      if (await ev(expr)) return true;
    } catch {
      // halaman sedang dimuat ulang
    }
    await sleep(150);
  }
  check(`menunggu ${label}`, false);
  return false;
}

/** Elemen pertama yang tampak; `text` menyaring menurut isi teks. */
const find = (sel, text) =>
  `[...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.getBoundingClientRect().width${text ? ` && e.textContent.includes(${JSON.stringify(text)})` : ""})`;

async function click(sel, text) {
  const pos = await ev(`(() => { const el = ${find(sel, text)}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!pos) return false;
  for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, ...pos, button: "left", clickCount: 1 });
  await sleep(350);
  return true;
}

async function press(key, code, text) {
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key, code: key, windowsVirtualKeyCode: code, ...(text ? { text } : {}) });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key, code: key, windowsVirtualKeyCode: code });
  await sleep(350);
}

const parkMouse = () => page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 600, y: 300 });
const size = (width, height) => page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });

/** PNG satu elemen (skala 1) atau seluruh jendela. */
async function shot(path, sel) {
  const params = { format: "png" };
  if (sel) {
    const box = await ev(`(() => { const el = ${find(sel)}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height }; })()`);
    if (!box) return check(`potongan ${path}: elemen ada`, false, sel);
    params.clip = { ...box, scale: 1 };
  }
  const capture = async () => {
    await page.send("Page.bringToFront");
    return page.send("Page.captureScreenshot", params, 20_000);
  };
  // Mesin penuh: potret pertama kadang lewat batas waktu.
  const taken = await capture().catch(capture).catch((error) => error);
  if (taken instanceof Error) return check(`potret ${path}`, false, taken.message);
  writeFileSync(path, Buffer.from(taken.data, "base64"));
}

const noOverflow = async (label) => check(`${label}: tanpa gulir mendatar`, !(await ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`)));

const FRAME = '[role="group"][aria-label="Sidebar preview"]';
const byLabel = (label) => `document.querySelector('[aria-label="${label}"]')`;
const button = (text) => `[...document.querySelectorAll("button")].find((e) => e.textContent.startsWith(${JSON.stringify(text)}))`;
const enter = () => press("Enter", 13, "\r");
const focus = (expr) => ev(`(() => { const el = ${expr}; if (!el) return false; el.focus(); return document.activeElement === el; })()`);
const top = () => ev(`for (const e of document.querySelectorAll("*")) if (e.scrollTop > 0) e.scrollTop = 0`);

/** Potret jendela dengan pratinjau dari atas; `bawah` menambah potret sesudah pratinjau digulir habis. */
async function state(name, bawah) {
  await top();
  await ev(`document.querySelector('${FRAME}').scrollIntoView({ block: "nearest" })`);
  await parkMouse();
  await sleep(500);
  const box = await ev(`(() => { const f = document.querySelector('${FRAME}'); const b = f.getBoundingClientRect(); return { height: Math.round(b.height), window: innerHeight, wide: f.scrollWidth > f.clientWidth + 1 }; })()`);
  check(`${name}: pratinjau muat di jendela, tanpa gulir mendatar`, box.height <= box.window && !box.wide, box);
  await noOverflow(name);
  await shot(join(outDir, `pratinjau-${name}.png`));
  const last = await ev(`(() => { const f = document.querySelector('${FRAME}'); const rows = f.querySelectorAll("[data-preview-chat]"); if (!rows.length) return null; f.scrollTop = f.scrollHeight; const r = rows[rows.length - 1].getBoundingClientRect(); const b = f.getBoundingClientRect(); const hit = f.scrollHeight - f.clientHeight; return { inside: r.top >= b.top && r.bottom <= b.bottom, gap: Math.round(b.bottom - r.bottom), scroll: hit }; })()`);
  if (last) check(`${name}: chat terakhir terjangkau`, last.inside, last);
  if (bawah) {
    await sleep(400);
    await shot(join(outDir, `pratinjau-${name}-bawah.png`));
  }
  await ev(`document.querySelector('${FRAME}').scrollTop = 0`);
}

async function reload(theme) {
  await ev(`(() => {
    for (const key of Object.keys(localStorage)) if (key.startsWith("works.sidebar")) localStorage.removeItem(key);
    localStorage.setItem("works.setup.skipped", "1");
    localStorage.setItem("works.theme", ${JSON.stringify(theme)});
    window.works.desktop.setTheme(${JSON.stringify(theme)});
    window.__reloading = true;
    location.hash = "#/settings?section=sidebar";
  })()`);
  await page.send("Page.reload", { ignoreCache: true });
  await waitFor(`!window.__reloading && !!document.querySelector('${FRAME}') && !!${byLabel("Tasks visibility")}`, "Settings Sidebar", 60_000);
  await waitFor(`document.documentElement.dataset.theme === ${JSON.stringify(theme)}`, `tema ${theme}`, 5_000);
  await sleep(1500);
}

const setLayout = async (extra) => {
  await ev(`(() => { const cur = JSON.parse(localStorage.getItem("works.sidebarLayout") ?? '{"version":1,"order":["new","search","inbox","memory","skills","tasks","teams","recents"],"vis":{}}'); localStorage.setItem("works.sidebarLayout", JSON.stringify({ ...cur, ...${JSON.stringify(extra)} })); window.dispatchEvent(new Event("works:sidebar-layout-change")); })()`);
  await sleep(700);
};

try {
  page = await waitForPage(port, { urlIncludes: "app://works/", timeout: 240_000 });
  await page.send("Runtime.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  page.on((evt) => {
    if (evt.method === "Runtime.consoleAPICalled" && evt.params?.type === "error") consoleErrors.push((evt.params.args ?? []).map((a) => a.value ?? a.description ?? "").join(" "));
    else if (evt.method === "Runtime.exceptionThrown") consoleErrors.push(evt.params?.exceptionDetails?.text ?? "exceptionThrown");
  });
  await waitFor(`typeof window.works === "object" && !!window.works.apiBase && !!window.works.token`, "backend", 60_000);
  await size(1280, 800);
  await waitFor(`!!document.querySelector("#app-sidebar nav")`, "sidebar pertama", 60_000);

  for (const [theme, suffix] of [["light", "terang"], ["dark", "gelap"]]) {
    for (const width of [1280, 720]) {
      const tag = `${width}-${suffix}`;
      console.log(`langkah: ${tag}`);
      await size(width, 800);
      await reload(theme);
      await state(`bawaan-${tag}`, true);
      for (const [label, slug] of [["Chat focus", "chat-focus"], ["Teams first", "teams-first"], ["Compact", "compact"]]) {
        check(`${tag}: fokus ${label}`, await focus(button(label)));
        await enter();
        await state(`${slug}-${tag}`);
      }
      await focus(button("Default"));
      await enter();
      await setLayout({ teamSort: "name", teamPreview: false, teamHideQuiet: true, chatGroup: "none", chatLimit: 5, starred: false, channelFilter: false, row: 28, counts: false });
      const shown = await ev(`(() => { const f = document.querySelector('${FRAME}'); return { teams: [...f.querySelectorAll("[data-preview-team]")].map((e) => e.dataset.previewTeam), chats: f.querySelectorAll("[data-preview-chat]").length, filter: !!f.querySelector("[data-preview-filter]") }; })()`);
      check(`${tag}: pilihan diubah berakibat`, shown.teams.length === 2 && shown.chats === 5 && !shown.filter, shown);
      await state(`diubah-${tag}`, true);
      await focus(byLabel("Sidebar"));
      await enter();
      await press("End", 35);
      await press("ArrowUp", 38);
      await enter();
      await state(`ikon-${tag}`);
      await focus(button("Reset"));
      await enter();
    }
  }
  check("tanpa galat konsol", consoleErrors.length === 0, consoleErrors.slice(0, 5));
} catch (error) {
  check("skrip selesai", false, String(error?.stack ?? error));
  const log = join(dataDir, "desktop", "logs", "backend.log");
  if (failures.length && existsSync(log)) console.log(readFileSync(log, "utf8").split("\n").filter((l) => !l.includes('"GET ')).slice(-25).join("\n"));
} finally {
  page?.close?.();
  killProcessTree(electron);
  await sleep(1500);
  for (const dir of [dataDir]) {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Windows bisa masih memegang berkas database; folder sementara dibiarkan.
    }
  }
  console.log(failures.length ? `GAGAL: ${failures.length}` : "LULUS", `— screenshot: ${outDir}`);
  process.exit(failures.length ? 1 : 0);
}
