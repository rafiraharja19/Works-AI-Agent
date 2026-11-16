/**
 * Uji interaksi 14b 7.9a (Explain) di Electron nyata lewat CDP. Data seed SEMENTARA (WORKS_DATA_DIR sementara, port acak).
 * Lebar 1280/1488/1600/1712 x terang/gelap: penanda garis-bawah (CSS Highlight API), toolbar seleksi (hanya Copy), klik frasa ->
 * popover `.pop`, tanpa crash #185 (kolom chat utuh, tanpa galat halaman). Delete note (terang 1280) menghapus catatan di backend + penanda.
 *
 *   node test/p7-9-explain-interaksi.mjs   (butuh `npm run build` di apps/ui dan Python backend)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-p79-explain-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const shotDir = join(repoRoot, "docs", "status", "uji-14b", "p7-9");
mkdirSync(shotDir, { recursive: true });
const pageErrors = [];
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
const shot = async (name) => writeFileSync(join(shotDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

async function key(keyName, code, vk) {
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: keyName, code, windowsVirtualKeyCode: vk });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: keyName, code, windowsVirtualKeyCode: vk });
}
async function clickAt(x, y) {
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none", buttons: 0 });
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", buttons: 0, clickCount: 1 });
}
async function clickEl(expr) {
  const rect = await ev(`(() => { const el = ${expr}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  await clickAt(rect.x, rect.y);
  return true;
}
/** Titik tengah rect pertama range highlight ke-`index` (urutan dokumen), setelah digulir ke tengah layar. */
const phrasePoint = (index) =>
  ev(`(() => {
    const r = [...CSS.highlights.get("explain-note")][${index}];
    if (!r) return null;
    r.startContainer.parentElement.scrollIntoView({ block: "center" });
    const q = r.getClientRects()[0];
    return { x: q.left + q.width / 2, y: q.top + q.height / 2 };
  })()`);
const setTheme = (theme) => ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
const highlightCount = () => ev(`CSS.highlights.has("explain-note") ? [...CSS.highlights.get("explain-note")].length : 0`);

async function suite(theme, width, explainId, doDelete) {
  const tag = `${theme}-${width}`;
  console.log(`\n== ${tag} ==`);
  await setTheme(theme);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`location.hash = ${JSON.stringify(`#/chat?c=${explainId}`)}`);
  await page.send("Page.reload");
  const ready = await waitFor(() => ev(`!!document.querySelector("[data-explain-marker]") && CSS.highlights.has("explain-note")`), 30_000);
  check(`${tag}: catatan dimuat dan frasa digaris-bawahi (Highlight API)`, Boolean(ready));
  if (!ready) return;
  await sleep(600);
  const count = await highlightCount();
  check(`${tag}: frasa bergaris tampil`, count >= 3, `${count} range`);
  check(`${tag}: kolom chat utuh dan tanpa galat halaman`, (await ev(`!!document.querySelector("[data-chat-column]")`)) && pageErrors.length === 0, pageErrors.slice(0, 2).join(" | "));

  // Toolbar seleksi: pilih teks jawaban -> hanya Copy.
  await ev(`(() => { const p = document.querySelector("[data-chat-column] .chat-prose p"); const r = document.createRange(); r.selectNodeContents(p); const s = getSelection(); s.removeAllRanges(); s.addRange(r); document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true })); })()`);
  check(`${tag}: toolbar seleksi muncul`, Boolean(await waitFor(() => ev(`!!document.querySelector("[data-explain-toolbar]")`), 3000)));
  const labels = await ev(`[...document.querySelectorAll("[data-explain-toolbar] button")].map((b) => b.innerText.trim())`);
  check(`${tag}: toolbar berisi Explain dan Copy (Explain ditambah setelah 7.9a)`, JSON.stringify(labels) === JSON.stringify(["Explain", "Copy"]), JSON.stringify(labels));
  await ev(`window.__copied = null; navigator.clipboard.writeText = (t) => { window.__copied = t; return Promise.resolve(); }`);
  await shot(`${tag}-1-toolbar`);
  await clickEl(`[...document.querySelectorAll("[data-explain-toolbar] button")].find((b) => b.innerText.trim() === "Copy")`);
  const copied = await waitFor(() => ev(`window.__copied`), 3000);
  check(`${tag}: Copy menyalin teks terpilih`, typeof copied === "string" && copied.includes("Berikut cara membaca"), String(copied).slice(0, 40));
  await ev(`getSelection().removeAllRanges()`);
  await waitFor(() => ev(`!document.querySelector("[data-explain-toolbar]")`), 3000);

  // Klik frasa bergaris -> popover.
  await phrasePoint(0);
  await sleep(300);
  const point = await phrasePoint(0);
  await clickAt(point.x, point.y);
  const card = await waitFor(() => ev(`document.querySelector("[data-explain-card]")?.getAttribute("data-explain-card")`), 5000);
  check(`${tag}: klik frasa membuka popover`, Boolean(card), String(card));
  await sleep(400);
  const metrics = await ev(`(() => { const c = document.querySelector("[data-explain-card]"); if (!c) return null; return { w: c.offsetWidth, radius: getComputedStyle(c).borderTopLeftRadius, h3: getComputedStyle(c.querySelector("h3")).fontSize, acts: [...c.querySelectorAll("button")].map((b) => b.innerText.trim()) }; })()`);
  check(`${tag}: popover 300px, radius 12, h3 13px, aksi Explain again + Delete note`, Boolean(metrics) && metrics.w === 300 && metrics.radius === "12px" && metrics.h3 === "13px" && JSON.stringify(metrics.acts) === JSON.stringify(["Explain again", "Delete note"]), JSON.stringify(metrics));
  await shot(`${tag}-2-popover`);

  if (doDelete) {
    await clickEl(`[...document.querySelectorAll("[data-explain-card] button")].find((b) => /Delete note/.test(b.innerText))`);
    check(`${tag}: Delete note menutup popover`, Boolean(await waitFor(() => ev(`!document.querySelector("[data-explain-card]")`), 5000)));
    const after = await waitFor(async () => ((await highlightCount()) === count - 1 ? "ok" : null), 5000);
    check(`${tag}: penanda catatan terhapus`, Boolean(after), `${count} -> ${await highlightCount()}`);
    const remaining = await ev(`(async () => { const id = [...document.querySelectorAll("[id^=msg-]")].map((e) => e.id.slice(4)).join(","); const r = await fetch(window.works.apiBase + "/api/messages/explain-notes?ids=" + id, { headers: { Authorization: "Bearer " + window.works.token } }); const notes = (await r.json()).notes; return Object.values(notes).flat().map((n) => n.id).sort().join(","); })()`);
    check(`${tag}: backend tidak lagi menyimpan catatan n1`, !remaining.split(",").includes("n1") && remaining.length > 0, remaining);
    await shot(`${tag}-3-sesudah-delete`);
  } else {
    await key("Escape", "Escape", 27);
    check(`${tag}: Esc menutup popover`, Boolean(await waitFor(() => ev(`!document.querySelector("[data-explain-card]")`), 3000)));
  }
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  page.on((event) => {
    if (event.method === "Runtime.exceptionThrown") pageErrors.push(event.params?.exceptionDetails?.text ?? "exception");
  });
  await page.send("Page.bringToFront").catch(() => {});
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const explainId = await ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const rows = (await r.json()).conversations ?? []; return rows.find((row) => row.title === "I9 · Explain tanpa kartu")?.id ?? null; })()`);
  check("seed memuat percakapan Explain", Boolean(explainId));
  if (explainId) {
    for (const theme of ["light", "dark"]) {
      for (const width of [1280, 1488, 1600, 1712]) await suite(theme, width, explainId, width === 1280 && theme === "light");
    }
  }
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
