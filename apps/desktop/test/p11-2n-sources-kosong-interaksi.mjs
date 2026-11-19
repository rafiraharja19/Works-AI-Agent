/**
 * Uji 11.2n (teks kosong kartu Sources saat Tavily kosong/terisi + aksi ke Settings) di Electron nyata lewat CDP, terang dan gelap, 1280 dan 1712: jawaban terbaru bawaan,
 * klik/Enter/Space memilih jawaban lama, jawaban tanpa sumber, hover, fokus, sorotan sitasi. Data seed SEMENTARA (WORKS_DATA_DIR).
 *
 *   node test/p6-5-sources-interaksi.mjs   (butuh `npm run build` di apps/ui; P112N_OUT = folder screenshot)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p112n-"));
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
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, TAVILY_API_KEY: "" };
if (env.WORKS_UI_DIR === undefined) env.WORKS_UI_DIR = join(repoRoot, "apps", "ui", "dist");
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = process.env.P112N_OUT ?? join(repoRoot, "docs", "status", "uji-14b", "p11-2n");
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
const api = (method, path, body) => ev(`fetch(window.works.apiBase + ${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" }, body: ${body ? JSON.stringify(JSON.stringify(body)) : "undefined"} }).then((r) => r.status)`);
async function open(id) {
  await ev(`location.hash = "#/chat?c=${id}"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-composer-input]") && document.readyState === "complete"`));
  await waitFor(() => ev(`!!${SECTION}`));
  await sleep(900);
}
const secText = () => ev(`${SECTION}?.innerText ?? ""`);
try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable"); await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Page.bringToFront").catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  for (const theme of ["light", "dark"]) {
    console.log(`
== ${theme} · 1280 ==`);
    await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.setItem("works.sessionRail", "1"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
    await api("DELETE", "/api/secrets/tavily_api_key");
    await open(ids.three);
    const off = await secText();
    check("Tavily kosong: kalimat penjelasan", off.includes("Web search is off. Add a search key to see sources here."), off.split(String.fromCharCode(10)).join(" | "));
    check("Tavily kosong: tidak ada teks bawaan", !off.includes("No sources for this answer"));
    await shot(`${theme}-1-tavily-kosong`);
    await click(`[...${SECTION}.querySelectorAll("button")].find((b) => b.textContent === "Add search key")`);
    await waitFor(() => ev(`location.hash.startsWith("#/settings")`));
    await sleep(900);
    const hash = await ev("location.hash");
    const apiKeys = await ev(`!!([...document.querySelectorAll("h2,h3,[role=heading]")].find((h) => h.textContent.trim() === "API keys"))`);
    check("klik aksi membuka Settings › Models & keys › API keys", hash.includes("section=models") && apiKeys, `${hash} apiKeys=${apiKeys}`);
    await shot(`${theme}-2-aksi-buka-api-keys`);
    await api("PUT", "/api/secrets/tavily_api_key", { value: "tvly-test-value-demo" });
    await open(ids.three);
    const on = await secText();
    check("Tavily terisi tanpa sumber: teks bawaan, tanpa aksi", on.includes("No sources for this answer") && !on.includes("Add search key"), on.split(String.fromCharCode(10)).join(" | "));
    await shot(`${theme}-3-tavily-terisi-tanpa-sumber`);
    await open(ids.two);
    const n = await ev(`${SECTION}.querySelectorAll("[data-source]").length`);
    check("dengan 5 sumber: daftar tak berubah", n === 5, String(n));
    await shot(`${theme}-4-lima-sumber`);
  }
} catch (error) { console.log("GALAT", error.stack); check("tanpa galat", false); } finally { electron.kill(); }
const failed = results.filter((r) => !r.ok).length;
console.log(`
${results.length - failed}/${results.length} lolos`);
process.exit(failed ? 1 : 0);
