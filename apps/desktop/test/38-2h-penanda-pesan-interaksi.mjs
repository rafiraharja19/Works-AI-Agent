/**
 * Uji 38.2h: penanda pesan pengguna di Electron nyata lewat CDP (chat panjang/pendek, split, session rail, papan ketik,
 * terang+gelap, 1280x800 / 720x800 / 720x600), posisi awal, gerak dikurangi, Chapters, kartu penjelas, dan lompat saat
 * jawaban mengalir dari provider palsu. Data seed SEMENTARA.
 *
 *   node test/38-2h-penanda-pesan-interaksi.mjs   (butuh `npm run build` di apps/ui dan Python backend)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-382h-"));
const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost", WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { env, stdio: "pipe" });
// Provider palsu: jawaban mengalir pelan supaya bisa melompat di tengahnya.
let chunks = 0;
let streaming = false;
const fake = createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const body = raw ? JSON.parse(raw) : {};
    const message = { role: "assistant", content: "Baik." };
    if (!body.stream) {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify(req.url.endsWith("/chat/completions") ? { id: "x", model: "fake-1", choices: [{ index: 0, message, finish_reason: "stop" }] } : { data: [] }));
    }
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    const send = (delta, finish_reason = null) => res.write("data: " + JSON.stringify({ id: "x", model: "fake-1", choices: [{ index: 0, delta, finish_reason }] }) + "\n\n");
    let sent = 0;
    streaming = true;
    const timer = setInterval(() => {
      chunks++;
      send({ role: "assistant", content: `Baris aliran ${sent} yang cukup panjang untuk menambah tinggi jawaban.\n\n` });
      if (++sent < 40) return;
      clearInterval(timer);
      streaming = false;
      send({}, "stop");
      res.end("data: [DONE]\n\n");
    }, 250);
  });
});
await new Promise((resolve) => fake.listen(0, "127.0.0.1", resolve));
execFileSync(python, ["-I", join(here, "stop-proses-seed.py"), dataDir, `http://127.0.0.1:${fake.address().port}/v1`, mkdtempSync(join(tmpdir(), "works-382h-kerja-"))], { env, stdio: "pipe" });
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = join(repoRoot, "docs", "design", "screenshots", "penanda-pesan");
mkdirSync(outDir, { recursive: true });
let page;

async function waitFor(fn, timeout = 20_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {
      /* ulangi */
    }
    await sleep(150);
  }
  return null;
}
const ev = (expression) => page.evaluate(expression);
const shot = async (name) => writeFileSync(join(outDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function key(name, vk, modifiers = 0) {
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", modifiers, key: name, code: name === "\\" ? "Backslash" : name, windowsVirtualKeyCode: vk });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers, key: name, code: name === "\\" ? "Backslash" : name, windowsVirtualKeyCode: vk });
  await sleep(150);
}
const move = (x, y) => page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
async function click(expr) {
  const rect = await ev(`(() => { const el = ${expr}; if (!el) return null; el.scrollIntoView?.({ block: "nearest" }); const r = el.getBoundingClientRect(); return r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`);
  if (!rect) return false;
  await move(rect.x, rect.y);
  for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x: rect.x, y: rect.y, button: "left", clickCount: 1 });
  return true;
}
const size = async (width, height) => {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await sleep(700);
};
async function open(title) {
  const row = `[...document.querySelectorAll("[data-sidebar-recents] button")].find((b) => b.innerText.includes(${JSON.stringify(title)}))`;
  const ok = await waitFor(() => click(row), 20_000);
  await sleep(2000);
  return ok;
}

// Geometri tiap panel: garis terlihat (span) dibanding kolom isi, scrollbar, dan dock.
const geometry = () => ev(`[...document.querySelectorAll("[data-message-rail]")].map((rail) => {
  const pane = rail.parentElement;
  const s = pane.querySelector("[data-page-scroll]"), col = pane.querySelector("[data-chat-column]").getBoundingClientRect(), dock = pane.querySelector("[data-chat-dock]").getBoundingClientRect();
  const ticks = [...rail.querySelectorAll("[data-tick] > span")].map((n) => n.getBoundingClientRect());
  if (!ticks.length) return { ticks: 0, width: rail.clientWidth };
  const left = Math.min(...ticks.map((r) => r.left)), right = Math.max(...ticks.map((r) => r.right));
  const scrollbarLeft = s.getBoundingClientRect().left + s.clientWidth;
  return { ticks: ticks.length, width: rail.clientWidth, gapContent: Math.round(left - col.right), gapScrollbar: Math.round(scrollbarLeft - Math.max(...[...rail.querySelectorAll("[data-tick]")].map((n) => n.getBoundingClientRect().right))), gapDock: Math.round(dock.top - Math.max(...ticks.map((r) => r.bottom))) };
})`);
async function checkGeometry(label, panes = 1) {
  const all = await geometry();
  check(`${label}: ${panes} penanda`, all.length === panes && all.every((g) => g.ticks <= 20), JSON.stringify(all));
  for (const [i, g] of all.entries()) {
    if (g.ticks) check(`${label} panel ${i + 1}: tidak menutup isi/scrollbar/dock`, g.gapContent >= 0 && g.gapScrollbar >= 0 && g.gapDock >= 0, JSON.stringify(g));
    else check(`${label} panel ${i + 1}: tersembunyi hanya bila sempit`, g.width < 512, JSON.stringify(g));
  }
  check(`${label}: tanpa gulir horizontal`, await ev(`document.documentElement.scrollWidth <= window.innerWidth`));
}

const tick = (i) => `[...document.querySelectorAll("[data-tick]")].at(${i})`;
// Posisi awal sesudah chat dibuka (tanpa klik atau gulir dari skrip): garis aktif harus cocok dengan yang di layar.
const reading = () => ev(`(() => { const s = document.querySelector("[data-page-scroll]"); return { top: Math.round(s.scrollTop), max: s.scrollHeight - s.clientHeight, current: document.querySelector('[data-tick][aria-current="true"]')?.getAttribute("aria-label")?.split(":")[0] }; })()`);
const focused = () => ev(`document.activeElement?.getAttribute("aria-label") ?? ""`);

async function keyboard(theme) {
  await size(1280, 800);
  await ev(`${tick(-1)}.focus()`);
  await sleep(300);
  check("fokus garis membuka pratinjau", await ev(`!!document.querySelector("[data-rail-preview]")`));
  await shot(`${theme}-pratinjau`);
  await key("Home", 36);
  check("Home ke pesan pertama", (await ev(`document.querySelector("[data-rail-preview] [data-current]")?.innerText ?? ""`)).includes("nomor 0:"));
  await key("ArrowDown", 40);
  check("panah bawah maju satu", (await ev(`document.querySelector("[data-rail-preview] [data-current]")?.innerText ?? ""`)).includes("nomor 1:"));
  await key("ArrowDown", 40, 1);
  check("Alt+Bawah membuka pencarian", await waitFor(() => ev(`document.activeElement?.getAttribute("aria-label") === "Filter your messages"`), 3000), await focused());
  await page.send("Input.insertText", { text: "nomor 20:" });
  await sleep(300);
  await shot(`${theme}-pencarian`);
  await key("Enter", 13);
  await sleep(1200);
  const delta = await ev(`(() => { const s = document.querySelector("[data-page-scroll]"); const n = [...s.querySelectorAll('[id^="msg-"]')].find((x) => x.innerText.includes("Pertanyaan nomor 20:")); return n ? Math.round(n.getBoundingClientRect().top - s.getBoundingClientRect().top) : null; })()`);
  check("Enter melompat jauh (tervirtualisasi) ke atas area chat", delta !== null && Math.abs(delta - 12) <= 2, `delta=${delta}`);
  await ev(`${tick(0)}.focus()`);
  await key("ArrowDown", 40, 1);
  await page.send("Input.insertText", { text: "zzz" });
  await key("Escape", 27);
  check("Esc pertama menghapus kata", (await ev(`document.activeElement?.value`)) === "");
  await key("Escape", 27);
  check("Esc kedua menutup, fokus kembali ke garis", (await focused()).startsWith("Message "), await focused());
  await ev(`document.activeElement.blur()`);
}

// Kotak gabungan tombol penanda dibanding elemen lain: gap > 0 berarti terpisah pada sumbu itu.
const overlap = (selector) => ev(`(() => {
  const ticks = [...document.querySelectorAll("[data-tick]")].map((n) => n.getBoundingClientRect());
  const others = [...document.querySelectorAll(${JSON.stringify(selector)})].map((n) => n.getBoundingClientRect()).filter((r) => r.width);
  if (!ticks.length || !others.length) return { ticks: ticks.length, others: others.length };
  const box = { left: Math.min(...ticks.map((r) => r.left)), right: Math.max(...ticks.map((r) => r.right)), top: Math.min(...ticks.map((r) => r.top)), bottom: Math.max(...ticks.map((r) => r.bottom)) };
  const hit = others.filter((r) => r.left < box.right && r.right > box.left && r.top < box.bottom && r.bottom > box.top);
  return { ticks: ticks.length, others: others.length, hit: hit.length, gapX: Math.round(box.left - Math.max(...others.map((r) => r.right))), otherBottom: Math.round(Math.max(...others.map((r) => r.bottom))), tickTop: Math.round(box.top) };
})()`);
const delta = (text) => ev(`(() => { const s = document.querySelector("[data-page-scroll]"); const n = [...s.querySelectorAll('[id^="msg-"]')].find((x) => x.innerText.includes(${JSON.stringify(text)})); return { delta: n ? Math.round(n.getBoundingClientRect().top - s.getBoundingClientRect().top) : null, top: Math.round(s.scrollTop), height: s.scrollHeight }; })()`);
async function jumpTo(text) {
  await ev(`${tick(-1)}.focus()`);
  await key("ArrowDown", 40, 1);
  await waitFor(() => ev(`document.activeElement?.getAttribute("aria-label") === "Filter your messages"`), 3000);
  await page.send("Input.insertText", { text });
  await sleep(300);
  await key("Enter", 13);
}

// 16 chapter di chat panjang (daftarnya cukup tinggi untuk mencapai penanda), dilepas lagi sesudah diukur.
function chapters(on) {
  const script = `
import sys
sys.path.insert(0, sys.argv[1])
from store import chapters, db
rows = db.rows("SELECT m.id FROM messages m JOIN conversations c ON c.id = m.conversation_id WHERE c.title = 'Perf · 300 pesan' AND m.role = 'user' LIMIT 16")
for n, row in enumerate(rows):
    chapters.put(row["id"], f"Bab {n + 1}") if sys.argv[2] == "on" else chapters.remove(row["id"])
`;
  execFileSync(python, ["-c", script, join(repoRoot, "services", "agent"), on ? "on" : "off"], { env, stdio: "pipe" });
}

async function extras() {
  console.log("\n== chapters, kartu penjelas, gerak dikurangi, aliran ==");
  // Tanpa tumpang tindih = tidak ada kotak yang kena, di kedua tema dan ukuran.
  const clear = (got) => got.others > 0 && got.hit === 0;
  const paint = async (theme) => {
    await ev(`(document.documentElement.dataset.theme = ${JSON.stringify(theme)})`);
    await sleep(400);
  };
  chapters(true);
  await page.send("Page.reload");
  await waitFor(() => ev(`!!document.querySelector("[data-composer-input]")`), 40_000);
  await size(1280, 800);
  await open("Perf · 300");
  for (const [w, h] of [[1600, 900], [1280, 800]]) {
    await size(w, h);
    const toggle = await ev(`(() => { const b = document.querySelector("[data-chapter-toc][data-wide=false] button"); if (b) b.click(); return !!b; })()`);
    await sleep(400);
    for (const theme of ["light", "dark"]) {
      await paint(theme);
      const got = await overlap("[data-chapter-toc] nav");
      check(`Chapters ${theme} ${w}x${h} (${toggle ? "melayang" : "kolom tetap"}): tidak menimpa penanda`, clear(got), JSON.stringify(got));
      await shot(`${theme}-chapters-${w}x${h}`);
    }
    if (toggle) await ev(`document.querySelector("[data-chapter-toc] button").click()`);
  }
  chapters(false);
  await size(1600, 900);
  await open("I9 · Explain");
  const rail = `document.querySelector('[aria-label="Hide session rail"]')`;
  await ev(`${rail}?.click()`);
  await sleep(900);
  // Di 1280 dengan sidebar kartu margin tidak tampil; sidebar ditutup supaya lebar area mencapai batas mode margin.
  for (const [w, h, sidebar] of [[1600, 900, true], [1280, 800, false]]) {
    await size(w, h);
    // Ctrl+B memutar lebar -> rail -> tersembunyi.
    if (!sidebar) for (let i = 0; i < 2; i++) await key("b", 66, 2);
    await sleep(900);
    for (const theme of ["light", "dark"]) {
      await paint(theme);
      const got = await overlap("[data-explain-margin-card]");
      check(`kartu margin ${theme} ${w}x${h}: tidak menimpa penanda`, clear(got) && got.gapX >= 0, JSON.stringify(got));
      // Titik garis tetap di tepi kolom chat dan ujung garis tepat di tepi kartu.
      const guides = await ev(`[...document.querySelectorAll("[data-explain-guide]")].map((svg) => { const card = svg.parentElement.querySelector("aside").getBoundingClientRect(), g = svg.getBoundingClientRect(), col = document.querySelector("[data-chat-column]").getBoundingClientRect(); return { dot: Math.round(g.left - col.right), end: Math.round(card.left - g.right), width: Math.round(card.width) }; })`);
      check(`garis penghubung ${theme} ${w}x${h} tepat`, guides.length > 0 && guides.every((g) => Math.abs(g.dot) <= 1 && Math.abs(g.end) <= 1), JSON.stringify(guides));
      await shot(`${theme}-kartu-penjelas-${w}x${h}`);
    }
    if (!sidebar) await key("b", 66, 2);
    await sleep(600);
  }

  await size(1280, 800);
  await open("Perf · 300");
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await sleep(300);
  await ev(`${tick(-1)}.focus()`);
  await sleep(50);
  const moving = await ev(`({ tick: getComputedStyle(document.querySelector("[data-tick] > span")).transitionProperty, preview: getComputedStyle(document.querySelector("[data-rail-preview]")).animationName })`);
  check("gerak dikurangi: garis tanpa transisi, pratinjau tanpa animasi", moving.tick === "none" && moving.preview === "none", JSON.stringify(moving));
  await jumpTo("nomor 30:");
  await sleep(50);
  const running = await ev(`document.getAnimations().filter((a) => a.playState === "running").map((a) => (a.animationName ?? a.transitionProperty ?? "waapi") + "@" + (a.effect?.target?.closest?.("[data-message-rail]") ? "rail" : a.effect?.target?.closest?.('[id^="msg-"]') ? "pesan" : "lain"))`);
  const landed = await delta("Pertanyaan nomor 30:");
  check("gerak dikurangi: lompatan langsung sampai", Math.abs(landed.delta - 12) <= 2, `${JSON.stringify(landed)} animasi berjalan: ${JSON.stringify(running)}`);
  await page.send("Emulation.setEmulatedMedia", { features: [] });

  await open("ASCII diagram");
  await open("Perf · 300");
  await ev(`(() => { const s = document.querySelector("[data-page-scroll]"); s.scrollTop = s.scrollHeight; })()`);
  await ev(`document.querySelector("[data-composer-input]").focus()`);
  await page.send("Input.insertText", { text: "Lanjutkan penjelasannya" });
  await sleep(200);
  await key("Enter", 13);
  check("jawaban mulai mengalir", await waitFor(() => chunks >= 6, 60_000), `potongan=${chunks}`);
  await jumpTo("nomor 3:");
  await sleep(600);
  const first = await delta("Pertanyaan nomor 3:");
  const firstChunks = chunks;
  const samples = [];
  for (let i = 0; i < 6; i++) {
    await sleep(500);
    samples.push(await delta("Pertanyaan nomor 3:"));
  }
  check("aliran masih berjalan selama pengukuran", streaming && chunks > firstChunks, `potongan ${firstChunks} ke ${chunks}`);
  check("lompat saat mengalir: posisi tidak ditarik ke bawah", [first, ...samples].every((x) => Math.abs(x.delta - 12) <= 2), JSON.stringify([first, ...samples]));
  check("garis aktif tetap di pesan tujuan", (await reading()).current === "Message 4 of 151", JSON.stringify(await reading()));
  await shot("dark-lompat-saat-mengalir");
  await waitFor(() => !streaming, 30_000);
  await sleep(3000);
  const after = await delta("Pertanyaan nomor 3:");
  check("sesudah aliran selesai posisi tetap", Math.abs(after.delta - 12) <= 2, JSON.stringify(after));
}

async function suite(theme) {
  console.log(`\n== tema ${theme} ==`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}), location.hash = "#/chat")`);
  await size(1280, 800);
  await page.send("Page.reload");
  await waitFor(() => ev(`!!document.querySelector("[data-composer-input]")`), 40_000);
  await sleep(800);
  check(`tema ${theme} dipakai`, (await ev(`document.documentElement.dataset.theme`)) === theme);
  for (const [name, title] of [["panjang", "Perf · 300"], ["pendek", "ASCII diagram"]]) {
    check(`buka chat ${name}`, await open(title));
    if (name === "panjang") {
      const at = await reading();
      check("garis aktif sesuai posisi saat dibuka", at.top > 8 || at.current === "Message 1 of 150", JSON.stringify(at));
    }
    for (const [w, h] of [[1280, 800], [720, 800], [720, 600]]) {
      await size(w, h);
      await checkGeometry(`${name} ${w}x${h}`);
      await shot(`${theme}-${name}-${w}x${h}`);
    }
    await size(1280, 800);
  }
  check("buka chat panjang", await open("Perf · 300"));
  const toggle = `document.querySelector('[aria-label="Show session rail"], [aria-label="Hide session rail"]')`;
  await click(toggle);
  await sleep(900);
  await checkGeometry(`session rail diubah (${await ev(`${toggle}?.getAttribute("aria-label")`)})`);
  await shot(`${theme}-session-rail`);
  await click(toggle);
  await sleep(900);
  await keyboard(theme);
}

try {
  page = await waitForPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  for (const theme of (process.env.PH_THEMES ?? "light,dark").split(",")) await suite(theme);
  await extras();
  // Split di akhir: tata letak tab tersimpan dan akan ikut ke tema berikutnya.
  console.log("\n== split ==");
  await size(1280, 800);
  await open("Perf · 300");
  await key("\\", 220, 2);
  await sleep(1200);
  await open("ASCII diagram");
  await ev(`document.querySelector('[aria-label="Hide session rail"]')?.click()`);
  await sleep(900);
  await size(1600, 800);
  await checkGeometry("split 1600x800", 2);
  await shot("dark-split-1600x800");
  await size(1280, 800);
  await checkGeometry("split 1280x800", 2);
  await shot("dark-split-1280x800");
  await ev(`(document.documentElement.dataset.theme = "light")`);
  await sleep(400);
  await shot("light-split-1280x800");
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  killProcessTree(electron);
  fake.closeAllConnections();
  fake.close();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
