/**
 * Uji interaksi 8.4b (Add to job permissions di Inbox) di Electron nyata lewat CDP, terang dan gelap, 1280 dan 1712.
 * Data seed SEMENTARA (WORKS_DATA_DIR + folder kerja sementara): job beramplop disetujui dengan dua izin menunggu (tulis berkas di folder baru, perintah shell).
 * Memeriksa amplop job berubah persis sebesar usulan dan run berikutnya lolos tanpa kartu hanya untuk yang ditambahkan.
 *
 *   node test/p8-4b-izin-job-interaksi.mjs   (butuh `npm run build` di apps/ui; P84B_OUT = folder screenshot)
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
const agentDir = join(repoRoot, "services", "agent");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(agentDir, ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-p84b-"));
const workDir = mkdtempSync(join(tmpdir(), "works-p84b-work-"));
const manual = join(agentDir, "scripts", "manual");
execFileSync(python, ["-I", join(manual, "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const seed = JSON.parse(execFileSync(python, ["-I", join(manual, "seed_p8_4b.py"), "--data-dir", dataDir, "--work-dir", workDir], { stdio: "pipe" }).toString().trim().split("\n").pop());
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
const outDir = process.env.P84B_OUT ?? join(here, "out", "shots");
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
    await sleep(200);
  }
  return null;
}
const ev = (expression) => page.evaluate(expression);
const shot = async (name) => writeFileSync(join(outDir, `p8-4b-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const api = async (path) => JSON.parse((await ev(`(async () => { const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { headers: { Authorization: "Bearer " + window.works.token } }); return await r.text(); })()`)));
const goInbox = async () => {
  await ev(`location.hash = "#/inbox"`);
  await page.send("Page.reload");
  await sleep(900);
  await waitFor(() => ev(`!!document.querySelector("[data-inbox-item]")`));
};
const rowFor = (title) => `[...document.querySelectorAll("[data-inbox-item]")].find((r) => r.textContent.includes(${JSON.stringify(title)}))`;
const buttonNames = (title) => ev(`[...(${rowFor(title)}?.querySelectorAll("[role=group] button") ?? [])].map((b) => b.textContent.trim())`);
const click = (title, label) => ev(`(() => { const b = [...(${rowFor(title)}?.querySelectorAll("[role=group] button") ?? [])].find((x) => x.textContent.trim() === ${JSON.stringify(label)}); b?.click(); return !!b; })()`);
const runCheck = (code) => JSON.parse(execFileSync(python, ["-I", "-c", `
import json, sys
sys.path.insert(0, ${JSON.stringify(agentDir)})
import job_envelope
from store import jobs as job_store
job = job_store.get_job(${JSON.stringify(seed.job_id)})
env = job_envelope.load_for_run(job)
out = {"loaded": env is not None}
${code}
print(json.dumps(out))
`], { env: { ...process.env, WORKS_DATA_DIR: dataDir }, stdio: "pipe" }).toString().trim().split("\n").pop());

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev("typeof window.works === 'object' && !!window.works.apiBase"), 90_000);

  for (const theme of ["light", "dark"]) {
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
    for (const width of [1280, 1712]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
      await goInbox();
      await ev(`${rowFor("P84b")}`);
      await ev(`(() => { const r = ${rowFor("Nightly backup")}; r && r.scrollIntoView({ block: "center" }); })()`);
      await sleep(300);
      await shot(`inbox-${theme}-${width}`);
      check(`tanpa scroll horizontal ${theme} ${width}`, await ev(`document.documentElement.scrollWidth <= window.innerWidth`));
    }
  }
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await goInbox();

  const items = (await api("/api/inbox")).items.filter((i) => i.decision?.job_id === seed.job_id);
  check("dua izin job membawa usulan", items.length === 2 && items.every((i) => i.decision.grant), items.map((i) => i.decision.grant?.summary).join(" | "));
  const fileItem = items.find((i) => i.decision.tool === "write_file");
  const shellItem = items.find((i) => i.decision.tool === "run_shell");
  const names = await buttonNames(fileItem.title);
  check("urutan tombol: Allow once, Add to job permissions, Deny", JSON.stringify(names) === JSON.stringify(["Allow once", "Add to job permissions", "Deny"]), JSON.stringify(names));
  check("teks 'adds' tampil", await ev(`${rowFor(fileItem.title)}.textContent.includes("adds:")`));

  const before = await api(`/api/schedule/jobs/${seed.job_id}/envelope`);
  // File: tambah tepat folder Fresh.
  const fileRow = (await api("/api/inbox")).items.find((i) => i.id === fileItem.id);
  await ev(`(() => { const items = [...document.querySelectorAll("[data-inbox-item]")]; const r = items.find((x) => x.getAttribute("data-inbox-item") === ${JSON.stringify(fileItem.id)}); [...r.querySelectorAll("[role=group] button")].find((b) => b.textContent.trim() === "Add to job permissions").click(); })()`);
  const afterFile = await waitFor(async () => {
    const s = await api(`/api/schedule/jobs/${seed.job_id}/envelope`);
    return s.envelope.write_folders.length > before.envelope.write_folders.length ? s : null;
  });
  const lower = (p) => p.toLowerCase();
  check("amplop: hanya folder Fresh ditambahkan", !!afterFile && afterFile.envelope.write_folders.map(lower).sort().join("|") === [seed.approved, seed.fresh].map(lower).sort().join("|"), JSON.stringify(afterFile?.envelope.write_folders));
  check("amplop tetap disetujui (hash baru)", !!afterFile && afterFile.approved === true && afterFile.hash !== before.hash);
  const fileRun = runCheck(`
out["fresh_ok"] = job_envelope.allows("write_file", {"path": ${JSON.stringify(join(seed.fresh, "lain.txt"))}}, env)[0]
out["parent_denied"] = not job_envelope.allows("write_file", {"path": ${JSON.stringify(join(workDir, "lain.txt"))}}, env)[0]`);
  check("run berikutnya: tulis di Fresh lolos tanpa kartu, folder induk tidak", fileRun.loaded && fileRun.fresh_ok && fileRun.parent_denied, JSON.stringify(fileRun));

  // Shell: reload supaya usulan memakai hash terbaru, lalu tambah pola persis.
  await goInbox();
  await ev(`(() => { const r = [...document.querySelectorAll("[data-inbox-item]")].find((x) => x.getAttribute("data-inbox-item") === ${JSON.stringify(shellItem.id)}); [...r.querySelectorAll("[role=group] button")].find((b) => b.textContent.trim() === "Add to job permissions").click(); })()`);
  const afterShell = await waitFor(async () => {
    const s = await api(`/api/schedule/jobs/${seed.job_id}/envelope`);
    return s.envelope.shell_patterns.length > 1 ? s : null;
  });
  check("amplop: dua pola persis ter-escape ditambahkan", !!afterShell && JSON.stringify(afterShell.envelope.shell_patterns) === JSON.stringify(["^dir$", "^attrib\\ report\\.txt$", "^attrib\\ \\(draft\\)\\.txt$"]), JSON.stringify(afterShell?.envelope.shell_patterns));
  const shellRun = runCheck(`
cwd = ${JSON.stringify(seed.approved)}
out["same_ok"] = job_envelope.allows("run_shell", {"command": ${JSON.stringify(seed.command)}, "cwd": cwd}, env)[0]
out["other_denied"] = not job_envelope.allows("run_shell", {"command": "attrib report.txt && attrib other.txt", "cwd": cwd}, env)[0]
out["dot_denied"] = not job_envelope.allows("run_shell", {"command": "attribXreport.txt", "cwd": cwd}, env)[0]
out["variant_denied"] = not job_envelope.allows("run_shell", {"command": "attrib report.txtx", "cwd": cwd}, env)[0]`);
  check("run berikutnya: perintah yang sama lolos; varian lain tidak", shellRun.loaded && shellRun.same_ok && shellRun.other_denied && shellRun.dot_denied && shellRun.variant_denied, JSON.stringify(shellRun));

  await goInbox();
  await ev(`(() => { const r = ${rowFor("Nightly backup")}; r && r.scrollIntoView({ block: "center" }); })()`);
  await shot("inbox-after-grant");
  const post = (await api("/api/inbox")).items.filter((i) => i.decision?.job_id === seed.job_id);
  console.log("  INFO sisa item job di backend (model offline: resume gagal, kartu kembali menunggu):", post.length);
} finally {
  page?.close();
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(failed.length ? `\n${failed.length} GAGAL dari ${results.length}` : `\nSemua ${results.length} pemeriksaan OK`);
process.exit(failed.length ? 1 : 0);
