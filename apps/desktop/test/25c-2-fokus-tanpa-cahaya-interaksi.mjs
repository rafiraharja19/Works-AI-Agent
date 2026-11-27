/**
 * 25c.2 Fokus tanpa cahaya (no. 13, KC-1, T7 pilihan B):
 * uji interaksi Electron nyata pada tema light, dark, tasku-light serta lebar 1280 dan 720 (800 & 600).
 * Memastikan tidak ada cincin fokus (:focus-visible outline, box-shadow aksen, border aksen Search settings,
 * atau border tebal fokus Checkbox) pada kontrol interaktif.
 *   node apps/desktop/test/25c-2-fokus-tanpa-cahaya-interaksi.mjs docs/status/komparasi/bukti/fase-25c-2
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
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "status", "komparasi", "bukti", "fase-25c-2"));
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
      const p = typeof addr === "object" && addr ? addr.port : 19252;
      srv.close(() => res(p));
    });
    srv.on("error", rej);
  });
}

const dataDir = join(repoRoot, ".tmp-works-data", `electron-25c-2-${Date.now()}`);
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
const report = { checks: {}, themes: {}, widths: {} };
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

const key = async (k, code = k, keyCode = 9) => {
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: k, code, windowsVirtualKeyCode: keyCode });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: keyCode });
  await sleep(120);
};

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

const hscroll = () => ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`);

async function navigate(hash, theme, width, height = 800, readyExpr = "true") {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await ev(`localStorage.setItem("works.theme", ${JSON.stringify(theme)}); document.documentElement.dataset.theme = ${JSON.stringify(theme)};`);
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await sleep(120);
  await page.send("Page.reload");
  await waitFor(
    () => ev(`document.readyState === "complete" && location.hash.startsWith(${JSON.stringify(hash)}) && document.documentElement.dataset.theme === ${JSON.stringify(theme)} && (${readyExpr})`),
    25000,
  );
  await sleep(350);
}

const readFocusStyle = (sel) =>
  ev(`(() => {
    const el = ${sel};
    if (!el) return null;
    const cs = getComputedStyle(el);
    return {
      tag: el.tagName.toLowerCase(),
      active: document.activeElement === el,
      focusVisible: el.matches(":focus-visible"),
      outlineStyle: cs.outlineStyle,
      outlineWidth: cs.outlineWidth,
      outlineColor: cs.outlineColor,
      boxShadow: cs.boxShadow,
      borderColor: cs.borderColor,
    };
  })()`);

const noRing = (st) =>
  Boolean(st) && (st.outlineStyle === "none" || st.outlineWidth === "0px") && st.boxShadow === "none";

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

  // 1. Verifikasi di 3 tema (light, dark, tasku-light) pada 1280x800:
  //    Search settings, tombol Add provider, Select (Appearance), dan Checkbox (Subagents > New profile > Tools).
  for (const theme of ["light", "dark", "tasku-light"]) {
    await navigate(
      "#/settings?section=models",
      theme,
      1280,
      800,
      `!!document.querySelector('input[placeholder="Search settings"]') && [...document.querySelectorAll("button")].some(b => /Add provider/i.test(b.textContent || ""))`,
    );
    const themeInfo = await ev(`({
      theme: document.documentElement.dataset.theme,
      bg: getComputedStyle(document.body).backgroundColor,
      hscroll: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    })`);
    report.themes[theme] = themeInfo;
    check(`${theme}: data-theme cocok`, themeInfo.theme === theme, themeInfo);
    check(`${theme}: 1280 tanpa hscroll`, !themeInfo.hscroll, themeInfo);

    // Fokus via keyboard Tab ke Search settings: bandingkan border sebelum & sesudah fokus.
    const searchSel = `document.querySelector('input[placeholder="Search settings"]')`;
    const beforeSearch = await readFocusStyle(searchSel);
    await click(searchSel);
    await key("Tab");
    // Fokus ulang Search settings lewat Shift+Tab atau focus() setelah keyboard interaksi
    await ev(`(${searchSel})?.focus()`);
    await sleep(120);
    const afterSearch = await readFocusStyle(searchSel);
    check(
      `${theme}: Search settings tanpa cincin fokus & border tidak berubah jadi aksen`,
      noRing(afterSearch) && afterSearch.active && afterSearch.borderColor === beforeSearch.borderColor,
      { before: beforeSearch, after: afterSearch },
    );
    await shot(`t7-search-${theme}-1280`);

    // Fokus ke tombol Add provider via Tab / keyboard focus
    const addBtnSel = `[...document.querySelectorAll("button")].find(b => /Add provider/i.test(b.textContent || ""))`;
    await ev(`(${addBtnSel})?.focus()`);
    await sleep(120);
    const addBtnStyle = await readFocusStyle(addBtnSel);
    check(`${theme}: tombol Add provider tanpa cincin fokus`, noRing(addBtnStyle) && addBtnStyle.active, addBtnStyle);
    await shot(`t7-button-${theme}-1280`);

    // Buka pane Appearance via klik nav sidebar untuk cek Select / Combobox tanpa cincin fokus
    await ev(`(() => { const el = [...document.querySelectorAll("button, a")].find(b => /^Appearance$/i.test((b.textContent || "").trim())); el?.scrollIntoView({ block: "center" }); el?.click(); })()`);
    await waitFor(() => ev(`!!document.querySelector('button[role="combobox"]')`), 15000);
    const selSel = `document.querySelector('button[role="combobox"]')`;
    await ev(`(${selSel})?.focus()`);
    await sleep(120);
    const selStyle = await readFocusStyle(selSel);
    check(`${theme}: Select combobox tanpa cincin fokus`, noRing(selStyle) && selStyle.active && selStyle.tag === "button", selStyle);
    await shot(`t7-select-${theme}-1280`);
  }

  // Pastikan 3 tema benar-benar memiliki latar berbeda
  check(
    "tema light & dark punya warna latar berbeda",
    report.themes.light?.bg !== report.themes.dark?.bg,
    { light: report.themes.light?.bg, dark: report.themes.dark?.bg, tasku: report.themes["tasku-light"]?.bg },
  );

  // 2. Cek Checkbox & Subagent icon picker pada light 1280x800 (klik langsung nav Subagents di sidebar Settings)
  await navigate("#/settings?section=models", "light", 1280, 800, `!!document.querySelector('input[placeholder="Search settings"]')`);
  await ev(`(() => { const el = [...document.querySelectorAll("button, a")].find(b => /^Subagents$/i.test((b.textContent || "").trim())); el?.scrollIntoView({ block: "center" }); el?.click(); })()`);
  await waitFor(() => ev(`[...document.querySelectorAll("button")].some(b => /Local researcher/i.test(b.textContent || ""))`), 15000);
  await ev(`(() => { const el = [...document.querySelectorAll("button")].find(b => /Local researcher/i.test(b.textContent || "")); el?.scrollIntoView({ block: "center" }); el?.click(); })()`);
  await waitFor(() => ev(`[...document.querySelectorAll("button")].some(b => /^Advanced$/i.test((b.textContent || "").trim()))`), 10000);
  // Buka grup pertama pada ToolList (di dalam form profil: bukan tombol Advanced atau baris profil)
  await ev(`(() => { const el = [...document.querySelectorAll("button[aria-expanded='false']")].find(b => !/^Advanced$/i.test((b.textContent || "").trim()) && !/researcher|summarizer/i.test(b.textContent || "")); el?.scrollIntoView({ block: "center" }); el?.click(); })()`);
  const cbInputSel = `document.querySelector('input[type="checkbox"].peer')`;
  const cbBoxSel = `document.querySelector('input[type="checkbox"].peer + [data-checkbox-box]')`;
  const hasCb = await waitFor(() => ev(`!!(${cbInputSel}) && !!(${cbBoxSel})`), 10000);
  const cbBefore = hasCb
    ? await ev(`(() => { const b = ${cbBoxSel}; const c = getComputedStyle(b); return { bw: c.borderTopWidth, bc: c.borderTopColor }; })()`)
    : null;
  if (hasCb) {
    await ev(`(${cbInputSel})?.focus()`);
    await sleep(120);
  }
  const cbAfter = hasCb
    ? await ev(`(() => { const i = ${cbInputSel}; const b = ${cbBoxSel}; const ci = getComputedStyle(i); const cb = getComputedStyle(b); return { active: document.activeElement === i, out: ci.outlineStyle, bw: cb.borderTopWidth, bc: cb.borderTopColor }; })()`)
    : null;
  check(
    "checkbox fokus keyboard tanpa outline dan tanpa border-width 2px aksen",
    Boolean(cbBefore && cbAfter) && cbAfter.active && cbAfter.out === "none" && cbAfter.bw === cbBefore.bw && cbAfter.bc === cbBefore.bc,
    { hasCb, before: cbBefore, after: cbAfter },
  );

  // Buka Advanced -> Change icon untuk cek SubagentIconPicker (tanpa ring-offset, pakai Check pada swatch terpilih)
  await ev(`(() => { const el = [...document.querySelectorAll("button")].find(b => /^Advanced$/i.test((b.textContent || "").trim())); el?.scrollIntoView({ block: "center" }); el?.click(); })()`);
  await waitFor(() => ev(`!!document.querySelector('button[aria-label="Change icon"]')`), 10000);
  await ev(`(() => { const el = document.querySelector('button[aria-label="Change icon"]'); el?.scrollIntoView({ block: "center" }); el?.click(); })()`);
  await waitFor(() => ev(`!!document.querySelector('[role="dialog"]') && !!document.querySelector('[role="radiogroup"][aria-label="Icon"]')`), 10000);
  const swatchState = await ev(`(() => {
    const group = document.querySelector('[role="radiogroup"][aria-labelledby="subagent-tint-label"]');
    const checked = group?.querySelector('[role="radio"][aria-checked="true"]');
    if (!checked) return null;
    checked.focus();
    const cs = getComputedStyle(checked);
    return {
      hasCheckSvg: Boolean(checked.querySelector("svg")),
      className: checked.className,
      outlineStyle: cs.outlineStyle,
      boxShadow: cs.boxShadow,
    };
  })()`);
  check(
    "subagent icon picker swatch terpilih memakai ikon Check tanpa ring-offset / outline fokus",
    Boolean(swatchState?.hasCheckSvg) && !swatchState.className.includes("ring-offset") && swatchState.outlineStyle === "none" && swatchState.boxShadow === "none",
    swatchState,
  );
  await shot("t7-icon-picker-light-1280");

  // 3. Lebar 720x800 dan 720x600 (light & dark), pastikan 0 hscroll dan fokus tanpa cincin
  for (const [theme, w, h] of [
    ["light", 720, 800],
    ["dark", 720, 800],
    ["tasku-light", 720, 800],
    ["dark", 720, 600],
  ]) {
    await navigate(
      "#/settings?section=models",
      theme,
      w,
      h,
      `!!document.querySelector('input[placeholder="Search settings"]')`,
    );
    const hs = await hscroll();
    const sSel = `document.querySelector('input[placeholder="Search settings"]')`;
    await ev(`(${sSel})?.focus()`);
    await sleep(120);
    const st = await readFocusStyle(sSel);
    report.widths[`${theme}-${w}x${h}`] = { hscroll: hs, focus: st };
    check(`${theme} ${w}x${h}: 0 hscroll dan Search settings tanpa cincin`, !hs && noRing(st), { hs, st });
    await shot(`t7-search-${theme}-${w}x${h}`);
  }

  check("0 galat konsol/exception runtime", consoleErrors.length === 0, consoleErrors);
  report.failures = failures;
  writeFileSync(join(outDir, "hasil.json"), JSON.stringify(report, null, 2));
  const total = Object.keys(report.checks).length;
  const passed = total - failures.length;
  console.log(`25c.2 Electron interaksi: ${passed}/${total} lulus`);
  if (failures.length) {
    console.error("Gagal:\n" + failures.map((f) => " - " + f).join("\n"));
    process.exitCode = 1;
  }
} finally {
  try {
    electron.kill();
  } catch {
    // abaikan
  }
  await sleep(500);
  try {
    rmSync(dataDir, { recursive: true, force: true });
  } catch {
    // abaikan
  }
}
