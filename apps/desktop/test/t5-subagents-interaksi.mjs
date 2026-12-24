/**
 * T5: Subagents satu halaman, New team dan New bot tanpa segmen. Electron nyata, terang+gelap, 1280 dan 720 px.
 * Data SEMENTARA (WORKS_DATA_DIR sementara, seed `22-sa-1-seed.py`), port debug acak, fokus diemulasi.
 *   node test/t5-subagents-interaksi.mjs <direktori-keluaran>
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = resolve(process.argv[2] ?? join(here, "out", "t5"));
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
const dataDir = mkdtempSync(join(tmpdir(), "works-t5-"));
for (const mode of ["base", "more", "sugg"]) execFileSync(python, ["-I", join(here, "22-sa-1-seed.py"), dataDir, mode, "t5"], { stdio: "pipe" });

const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"), NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const ev = (e) => page.evaluate(e);
const report = { consoleErrors: [], measures: {} };
const failures = [];
const check = (name, ok, detail) => {
  console.log(`  ${ok ? "OK  " : "FAIL"} ${name}${ok || detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`);
  if (!ok) failures.push(`${name}: ${JSON.stringify(detail ?? ok)}`);
};
async function waitFor(fn, timeout = 25000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      /* ulangi */
    }
    await sleep(150);
  }
  return null;
}
const has = (expr) => waitFor(() => ev(`!!(${expr})`), 15000);
const byText = (sel, text) => `[...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.textContent.trim() === ${JSON.stringify(text)})`;
const byStart = (sel, text) => `[...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.textContent.trim().startsWith(${JSON.stringify(text)}))`;
async function click(expr) {
  const c = await waitFor(() => ev(`(() => { const el = ${expr}; if (!el) return null; el.scrollIntoView({ block: "nearest" }); const r = el.getBoundingClientRect(); return r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`), 10000);
  if (!c) throw new Error(`tidak ditemukan: ${expr}`);
  for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x: c.x, y: c.y, button: "left", clickCount: 1 });
  await sleep(350);
}
async function escape() {
  for (const type of ["rawKeyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await sleep(400);
}
const viewport = async (width, height = 800) => {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await sleep(350);
};
/** Ukuran yang diperiksa di setiap tangkapan: gulir datar, segmen, teks terpotong, garis yang menyentuh tepi kartu. */
const measure = () =>
  ev(`(() => {
    const seen = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const dialog = [...document.querySelectorAll('[role=dialog], [role=alertdialog]')].filter(seen).pop();
    const scope = dialog ?? document.querySelector('.settings-scale') ?? document.body;
    const wide = [document.documentElement, scope].some((el) => el.scrollWidth > el.clientWidth + 1);
    const segments = [...scope.querySelectorAll('[role=tablist], [role=radiogroup][aria-label="Subagents view"], [role=radiogroup][aria-label="How to create"]')].filter(seen).length;
    const truncated = [...scope.querySelectorAll('*')].filter((el) => seen(el) && getComputedStyle(el).textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent.trim().slice(0, 60));
    const flush = [];
    for (const card of scope.querySelectorAll('.pane-card, section, .rounded-xl')) {
      const box = card.matches('.pane-card') && card.querySelector('[data-card-head]') ? card.lastElementChild : card;
      if (!box) continue;
      const c = box.getBoundingClientRect();
      for (const el of box.querySelectorAll('*')) {
        if (!seen(el) || parseFloat(getComputedStyle(el).borderTopWidth) === 0 || parseFloat(getComputedStyle(el).borderLeftWidth) > 0) continue;
        if (/^(INPUT|TEXTAREA|BUTTON|SELECT)$/.test(el.tagName)) continue;
        const r = el.getBoundingClientRect();
        if (r.left - c.left < 2 || c.right - r.right < 2) flush.push(el.textContent.trim().slice(0, 40));
      }
    }
    const root = document.querySelector("div.h-dvh");
    const shifted = Boolean(root) && root.scrollHeight > root.clientHeight + 1;
    return { wide, shifted, segments, truncated, flush: [...new Set(flush)] };
  })()`);
async function shot(name) {
  await sleep(300);
  const m = await measure();
  report.measures[name] = m;
  check(`${name}: tanpa gulir datar`, !m.wide);
  check(`${name}: layout aplikasi tidak bisa tergulir`, !m.shifted);
  check(`${name}: tanpa segmen`, m.segments === 0, m.segments);
  check(`${name}: garis tidak menyentuh tepi`, m.flush.length === 0, m.flush);
  if (m.truncated.length) console.log(`  info ${name}: terpotong ${JSON.stringify(m.truncated)}`);
  writeFileSync(join(outDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
}
const scrollPane = (top) => ev(`(document.querySelector('.settings-scale').scrollTop = ${top}, true)`);
/** Tombol (teks persis) utuh di dalam jendela setelah digulirkan ke pandangan. */
const reachable = (label) => ev(`(() => { const el = ${byText("button", label)}; if (!el) return false; el.scrollIntoView({ block: "nearest" }); const r = el.getBoundingClientRect(); return r.width > 0 && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth; })()`);
async function open(hash, ready) {
  await ev(`location.hash = ${JSON.stringify(hash)}; window.__old = true`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!window.__old && document.readyState === "complete"`));
  if (!(await has(ready))) throw new Error(`halaman tidak siap: ${hash}`);
  await sleep(700);
}

try {
  page = await waitForPage(port, { urlIncludes: "app://works/", timeout: 90_000 });
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  page.on((evt) => {
    if (evt.method === "Runtime.consoleAPICalled" && evt.params?.type === "error") report.consoleErrors.push((evt.params.args ?? []).map((a) => a.value ?? a.description ?? "").join(" "));
    else if (evt.method === "Runtime.exceptionThrown") report.consoleErrors.push(evt.params?.exceptionDetails?.text ?? "exceptionThrown");
  });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await ev(`localStorage.setItem("works.setup.skipped", "1"); localStorage.setItem("works.activeTeamId.v1", "umum")`);

  for (const theme of ["light", "dark"]) {
    for (const width of [1280, 720]) {
      const tag = `${theme}-${width}`;
      await viewport(width);
      await ev(`localStorage.setItem("works.theme", ${JSON.stringify(theme)}); sessionStorage.clear()`);

      // Subagents: daftar, lalu pengaturan (Advanced terbuka) di bawahnya
      await open("#/settings?section=subagents", byText("button", "New profile"));
      await shot(`daftar-${tag}`);
      await click(byText("button", "Advanced"));
      await ev(`(${byText("button", "Save settings")}).scrollIntoView({ block: "center" })`);
      await shot(`pengaturan-${tag}`);
      await scrollPane(100000);
      await shot(`lainnya-${tag}`);
      check(`${tag}: Save settings terjangkau`, await reachable("Save settings"));

      // Halaman satu profil, lalu peringatan isian belum disimpan
      await scrollPane(0);
      await click(byStart(".settings-scale button", "Local researcher"));
      await has(`document.querySelector("#profile-name")`);
      await shot(`profil-${tag}`);
      check(`${tag}: Save changes terjangkau`, await reachable("Save changes"));
      await shot(`profil-simpan-${tag}`);
      await scrollPane(100000);
      await shot(`profil-bawah-${tag}`);
      await scrollPane(0);
      await ev(`document.querySelector("#profile-name").focus()`);
      await page.send("Input.insertText", { text: " draft" });
      await sleep(200);
      await click(`[...document.querySelectorAll("button")].filter((e) => e.textContent.trim() === "Subagents" && e.getBoundingClientRect().width).pop()`);
      check(`${tag}: peringatan isian belum disimpan`, await has(`document.querySelector('[role=alertdialog], [role=dialog]')`));
      await shot(`belum-disimpan-${tag}`);
      await escape();
      check(`${tag}: isian bertahan`, await ev(`document.querySelector("#profile-name")?.value.endsWith(" draft")`));
      await click(byText("form button", "Cancel"));
      await sleep(300);
      // Cancel pada isian kotor boleh bertanya juga: buang bila dialognya muncul.
      if (await ev(`!!document.querySelector('[role=alertdialog]')`)) await click(`[...document.querySelectorAll('[role=alertdialog] button')].pop()`);

      // New team: langkah pertama, Describe, template (dibuka dari halaman Teams: sidebar tidak tampil di 720)
      await open("#/settings?section=teams", byStart(".settings-scale button", "New team"));
      await click(byStart(".settings-scale button", "New team"));
      await has(`document.querySelector("[data-create-team-modal]")`);
      await shot(`tim-awal-${tag}`);
      await click(byStart("[data-create-team-modal] button", "Describe it instead"));
      await shot(`tim-describe-${tag}`);
      await click(`document.querySelector('[role=dialog] button[aria-label="Back"]')`);
      await click(byStart("[data-create-team-modal] button", "Use a template"));
      await has(`document.querySelector("[data-template]")`);
      await shot(`tim-template-${tag}`);
      await escape();

      // New bot: langkah pertama, template
      await open("#/settings?section=teams", byStart(".settings-scale button", "New bot"));
      await click(byStart(".settings-scale button", "New bot"));
      await has(`document.querySelector("[data-create-bot-modal]")`);
      await shot(`bot-awal-${tag}`);
      const submit = await ev(`[...document.querySelectorAll('[data-create-bot-modal] button[type=submit]')].pop()?.textContent.trim()`);
      check(`${tag}: tombol buat bot terjangkau`, Boolean(submit) && (await reachable(submit)), submit);
      await shot(`bot-awal-bawah-${tag}`);
      await click(byStart("[data-create-bot-modal] button", "Use a template"));
      await has(`document.querySelector("[data-template]")`);
      await shot(`bot-template-${tag}`);
      await escape();
    }
  }
  check("0 console errors", report.consoleErrors.length === 0, report.consoleErrors);
} catch (error) {
  console.error(error);
  check("skrip jalan tanpa galat", false, String(error));
} finally {
  writeFileSync(join(outDir, "hasil.json"), JSON.stringify(report, null, 2));
  try { page?.close?.(); } catch { /* sudah tutup */ }
  killProcessTree(electron);
  await sleep(1000);
  try { rmSync(dataDir, { recursive: true, force: true }); } catch { /* terkunci */ }
  console.log(`\nfailed: ${failures.length}`);
  process.exit(failures.length ? 1 : 0);
}
