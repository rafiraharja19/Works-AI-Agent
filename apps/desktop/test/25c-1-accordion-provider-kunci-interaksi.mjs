/**
 * 25c.1 Accordion terlipat (KC-5), Edit provider (no. 11), kunci Gemini AQ. (no. 16):
 * uji interaksi Electron nyata pada tema light, dark, tasku-light serta lebar 1280 dan 720.
 * Memakai WORKS_DATA_DIR terisolasi dan kunci uji palsu (bukan kunci asli).
 *   node apps/desktop/test/25c-1-accordion-provider-kunci-interaksi.mjs docs/status/komparasi/bukti/fase-25c-1
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "status", "komparasi", "bukti", "fase-25c-1"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));

function freePort() {
  return new Promise((res, rej) => {
    const srv = createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const p = typeof addr === "object" && addr ? addr.port : 19251;
      srv.close(() => res(p));
    });
    srv.on("error", rej);
  });
}

const dataDir = join(repoRoot, ".tmp-works-data", `electron-25c-1-${Date.now()}`);
mkdirSync(dataDir, { recursive: true });
const port = await freePort();
const env = {
  ...process.env,
  WORKS_DATA_DIR: dataDir,
  WORKS_DEBUG_PORT: String(port),
  WORKS_PYTHON: python,
  NO_PROXY: "127.0.0.1,localhost",
};
delete env.ELECTRON_RUN_AS_NODE;

const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const ev = (expr) => page.evaluate(expr);
const report = { checks: {}, themes: {} };
const failures = [];
const consoleErrors = [];

const check = (name, ok, detail) => {
  report.checks[name] = { ok: Boolean(ok), detail };
  if (!ok) failures.push(`${name}: ${JSON.stringify(detail ?? ok)}`);
};

const shot = async (name) => {
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
};

async function waitFor(fn, timeout = 25000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      // ulangi sampai siap
    }
    await sleep(150);
  }
  return null;
}

const mouse = (type, x, y, buttons = 1) =>
  page.send("Input.dispatchMouseEvent", {
    type,
    x,
    y,
    button: type === "mouseMoved" && !buttons ? "none" : "left",
    buttons,
    clickCount: 1,
  });

const center = (sel) =>
  ev(`(() => {
    const el = ${sel};
    if (!el) return null;
    el.scrollIntoView?.({ block: "nearest" });
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);

async function click(sel) {
  const c = await waitFor(() => center(sel), 10000);
  if (!c) return false;
  await mouse("mouseMoved", c.x, c.y, 0);
  await mouse("mousePressed", c.x, c.y);
  await mouse("mouseReleased", c.x, c.y, 0);
  await sleep(250);
  return true;
}

async function setInput(sel, text, tag = "HTMLInputElement") {
  await ev(`(() => {
    const el = ${sel};
    if (!el) return false;
    const setter = Object.getOwnPropertyDescriptor(${tag}.prototype, "value").set;
    setter.call(el, ${JSON.stringify(text)});
    el.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  })()`);
  await sleep(250);
}

const hscroll = () => ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`);

async function navigate(hash, theme, width, height = 800, readyExpr = "true") {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await ev(`localStorage.setItem("works.theme", ${JSON.stringify(theme)}); document.documentElement.dataset.theme = ${JSON.stringify(theme)};`);
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await page.send("Page.reload");
  await waitFor(
    () => ev(`document.readyState === "complete" && document.documentElement.dataset.theme === ${JSON.stringify(theme)} && (${readyExpr})`),
    25000,
  );
  await sleep(350);
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  page.on?.((data) => {
    if (data?.method === "Runtime.exceptionThrown") {
      consoleErrors.push(data?.params?.exceptionDetails?.text ?? "exception");
    }
  });

  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60000);

  // Seed 2 model di DB terisolasi lewat API lokal agar kartu Models menampilkan grup provider.
  const conn = await ev(`({ apiBase: window.works.apiBase, token: window.works.token })`);
  const apiHeaders = { "Content-Type": "application/json", ...(conn.token ? { Authorization: `Bearer ${conn.token}` } : {}) };
  for (const id of ["gemini-2.5-flash", "gemini-2.5-pro"]) {
    const res = await fetch(`${conn.apiBase}/api/models/${encodeURIComponent(id)}`, {
      method: "PUT",
      headers: apiHeaders,
      body: JSON.stringify({ provider_id: "gemini", remote_name: id, capabilities: {}, input_usd_per_mtok: 0.15, output_usd_per_mtok: 0.6 }),
    });
    if (!res.ok) throw new Error(`Seed model ${id} failed: ${res.status}`);
  }

  // --- T1a: Settings > Models & keys (terang 1280) ---
  await navigate("#/settings?section=models", "light", 1280, 800, `!![...document.querySelectorAll("h2")].find((h) => h.textContent.trim() === "Models") && document.querySelectorAll('[role="group"] > button[aria-expanded]').length > 0`);
  const lightTheme = await ev(`({ theme: document.documentElement.dataset.theme, bg: getComputedStyle(document.body).backgroundColor })`);
  report.themes.light = lightTheme;
  check("tema-terang", lightTheme.theme === "light", lightTheme);

  const modelsCollapsed = await ev(`(() => {
    const h = [...document.querySelectorAll("h2")].find((el) => el.textContent.trim() === "Models");
    const card = h?.closest("section");
    if (!card) return null;
    const btns = [...card.querySelectorAll('[role="group"] > button[aria-expanded]')];
    return { count: btns.length, allFalse: btns.length > 0 && btns.every((b) => b.getAttribute("aria-expanded") === "false") };
  })()`);
  check("t1-models-terlipat", Boolean(modelsCollapsed?.allFalse), modelsCollapsed);
  check("hscroll-light-1280", !(await hscroll()));
  await shot("t1-models-collapsed-light-1280");

  // Pencarian membuka grup yang cocok
  await setInput(`document.querySelector('input[aria-label="Search models"]')`, "gemini");
  const modelsSearch = await ev(`(() => {
    const h = [...document.querySelectorAll("h2")].find((el) => el.textContent.trim() === "Models");
    const card = h?.closest("section");
    const btns = [...(card?.querySelectorAll('[role="group"] > button[aria-expanded]') ?? [])];
    return { count: btns.length, allTrue: btns.length > 0 && btns.every((b) => b.getAttribute("aria-expanded") === "true") };
  })()`);
  check("t1-models-cari-membuka", Boolean(modelsSearch?.allTrue), modelsSearch);
  await shot("t1-models-search-light-1280");
  await setInput(`document.querySelector('input[aria-label="Search models"]')`, "");

  // --- T2: Edit provider dialog (terang 1280) ---
  const editClicked = await click(`[...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Edit")`);
  check("t2-edit-diklik", editClicked);
  const editInfo = await waitFor(
    () =>
      ev(`(() => {
        const dlg = [...document.querySelectorAll('[role="dialog"]')].find((d) => !!d.querySelector('button[role="switch"][aria-label="Enabled"]'));
        if (!dlg) return null;
        const sw = dlg.querySelector('button[role="switch"][aria-label="Enabled"]');
        const idInput = dlg.querySelector('input[aria-label="ID"]');
        const enabledFirst = Boolean(sw && idInput && (sw.compareDocumentPosition(idInput) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0);
        const text = dlg.innerText;
        return { enabledFirst, has49: text.includes("up to 49"), has7: text.includes("up to 7") };
      })()`),
    8000,
  );
  check("t2-enabled-di-atas-dan-49", Boolean(editInfo?.enabledFirst && editInfo?.has49 && !editInfo?.has7), editInfo);
  await shot("t2-edit-provider-light-1280");
  await click(`[...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent.trim() === "Cancel")`);

  // --- T3: Import keys dengan AQ. (terang 1280) ---
  await navigate("#/settings?section=models&seg=keys", "light", 1280, 800, `!![...document.querySelectorAll("button[aria-expanded]")].find((b) => b.textContent.trim().startsWith("Google Gemini"))`);
  await click(`[...document.querySelectorAll("button[aria-expanded]")].find((b) => b.textContent.trim().startsWith("Google Gemini"))`);
  await waitFor(() => ev(`!!document.querySelector('[role="region"][aria-label="Keys for Google Gemini"]')`), 8000);
  await click(`[...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Import keys")`);
  const importDialogSel = `[...document.querySelectorAll('[role="dialog"]')].find((d) => !!d.querySelector('textarea[aria-label="Keys, one per line"]'))`;
  await waitFor(() => ev(`!!(${importDialogSel})`), 8000);

  const fakeAq = "AQ.Ab8RN6Kq3sVxH2mPz0LwYc9TfEeJu4Gi7DnB1oQx2";
  await setInput(`(${importDialogSel})?.querySelector('textarea[aria-label="Keys, one per line"]')`, fakeAq, "HTMLTextAreaElement");
  const t3Preview = await ev(`(${importDialogSel})?.innerText ?? ""`);
  check("t3-aq-terdeteksi-1-key-found", t3Preview.includes("1 key found"), t3Preview);
  await shot("t3-import-aq-light-1280");

  await click(`[...(${importDialogSel})?.querySelectorAll("button") ?? []].find((b) => b.textContent.trim() === "Import 1 key")`);
  const closedAfterImport = await waitFor(() => ev(`!(${importDialogSel})`), 10000);
  check("t3-aq-diterima-backend", Boolean(closedAfterImport));
  const bodyAfterAq = await ev(`document.body.innerText`);
  check("t3-hint-tampil-dan-tidak-bocor", bodyAfterAq.includes("…oQx2") && !bodyAfterAq.includes(fakeAq));

  // --- T1b: Subagents > New profile > Tools (terang 1280) ---
  await navigate("#/settings?section=subagents", "light", 1280, 800, `!![...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "New profile")`);
  await click(`[...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "New profile")`);
  const subagentTools = await waitFor(
    () =>
      ev(`(() => {
        const btns = [...document.querySelectorAll('section[aria-label] button[aria-expanded]')];
        if (!btns.length) return null;
        return { count: btns.length, allFalse: btns.every((b) => b.getAttribute("aria-expanded") === "false") };
      })()`),
    8000,
  );
  check("t1-subagents-tools-terlipat", Boolean(subagentTools?.allFalse), subagentTools);
  await shot("t1-subagents-tools-collapsed-light-1280");

  // --- T1c: Knowledge > Skills & tools > Tools (terang 1280) ---
  await navigate("#/knowledge?tab=skills&view=installed", "light", 1280, 800, `document.querySelectorAll('section[aria-label] button[aria-expanded]').length > 0`);
  const knowledgeTools = await ev(`(() => {
    const btns = [...document.querySelectorAll('section[aria-label] button[aria-expanded]')];
    return { count: btns.length, allFalse: btns.length > 0 && btns.every((b) => b.getAttribute("aria-expanded") === "false") };
  })()`);
  check("t1-knowledge-tools-terlipat", Boolean(knowledgeTools?.allFalse), knowledgeTools);
  await shot("t1-knowledge-tools-collapsed-light-1280");

  // --- Gelap 1280 + 720 (T1 + T2) ---
  await navigate("#/settings?section=models", "dark", 1280, 800, `!![...document.querySelectorAll("h2")].find((h) => h.textContent.trim() === "Models")`);
  const darkTheme = await ev(`({ theme: document.documentElement.dataset.theme, bg: getComputedStyle(document.body).backgroundColor })`);
  report.themes.dark = darkTheme;
  check("tema-gelap-berubah", darkTheme.theme === "dark" && darkTheme.bg !== lightTheme.bg, { light: lightTheme, dark: darkTheme });
  check("hscroll-dark-1280", !(await hscroll()));
  await shot("t1-models-collapsed-dark-1280");

  await click(`[...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Edit")`);
  await waitFor(() => ev(`!!document.querySelector('[role="dialog"] button[role="switch"][aria-label="Enabled"]')`), 8000);
  await shot("t2-edit-provider-dark-1280");

  // --- Tasku-light 1280 + 720 ---
  await navigate("#/settings?section=models", "tasku-light", 1280, 800, `!![...document.querySelectorAll("h2")].find((h) => h.textContent.trim() === "Models")`);
  const taskuTheme = await ev(`({ theme: document.documentElement.dataset.theme, bg: getComputedStyle(document.body).backgroundColor })`);
  report.themes.taskuLight = taskuTheme;
  check("tema-tasku-light-berubah", taskuTheme.theme === "tasku-light" && taskuTheme.bg !== lightTheme.bg && taskuTheme.bg !== darkTheme.bg, taskuTheme);
  check("hscroll-tasku-1280", !(await hscroll()));
  await shot("t1-models-collapsed-tasku-1280");

  await navigate("#/settings?section=models", "light", 720, 800, `!![...document.querySelectorAll("h2")].find((h) => h.textContent.trim() === "Models")`);
  check("hscroll-light-720", !(await hscroll()));
  await shot("t1-models-collapsed-light-720");

  await navigate("#/settings?section=models", "dark", 720, 800, `!![...document.querySelectorAll("h2")].find((h) => h.textContent.trim() === "Models")`);
  check("hscroll-dark-720", !(await hscroll()));
  await shot("t1-models-collapsed-dark-720");

  await navigate("#/settings?section=models", "tasku-light", 720, 800, `!![...document.querySelectorAll("h2")].find((h) => h.textContent.trim() === "Models")`);
  check("hscroll-tasku-720", !(await hscroll()));
  await shot("t1-models-collapsed-tasku-720");

  check("tanpa-runtime-exception", consoleErrors.length === 0, consoleErrors);

  report.failures = failures;
  writeFileSync(join(outDir, "hasil.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ total: Object.keys(report.checks).length, failed: failures.length, failures }, null, 2));
  if (failures.length > 0) process.exitCode = 1;
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  try {
    page?.close?.();
  } catch {
    // abaikan
  }
  try {
    electron.kill();
  } catch {
    // abaikan
  }
  await sleep(600);
  try {
    rmSync(dataDir, { recursive: true, force: true });
  } catch {
    // abaikan jika file sqlite masih terkunci sesaat
  }
}
