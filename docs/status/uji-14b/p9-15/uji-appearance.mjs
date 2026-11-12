/**
 * 9.15: Appearance akhir (tema kode, ukuran, nomor baris) di Electron terang + gelap. Data SEMENTARA + seed demo. Foto jendela saja (bukan layar penuh).
 *   node docs/status/uji-14b/p9-15/uji-appearance.mjs
 */
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage } from "../../../../apps/desktop/test/cdp.mjs";
import { findPython } from "../../../../apps/desktop/test/demo-data.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..", "..", "..", "..", "apps", "desktop");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dataDir = mkdtempSync(join(tmpdir(), "works-p915a-"));
mkdirSync(join(dataDir, "desktop"), { recursive: true });
writeFileSync(join(dataDir, "desktop", "desktop-settings.json"), JSON.stringify({ updateFeedUrl: "off" }));
execFileSync(findPython(), ["-I", join(desktopDir, "..", "..", "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { env: { ...process.env, WORKS_DATA_DIR: dataDir }, stdio: "inherit" }); // seed audit (berisi "W4 Kode dan diagram")
execFileSync(findPython(), ["-I", join(here, "seed_kode_panjang.py"), dataDir, join(desktopDir, "..", "..", "services", "agent")], { stdio: "inherit" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: findPython() };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
const results = [];
const check = (name, ok, detail = "") => (results.push({ name, ok, detail }), console.log(`  ${ok ? "OK   " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`));
async function waitFor(fn, t = 60_000) {
  const end = Date.now() + t;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {}
    await sleep(300);
  }
  return null;
}
let page;
const shot = async (name) => writeFileSync(join(here, name), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const api = (path) => page.evaluate(`fetch(window.works.apiBase + ${JSON.stringify(path)}, { headers: { Authorization: 'Bearer ' + window.works.token } }).then((r) => r.json())`);
const probe = `(() => { const v = [...document.querySelectorAll('[data-code-view]')].sort((x, y) => y.querySelectorAll('[data-line]').length - x.querySelectorAll('[data-line]').length)[0]; if (!v) return null; const cs = getComputedStyle(v); const line = v.querySelector('[data-line]'); return { theme: v.dataset.codeTheme, highlighted: v.dataset.codeHighlighted, bg: cs.backgroundColor, fg: cs.color, size: cs.fontSize, tok: getComputedStyle(v.querySelector('[data-line] span span span') || v).color, numbers: v.querySelectorAll('[data-line-number]').length, lines: v.querySelectorAll('[data-line]').length, dataTheme: document.documentElement.dataset.theme, codeSizeAttr: document.documentElement.getAttribute('data-code-size') }; })()`;
try {
  page = await waitFor(() => connectPage(port), 90_000);
  await waitFor(() => page.evaluate(`!!window.works?.desktop?.setTheme && document.readyState === "complete"`), 90_000);
  await sleep(2000);
  const convs = (await api("/api/conversations")).conversations ?? (await api("/api/conversations"));
  let codeConv = null;
  for (const c of convs) {
    const msgs = await api(`/api/conversations/${c.id}/messages`);
    if (c.title === "P915 kode 14 baris") {
      codeConv = c.id;
      break;
    }
  }
  check("conversation seed berisi blok kode", Boolean(codeConv), String(codeConv));
  const settle = async () => (await page.evaluate(`document.querySelector('[data-code-view]')?.scrollIntoView({ block: 'center' })`), await sleep(1500));
  const setApp = (patch) => page.evaluate(`(() => { const k = 'works.appearance'; const cur = JSON.parse(localStorage.getItem(k) || '{}'); localStorage.setItem(k, JSON.stringify({ ...cur, ...${JSON.stringify(patch)} })); location.reload(); })()`);
  const reload = async () => (await sleep(2500), await waitFor(() => page.evaluate(`document.readyState === "complete" && !!document.querySelector('[data-code-view]')`)), await settle());
  await page.evaluate(`location.hash = "#/chat?c=${codeConv}"`);
  await waitFor(() => page.evaluate(`!!document.querySelector('[data-code-view]')`));
  for (const mode of ["light", "dark"]) {
    console.log(`== ${mode} ==`);
    await page.evaluate(`(localStorage.setItem("works.theme", ${JSON.stringify(mode)}), window.works.desktop.setTheme(${JSON.stringify(mode)}))`);
    await sleep(800);
    await setApp({ codeThemeLight: "claude-light", codeThemeDark: "claude-dark", codeFontSize: "13", showLineNumbers: true });
    await reload();
    const a = await page.evaluate(probe);
    await shot(`appearance-${mode}-bawaan.png`);
    check(`${mode}: tema kode bawaan terpasang dan tersorot`, a?.theme === `claude-${mode}` && a.highlighted === "true" && a.dataTheme === mode, JSON.stringify(a));
    check(`${mode}: nomor baris tampil (bawaan)`, a?.numbers > 0, `nomor=${a?.numbers} baris=${a?.lines}`);
    await setApp(mode === "light" ? { codeThemeLight: "github-light", codeFontSize: "16", showLineNumbers: false } : { codeThemeDark: "dracula", codeFontSize: "16", showLineNumbers: false });
    await reload();
    const b = await page.evaluate(probe);
    await shot(`appearance-${mode}-ubah.png`);
    check(`${mode}: tema kode berganti (id dan warna token)`, b?.theme === (mode === "light" ? "github-light" : "dracula") && b.tok !== a.tok, `${a?.theme}/${a?.tok} -> ${b?.theme}/${b?.tok}`);
    check(`${mode}: ukuran 16 diterapkan`, b?.size === "16px", `size=${b?.size} attr=${b?.codeSizeAttr}`);
    check(`${mode}: nomor baris mati -> tidak ada nomor`, b?.numbers === 0, `nomor=${b?.numbers}`);
    await page.evaluate(`location.hash = "#/settings?section=appearance"`);
    await sleep(1500);
    await shot(`appearance-${mode}-pane.png`);
    await page.evaluate(`location.hash = "#/chat?c=${codeConv}"`);
    await waitFor(() => page.evaluate(`!!document.querySelector('[data-code-view]')`));
  }
  await setApp({ codeThemeLight: "claude-light", codeThemeDark: "claude-dark", codeFontSize: "13", showLineNumbers: true });
} catch (e) {
  check("skrip selesai tanpa galat", false, String(e?.stack ?? e));
} finally {
  writeFileSync(join(here, "hasil-appearance.json"), JSON.stringify({ dataDir, results }, null, 2));
  try {
    await page?.evaluate("window.works.desktop.quit()");
  } catch {}
  await sleep(4000);
  try {
    execFileSync("taskkill", ["/pid", String(electron.pid), "/T", "/F"], { stdio: "ignore" });
  } catch {}
  console.log(`\n${results.filter((r) => !r.ok).length} gagal dari ${results.length}`);
}
