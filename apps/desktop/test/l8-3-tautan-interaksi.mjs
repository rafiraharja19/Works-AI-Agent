/**
 * L8.3: ukur kontras tautan markdown chat dari warna yang dirender di Electron nyata (terang + gelap, 1280).
 * Data seed SEMENTARA. Elemen `.chat-prose` memakai kelas yang sama dengan ChatMarkdown (diambil dari kode lewat
 * kelas di DOM bila ada, kalau tidak dari konstanta di bawah) dan dipasang di dalam kolom chat.
 *
 *   node apps/desktop/test/l8-3-tautan-interaksi.mjs   (butuh `npm run build` di apps/ui)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");
const dataDir = mkdtempSync(join(tmpdir(), "works-l83-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
const outDir = process.env.L83_SHOT_DIR || join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });

// Sama dengan ambil kelas ChatMarkdown dari sumber (satu sumber kebenaran).
const src = readFileSync(join(repoRoot, "apps", "ui", "src", "components", "chat-markdown.tsx"), "utf8");
const classes = [...src.match(/const CHAT_CONTENT_CLASSES =([\s\S]*?);\n/)[1].matchAll(/"([^"]*)"/g)].map((m) => m[1]).join("");

const MEASURE = `(() => {
  const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const rgba = (css) => { c.clearRect(0, 0, 1, 1); c.fillStyle = "#000"; c.fillStyle = css; c.fillRect(0, 0, 1, 1); const d = c.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const el = document.querySelector("#l83 a");
  const fg = rgba(getComputedStyle(el).color);
  let bg = [255, 255, 255, 1], chain = [];
  for (let n = el; n; n = n.parentElement) { const v = rgba(getComputedStyle(n).backgroundColor); if (v[3] > 0) chain.unshift(v); }
  for (const v of chain) bg = bg.map((x, i) => (i < 3 ? v[i] * v[3] + x * (1 - v[3]) : 1));
  const lum = ([r, g, b]) => { const f = (u) => { u /= 255; return u <= 0.03928 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const [a, b] = [lum(fg), lum(bg)];
  return { color: getComputedStyle(el).color, fg, bg, ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) };
})()`;

let ok = true;
try {
  let page;
  for (let i = 0; i < 60 && !page; i++) { try { page = await connectPage(port); } catch { await sleep(500); } }
  if (!page) throw new Error("jendela Electron tidak ditemukan");
  const ev = (e) => page.evaluate(e);
  for (let i = 0; i < 60 && !(await ev(`!!document.querySelector("[data-chat-column], main")`)); i++) await sleep(300);
  await sleep(1500);
  await ev(`(() => {
    const host = document.querySelector("[data-chat-column]") || document.querySelector("main");
    const box = document.createElement("div"); box.id = "l83"; box.style.cssText = "padding:16px;background:var(--color-background)";
    box.innerHTML = '<div class="' + ${JSON.stringify(classes)} + '"><p>Teks biasa dengan <a href="https://example.com">tautan markdown</a> di dalam jawaban.</p></div>';
    host.prepend(box);
  })()`);
  for (const theme of ["light", "dark"]) {
    await ev(`document.documentElement.dataset.theme = ${JSON.stringify(theme)}`);
    await sleep(500);
    const m = await ev(MEASURE);
    const pass = m.ratio >= 4.5;
    ok &&= pass;
    console.log(`${pass ? "OK  " : "GAGAL"} ${theme}: ${m.color} di atas rgb(${m.bg.slice(0, 3).map(Math.round)}) = ${m.ratio.toFixed(2)}:1`);
    writeFileSync(join(outDir, `l8-3-tautan-${theme}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
  }
} catch (e) { ok = false; console.error(e); }
electron.kill();
process.exit(ok ? 0 : 1);
