/**
 * Fase 31.10 K5: A12 (input target solver), A13 (token latar lunak), catatan Inbox (label opsi panjang).
 * Data palsu; DB sementara lewat WORKS_DATA_DIR. Screenshot ke docs/design/screenshots/fase-31-10-k5/.
 * Pakai: node apps/desktop/test/31-10-k5-interaksi.mjs (butuh apps/ui/dist hasil build).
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

const MODEL = {
  variables: [
    { id: "p", symbol: "P", label: "P", value: 10000000, unit: null, units: [] },
    { id: "r", symbol: "r", label: "r", value: 0.06, unit: "pct", units: [{ symbol: "pct", factor: 0.01, offset: 0 }, { symbol: "frac", factor: 1, offset: 0 }] },
    { id: "n", symbol: "n", label: "n", value: 12, unit: null, units: [] },
    { id: "t", symbol: "t", label: "t", value: 5, unit: null, units: [] },
    { id: "a", symbol: "A", label: "A", value: null, unit: null, units: [] },
  ],
  equations: [{ id: "e1", target: "a", expr: "p * pow(1 + r / n, n * t)", latex: "@{a} = @{p}\\left(1 + \\frac{@{r}}{@{n}}\\right)^{@{n}@{t}}" }],
};
const CONTENT = "Compound interest:\n\n```calc\n" + JSON.stringify(MODEL) + "\n```\n\n[[calc:e1]]";
const LONG = "Pertahankan_seluruh_struktur_tabel_lama_dan_tambahkan_kolom_baru_dengan_nama_sangat_panjang_tanpa_spasi_supaya_menguji_luapan_label_opsi_pertanyaan_di_kotak_masuk";
const dataDir = mkdtempSync(join(tmpdir(), "works-k5-"));
const seedCode = `
import os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent", "scripts", "manual"))})
from store import db
from pending_tool_calls import save_pending_tool_call
from seed_ui_audit import _pending_state
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
conv = db.insert("conversations", {"title": "Compound interest"})
u = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": "Compound interest on 10 million"})
a = db.insert("messages", {"conversation_id": conv["id"], "role": "assistant", "content": os.environ["SEED_CONTENT"], "parent_id": u["id"]})
db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (a["id"], conv["id"]))
c2 = db.insert("conversations", {"title": "Ubah skema tabel"})
u2 = db.insert("messages", {"conversation_id": c2["id"], "role": "user", "content": "Ubah skema"})
db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (u2["id"], c2["id"]))
long = os.environ["SEED_LONG"]
q = {"header": "Skema", "multiSelect": False, "question": "Bagaimana menangani kolom lama?", "options": [
    {"label": long, "description": "Label sangat panjang tanpa spasi."},
    {"label": "Hapus kolom lama setelah migrasi data selesai dan semua pemeriksaan lulus tanpa galat apa pun"},
    {"label": "Biarkan"},
]}
save_pending_tool_call(c2["id"], "ask_user_question", _pending_state(u2["id"], "Ubah skema", [q]), questions=[q])
print(conv["id"] + "," + c2["id"])
`;
const [convId, qConvId] = execFileSync(python, ["-c", seedCode], { env: { ...process.env, WORKS_DATA_DIR: dataDir, SEED_CONTENT: CONTENT, SEED_LONG: LONG, NO_PROXY: "127.0.0.1,localhost" }, encoding: "utf8" }).trim().split(/\r?\n/).pop().split(",");
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"), NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const shotDir = join(repoRoot, "docs", "design", "screenshots", "fase-31-10-k5");
mkdirSync(shotDir, { recursive: true });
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
const setTheme = (theme) => ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
const view = (width) => page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
const reload = async (hash) => {
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await ev(`window.__k5 = true`);
  await page.send("Page.reload");
  await waitFor(() => ev(`window.__k5 !== true`), 30_000);
  await sleep(900);
};

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const medidas = {};
  for (const theme of ["light", "dark"]) {
    for (const width of [720, 1280, 1920]) {
      const tag = `${theme}-${width}`;
      console.log(`\n== ${tag} ==`);
      await setTheme(theme);
      await view(width);
      // Sidebar (lencana hitung Inbox) + kartu pertanyaan dengan opsi terpilih.
      await reload(`#/chat?c=${qConvId}`);
      await waitFor(() => ev(`!!document.querySelector("[data-inbox-item], [role=group] button, button[data-hit]")`), 30_000);
      await sleep(500);
      await ev(`(() => { const b = [...document.querySelectorAll("button")].find((x) => /Biarkan/.test(x.innerText)); b?.click(); })()`);
      await sleep(400);
      await shot(`a13-question-card-${tag}`);
      await reload("#/inbox");
      await sleep(500);
      await shot(`a13-app-sidebar-${tag}`);
      await reload("#/settings?section=access");
      await sleep(600);
      await shot(`a13-access-section-${tag}`);
      // Ukur: komposisi alfa di atas latar halaman, kelas lama (color-mix oklab seperti Tailwind v4) vs token baru.
      const m = await ev(`(() => {
        const cv = document.createElement("canvas"); cv.width = cv.height = 1; const g = cv.getContext("2d", { willReadFrequently: true });
        const bgc = getComputedStyle(document.body).backgroundColor;
        const mix = (css) => { g.clearRect(0, 0, 1, 1); g.fillStyle = bgc; g.fillRect(0, 0, 1, 1); g.fillStyle = css; g.fillRect(0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3).join(","); };
        const cs = getComputedStyle(document.documentElement);
        const v = (n) => cs.getPropertyValue(n).trim();
        const old = (name, pct) => mix("color-mix(in oklab, " + v(name) + " " + pct + "%, transparent)");
        const tok = (n) => mix(v(n));
        return { fundo: bgc, accent10: old("--accent", 10), accent8: old("--accent", 8), accentSoft: tok("--accent-soft-bg"), destr10: old("--destructive", 10), destr15: old("--destructive", 15), dangerBg: tok("--status-danger-bg") };
      })()`);
      medidas[tag] = m;
      console.log("  UKUR", JSON.stringify(m));
    }
  }
  writeFileSync(join(shotDir, "a13-medidas.json"), JSON.stringify(medidas, null, 2));
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
