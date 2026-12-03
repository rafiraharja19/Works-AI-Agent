/**
 * 25b.18 Token: latar status gelap .18 dan latar lembut bertoken di Electron nyata, light+dark, 720 dan 1280.
 * Callout kuis salah dan catatan resep dibandingkan dengan mockup; baris Settings diukur terhadap token. WORKS_DATA_DIR terisolasi.
 *   node apps/desktop/test/25b-18-token-interaksi.mjs docs/status/komparasi/bukti/fase-25b-18   (butuh `npm run build -w @works/ui`)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, listTargets } from "./cdp.mjs";
import { openMockupBrowser } from "./mockup-ukur.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "status", "komparasi", "bukti", "fase-25b-18"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");
const freePort = () =>
  new Promise((res, rej) => {
    const srv = createServer();
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => res(port));
    });
    srv.on("error", rej);
  });

const dataDir = join(repoRoot, ".tmp-works-data", `electron-25b-18-${Date.now()}`);
mkdirSync(dataDir, { recursive: true });

const seedCode = `
import os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db, subagents, subagent_proposals
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
cid = db.insert("conversations", {"title": "Token"})["id"]
quiz = {"type": "quiz", "title": "Git basics", "questions": [{"id": "q0", "prompt": "Which command shows the files changed since the last commit?",
  "options": [{"id": "a", "text": "git log"}, {"id": "b", "text": "git status"}], "correct_option_id": "b", "explanation": "git status lists changed, staged, and new files.", "hint": "Think of the current state."}]}
recipe = {"type": "recipe", "title": "Fried rice", "description": "Quick dinner.", "ingredients": [{"name": "Rice", "amount": "2 cups"}], "steps": [{"title": "Fry", "content": "Fry everything."}], "notes": "Use day-old rice so the grains stay separate."}
u = db.insert("messages", {"conversation_id": cid, "role": "user", "content": "Quiz and recipe"})
a = db.insert("messages", {"conversation_id": cid, "role": "assistant", "content": "Here you go.", "parent_id": u["id"], "artifacts": [quiz, recipe]})
db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (a["id"], cid))
subagent_proposals.propose("release-notes", {"name": "Release notes", "instruction": "Write release notes from the commit list."}, "You asked for release notes several times this week.", set())
subagents.update_settings({"enabled": False})
print(cid)
`;
const convId = execFileSync(python, ["-c", seedCode], { env: { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" }, encoding: "utf8" }).trim().split(/\r?\n/).pop();

const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"), NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

let page;
const ev = (expr) => page.evaluate(expr);
const report = { checks: {}, ukur: {} };
const failures = [];
const consoleErrors = [];
const check = (name, ok, detail) => {
  report.checks[name] = { ok: Boolean(ok), detail };
  console.log(`  ${ok ? "OK   " : "GAGAL"} ${name}${detail !== undefined ? ` — ${JSON.stringify(detail)}` : ""}`);
  if (!ok) failures.push(`${name}: ${JSON.stringify(detail ?? ok)}`);
};
const shot = async (name) => {
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
};
async function waitFor(fn, timeout = 30000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      // ulangi
    }
    await sleep(150);
  }
  return null;
}

// Latar sendiri, warna teks, dan kontras teks di atas latar yang dikomposit dari seluruh leluhur.
const UKUR = `(el, textEl = el) => { if (!el) return null;
  const c = document.createElement("canvas"); c.width = c.height = 1; const x = c.getContext("2d", { willReadFrequently: true });
  const rgb = (...layers) => { x.clearRect(0, 0, 1, 1); for (const l of layers) { x.fillStyle = l; x.fillRect(0, 0, 1, 1); } return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const chain = []; for (let n = textEl; n; n = n.parentElement) chain.unshift(getComputedStyle(n).backgroundColor);
  const base = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim() || "#fff";
  const bg = rgb(base, ...chain), color = getComputedStyle(textEl).color, fg = rgb("rgb(" + bg + ")", color);
  const lum = (v) => { const [r, g, b] = v.map((k) => { k /= 255; return k <= 0.04045 ? k / 12.92 : ((k + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const [hi, lo] = [lum(fg), lum(bg)].sort((p, q) => q - p);
  return { bg: getComputedStyle(el).backgroundColor, color, composite: bg.join(","), contrast: Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100 }; }`;
const alpha = (bg) => Number(/(?:,|\/)\s*([\d.]+)\)$/.exec(bg ?? "")?.[1] ?? NaN);

const mockupFile = join(repoRoot, "docs", "design", "mockup-komponen-chat.html");
const mockupBrowser = await openMockupBrowser();

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 120000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  page.on((evt) => {
    if (evt.method === "Runtime.consoleAPICalled" && evt.params?.type === "error") consoleErrors.push(evt.params.args?.map((a) => a.value ?? a.description).join(" ") ?? "error");
    if (evt.method === "Runtime.exceptionThrown") consoleErrors.push(evt.params?.exceptionDetails?.text ?? "exception");
  });
  await waitFor(() => ev("typeof window.works === 'object' && !!window.works.apiBase"), 60000);
  await ev(`localStorage.setItem("works.setup.skipped", "1")`);

  const go = async (hash, theme, ready) => {
    await ev(`window.__lama = 1; localStorage.setItem("works.theme", ${JSON.stringify(theme)}); location.hash = ${JSON.stringify(hash)}`);
    await page.send("Page.reload");
    // __lama hilang setelah muat ulang: cek tidak lolos pada halaman lama.
    const ok = await waitFor(() => ev(`!window.__lama && (${ready})`), 30000);
    await ev(`document.documentElement.dataset.theme = ${JSON.stringify(theme)}; window.works?.desktop?.setTheme?.(${JSON.stringify(theme)})`);
    await sleep(500);
    return ok;
  };

  for (const theme of ["light", "dark"]) {
    const want = theme === "dark" ? 0.18 : 0.12;
    for (const width of [720, 1280]) {
      const tag = `${theme}-${width}`;
      const r = (report.ukur[tag] = {});
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 1100, deviceScaleFactor: 1, mobile: false });

      // Chat: callout kuis salah dan catatan resep.
      check(`${tag}: kuis dan resep tampil`, await go(`#/chat?c=${convId}`, theme, `!!document.querySelector('[data-quiz="option"]') && !!document.querySelector('[data-recipe="note"]')`));
      await ev(`document.querySelectorAll('[data-quiz="option"]')[0].click()`);
      await waitFor(() => ev(`!!document.querySelector('[data-quiz="callout"]')`));
      await sleep(300);
      await ev(`document.querySelector('[data-chat-block="quiz"]').scrollIntoView({ block: "start" })`);
      await sleep(150);
      await shot(`${tag}-kuis-salah`);
      r.callout = await ev(`(${UKUR})(document.querySelector('[data-quiz="callout"]'))`);
      r.calloutMockup = await mockupBrowser.measure({ file: mockupFile, hash: `v=quiz&mode=new&w=${width}&theme=${theme}&st=wrong&bare=1`, width, expr: `(${UKUR})(document.querySelector('#root section.ab .callout'))`, shot: join(outDir, `mockup-${tag}-kuis-salah.png`) });
      await ev(`document.querySelector('[data-recipe="note"]').scrollIntoView({ block: "center" })`);
      await sleep(150);
      await shot(`${tag}-resep-catatan`);
      r.note = await ev(`(${UKUR})(document.querySelector('[data-recipe="note"]'))`);
      await mockupBrowser.measure({ file: mockupFile, hash: `v=recipe&mode=new&w=${width}&theme=${theme}&bare=1`, width, expr: "true", shot: join(outDir, `mockup-${tag}-resep.png`) });
      check(`${tag}: latar callout dan catatan beralpha ${want}`, alpha(r.callout?.bg) === want && alpha(r.note?.bg) === want, [r.callout?.bg, r.note?.bg]);
      check(`${tag}: kontras catatan resep >= 4,5`, r.note?.contrast >= 4.5, r.note);

      // Settings Subagents: strip usulan dan banner "turned off".
      const strip = `document.querySelector('section[aria-label="Suggested profiles"] header')`;
      const banner = `[...document.querySelectorAll('[role="status"]')].find((e) => e.textContent.includes("Subagents are turned off"))`;
      check(`${tag}: baris Subagents tampil`, await go("#/settings?section=subagents", theme, `!!${strip} && !!${banner}`));
      await shot(`${tag}-subagents`);
      r.strip = await ev(`(${UKUR})(${strip}, ${strip}.querySelector("b"))`);
      r.stripBg = await ev(`getComputedStyle(${strip}).backgroundColor`);
      r.banner = await ev(`(${UKUR})(${banner}, ${banner}.querySelector("span"))`);
      check(`${tag}: latar strip dan banner accent ${want}`, alpha(r.stripBg) === want && alpha(r.banner?.bg) === want, [r.stripBg, r.banner?.bg]);
      // Kontras dicatat apa adanya (bukan gagal-skrip): keputusan ada di berkas status.
      console.log(`  info ${tag}: kontras strip ${r.strip?.contrast}, banner ${r.banner?.contrast}, callout ${r.callout?.contrast}`);

      // Add provider: pilihan tercentang.
      const addBtn = `[...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Add provider")`;
      await go("#/settings?section=models", theme, `!!${addBtn}`);
      await ev(`${addBtn}.click()`);
      const radio = `document.querySelector('[data-sheet=provider] [role=radio]')`;
      await waitFor(() => ev(`!!${radio}`));
      await ev(`${radio}.click()`);
      await sleep(400);
      await shot(`${tag}-provider-terpilih`);
      r.provider = await ev(`(${UKUR})(document.querySelector('[data-sheet=provider] [role=radio][aria-checked=true]'))`);
      check(`${tag}: pilihan provider berlatar accent ${want}`, alpha(r.provider?.bg) === want, r.provider);
      check(`${tag}: tanpa scroll horizontal`, await ev(`document.documentElement.scrollWidth <= window.innerWidth`));
    }
  }
  check("tidak ada error konsol", consoleErrors.length === 0, consoleErrors);
} finally {
  writeFileSync(join(outDir, "hasil-25b-18.json"), JSON.stringify({ ...report, failures, consoleErrors }, null, 2));
  mockupBrowser.close();
  electron.kill();
  await sleep(500);
  try {
    rmSync(dataDir, { recursive: true, force: true });
  } catch {
    // abaikan jika masih terkunci sebentar
  }
}

if (failures.length) {
  console.error("\nGAGAL:", failures.join("\n"));
  process.exit(1);
}
console.log(`\nSEMUA LULUS (${Object.keys(report.checks).length} cek). Bukti: ${outDir}`);
process.exit(0);
