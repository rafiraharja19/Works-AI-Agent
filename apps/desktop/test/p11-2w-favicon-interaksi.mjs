/**
 * Uji 11.2w (favicon kartu Sources lewat backend lokal) di Electron nyata dengan JARINGAN NYATA lewat CDP, terang dan gelap.
 * Bukti: favicon youtube.com dan kontan.co.id tampil (<img src=blob:>), example.com (tanpa favicon) = lencana huruf; token sesi
 * hanya dibawa lewat fetch ke backend lokal (header Authorization), tidak ada permintaan renderer ke host luar, token tidak ada di berkas data/log.
 *
 *   node test/p11-2w-favicon-interaksi.mjs   (butuh `npm run build` di apps/ui; P112W_OUT = folder screenshot)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p112w-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });

const seedPy = `
import json, sys, os
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
os.environ["WORKS_DATA_DIR"] = ${JSON.stringify(dataDir)}
from store import db
def src(n, domain, title, tier):
    return {"title": title, "url": "https://" + domain + "/a" + str(n), "domain": domain, "snippet": "", "favicon": "/api/favicon?domain=" + domain, "n": n, "source_tier": tier, "date_hint": "2026-09-30"}
A = [src(1, "youtube.com", "Video ulasan ekonomi", "credible"), src(2, "kontan.co.id", "Konsumsi rumah tangga jelang akhir tahun", "credible"), src(3, "example.com", "Halaman tanpa favicon", "other")]
c = db.insert("conversations", {"title": "Uji favicon sumber"})
u = db.insert("messages", {"conversation_id": c["id"], "role": "user", "content": "Bagaimana konsumsi rumah tangga?"})
a = db.insert("messages", {"conversation_id": c["id"], "role": "assistant", "content": "Konsumsi naik [1][2], satu sumber lain tanpa ikon [3].", "parent_id": u["id"], "web_sources": json.dumps(A)})
db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (a["id"], c["id"]))
print(json.dumps({"id": c["id"]}))
`;
const convId = JSON.parse(execFileSync(python, ["-I", "-c", seedPy], { encoding: "utf8" }).trim().split("\n").pop()).id;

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
const outDir = process.env.P112W_OUT ?? join(repoRoot, "docs", "status", "uji-14b", "p11-2w");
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
const SECTION = `document.querySelector('[data-session-rail] section[aria-label="Sources"]')`;

const requests = new Map();
function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (statSync(p).size < 50_000_000) out.push(p);
  }
  return out;
}
let token = "";
try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  page.on(({ method, params }) => {
    if (method === "Network.requestWillBeSent") requests.set(params.requestId, { ...(requests.get(params.requestId) ?? {}), url: params.request.url, type: params.type, method: params.request.method, auth: Object.keys(params.request.headers ?? {}).some((h) => h.toLowerCase() === "authorization") || requests.get(params.requestId)?.auth });
    if (method === "Network.requestWillBeSentExtraInfo") {
      const found = requests.get(params.requestId) ?? {};
      found.auth = found.auth || Object.keys(params.headers).some((h) => h.toLowerCase() === "authorization");
      requests.set(params.requestId, found);
    }
  });
  await page.send("Runtime.enable"); await page.send("Page.enable"); await page.send("Network.enable");
  await page.send("Page.bringToFront").catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  token = await ev("window.works.token");
  const backendOrigin = await ev("window.works.apiBase");
  for (const theme of ["light", "dark"]) {
    console.log(`\n== ${theme} · 1280 ==`);
    await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.setItem("works.sessionRail", "1"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
    await ev(`location.hash = "#/chat?c=${convId}"`);
    await page.send("Page.reload");
    await waitFor(() => ev(`document.querySelector("[data-composer-input]") && document.readyState === "complete"`));
    await waitFor(() => ev(`!!${SECTION}`));
    await waitFor(() => ev(`${SECTION}.querySelectorAll("img").length >= 2`), 30_000);
    await sleep(800);
    const rows = await ev(`[...${SECTION}.querySelectorAll("[data-source]")].map((row) => ({ text: row.innerText.split("\\n")[0], img: row.querySelector("img")?.src ?? null, w: row.querySelector("img")?.naturalWidth ?? 0, badge: [...row.querySelectorAll("span[aria-hidden]")].map((s) => s.textContent).join("") }))`);
    console.log(JSON.stringify(rows));
    check("youtube.com: favicon <img src=blob:> terdecode", rows.some((r) => r.img?.startsWith("blob:") && r.w > 0 && /Video/i.test(r.text)));
    check("kontan.co.id: favicon <img src=blob:> terdecode", rows.some((r) => r.img?.startsWith("blob:") && r.w > 0 && /Konsumsi/i.test(r.text)));
    check("example.com: lencana huruf (tanpa gambar)", rows.some((r) => !r.img && r.badge.toLowerCase() === "e"), JSON.stringify(rows.map((r) => r.badge)));
    await shot(`${theme}-1-sources-favicon`);
  }
  const fav = [...requests.values()].filter((r) => r.url?.includes("/api/favicon") && r.method === "GET"); // OPTIONS = preflight CORS bawaan fetch berheader Authorization
  check("renderer memanggil /api/favicon lewat fetch ke backend lokal", fav.length >= 3 && fav.every((r) => r.url.startsWith(backendOrigin) && r.type === "Fetch"), fav.map((r) => r.type).join(","));
  check("setiap panggilan favicon membawa header Authorization (fetch, bukan <img>)", fav.length > 0 && fav.every((r) => r.auth === true));
  const external = [...requests.values()].filter((r) => r.url && /^https?:/.test(r.url) && !r.url.startsWith(backendOrigin));
  check("tidak ada permintaan renderer ke host luar", external.length === 0, external.map((r) => r.url).join(" "));
  check("token tidak ada di URL permintaan", [...requests.values()].every((r) => !r.url?.includes(token)));
  const leaks = walk(dataDir).filter((p) => !/\.db(-wal|-shm)?$/.test(p) && (() => { try { return readFileSync(p).includes(token); } catch { return false; } })());
  check("token tidak ada di berkas data/log/cache (di luar DB)", leaks.length === 0, leaks.join(" "));
  const cache = existsSync(join(dataDir, "favicons")) ? readdirSync(join(dataDir, "favicons")) : [];
  check("cache disk favicon terisi (positif + negatif)", cache.some((f) => f.endsWith(".img")) && cache.some((f) => f.endsWith(".miss")), cache.join(","));
} catch (error) { console.log("GALAT", error.stack); check("tanpa galat", false); } finally { electron.kill(); }
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} lolos`);
process.exit(failed ? 1 : 0);
