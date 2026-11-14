/**
 * Uji interaksi 6.5 (kartu Sources + pemilihan jawaban) di Electron nyata lewat CDP, terang dan gelap, 1280 dan 1712: jawaban terbaru bawaan,
 * klik/Enter/Space memilih jawaban lama, jawaban tanpa sumber, hover, fokus, sorotan sitasi. Data seed SEMENTARA (WORKS_DATA_DIR).
 *
 *   node test/p6-5-sources-interaksi.mjs   (butuh `npm run build` di apps/ui; P65_OUT = folder screenshot)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p65-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });

// Seed tambahan: dua percakapan dengan jawaban bersumber (3 dan 5 sumber) dan satu jawaban tanpa sumber. Hanya menyentuh dataDir sementara.
const seedPy = `
import json, sys, os
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
os.environ["WORKS_DATA_DIR"] = ${JSON.stringify(dataDir)}
from store import db
def src(n, domain, title, tier, date):
    return {"title": title, "url": "https://" + domain + "/a" + str(n), "domain": domain, "snippet": "", "favicon": "", "n": n, "source_tier": tier, "date_hint": date}
A = [src(1, "bps.go.id", "Penjualan eceran September 2026", "official", "2026-09-30"), src(2, "kontan.co.id", "Konsumsi rumah tangga jelang akhir tahun", "credible", "2026-09-22"), src(3, "katadata.co.id", "Indeks keyakinan konsumen Q3", "credible", "2026-09-25")]
B = [src(1, "gso.gov.vn", "Vietnam retail sales Q3 2026", "official", "2026-09-27"), src(2, "bot.or.th", "Thailand private consumption index", "official", "2026-09-24"), src(3, "bps.go.id", "Penjualan eceran September 2026", "official", "2026-09-30"), src(4, "reuters.com", "Food prices pressure ASEAN shoppers", "credible", "2026-09-28"), src(5, "worldbank.org", "East Asia Pacific economic update", "other", "2026-09-17")]
def conv(title, turns):
    c = db.insert("conversations", {"title": title})
    parent = None
    for q, a, ws in turns:
        u = db.insert("messages", {"conversation_id": c["id"], "role": "user", "content": q, **({"parent_id": parent} if parent else {})})
        row = {"conversation_id": c["id"], "role": "assistant", "content": a, "parent_id": u["id"]}
        if ws:
            row["web_sources"] = json.dumps(ws)
        parent = db.insert("messages", row)["id"]
    db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (parent, c["id"]))
    return c["id"]
QA = ("Bagaimana pertumbuhan ritel Indonesia Q3 2026?", "Penjualan ritel tumbuh 4,8% YoY [1], ditopang belanja rumah tangga menjelang akhir tahun [2].", A)
QB = ("Bandingkan dengan Vietnam dan Thailand.", "Vietnam tumbuh lebih cepat, sekitar 8,1% [1], sementara Thailand melambat ke 2,3% [2]. Indonesia berada di tengah [3], dengan risiko dari harga pangan [4][5].", B)
QC = ("Ringkas dalam satu kalimat.", "Indonesia tumbuh stabil di kisaran 4-5%, di antara Vietnam dan Thailand.", None)
print(json.dumps({"two": conv("Uji sumber dua jawaban", [QA, QB]), "three": conv("Uji sumber tiga jawaban", [QA, QB, QC])}))
`;
const ids = JSON.parse(execFileSync(python, ["-I", "-c", seedPy], { encoding: "utf8" }).trim().split("\n").pop());

const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
if (env.WORKS_UI_DIR === undefined) env.WORKS_UI_DIR = join(repoRoot, "apps", "ui", "dist");
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = process.env.P65_OUT ?? join(here, "out", "shots");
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
const shot = async (name) => writeFileSync(join(outDir, `p6-5-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function click(selectorExpr) {
  const rect = await ev(`(() => { const el = ${selectorExpr}; if (!el) return null; el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect(); return { x: r.left + 12, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  for (const [type, buttons] of [["mouseMoved", 0], ["mousePressed", 1], ["mouseReleased", 0]]) await page.send("Input.dispatchMouseEvent", { type, x: rect.x, y: rect.y, button: type === "mouseMoved" ? "none" : "left", buttons, clickCount: 1 });
  return true;
}
const moveTo = async (x, y) => page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none", buttons: 0 });
async function key(k, code, vk) {
  for (const type of ["rawKeyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key: k, code, windowsVirtualKeyCode: vk, ...(k === " " && type === "rawKeyDown" ? { text: " " } : {}) });
}
const openChat = async (id) => {
  await ev(`location.hash = "#/chat?c=${id}"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-composer-input]") && document.readyState === "complete"`));
  await sleep(1500);
};

const SECTION = `document.querySelector('[data-session-rail] section[aria-label="Sources"]')`;
const msels = `[...document.querySelectorAll("[data-answer-select]")]`;
const forText = () => ev(`${SECTION}?.querySelector("[data-sources-for]")?.textContent`);
const count = () => ev(`${SECTION}?.querySelectorAll("[data-source]").length ?? 0`);
const curIndex = () => ev(`${msels}.findIndex((e) => e.getAttribute("aria-pressed") === "true")`);
async function open(id) {
  await openChat(id);
  await waitFor(() => ev(`!!${SECTION}`));
  await sleep(700);
}

async function suite(theme, width) {
  const tag = `${theme}-${width}`;
  console.log(`\n== ${theme} · ${width} ==`);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.setItem("works.sessionRail", "1"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  // 11.2n: teks kosong bergantung pada kunci Tavily; isi kunci palsu (DB sementara) agar teks bawaan tampil.
  await ev(`fetch(window.works.apiBase + "/api/secrets/tavily_api_key", { method: "PUT", headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" }, body: JSON.stringify({ value: "tvly-test-value-demo" }) })`);
  await open(ids.two);
  check("bawaan: jawaban terbaru terpilih", (await curIndex()) === 1, String(await curIndex()));
  check("bawaan: subjudul 'For latest answer', 5 sumber", (await forText()) === "For latest answer" && (await count()) === 5, `${await forText()} / ${await count()}`);
  const info = await ev(`(() => { const a = ${SECTION}.querySelector("[data-source]"); const cs = getComputedStyle(a); const fav = a.firstElementChild.getBoundingClientRect(); const pill = [...a.querySelectorAll("span")].find((s) => s.textContent === "Official"); return { pad: cs.padding, bt: cs.borderTopWidth, fav: fav.width + "x" + fav.height, pill: pill ? getComputedStyle(pill).fontSize : null, head: ${SECTION}.querySelector("button").getBoundingClientRect().height, favTag: a.firstElementChild.tagName }; })()`);
  console.log("  ukuran:", JSON.stringify(info));
  check("baris .src padding 6px 10px, hairline atas 0.5px", info.pad === "6px 10px" && parseFloat(info.bt) > 0 && parseFloat(info.bt) < 1, `${info.pad} ${info.bt}`);
  check("favicon 16x16, pill Official (token text-caption 11px, terdekat dari 10px)", info.fav === "16x16" && info.pill === "11px", `${info.fav} ${info.pill}`);
  check("fallback huruf (favicon kosong)", info.favTag === "SPAN");
  await shot(`${tag}-latest`);

  await click(`${msels}[0]`);
  await sleep(300);
  check("klik jawaban 1: 'Answer 1 of 2', 3 sumber", (await curIndex()) === 0 && (await forText()) === "Answer 1 of 2" && (await count()) === 3, `${await curIndex()} ${await forText()} ${await count()}`);
  await shot(`${tag}-old`);

  const r = await ev(`(() => { ${msels}[1].scrollIntoView({ block: "center" }); const r = ${msels}[1].getBoundingClientRect(); return { x: r.left + 12, y: r.top + r.height / 2 }; })()`);
  await moveTo(r.x, r.y);
  await sleep(400);
  // P1 (11.2b): kotak jawaban dihapus (diam, hover, terpilih): tanpa latar dan tanpa garis tepi; klik tetap memilih (dicek di atas).
  check("hover jawaban tak terpilih: tanpa latar dan tanpa garis tepi (P1)", await ev(`(() => { const s = getComputedStyle(${msels}[1]); return s.backgroundColor === "rgba(0, 0, 0, 0)" && parseFloat(s.borderTopWidth) === 0; })()`));
  check("terpilih: tanpa latar dan tanpa garis tepi (P1)", await ev(`(() => { const s = getComputedStyle(${msels}[0]); return s.backgroundColor === "rgba(0, 0, 0, 0)" && parseFloat(s.borderTopWidth) === 0; })()`));
  await shot(`${tag}-hover`);
  await moveTo(5, 5);

  await key("Tab", "Tab", 9);
  await ev(`${msels}[1].focus()`);
  await sleep(200);
  check("fokus keyboard pada jawaban (role=button)", await ev(`document.activeElement === ${msels}[1] && ${msels}[1].getAttribute("role") === "button"`));
  await shot(`${tag}-fokus`);
  await key("Enter", "Enter", 13);
  await sleep(300);
  check("Enter memilih jawaban 2: 'For latest answer'", (await curIndex()) === 1 && (await forText()) === "For latest answer");
  await ev(`${msels}[0].focus()`);
  await key(" ", "Space", 32);
  await sleep(300);
  check("Space memilih jawaban 1", (await curIndex()) === 0 && (await forText()) === "Answer 1 of 2");

  await click(`${msels}[1]`);
  await sleep(300);
  const row = `${SECTION}.querySelectorAll("[data-source]")[2]`;
  const rr = await ev(`(() => { const r = ${row}.getBoundingClientRect(); return { x: r.left + 40, y: r.top + r.height / 2 }; })()`);
  await moveTo(rr.x, rr.y);
  await sleep(300);
  check("sorotan: hover baris 3 menyorot baris dan chip pasangannya", await ev(`${row}.hasAttribute("data-active") && document.querySelectorAll("[data-cite][data-active]").length >= 1`));
  await shot(`${tag}-hl`);
  await moveTo(5, 5);

  await open(ids.three);
  check("jawaban terbaru tanpa sumber: 'No sources for this answer', hitungan 0", (await ev(`${SECTION}.innerText`)).includes("No sources for this answer") && (await ev(`${SECTION}.querySelector("button").textContent`)).includes("0"), await forText());
  await shot(`${tag}-none`);
  await click(`${msels}[0]`);
  await sleep(300);
  check("tiga jawaban: pilih pertama -> 'Answer 1 of 3', 3 sumber", (await forText()) === "Answer 1 of 3" && (await count()) === 3, `${await forText()} ${await count()}`);
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Page.bringToFront").catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  for (const theme of (process.env.P65_THEMES ?? "light,dark").split(",")) for (const width of [1280, 1712]) await suite(theme, width);
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
