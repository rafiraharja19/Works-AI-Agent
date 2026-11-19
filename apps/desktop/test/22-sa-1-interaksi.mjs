/**
 * 22.U-sa-1 Subagents ringkas (kerangka dan daftar): Electron nyata, terang+gelap, 720/1280/1920, sebelum dan sesudah muat ulang.
 * Data SEMENTARA (WORKS_DATA_DIR sementara, seed `22-sa-1-seed.py`), port debug acak, fokus diemulasi.
 * Mengukur juga kontras teks pada baris profil mati (opasitas 70%, yang dilewati `test:ui-sweep --tier kontras`).
 *   node test/22-sa-1-interaksi.mjs <direktori-keluaran>
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, listTargets } from "./cdp.mjs";
import { PAGE_HELPERS } from "./ui-sweep-scenarios.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.argv[2] ?? join(here, "out", "22-sa-1");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
const dataDir = mkdtempSync(join(tmpdir(), "works-22sa1-"));
const seed = (mode, tag = "a") => execFileSync(python, ["-I", join(here, "22-sa-1-seed.py"), dataDir, mode, tag], { stdio: "pipe", encoding: "utf8" });
seed("base");
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const ev = (e) => page.evaluate(e);
const report = {};
const failures = [];
const check = (r, name, ok, detail) => {
  r[name] = detail ?? ok;
  if (!ok) failures.push(`${name}: ${JSON.stringify(detail ?? ok)}`);
};
const shot = async (n) => writeFileSync(join(outDir, `${n}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function waitFor(fn, timeout = 20000) {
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
async function key(k, { code = k, vk = 0 } = {}) {
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", modifiers: 0, key: k, code, windowsVirtualKeyCode: vk });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers: 0, key: k, code, windowsVirtualKeyCode: vk });
}
const mouse = (type, x, y, buttons = 1) => page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: 1 });
const center = (sel) => ev(`(() => { const el = ${sel}; if (!el) return null; el.scrollIntoView?.({ block: "nearest" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
async function click(sel) {
  const c = await center(sel);
  if (!c) return false;
  await mouse("mouseMoved", c.x, c.y, 0);
  await mouse("mousePressed", c.x, c.y);
  await mouse("mouseReleased", c.x, c.y, 0);
  await sleep(250);
  return true;
}
const byText = (sel, text) => `[...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.textContent.trim() === ${JSON.stringify(text)})`;
const byStart = (sel, text) => `[...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.textContent.trim().startsWith(${JSON.stringify(text)}))`;
const radio = (group, label) => `[...document.querySelectorAll('[role=radiogroup][aria-label="${group}"] [role=radio]')].find((e) => e.textContent.trim() === ${JSON.stringify(label)})`;
const api = (method, path, body) =>
  ev(`(async () => { const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" }, body: ${body === undefined ? "undefined" : JSON.stringify(JSON.stringify(body))} }); return r.status; })()`);
async function go() {
  await ev(`location.hash = "#/settings?section=subagents"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("main, aside")`));
  await waitFor(() => ev(`!!document.querySelector('[role=radiogroup][aria-label="Subagents view"]')`), 15000);
  await sleep(900);
}
const root = `document.querySelector('[role=radiogroup][aria-label="Subagents view"]').parentElement.parentElement`;
const primaries = () => ev(`[...document.querySelectorAll("button")].filter((b) => b.getAttribute("data-variant") === "primary" && b.offsetParent).map((b) => b.textContent.trim())`);
const hscroll = () => ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`);
const controls = () => ev(`(() => { const r = ${root}; const q = 'button:not([aria-expanded]), input, [role=radio], [role=switch], [role=combobox], a[href]'; return [...r.querySelectorAll(q)].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(e).visibility !== "hidden" && e.getAttribute("aria-hidden") !== "true" && e.closest("[hidden]") === null; }).length; })()`);
const contentHeight = () => ev(`Math.round(${root}.getBoundingClientRect().height)`);
const rowNames = () => ev(`[...document.querySelectorAll("[data-profile-row]")].map((r) => r.querySelector("button[aria-expanded]").querySelector("span.truncate")?.textContent.trim())`);
const openRows = () => ev(`document.querySelectorAll('[data-profile-row][data-open="true"]').length`);
/** Kontras teks baris mati: nama dan "model · tool" pada opasitas 70% (tabel §2.2: >= 4,5:1). */
const dimContrast = () =>
  ev(`(() => {
    const out = [];
    for (const row of document.querySelectorAll('[data-profile-row]')) {
      const sw = row.querySelector('[role=switch]');
      if (!sw || sw.getAttribute('aria-checked') === 'true') continue;
      for (const el of row.querySelectorAll('button[aria-expanded] span')) {
        if (el.children.length || !el.textContent.trim()) continue;
        const { fg, bg, opacity } = window.__sweep.effective(el);
        out.push({ text: el.textContent.trim().slice(0, 28), opacity, ratio: Math.round(window.__sweep.ratio(fg, bg) * 100) / 100 });
      }
    }
    return out;
  })()`);

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60000);
    for (const theme of ["light", "dark"]) {
    for (const width of [720, 1280, 1920]) {
      const tag = `${theme}-${width}`;
      const r = (report[tag] = {});
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
      await ev(`localStorage.setItem("works.theme", ${JSON.stringify(theme)}); sessionStorage.clear()`);
      // keadaan awal: hanya profil bawaan, tanpa usulan, subagen nyala
      for (const p of ["peneliti-lokal", "pengekstrak-tabel", "penulis-email", "penyiap-rapat", "triase-inbox", "catatan-rilis"]) await api("DELETE", `/api/subagents/profiles/${p}`);
      await ev(`(async () => { const h = { Authorization: "Bearer " + window.works.token }; const r = await (await fetch(window.works.apiBase + "/api/subagents/proposals", { headers: h })).json(); for (const p of r.proposals) await fetch(window.works.apiBase + "/api/subagents/proposals/" + p.id + "/dismiss", { method: "POST", headers: h }); })()`);
      await api("PUT", "/api/subagents/settings", { enabled: true, default_profile: "peneliti" });
      await go();
      await ev(PAGE_HELPERS);
      // 3 profil
      r.segments = await ev(`[...document.querySelectorAll('[role=radiogroup][aria-label="Subagents view"] [role=radio]')].map((e) => e.textContent.trim() + (e.getAttribute("aria-checked") === "true" ? "*" : ""))`);
      r.rows3 = await rowNames();
      r.controls3 = await controls();
      r.height3 = await contentHeight();
      r.primaries3 = await primaries();
      check(r, "primary-satu", (await primaries()).length === 1);
      if (width >= 1280) check(r, "tinggi-3-profil<=260", r.height3 <= 260, r.height3);
      check(r, "kontrol<=9-lebar>=1280", width < 1280 || r.controls3 <= 9, r.controls3);
      check(r, "tanpa-hscroll", !(await hscroll()));
      await shot(`3-profil-${tag}`);
      // baris terbuka: satu sekaligus
      await click(byStart("[data-profile-row] button[aria-expanded]", "Summarizer"));
      await shot(`baris-terbuka-${tag}`);
      await click(byStart("[data-profile-row] button[aria-expanded]", "Researcher"));
      check(r, "satu-baris-terbuka", (await openRows()) === 1);
      await click(`document.querySelector('button[aria-label^="More actions for"]')`);
      r.rowMenu = await ev(`[...document.querySelectorAll('[role=menuitem]')].map((m) => m.textContent.trim())`);
      check(r, "menu-baris", JSON.stringify(r.rowMenu) === JSON.stringify(["Make default", "Duplicate…", "Delete…"]), r.rowMenu);
      await shot(`menu-baris-${tag}`);
      await key("Escape", { code: "Escape", vk: 27 });
      await sleep(300);
      // New profile di puncak daftar
      await click(byText("button", "New profile"));
      check(r, "form-baru-di-atas", await ev(`(() => { const f = document.querySelector("form"); const row = document.querySelector("[data-profile-row]"); return !!f && !!row && (f.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0; })()`));
      await shot(`profil-baru-${tag}`);
      await click(byText("form button", "Cancel"));
      // menu pane
      await click(`document.querySelector('button[aria-label="More actions"]')`);
      r.paneMenu = await ev(`[...document.querySelectorAll('[role=menuitem]')].map((m) => m.textContent.trim())`);
      check(r, "menu-pane", r.paneMenu.length === 3, r.paneMenu);
      await shot(`menu-pane-${tag}`);
      await key("Escape", { code: "Escape", vk: 27 });
      await sleep(300);
      // cari tanpa hasil + hitungan
      await click(`document.querySelector('input[aria-label="Search profiles"]')`);
      await page.send("Input.insertText", { text: "invoice" });
      await sleep(400);
      check(r, "cari-kosong", await ev(`/No profiles match/.test(document.body.innerText)`));
      await shot(`cari-kosong-${tag}`);
      await click(byText("button", "Clear search"));
      // tidak ada yang aktif: matikan lewat filter tidak mungkin tanpa mengubah data; cek filter Active saja
      await click(radio("Show profiles", "Active"));
      r.activeCount = await ev(`document.querySelector('[role=status]')?.textContent.trim()`);
      await click(radio("Show profiles", "All"));
      // 8 profil + satu mati + satu berisiko
      seed("more");
      await go();
      await ev(PAGE_HELPERS);
      r.rows8 = (await rowNames()).length;
      r.height8 = await contentHeight();
      check(r, "7-profil", r.rows8 === 7, r.rows8); // 2 bawaan (Researcher belum dipecah) + 5 seed
      r.risky = await ev(`document.querySelectorAll('[data-profile-row] [role=img][aria-label="Risky tool mix"]').length`);
      r.dimContrast = await dimContrast();
      check(r, "kontras-baris-mati>=4.5", r.dimContrast.length > 0 && r.dimContrast.every((x) => x.ratio >= 4.5), r.dimContrast);
      await shot(`8-profil-${tag}`);
      // usulan
      seed("sugg", `${theme[0]}${width}`);
      await go();
      await ev(PAGE_HELPERS);
      check(r, "strip-usulan", await ev(`!!document.querySelector('section[aria-label="Suggested profiles"]')`));
      r.suggHeight = await contentHeight();
      await shot(`usulan-${tag}`);
      await click(`document.querySelector('section[aria-label="Suggested profiles"] button[aria-label^="More actions for"]')`);
      r.suggMenu = await ev(`[...document.querySelectorAll('[role=menuitem]')].map((m) => m.textContent.trim())`);
      await shot(`menu-usulan-${tag}`);
      await click(byText("[role=menuitem]", "Edit then create…"));
      check(r, "edit-lalu-buat", await ev(`!!document.querySelector("form button[type=submit]") && /Create turned-off profile/.test(document.body.innerText)`));
      await shot(`edit-usulan-${tag}`);
      await click(byText("form button", "Cancel"));
      // subagen mati
      await api("PUT", "/api/subagents/settings", { enabled: false });
      await go();
      check(r, "pemberitahuan-mati", await ev(`/Subagents are turned off/.test(document.body.innerText)`));
      await shot(`subagen-mati-${tag}`);
      await click(radio("Subagents view", "Settings"));
      check(r, "settings-baris-disabled", await ev(`document.querySelector("#sub-max_parallel")?.disabled === true && [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Advanced")?.disabled === true`));
      await shot(`settings-mati-${tag}`);
      await api("PUT", "/api/subagents/settings", { enabled: true });
      await go();
      // segmen diingat: setelah muat ulang masih Settings
      r.afterReloadSegments = await ev(`[...document.querySelectorAll('[role=radiogroup][aria-label="Subagents view"] [role=radio]')].map((e) => e.textContent.trim() + (e.getAttribute("aria-checked") === "true" ? "*" : ""))`);
      check(r, "segmen-diingat", JSON.stringify(r.afterReloadSegments) === JSON.stringify(["Profiles", "Settings*"]), r.afterReloadSegments);
      check(r, "settings-tanpa-new-profile", !(await ev(`[...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "New profile")`)));
      await shot(`settings-${tag}`);
      await click(byText("button", "Advanced"));
      check(r, "advanced-lima-batas", (await ev(`document.querySelectorAll('input[id^="sub-max_"], #sub-skill_char_budget').length`)) === 6);
      await shot(`settings-advanced-${tag}`);
      check(r, "tanpa-hscroll-settings", !(await hscroll()));
      // kembali ke Profiles untuk iterasi berikut
      await click(radio("Subagents view", "Profiles"));
    }
  }
  report.failures = failures;
  writeFileSync(join(outDir, "hasil.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ failures, perTag: Object.fromEntries(Object.entries(report).filter(([k]) => /^(light|dark)-/.test(k)).map(([k, v]) => [k, { controls3: v.controls3, height3: v.height3, height8: v.height8, suggHeight: v.suggHeight, dimMin: Math.min(...(v.dimContrast ?? []).map((x) => x.ratio)) }])) }, null, 2));
} finally {
  try { electron.kill(); } catch { /* sudah mati */ }
}
