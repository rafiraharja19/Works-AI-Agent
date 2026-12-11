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
print(conv["id"])
`;
const convId = execFileSync(python, ["-c", seedCode], { env: { ...process.env, WORKS_DATA_DIR: dataDir, SEED_CONTENT: CONTENT, SEED_LONG: LONG, NO_PROXY: "127.0.0.1,localhost" }, encoding: "utf8" }).trim().split(/\r?\n/).pop();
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
  for (const theme of ["light", "dark"]) {
    for (const width of [720, 1280, 1920]) {
      const tag = `${theme}-${width}`;
      console.log(`\n== ${tag} ==`);
      await setTheme(theme);
      await view(width);
      // A12: panel solver dengan input target.
      await reload(`#/chat?c=${convId}`);
      await waitFor(() => ev(`!!document.querySelector("section[data-calc-equation]")`), 60_000);
      await ev(`[...document.querySelectorAll("section[data-calc-equation] button")].find((b) => /Find a value/.test(b.innerText))?.click()`);
      await sleep(400);
      const goal = await ev(`(() => { const i = [...document.querySelectorAll("section[data-calc-equation] form label")].find((l) => /^Goal for/.test(l.innerText))?.querySelector("input"); if (!i) return null; const s = getComputedStyle(i); const r = i.getBoundingClientRect(); return { h: r.height, w: r.width, radius: s.borderRadius, bg: s.backgroundColor, scroll: document.documentElement.scrollWidth <= document.documentElement.clientWidth }; })()`);
      check(`${tag}: A12 input target 32 px, tanpa scroll horizontal`, !!goal && goal.h === 32 && goal.scroll, JSON.stringify(goal));
      await ev(`document.querySelector("section[data-calc-equation]").scrollIntoView({ block: "center" })`);
      await sleep(200);
      await shot(`a12-solver-${tag}`);
      // Inbox: label opsi panjang tidak meluber.
      await reload("#/inbox");
      await waitFor(() => ev(`!!document.querySelector("[data-inbox-item] [role=group] button")`), 30_000);
      const over = await ev(`(() => { const bs = [...document.querySelectorAll("[data-inbox-item] [role=group] button")]; return { n: bs.length, bad: bs.filter((b) => b.scrollWidth > b.clientWidth + 1 || b.getBoundingClientRect().right > document.documentElement.clientWidth).map((b) => b.innerText.slice(0, 30)), page: document.documentElement.scrollWidth <= document.documentElement.clientWidth }; })()`);
      check(`${tag}: Inbox ${over?.n} opsi tanpa luapan`, !!over && over.n > 0 && over.bad.length === 0 && over.page, JSON.stringify(over));
      await shot(`inbox-${tag}`);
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
