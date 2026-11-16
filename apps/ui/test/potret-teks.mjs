/**
 * Potret teks (L8.5 / 18a): menjalankan tiap layar Works di Electron nyata (tema terang, 1280 px, data seed tetap) dan menyimpan SEMUA teks
 * yang tampil (innerText + atribut aria-label/title/placeholder/alt/value tombol) sebagai JSON deterministik. Dipakai membuktikan
 * perataan i18n (14b.18) tidak mengubah satu karakter pun: potret sebelum vs sesudah harus identik.
 *
 *   node apps/ui/test/potret-teks.mjs --out docs/design/potret-teks/sebelum.json [--only chat,settings] [--no-build]
 *   node apps/ui/test/potret-teks.mjs --diff a.json b.json [--only settings]       bandingkan dua potret (kode keluar 1 bila beda)
 *
 * Data: folder sementara di luar repo (WORKS_DATA_DIR), diisi `seed_ui_audit.py --demo` + `seedDemo`; folder data nyata tidak disentuh.
 * Butuh `npm run build` di apps/ui (dijalankan otomatis kecuali --no-build) dan backend Python.
 */
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort, listTargets } from "../../desktop/test/cdp.mjs";
import { findPython, runSeedScript, seedDemo, seedDemoRunning } from "../../desktop/test/demo-data.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const uiDir = join(here, "..");
const desktopDir = join(uiDir, "..", "desktop");
const repoRoot = join(uiDir, "..", "..");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const only = arg("--only")?.split(",");

// ---------------------------------------------------------------- bandingkan
if (process.argv.includes("--diff")) {
  const i = process.argv.indexOf("--diff");
  const [a, b] = [process.argv[i + 1], process.argv[i + 2]].map((p) => JSON.parse(readFileSync(resolve(p), "utf8")).screens);
  let diffs = 0;
  for (const name of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (only && !only.some((o) => name === o || name.startsWith(`${o}:`) || name.startsWith(`${o}/`))) continue;
    const [x, y] = [a[name], b[name]];
    if (!x || !y) {
      console.log(`BEDA ${name}: ${x ? "hilang di berkas kedua" : "hilang di berkas pertama"}`);
      diffs++;
      continue;
    }
    // Urutan baris tidak dibandingkan: daftar dengan stempel waktu sama (seed) bisa tampil berbeda urutan. Banyaknya baris sama dihitung.
    for (const part of ["text", "attrs"]) {
      const count = (list) => list.reduce((m, l) => m.set(l, (m.get(l) ?? 0) + 1), new Map());
      const [cx, cy] = [count(x[part]), count(y[part])];
      const lines = [];
      for (const [l, n] of cx) if ((cy.get(l) ?? 0) < n) lines.push(`  - ${l}${n > 1 ? ` (x${n}→x${cy.get(l) ?? 0})` : ""}`);
      for (const [l, n] of cy) if ((cx.get(l) ?? 0) < n) lines.push(`  + ${l}${n > 1 ? ` (x${cx.get(l) ?? 0}→x${n})` : ""}`);
      if (lines.length) {
        diffs++;
        console.log(`BEDA ${name} [${part}]`);
        for (const l of lines) console.log(l);
      }
    }
  }
  console.log(diffs ? `${diffs} selisih` : "selisih nol");
  process.exit(diffs ? 1 : 0);
}

// ---------------------------------------------------------------- potret
const outPath = arg("--out");
if (!outPath) throw new Error("pakai --out <berkas.json> atau --diff a b");

if (!process.argv.includes("--no-build")) execFileSync("npm run build", { cwd: uiDir, stdio: "inherit", shell: true });

const dataDir = mkdtempSync(join(tmpdir(), "works-potret-"));
writeFileSync(join(dataDir, ".works-demo"), "folder data potret teks; aman dihapus\n");
mkdirSync(join(dataDir, "desktop"), { recursive: true });
writeFileSync(join(dataDir, "desktop", "desktop-settings.json"), JSON.stringify({ keepRunningOnClose: false, updateFeedUrl: "off" }));
runSeedScript(dataDir, { log: () => {} });

const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: findPython() };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
const killAll = () => {
  try {
    execFileSync("taskkill", ["/pid", String(electron.pid), "/T", "/F"], { stdio: "ignore" });
  } catch {
    /* sudah mati */
  }
};
let page;
// Layar berat (DOM besar) bisa melewati batas 30 dtk bawaan; beri 120 dtk.
const ev = async (expression) => {
  const r = await page.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, 120_000);
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
};
try {
  const end = Date.now() + 90_000;
  while (!(await listTargets(port).then((t) => t.some((x) => x.url.startsWith("app://works/"))).catch(() => false))) {
    if (Date.now() > end) throw new Error("jendela Works tidak muncul");
    await sleep(300);
  }
  for (let i = 0; i < 20 && !page; i++) page = await connectPage(port).catch(() => sleep(500).then(() => null));
  if (!page) throw new Error("CDP tidak tersambung");
  await page.send("Runtime.enable");
  let conn;
  for (let i = 0; i < 200 && !conn?.apiBase; i++) {
    conn = await ev("({ apiBase: window.works?.apiBase, token: window.works?.token })").catch(() => null);
    if (!conn?.apiBase) await sleep(300);
  }
  if (!conn?.apiBase) throw new Error("backend tidak siap");
  await seedDemo(conn.apiBase, { log: () => {}, token: conn.token });
  seedDemoRunning(dataDir, { log: () => {} });

  // Jendela 1280x800, tema terang, tanpa animasi (potret tidak boleh bergantung pada waktu).
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }, { name: "prefers-reduced-motion", value: "reduce" }] });
  await ev(`localStorage.setItem("works.theme", "light"); document.documentElement.dataset.theme = "light"`).catch(() => {});

  const apiGet = async (path) => (await fetch(conn.apiBase + path, { headers: { Authorization: `Bearer ${conn.token}` } })).json();
  const convs = [...(await apiGet("/api/conversations?limit=100")).conversations, ...(await apiGet("/api/conversations?archived=true&limit=100")).conversations];
  convs.sort((a, b) => a.title.localeCompare(b.title, "en") || a.id.localeCompare(b.id)); // id acak; urutan dan nama layar mengikuti judul

  // Penormal: potongan yang bergantung pada waktu nyata atau id acak.
  const COLLECT = `(() => {
    const clean = (s) => s.replace(/\\u00a0/g, " ").replace(/[ \\t]+/g, " ").trim();
    const mask = (s) => s
      .replace(/\\b\\d+\\s*(s|sec|secs|seconds?|m|min|mins|minutes?|h|hr|hrs|hours?|d|days?|w|wks?|weeks?|mo|months?|y|yrs?|years?)\\b( ago)?/gi, "<durasi>")
      .replace(/\\bjust now\\b/gi, "<durasi>")
      .replace(/\\b\\d{1,2}:\\d{2}(:\\d{2})?\\s?([AP]M)?\\b/gi, "<jam>")
      .replace(/\\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*,? /g, "<hari> ")
      .replace(/\\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \\d{1,2}(, \\d{4})?/g, "<tanggal>")
      .replace(/\\b\\d{4}-\\d{2}-\\d{2}\\b/g, "<tanggal>")
      .replace(/\\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\b/g, "<uuid>")
      .replace(/127\\.0\\.0\\.1:\\d+/g, "127.0.0.1:<port>")
      .replace(/[A-Za-z]:\\\\[^\\s"']*works-potret-[^\\s"']*/g, "<datadir>");
    const text = document.body.innerText.split("\\n").map(clean).filter(Boolean).map(mask);
    const attrs = new Set();
    for (const el of document.querySelectorAll("*")) {
      if (el.closest("[aria-hidden='true'] svg")) continue;
      for (const a of ["aria-label", "title", "placeholder", "alt", "aria-description", "aria-roledescription"]) {
        const v = el.getAttribute(a);
        if (v && clean(v)) attrs.add(el.tagName.toLowerCase() + "[" + a + "]=" + mask(clean(v)));
      }
      if (el.tagName === "INPUT" && (el.type === "button" || el.type === "submit") && el.value) attrs.add("input[value]=" + mask(clean(el.value)));
      if (el.tagName === "OPTION") attrs.add("option=" + mask(clean(el.textContent)));
    }
    return { text, attrs: [...attrs].sort() };
  })()`;

  /** Tunggu sampai teks stabil 6 kali berturut-turut (maks 15 dtk). */
  const SCROLL_BOTTOM = `for (const el of document.querySelectorAll("*")) if (el.scrollHeight > el.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(el).overflowY)) el.scrollTop = el.scrollHeight;`;
  async function settle() {
    let last = "";
    let same = 0;
    for (let i = 0; i < 80 && same < 10; i++) {
      await sleep(250);
      await ev(SCROLL_BOTTOM); // posisi gulir menentukan "Jump to latest" dan isi daftar; selalu ke dasar
      const now = JSON.stringify(await ev(COLLECT));
      const busy = await ev(`/Loading/.test(document.body.innerText) || !!document.querySelector('[aria-busy="true"]')`);
      same = now === last && !busy ? same + 1 : 0;
      last = now;
    }
  }
  /**
   * Daftar pesan dan sejenisnya divirtualisasi: yang tampil bergantung pada posisi gulir. Karena itu potret = gabungan (tanpa duplikat) dari
   * semua posisi gulir, dari atas ke dasar dengan langkah 80% tinggi tampilan. Urutan baris tidak bermakna (pembanding mengabaikannya).
   */
  const STEP = (k) => `(() => { let more = false; for (const el of document.querySelectorAll("*")) { if (el.scrollHeight > el.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(el).overflowY)) { el.scrollTop = ${k} * el.clientHeight * 0.8; if (el.scrollTop + el.clientHeight < el.scrollHeight - 4) more = true; } } return more; })()`;
  async function captureUnion() {
    const text = new Set();
    const attrs = new Set();
    for (let k = 0; k < 60; k++) {
      const more = await ev(STEP(k));
      await sleep(200);
      const part = await ev(COLLECT);
      part.text.forEach((l) => text.add(l));
      part.attrs.forEach((l) => attrs.add(l));
      if (!more) break;
    }
    await ev(SCROLL_BOTTOM);
    return { text: [...text], attrs: [...attrs].sort() };
  }
  const key = async (k, code, vk, mods = 0) => {
    await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", modifiers: mods, key: k, code, windowsVirtualKeyCode: vk });
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers: mods, key: k, code, windowsVirtualKeyCode: vk });
  };
  const escape = async () => {
    await key("Escape", "Escape", 27);
    await sleep(250);
  };
  const go = async (hash) => {
    // Evaluasi CDP sesekali macet pada layar berat; ulangi dengan memuat ulang halaman (maks 3 kali).
    for (let attempt = 1; ; attempt++) {
      try {
        await ev(`location.hash = ${JSON.stringify(hash)}`);
        await settle();
        return;
      } catch (error) {
        if (attempt >= 3) throw error;
        console.log(`  ulang ${hash}: ${error.message}`);
        await page.send("Page.reload").catch(() => {});
        await sleep(5000);
      }
    }
  };

  const screens = {};
  const want = (name) => !only || only.some((o) => name === o || name.startsWith(`${o}:`) || name.startsWith(`${o}/`));
  const snap = async (name) => {
    if (!want(name)) return;
    screens[name] = await captureUnion();
    console.log(`  ${name}: ${screens[name].text.length} baris, ${screens[name].attrs.length} atribut`);
  };

  /** Klik tiap pemicu popup (menu/popover) pada layar, potret isinya, lalu tutup. Hanya membuka; tidak mengeklik item. */
  async function popups(prefix) {
    if (!want(prefix)) return;
    const count = await ev(`document.querySelectorAll('[aria-haspopup="menu"], [aria-haspopup="dialog"], [aria-haspopup="listbox"], [aria-haspopup="true"]').length`);
    const seen = new Set(); // pemicu bernama sama (mis. menu baris riwayat di sidebar) cukup satu
    for (let i = 0; i < count; i++) {
      const label = await ev(`(() => {
        const el = [...document.querySelectorAll('[aria-haspopup="menu"], [aria-haspopup="dialog"], [aria-haspopup="listbox"], [aria-haspopup="true"]')][${i}];
        if (!el || el.disabled) return null;
        const name = (el.getAttribute("aria-label") || el.textContent || el.id || "popup").trim().replace(/\\s+/g, " ").slice(0, 40);
        el.click();
        return name;
      })()`);
      if (!label) continue;
      if (seen.has(label)) {
        await escape();
        await escape();
        continue;
      }
      seen.add(label);
      await sleep(400);
      await ev(SCROLL_BOTTOM); await snap(`${prefix}/popup:${i + 1} ${label}`);
      await escape();
      await escape();
    }
  }

  const main = [
    ["inbox", "#/inbox"],
    ["knowledge:memory", "#/knowledge?tab=memory"],
    ["knowledge:skills", "#/knowledge?tab=skills"],
    ["knowledge:catalog", "#/knowledge?tab=catalog"],
    ["skills-tools:installed", "#/skills-tools?tab=installed"],
    ["skills-tools:catalog", "#/skills-tools?tab=catalog"],
    ["skills-tools:waiting", "#/skills-tools?tab=waiting"],
    ["skills-tools:sources", "#/skills-tools?tab=sources"],
    ...["scheduled", "reminders", "workflows", "activity", "notifications", "audit"].map((t) => [`tasks:${t}`, `#/tasks?tab=${t}`]),
    ...["chat", "appearance", "notifications", "personal", "models", "usage", "approvals", "access", "automations", "subagents", "external-agents", "browser", "remote", "data", "desktop", "diagnostics", "developer"].map((s) => [`settings:${s}`, `#/settings?section=${s}`]),
    ["pair", "#/pair"],
    ["not-found", "#/rute-yang-tidak-ada"],
  ];
  await ev(`localStorage.setItem("works.developerMode", "true")`).catch(() => {});
  // Pemanasan: kunjungan pertama ke tiap layar memicu muat data pertama kali (backend dingin); dibuang agar potret tidak bergantung pada itu.
  for (const [, hash] of main) await go(hash);
  await sleep(3000);
  let underSettings = false;
  for (const [name, hash] of main) {
    if (!want(name) && !want(name.split(":")[0])) continue;
    // Settings adalah modal di atas layar sebelumnya; latar harus sama di setiap run (juga dengan --only): Tasks > Audit log.
    if (name.startsWith("settings:") && !underSettings) await go("#/tasks?tab=audit");
    underSettings = name.startsWith("settings:");
    await go(hash);
    await snap(name);
    await popups(name);
  }

  for (const { id } of convs) await go(`#/chat?c=${id}`); // pemanasan juga untuk percakapan
  await sleep(3000);
  // Percakapan seed (tiap percakapan, terurut menurut id).
  for (const [n, { id, title }] of convs.entries()) {
    const name = `chat:${String(n + 1).padStart(2, "0")} ${title.slice(0, 40)}`;
    if (!want(name) && !want("chat")) continue;
    await go(`#/chat?c=${id}`);
    await snap(name);
    await popups(name);
  }

  // Dialog dan overlay global (dari layar chat).
  await go("#/chat");
  const overlays = [
    ["overlay:search", () => key("k", "KeyK", 75, 2)],
    ["overlay:shortcuts", () => key("/", "Slash", 191, 2)],
    ["overlay:archive", () => key("A", "KeyA", 65, 2 | 8)],
  ];
  for (const [name, open] of overlays) {
    if (!want(name)) continue;
    await open();
    await settle();
    await snap(name);
    await escape();
    await escape();
  }

  // Menu aplikasi native (judul menu): dibaca dari proses utama tidak tersedia tanpa inspector; di luar cakupan potret.
  const result = { aturan: "terang, 1280x800, reduced-motion, seed demo; teks = innerText yang dinormalkan, durasi/jam/tanggal/uuid dimasker", screens };
  mkdirSync(dirname(resolve(outPath)), { recursive: true });
  writeFileSync(resolve(outPath), JSON.stringify(result, null, 1) + "\n");
  console.log(`tertulis ${outPath}: ${Object.keys(screens).length} layar`);
} finally {
  try {
    await page?.evaluate("window.works.desktop.quit()");
  } catch {
    /* mati */
  }
  await sleep(1500);
  killAll();
  try {
    rmSync(dataDir, { recursive: true, force: true });
  } catch {
    /* terkunci; biarkan */
  }
}
