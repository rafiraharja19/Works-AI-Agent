/**
 * Uji 34.18a di Electron nyata lewat CDP: `window.works.desktop.files` dengan backend asli.
 * Data dan folder uji SEMENTARA; tidak menyentuh %APPDATA%\Works. Dua kali start (berurutan) untuk izin pilihan yang menetap.
 *
 *   node test/34-18a-baca-berkas-interaksi.mjs   (butuh `npm run build` di apps/ui; FP_OUT = folder tangkapan layar)
 */
import { execFileSync, spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const agentDir = join(repoRoot, "services", "agent");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(agentDir, ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const temp = realpathSync.native(mkdtempSync(join(tmpdir(), "works-fp-")));
const dataDir = join(temp, "data");
const allowed = join(temp, "allowed");
const work = join(temp, "work");
const outside = join(temp, "outside");
for (const dir of [dataDir, allowed, work, outside]) mkdirSync(dir);
writeFileSync(join(allowed, "catatan.md"), "# halo\n");
writeFileSync(join(allowed, ".env"), "TOKEN=rahasia\n");
writeFileSync(join(allowed, "biner.bin"), Buffer.from([1, 0, 2]));
writeFileSync(join(work, "kerja.txt"), "folder kerja\n");
writeFileSync(join(outside, "luar.txt"), "di luar\n");
symlinkSync(outside, join(allowed, "tautan"), "junction");

const seed = `import sys; sys.path.insert(0, sys.argv[1])
from store import audit, chat_data
audit.add_folder(sys.argv[2], "read")
conversation = chat_data.create_conversation()["id"]
chat_data.set_work_folder(conversation, sys.argv[3])
print(conversation)`;
const conversation = execFileSync(python, ["-I", "-c", seed, agentDir, allowed, work], { env: { ...process.env, WORKS_DATA_DIR: dataDir } }).toString().trim();

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`  ${ok ? "OK   " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = process.env.FP_OUT ?? join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });

async function waitFor(fn, timeout = 90_000) {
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
  throw new Error("waktu tunggu habis");
}

let electron;
async function withApp(pick, run) {
  const port = await freePort();
  const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_TEST_PICK_PATH: pick, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"), NO_PROXY: "127.0.0.1,localhost" };
  delete env.ELECTRON_RUN_AS_NODE;
  electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
  const exited = new Promise((done) => electron.once("exit", done));
  try {
    await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")));
    const page = await connectPage(port);
    await page.send("Runtime.enable");
    await page.send("Page.enable");
    await waitFor(() => page.evaluate("!!window.works?.desktop?.files && !!window.works.apiBase"));
    await run(page, port);
  } finally {
    // hanya pohon proses yang dijalankan skrip ini
    if (process.platform === "win32") execFileSync("taskkill", ["/pid", String(electron.pid), "/t", "/f"], { stdio: "ignore" });
    else electron.kill();
    await exited;
  }
}

const call = (page, method, ...args) => page.evaluate(`window.works.desktop.files.${method}(${args.map((a) => JSON.stringify(a)).join(",")})`);
const read = (page, path, conversationId) => call(page, "read", path, conversationId ?? null);
const expectCode = async (page, name, path, code, conversationId) => {
  const answer = await read(page, path, conversationId);
  check(name, answer.ok === false && answer.code === code && answer.content === undefined, JSON.stringify(answer));
};

try {
  await withApp(join(outside, "luar.txt"), async (page, port) => {
    const text = await read(page, join(allowed, "catatan.md"));
    check("berkas di folder izin terbaca", text.ok === true && text.content === "# halo\n", JSON.stringify(text));
    const inWork = await read(page, join(work, "kerja.txt"), conversation);
    check("folder kerja percakapan terbaca", inWork.ok === true && inWork.content === "folder kerja\n", JSON.stringify(inWork));
    await expectCode(page, "folder kerja tanpa id percakapan ditolak", join(work, "kerja.txt"), "denied");
    await expectCode(page, "di luar folder ditolak", join(outside, "luar.txt"), "denied");
    await expectCode(page, "`..` keluar folder ditolak", `${allowed}\\..\\outside\\luar.txt`, "denied");
    await expectCode(page, "junction keluar folder ditolak", join(allowed, "tautan", "luar.txt"), "denied");
    await expectCode(page, ".env di folder izin ditolak", join(allowed, ".env"), "forbidden");
    await expectCode(page, "data Works ditolak", join(dataDir, "works.db"), "forbidden");
    await expectCode(page, "UNC ditolak", "\\\\localhost\\c$\\a.txt", "invalid_path");
    await expectCode(page, "aliran ::$DATA ditolak", `${join(allowed, "catatan.md")}::$DATA`, "invalid_path");
    await expectCode(page, "nama perangkat ditolak", join(allowed, "NUL"), "invalid_path");
    await expectCode(page, "folder ditolak", allowed, "not_file");
    const binary = await read(page, join(allowed, "biner.bin"));
    check("biner tanpa isi", binary.ok === true && binary.binary === true && binary.content === null, JSON.stringify(binary));

    const picked = await call(page, "pick");
    check("pilih lewat dialog (stub) memberi izin", picked.ok === true, JSON.stringify(picked));
    const opened = await read(page, join(outside, "luar.txt"));
    check("berkas pilihan terbaca", opened.ok === true && opened.content === "di luar\n", JSON.stringify(opened));
    writeFileSync(join(outside, "lain.txt"), "x");
    await expectCode(page, "izin tidak meluas ke foldernya", join(outside, "lain.txt"), "denied");

    await page.evaluate("(window.__changes = [], window.works.desktop.files.onChanged((id) => window.__changes.push(id)), true)");
    const watch = await call(page, "watch", join(allowed, "catatan.md"), null);
    check("pantau berkas diizinkan", watch.ok === true, JSON.stringify(watch));
    await sleep(700);
    appendFileSync(join(allowed, "catatan.md"), "baru\n");
    const fired = await waitFor(() => page.evaluate(`window.__changes.includes(${Number(watch.id)})`), 10_000).catch(() => false);
    check("perubahan berkas memberi tanda file:changed", fired === true);
    await call(page, "unwatch", watch.id);
    await sleep(700);
    await page.evaluate("window.__changes.length = 0");
    appendFileSync(join(allowed, "catatan.md"), "lagi\n");
    await sleep(1500);
    check("sesudah unwatch tidak ada tanda", (await page.evaluate("window.__changes.length")) === 0);
    const denied = await call(page, "watch", join(outside, "lain.txt"), null);
    check("pantau di luar folder ditolak", denied.ok === false && denied.code === "denied", JSON.stringify(denied));

    writeFileSync(join(outDir, "34-18a-jendela-utama.png"), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

    // Popout side chat memuat preload yang sama; IPC berkas harus menolak pengirimnya.
    await page.evaluate("window.works.desktop.openSideChatWindow('uji-34-18a')");
    await waitFor(async () => (await listTargets(port)).some((t) => t.type === "page" && t.url.includes("side-chat-window")));
    const popout = await connectPage(port, { urlIncludes: "side-chat-window" });
    await popout.send("Runtime.enable");
    await waitFor(() => popout.evaluate("!!window.works?.desktop?.files"));
    for (const [method, args] of [["read", [join(allowed, "catatan.md"), null]], ["watch", [join(allowed, "catatan.md"), null]], ["pick", []]]) {
      const refused = await popout.evaluate(`window.works.desktop.files.${method}(${args.map((a) => JSON.stringify(a)).join(",")}).then(() => "diterima", (error) => String(error.message))`);
      check(`popout ditolak: file:${method}`, refused.includes("pengirim tidak dipercaya"), refused);
    }
  });

  // Start kedua: izin pilihan menetap, dan jalur terlarang tetap menang walau dipilih sendiri.
  await withApp(join(allowed, ".env"), async (page) => {
    const again = await read(page, join(outside, "luar.txt"));
    check("izin pilihan menetap setelah start ulang", again.ok === true, JSON.stringify(again));
    const picked = await call(page, "pick");
    check("memilih .env tetap ditolak", picked.ok === false && picked.code === "forbidden", JSON.stringify(picked));
    rmSync(join(outside, "luar.txt"));
    await expectCode(page, "berkas pilihan yang dihapus", join(outside, "luar.txt"), "not_found");
  });
} catch (error) {
  check("skrip selesai tanpa galat", false, error.stack ?? String(error));
} finally {
  try {
    rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  } catch (error) {
    console.log(`folder sementara tersisa: ${temp} (${error.code})`);
  }
  const bad = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - bad}/${results.length} lulus`);
  process.exit(bad ? 1 : 0);
}
