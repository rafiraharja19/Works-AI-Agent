/**
 * 22.U-sa-2 Subagents ringkas (form dasar + Advanced): Electron nyata, terang+gelap, 720/1280/1920, sebelum dan sesudah muat ulang.
 * Data SEMENTARA (WORKS_DATA_DIR sementara, seed `22-sa-1-seed.py`), port debug acak, fokus diemulasi.
 * Mengukur juga kontras teks pada baris profil mati (opasitas 70%, yang dilewati `test:ui-sweep --tier kontras`).
 *   node test/22-sa-2-interaksi.mjs <direktori-keluaran>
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
const outDir = process.argv[2] ?? join(here, "out", "22-sa-2");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
const dataDir = mkdtempSync(join(tmpdir(), "works-22sa2-"));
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
const api = (method, path, body) =>
  ev(`(async () => { const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" }, body: ${body === undefined ? "undefined" : JSON.stringify(JSON.stringify(body))} }); return r.status; })()`);
async function go() {
  await ev(`location.hash = "#/settings?section=subagents"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("main, aside")`));
  await waitFor(() => ev(`!!${card("Profiles")}`), 15000);
  await sleep(900);
}
/** Halaman T5: tanpa segmen; daftar berupa kartu "Profiles", rincian satu halaman per profil. */
const card = (title) => `[...document.querySelectorAll("section.pane-card")].find((s) => s.querySelector("h2")?.textContent.trim() === ${JSON.stringify(title)})`;
const rows = `[...(${card("Profiles")}?.querySelectorAll("[data-card-body] .card-row > button") ?? [])]`;
const rowByName = (name) => `${rows}.find((b) => b.querySelector("span.truncate")?.textContent.trim() === ${JSON.stringify(name)})`;
const rowNames = () => ev(`${rows}.map((b) => b.querySelector("span.truncate")?.textContent.trim())`);
const trailBack = `[...document.querySelectorAll("button")].filter((e) => e.textContent.trim() === "Subagents" && e.getBoundingClientRect().width).pop()`;
const primaries = () => ev(`[...document.querySelectorAll("button")].filter((b) => b.getAttribute("data-variant") === "primary" && b.offsetParent).map((b) => b.textContent.trim())`);
const hscroll = () => ev(`[document.documentElement, document.querySelector(".settings-scale")].some((e) => e.scrollWidth > e.clientWidth + 1)`);
const shifted = () => ev(`(() => { const a = document.querySelector("div.h-dvh"); return a.scrollHeight > a.clientHeight + 1; })()`);
const segments = () => ev(`document.querySelectorAll('.settings-scale [role=tablist], [role=radiogroup][aria-label="Subagents view"]').length`);
/** Kontras teks baris mati (opasitas 70%, tabel §2.2: >= 4,5:1). */
const dimContrast = () =>
  ev(`(() => {
    const out = [];
    for (const row of ${rows}) {
      if (![...row.querySelectorAll("span")].some((s) => s.textContent.trim() === "Off")) continue;
      for (const el of row.querySelectorAll("span")) {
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
  const form = `document.querySelector("#profile-name")?.closest("form")`;
  const inForm = (sel, text) => `[...${form}.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.textContent.trim() === ${JSON.stringify(text)})`;
  const openForm = () => waitFor(() => ev(`!!${form}`));
  const hasLabel = (re) => ev(`!![...${form}.querySelectorAll("label, legend")].find((e) => ${re}.test(e.textContent.trim()) && e.offsetParent)`);
  const hasIcon = () => ev(`!!${form}.querySelector('button[aria-label="Change icon"]')`);
  const advIsOpen = () => ev(`${inForm("button[aria-expanded]", "Advanced")}?.getAttribute("aria-expanded") === "true"`);
  const formAdvHidden = async (r) => {
    check(r, "advanced-terlipat", !(await advIsOpen()));
    for (const t of ["Skills", "ID"]) check(r, `tersembunyi-${t}`, !(await hasLabel(new RegExp(`^${t}`))));
    check(r, "ikon-tersembunyi", !(await hasIcon()));
  };
  const clickAdv = async () => { await click(inForm("button", "Advanced")); await ev(`[...${form}.querySelectorAll("button")].pop().scrollIntoView({ block: "end" })`); await sleep(250); };
  const backToList = () => waitFor(() => ev(`!document.querySelector("#profile-name") && !!${card("Profiles")}`));
  for (const theme of ["light", "dark"]) {
    for (const width of [720, 1280, 1920]) {
      const tag = `${theme}-${width}`;
      const r = (report[tag] = {});
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
      await ev(`localStorage.setItem("works.theme", ${JSON.stringify(theme)}); sessionStorage.clear()`);
      for (const p of ["pengekstrak-tabel", "penulis-email", "penyiap-rapat", "triase-inbox", "catatan-rilis", "uji-sa2"]) await api("DELETE", `/api/subagents/profiles/${p}`);
      await ev(`(async () => { const h = { Authorization: "Bearer " + window.works.token }; const x = await (await fetch(window.works.apiBase + "/api/subagents/proposals", { headers: h })).json(); for (const p of x.proposals) await fetch(window.works.apiBase + "/api/subagents/proposals/" + p.id + "/dismiss", { method: "POST", headers: h }); })()`);
      await api("PUT", "/api/subagents/settings", { enabled: true, default_profile: "peneliti" });
      await go();
      await ev(PAGE_HELPERS);
      // Web researcher dan Local researcher: tanpa peringatan, di baris maupun di halaman
      r.rows = await rowNames();
      check(r, "dua-researcher", r.rows.includes("Web researcher") && r.rows.includes("Local researcher"), r.rows);
      check(r, "tanpa-tanda-risky-baris", (await ev(`${rows}.filter((b) => b.querySelector('[role=img][aria-label="Risky tool mix"]')).length`)) === 0);
      await click(rowByName("Local researcher"));
      check(r, "form-terbuka", !!(await openForm()));
      await sleep(500);
      check(r, "tanpa-peringatan-local", (await ev(`${form}.querySelectorAll('[role=alert]').length`)) === 0);
      await formAdvHidden(r);
      for (const t of ["Time limit", "Steps", "Result length"]) check(r, `terlihat-${t}`, await hasLabel(new RegExp(`^${t}`)));
      check(r, "tanpa-hscroll-dasar", !(await hscroll()));
      await shot(`form-dasar-${tag}`);
      await clickAdv();
      check(r, "advanced-terbuka", await advIsOpen());
      check(r, "terlihat-Skills", await hasLabel(/^Skills/));
      check(r, "ikon-terlihat", await hasIcon());
      check(r, "profil-ada-tanpa-ID", !(await hasLabel(/^ID/)));
      check(r, "tanpa-hscroll-advanced", !(await hscroll()));
      check(r, "layout-tidak-tergulir", !(await shifted()));
      await shot(`form-advanced-${tag}`);
      await click(inForm("button", "Cancel"));
      await backToList();
      await click(rowByName("Web researcher"));
      await openForm();
      await sleep(500);
      check(r, "tanpa-peringatan-web", (await ev(`${form}.querySelectorAll('[role=alert]').length`)) === 0);
      await shot(`form-web-researcher-${tag}`);
      await click(inForm("button", "Cancel"));
      await backToList();
      // profil berisiko buatan pemilik: tanda di baris, pesan di halaman
      seed("more");
      await go();
      await ev(PAGE_HELPERS);
      check(r, "tanda-risky-baris", (await ev(`${rows}.filter((b) => b.querySelector('[role=img][aria-label="Risky tool mix"]')).length`)) >= 1);
      r.dimContrast = await dimContrast();
      check(r, "kontras-baris-mati>=4.5", r.dimContrast.length > 0 && r.dimContrast.every((x) => x.ratio >= 4.5), r.dimContrast);
      await click(rowByName("Inbox triage"));
      await openForm();
      await sleep(700);
      check(r, "pesan-risky-di-form", await ev(`/web/i.test(${form}.querySelector('[role=alert]')?.textContent ?? "")`));
      await shot(`risky-${tag}`);
      await click(inForm("button", "Cancel"));
      await backToList();
      // profil baru: ID hanya di Advanced, dibuat dari nama; isian belum disimpan ditanyakan
      await click(byText("button", "New profile"));
      await openForm();
      await formAdvHidden(r);
      await click(`document.querySelector("#profile-name")`);
      await page.send("Input.insertText", { text: "Uji SA2 profil" });
      await shot(`sa2-profil-baru-${tag}`);
      await clickAdv();
      r.newId = await ev(`document.querySelector("#profile-id")?.value`);
      check(r, "id-otomatis", r.newId === "uji-sa2-profil", r.newId);
      await shot(`profil-baru-advanced-${tag}`);
      await click(inForm("button", "Cancel"));
      check(r, "tanya-belum-disimpan", !!(await waitFor(() => ev(`!!${byText("[role=alertdialog] button, [role=dialog] button", "Discard")}`))));
      await click(byText("[role=alertdialog] button, [role=dialog] button", "Discard"));
      check(r, "buang-lalu-daftar", !!(await backToList()));
      // usulan: Edit then create memakai form yang sama; hasilnya profil mati
      seed("sugg", `${theme[0]}${width}`);
      await go();
      await ev(PAGE_HELPERS);
      await click(`document.querySelector('section[aria-label="Suggested profiles"] button[aria-label^="More actions for"]')`);
      await click(byText("[role=menuitem]", "Edit then create…"));
      await openForm();
      check(r, "form-usulan-di-strip", await ev(`!!${form}.closest('section[aria-label="Suggested profiles"]')`));
      await formAdvHidden(r);
      await shot(`usulan-form-${tag}`);
      await clickAdv();
      check(r, "usulan-ID-di-advanced", await hasLabel(/^ID/));
      check(r, "usulan-tanpa-ikon", !(await hasIcon()));
      await shot(`usulan-form-advanced-${tag}`);
      if (width === 1280) {
        const pid = await ev(`document.querySelector("#profile-id").value`);
        await click(inForm("button", "Create turned-off profile"));
        await sleep(900);
        const state = await ev(`(async () => { const x = await (await fetch(window.works.apiBase + "/api/subagents/profiles", { headers: { Authorization: "Bearer " + window.works.token } })).json(); const p = x.profiles.find((q) => q.id === ${JSON.stringify("__PID__")}); return p ? p.enabled : "tidak-ada"; })()`.replace("__PID__", pid));
        check(r, "usulan-jadi-profil-mati", state === false, state);
        await api("DELETE", `/api/subagents/profiles/${pid}`); // supaya iterasi berikut tetap berawal dari profil bawaan
      } else {
        await click(inForm("button", "Cancel"));
      }
      await sleep(300);
    }
  }
  report.failures = failures;
  writeFileSync(join(outDir, "hasil-sa2.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ failures }, null, 2));
  process.exitCode = failures.length ? 1 : 0;
} catch (e) {
  console.log("GALAT", e.message, JSON.stringify({ failures, report }, null, 1).slice(0, 6000));
  process.exitCode = 1;
} finally {
  try { electron.kill(); } catch { /* sudah mati */ }
}
