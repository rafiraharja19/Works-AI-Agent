/**
 * Demo semua fitur Works: membuka Electron + backend dari kode main terbaru dengan data contoh yang TETAP di folder demo.
 *
 *   npm run demo:semua              pakai ulang data demo yang ada (isi bila kosong)
 *   npm run demo:semua -- --reset   kosongkan folder demo lalu isi ulang
 *   npm run demo:semua -- --no-build   lewati `npm run build` di apps/ui
 *
 * Folder data: D:\VSCode\Works-demo-data, atau env WORKS_DEMO_DIR. Tidak pernah dihapus saat jendela ditutup.
 * Pengaman: menolak folder data aplikasi Works nyata (%APPDATA%\Works), folder di dalam repo, dan folder non-kosong tanpa penanda demo.
 * Tanpa model palsu dan tanpa kunci API. Data contoh diisi `seedDemo(baseUrl, { log, token })` dari ./demo-data.mjs.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { dirname, join, parse, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { connectPage, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const MARKER = ".works-demo";
const DEFAULT_DIR = "D:\\VSCode\\Works-demo-data";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (p) => resolve(p).toLowerCase().replace(/[\\/]+$/, "");
const inside = (child, parent) => {
  const rel = relative(norm(parent), norm(child));
  return rel === "" || (!rel.startsWith("..") && !rel.includes(":") && !rel.startsWith(sep));
};

/** Mengembalikan alasan penolakan, atau null bila folder aman dipakai sebagai folder demo. */
export function guardFolder(dir, { realRoots, repoRoots } = {}) {
  const real = realRoots ?? [process.env.APPDATA && join(process.env.APPDATA, "Works"), process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, "Works"), join(homedir(), "AppData", "Roaming", "Works")].filter(Boolean);
  const repos = repoRoots ?? [repoRoot, ...gitRoots()];
  const abs = resolve(dir);
  if (norm(parse(abs).root) === norm(abs) || norm(abs) === norm(homedir())) return `folder terlalu luas: ${abs}`;
  for (const r of real) if (inside(abs, r) || inside(r, abs)) return `${abs} adalah/mengandung folder data aplikasi Works nyata (${r})`;
  for (const r of repos) if (inside(abs, r)) return `${abs} berada di dalam repo (${r})`;
  if (existsSync(abs) && readdirSync(abs).length > 0 && !existsSync(join(abs, MARKER))) return `${abs} tidak kosong dan bukan folder demo (tanpa ${MARKER})`;
  return null;
}

function gitRoots() {
  try {
    const common = execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: repoRoot, encoding: "utf8" }).trim();
    return [dirname(common)]; // checkout utama, bila ini worktree
  } catch {
    return [];
  }
}

async function main() {
  const reset = process.argv.includes("--reset");
  const demoDir = resolve(process.env.WORKS_DEMO_DIR || DEFAULT_DIR);
  const refusal = guardFolder(demoDir);
  if (refusal) {
    console.error(`[demo] DITOLAK: ${refusal}`);
    process.exit(1);
  }
  const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
  if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

  const git = (...a) => execFileSync("git", a, { cwd: repoRoot, encoding: "utf8" }).trim();
  console.log(`[demo] commit ${git("rev-parse", "--short", "HEAD")} cabang ${git("rev-parse", "--abbrev-ref", "HEAD")}`);
  if (!process.argv.includes("--no-build")) {
    console.log("[demo] npm run build (apps/ui) ...");
    execFileSync("npm run build", { cwd: join(repoRoot, "apps", "ui"), stdio: "inherit", shell: true });
  }

  if (reset && existsSync(demoDir)) {
    console.log(`[demo] --reset: mengosongkan ${demoDir}`);
    rmSync(demoDir, { recursive: true, force: true });
  }
  mkdirSync(join(demoDir, "desktop"), { recursive: true });
  writeFileSync(join(demoDir, MARKER), "folder data demo Works; aman dikosongkan dengan --reset\n");
  // X menutup jendela = Quit (backend ikut berhenti), tanpa pembaruan otomatis; hanya bila pengguna belum punya berkas pengaturan.
  const settings = join(demoDir, "desktop", "desktop-settings.json");
  if (!existsSync(settings)) writeFileSync(settings, JSON.stringify({ keepRunningOnClose: false, updateFeedUrl: "off" }, null, 2));
  console.log(`[demo] WORKS_DATA_DIR = ${demoDir}`);

  const port = 19000 + Math.floor(Math.random() * 900);
  const env = { ...process.env, WORKS_DATA_DIR: demoDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
  delete env.ELECTRON_RUN_AS_NODE;
  const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
  let exited = false;
  const gone = new Promise((r) => electron.once("exit", () => ((exited = true), r())));
  const hardKill = () => {
    try {
      execFileSync("taskkill", ["/pid", String(electron.pid), "/T", "/F"], { stdio: "ignore" });
    } catch {
      /* sudah mati */
    }
  };
  let page;
  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    console.log("\n[demo] menutup ...");
    // Quit biasa lewat aplikasi (menghentikan backend bersih); taskkill /T hanya jaring pengaman.
    try {
      await page?.evaluate("window.works.desktop.quit()");
    } catch {
      /* halaman mati */
    }
    await Promise.race([gone, sleep(15_000)]);
    if (!exited) hardKill();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  gone.then(() => {
    if (!stopping) {
      console.log("[demo] jendela ditutup; selesai.");
      process.exit(0);
    }
  });

  try {
    const end = Date.now() + 90_000;
    while (!(await listTargets(port).then((t) => t.some((x) => x.url.startsWith("app://works/"))).catch(() => false))) {
      if (Date.now() > end || exited) throw new Error("jendela Works tidak muncul");
      await sleep(300);
    }
    page = await connectPage(port);
    await page.send("Runtime.enable");
    let conn;
    for (let i = 0; i < 200 && !conn?.apiBase; i++) {
      conn = await page.evaluate("({ apiBase: window.works?.apiBase, token: window.works?.token })").catch(() => null);
      if (!conn?.apiBase) await sleep(300);
    }
    if (!conn?.apiBase) throw new Error("backend tidak siap (window.works.apiBase kosong)");
    console.log(`[demo] backend ${conn.apiBase}, data ${demoDir}`);

    let seed = null;
    try {
      seed = await import("./demo-data.mjs");
    } catch (error) {
      if (error?.code !== "ERR_MODULE_NOT_FOUND" || !String(error.message).includes("demo-data.mjs")) throw error;
      console.warn("[demo] PERINGATAN: demo-data.mjs belum ada di cabang ini; data contoh dilewati.");
    }
    if (seed) {
      const r = await seed.seedDemo(conn.apiBase, { log: (m) => console.log(`[demo] ${m}`), token: conn.token });
      console.log(`[demo] data contoh: dibuat=${r?.created ?? "?"} dilewati=${r?.skipped ?? "?"} tidak didukung=${r?.unsupported ?? "?"}`);
      await page.send("Page.reload");
    }
    console.log("[demo] siap. Tutup jendela atau tekan Ctrl+C untuk berhenti; data demo tetap tersimpan.");
  } catch (error) {
    console.error(`[demo] GAGAL: ${error?.stack ?? error}`);
    await stop();
  }
  await gone;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
