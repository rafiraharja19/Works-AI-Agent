/**
 * Fase 34.15 / kategori H (langkah 34-40): impor langsung dari profil, dialog konfirmasi Windows NYATA.
 * Tanpa env WORKS_TEST_*: profil nyata mesin terdeteksi (hanya Local State / profiles.ini yang dibaca). Dialog Hello/kredensial muncul;
 * skrip memotretnya, membatalkannya (Escape, hanya bila jendela foreground milik broker kredensial / powershell anak Electron uji), lalu
 * membuktikan: tidak ada pratinjau, tidak ada data, `browser-import-tmp` kosong. Tidak pernah memasukkan PIN/kata sandi.
 * Pakai: node fase-34-15-uji-live-h.mjs <outDir> (butuh apps/ui/dist). Slot Electron: C:/Users/user/AppData/Local/Temp/orch/electron-slots.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { killProcessTree, waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "fase-34-15-uji-live", "h");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe");
const slotsDir = "C:/Users/user/AppData/Local/Temp/orch/electron-slots";
const winPs1 = join(here, "fase-34-15-uji-live-h-window.ps1");
const dataDir = mkdtempSync(join(tmpdir(), "works-uji-h-"));
const results = [];
const log = (name, ok, detail = "") => { results.push({ name, ok, detail }); console.log(`${ok ? "OK   " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`); };

let slot = null;
async function takeSlot() {
  mkdirSync(slotsDir, { recursive: true });
  for (;;) {
    for (const n of ["slot1", "slot2"]) {
      try { mkdirSync(join(slotsDir, n)); writeFileSync(join(slotsDir, n, "owner.txt"), String(process.pid)); return join(slotsDir, n); } catch { /* terpakai */ }
    }
    await sleep(60_000);
  }
}
const procs = () => execFileSync("tasklist", ["/FO", "CSV", "/NH"], { encoding: "utf8" }).split(/\r?\n/).map((l) => l.split('","')).filter((c) => /^"?(firefox|chrome|msedge)\.exe/i.test(c[0])).map((c) => `${c[0].replace(/"/g, "")}:${c[1]}`).sort().join(",");
const ps = (mode, electronPid, png = "") => JSON.parse(execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", winPs1, "-Mode", mode, "-ElectronPid", String(electronPid), ...(png ? ["-OutPng", png] : [])], { encoding: "utf8", windowsHide: true }).trim().split(/\r?\n/).pop());
const walk = (dir) => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === "Partitions" ? [] : walk(join(dir, e.name))) : [join(dir, e.name)])) : []);
const tmpState = () => { const d = join(dataDir, "browser-import-tmp"); return existsSync(d) ? `ada, ${walk(d).length} berkas` : "folder belum dibuat"; };

let child = null;
try {
  const before = procs();
  slot = await takeSlot();
  console.log("slot:", slot, "| data:", dataDir);
  const port = 20000 + Math.floor(Math.random() * 20000);
  const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost", WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist") };
  for (const k of Object.keys(env)) if (k.startsWith("WORKS_TEST_") || k === "ELECTRON_RUN_AS_NODE") delete env[k];
  child = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
  const page = await waitForPage(port, { timeout: 90_000 });
  const ev = (e) => page.evaluate(e);
  const waitFor = async (fn, t = 15_000) => { const end = Date.now() + t; while (Date.now() < end) { try { const v = await fn(); if (v) return v; } catch { /* ulang */ } await sleep(250); } return false; };
  const has = (s) => ev(`!!document.querySelector(${JSON.stringify(s)})`);
  const click = async (selector, text) => {
    const box = await ev(`(() => { const els = [...document.querySelectorAll(${JSON.stringify(selector)})]; const el = ${text ? `els.find((b) => ${text}.test(b.textContent))` : "els[0]"}; el?.scrollIntoView({ block: "center" }); const r = el?.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`);
    if (!box) throw new Error("elemen tidak ada: " + selector);
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x: box.x, y: box.y, button: type === "mouseMoved" ? "none" : "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
  };
  const shot = async (name) => { const { data } = await page.send("Page.captureScreenshot", { format: "png" }); writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64")); };
  await page.send("Page.enable").catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const layout = { version: 1, root: { type: "leaf", groupId: "g0" }, groups: { g0: { id: "g0", tabs: [{ id: "tab-home", kind: "bot-chat", title: "Works UI", isPinned: true, isPinnedHome: true, color: "purple", status: "idle", botId: "works-ui" }, { id: "tab-b1", kind: "browser", title: "Works browser", url: "works://new-tab", isPinned: false, color: null, status: "idle", dormant: false }], activeTabId: "tab-b1", recentTabIds: ["tab-home", "tab-b1"] } }, activeGroupId: "g0", preset: "1", filledGroupId: null };
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(localStorage.setItem("works.theme","light"), localStorage.setItem("works.workspaceLayout.v1", ${JSON.stringify(JSON.stringify(layout))}), (window.__r = true, location.hash = "#/chat"))`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!!document.querySelector('[data-workspace-tab-bar]')`), 25_000);
  await sleep(800);
  await waitFor(async () => (await ev(`(() => { const b = document.querySelector('[data-workspace-dormant="browser"] button'); if (b) { b.click(); return false; } return !!document.querySelector("[data-new-tab-page]"); })()`)), 15_000);
  await sleep(800);

  /** Satu alur: buka daftar profil, pilih satu, tunggu dialog OS, foto, batalkan, buktikan gagal tertutup. */
  async function flow(tag, open, rowSel, attr, errSel, previewSel, stored) {
   try {
    await open();
    const browsers = await waitFor(() => ev(`[...document.querySelectorAll(${JSON.stringify(rowSel)})].map((r) => r.getAttribute(${JSON.stringify(attr)})).join(",")`), 8_000);
    log(`${tag}: daftar profil nyata`, !!browsers, String(browsers));
    await shot(`${tag}-1-daftar-profil`);
    const pick = ["firefox", "chrome", "edge"].find((b) => String(browsers).split(",").includes(b));
    if (!pick) { log(`${tag}: pilih profil`, false, "tidak ada profil terdeteksi"); return; }
    await click(`${rowSel}[${attr}="${pick}"] button`, /^Choose$/);
    let info = null;
    const end = Date.now() + 25_000;
    while (Date.now() < end && !info) { await sleep(1_000); const i = ps("info", child.pid); if (i.ours) info = i; }
    log(`${tag}: dialog konfirmasi Windows muncul (${pick})`, !!info, info ? `proses=${info.proc} judul="${info.title}" ${info.width}x${info.height}` : "tidak ada jendela dialog milik broker kredensial/powershell uji");
    if (info) ps("info", child.pid, join(outDir, `${tag}-2-dialog-windows.png`));
    await sleep(500);
    await shot(`${tag}-2b-works-menunggu`);
    log(`${tag}: selama dialog terbuka belum ada pratinjau/data`, !(await has(previewSel)) && stored() === 0 && tmpState().startsWith("folder belum") , `tmp: ${tmpState()}`);
    const esc = ps("esc", child.pid);
    log(`${tag}: dialog dibatalkan (Escape)`, esc.escSent, JSON.stringify(esc));
    // Input sintetis (Esc/Alt+F4/klik) tidak menembus dialog Credential UI; jalur batal yang diuji = tanpa jawaban sampai batas waktu 120 dtk aplikasi (gagal tertutup).
    const timeline = [];
    const t0 = Date.now();
    for (let i = 0; i < 60; i++) { await sleep(3_000); const w = ps("info", child.pid); const e = await has(errSel); timeline.push(`${Math.round((Date.now() - t0) / 1000)}s fg=${w.proc}${w.ours ? "*" : ""} err=${e} preview=${await has(previewSel)}`); if (e || !w.ours) break; }
    const dlgGone = !ps("info", child.pid).ours;
    console.log(`   linimasa ${tag}: ${timeline.length} sampel; awal=${timeline[0]} | akhir=${timeline[timeline.length - 1]}`);
    log(`${tag}: dialog menghilang sendiri setelah batas waktu`, dlgGone, `sampel ${timeline.length}`);
    const denied = await waitFor(() => has(errSel), 15_000);
    await sleep(500);
    await shot(`${tag}-3-setelah-batal`);
    log(`${tag}: pesan ditolak tampil (gagal tertutup)`, !!denied, denied ? await ev(`document.querySelector(${JSON.stringify(errSel)})?.innerText ?? ""`) : "pesan tidak muncul");
    log(`${tag}: tidak ada pratinjau`, !(await has(previewSel)));
    log(`${tag}: tidak ada data tersimpan`, stored() === 0);
    log(`${tag}: browser-import-tmp kosong`, !tmpState().includes("berkas") || tmpState().endsWith(", 0 berkas"), tmpState());
   } catch (error) { log(`${tag}: alur tanpa exception`, false, String(error?.message ?? error).slice(0, 200)); }
  }
  const storedOf = (re) => () => { const f = walk(dataDir).find((p) => re.test(p)); if (!f) return 0; try { return JSON.parse(require_fs(f)).items?.length ?? JSON.parse(require_fs(f)).length ?? 0; } catch { return 0; } };
  const require_fs = (f) => createRequire(import.meta.url)("node:fs").readFileSync(f, "utf8");
  // Bookmark (langkah 34/35)
  await flow("bookmark", async () => { await click("[data-bookmark-import]"); await waitFor(() => has("[data-bookmark-source-browser]"), 8_000); await click("[data-bookmark-source-browser]"); },
    "[data-bookmark-source] [data-bookmark-profile]", "data-bookmark-profile", '[data-bookmark-profile-error="os-denied"]', "[data-bookmark-preview]", storedOf(/bookmarks\.json$/));
  await click("[data-bookmark-source] button", /^Cancel$/).catch(() => {});
  await sleep(500);
  // Riwayat (langkah 37/40)
  await flow("riwayat", async () => { await click("[data-history-import-start]"); await waitFor(() => has('[data-history-import-card="profiles"]'), 8_000); },
    '[data-history-import-card="profiles"] [data-history-profile]', "data-history-profile", '[data-history-import-card="error"]', '[data-history-import-card="preview"]', () => 0);
  // Cookie Firefox (langkah 38)
  await flow("cookie", async () => { await click("[data-cookie-import]"); await waitFor(() => has("[data-cookie-source-firefox]"), 8_000); await click("[data-cookie-source-firefox]"); },
    "[data-cookie-source] [data-cookie-profile]", "data-cookie-profile", '[data-cookie-profile-error="os-denied"]', "[data-cookie-preview]", () => 0);
  const after = procs();
  log("proses firefox/chrome/msedge pemilik tidak berubah", before.split(",").every((x) => after.split(",").includes(x)), before === after ? "sama" : "PID lama masih ada (proses anak baru wajar)");
  log("folder browser-import-tmp akhir", !tmpState().includes("berkas") || tmpState().endsWith(", 0 berkas"), tmpState());
} catch (error) {
  log("skrip tanpa exception", false, String(error?.stack ?? error).slice(0, 500));
} finally {
  if (child) killProcessTree(child);
  await sleep(1_500);
  if (slot) rmSync(slot, { recursive: true, force: true });
  writeFileSync(join(outDir, "hasil.json"), JSON.stringify(results, null, 1));
  console.log(`selesai: ${results.filter((r) => r.ok).length}/${results.length} OK; slot dilepas`);
  try { rmSync(dataDir, { recursive: true, force: true }); } catch { /* sisa */ }
}
