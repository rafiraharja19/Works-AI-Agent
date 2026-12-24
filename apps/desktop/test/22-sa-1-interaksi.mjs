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
  for (const theme of ["light", "dark"]) {
    for (const width of [720, 1280, 1920]) {
      const tag = `${theme}-${width}`;
      const r = (report[tag] = {});
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
      await ev(`localStorage.setItem("works.theme", ${JSON.stringify(theme)}); sessionStorage.clear()`);
      // keadaan awal: hanya profil bawaan, tanpa usulan, subagen nyala
      for (const p of ["pengekstrak-tabel", "penulis-email", "penyiap-rapat", "triase-inbox", "catatan-rilis"]) await api("DELETE", `/api/subagents/profiles/${p}`);
      await ev(`(async () => { const h = { Authorization: "Bearer " + window.works.token }; const r = await (await fetch(window.works.apiBase + "/api/subagents/proposals", { headers: h })).json(); for (const p of r.proposals) await fetch(window.works.apiBase + "/api/subagents/proposals/" + p.id + "/dismiss", { method: "POST", headers: h }); })()`);
      await api("PUT", "/api/subagents/settings", { enabled: true, default_profile: "peneliti" });
      await go();
      await ev(PAGE_HELPERS);
      check(r, "tanpa-segmen", (await segments()) === 0);
      r.rows3 = await rowNames();
      check(r, "3-bawaan", r.rows3.length === 3, r.rows3);
      check(r, "primary-satu", JSON.stringify(await primaries()) === JSON.stringify(["New profile"]), await primaries());
      check(r, "tanpa-hscroll", !(await hscroll()));
      await shot(`3-profil-${tag}`);
      // satu profil = satu halaman berjejak; aksi baris lama kini ada di halaman
      await click(rowByName("Summarizer"));
      await waitFor(() => ev(`!!document.querySelector("#profile-name")`));
      check(r, "halaman-profil", await ev(`document.querySelector("#profile-name").value === "Summarizer" && !${card("Profiles")}`));
      r.profileActions = await ev(`["Make default", "Duplicate profile…", "Delete profile"].filter((t) => document.querySelector(".settings-scale").textContent.includes(t)).length`);
      check(r, "aksi-profil", r.profileActions === 3, r.profileActions);
      check(r, "primary-satu-profil", JSON.stringify(await primaries()) === JSON.stringify(["Save changes"]), await primaries());
      await shot(`halaman-profil-${tag}`);
      await click(trailBack);
      check(r, "jejak-kembali", !!(await waitFor(() => ev(`!!${card("Profiles")}`))));
      // New profile = halaman sendiri
      await click(byText("button", "New profile"));
      check(r, "halaman-baru", !!(await waitFor(() => ev(`document.querySelector("#profile-name")?.value === "" && !${card("Profiles")}`))));
      await shot(`profil-baru-${tag}`);
      await click(byText("form button", "Cancel"));
      await waitFor(() => ev(`!!${card("Profiles")}`));
      r.more = await ev(`["Import profiles", "Restore built-in profiles", "Forget dismissed suggestions"].filter((t) => ${card("More")}?.textContent.includes(t)).length`);
      check(r, "kartu-more", r.more === 3, r.more);
      // 8 profil + satu mati + satu berisiko
      seed("more");
      await go();
      await ev(PAGE_HELPERS);
      r.rows8 = (await rowNames()).length;
      check(r, "5-ditampilkan", r.rows8 === 5, r.rows8);
      check(r, "show-all-8", await ev(`!!${byText("button", "Show all 8")}`));
      r.risky = await ev(`${rows}.filter((b) => b.querySelector('[role=img][aria-label="Risky tool mix"]')).length`);
      check(r, "tanda-risky", r.risky >= 1, r.risky);
      r.dimContrast = await dimContrast();
      check(r, "kontras-baris-mati>=4.5", r.dimContrast.length > 0 && r.dimContrast.every((x) => x.ratio >= 4.5), r.dimContrast);
      await click(`document.querySelector('input[aria-label="Search profiles"]')`);
      await page.send("Input.insertText", { text: "invoice" });
      await sleep(400);
      check(r, "cari-kosong", await ev(`/No profiles match/.test(document.body.innerText)`));
      await shot(`cari-kosong-${tag}`);
      await click(byText("button", "Clear search"));
      await click(`document.querySelector('[aria-label="Show profiles"]')`);
      await click(byText("[role=option]", "Active"));
      r.active = (await rowNames()).length;
      check(r, "filter-aktif", r.active === 7, r.active);
      await click(`document.querySelector('[aria-label="Show profiles"]')`);
      await click(byText("[role=option]", "All"));
      await click(byText("button", "Show all 8"));
      check(r, "8-profil", (await rowNames()).length === 8, await rowNames());
      await shot(`8-profil-${tag}`);
      // usulan
      seed("sugg", `${theme[0]}${width}`);
      await go();
      await ev(PAGE_HELPERS);
      check(r, "strip-usulan", await ev(`!!document.querySelector('section[aria-label="Suggested profiles"]')`));
      await shot(`usulan-${tag}`);
      await click(`document.querySelector('section[aria-label="Suggested profiles"] button[aria-label^="More actions for"]')`);
      r.suggMenu = await ev(`[...document.querySelectorAll('[role=menuitem]')].map((m) => m.textContent.trim())`);
      check(r, "menu-usulan", JSON.stringify(r.suggMenu) === JSON.stringify(["Edit then create…", "Dismiss"]), r.suggMenu);
      await click(byText("[role=menuitem]", "Edit then create…"));
      check(r, "edit-lalu-buat", !!(await waitFor(() => ev(`!!${byText('section[aria-label="Suggested profiles"] form button', "Create turned-off profile")}`))));
      await shot(`edit-usulan-${tag}`);
      await click(byText('section[aria-label="Suggested profiles"] form button', "Cancel"));
      // subagen mati lalu dinyalakan lagi dari pemberitahuan
      await api("PUT", "/api/subagents/settings", { enabled: false });
      await go();
      check(r, "pemberitahuan-mati", await ev(`/Subagents are turned off/.test(document.body.innerText)`));
      const advanced = byText("button", "Advanced");
      check(r, "pengaturan-mati", await ev(`document.querySelector("#sub-max_parallel")?.disabled === true && ${advanced}?.disabled === true`));
      await shot(`subagen-mati-${tag}`);
      await click(byText("button", "Turn on"));
      check(r, "turn-on", !!(await waitFor(() => ev(`document.querySelector("#sub-max_parallel")?.disabled === false`))));
      await click(advanced);
      check(r, "advanced-enam-isian", (await ev(`document.querySelectorAll('input[id^="sub-max_"], #sub-skill_char_budget').length`)) === 6);
      await ev(`${byText("button", "Save settings")}.scrollIntoView({ block: "end" })`);
      await shot(`pengaturan-advanced-${tag}`);
      check(r, "tanpa-hscroll-pengaturan", !(await hscroll()));
      check(r, "layout-tidak-tergulir", !(await shifted()));
    }
  }
  report.failures = failures;
  writeFileSync(join(outDir, "hasil.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ failures }, null, 2));
  process.exitCode = failures.length ? 1 : 0;
} catch (e) {
  console.log("GALAT", e.message, JSON.stringify({ failures }, null, 1).slice(0, 6000));
  process.exitCode = 1;
} finally {
  try { electron.kill(); } catch { /* sudah mati */ }
}
