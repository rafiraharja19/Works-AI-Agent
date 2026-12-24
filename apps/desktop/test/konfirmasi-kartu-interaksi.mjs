/**
 * Kartu akses di luar folder izin (paket B) di Electron nyata. Desktop: batal tidak menolak kartu, Allow menjalankannya, satu
 * dialog Windows asli difoto lalu ditutup (Cancel). Web Remote: UI yang sama tanpa preload Works, disajikan lewat proxy uji ke
 * backend sungguhan (bukan listener remote asli), hanya bisa menolak. Kartu disemai lewat kode backend, data dan folder SEMENTARA.
 *
 *   node test/konfirmasi-kartu-interaksi.mjs   (butuh `npm run build -w @works/ui`; USET_OUT = folder tangkapan layar)
 */
import { execFileSync, spawn } from "node:child_process";
import { createReadStream, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer, request as httpRequest } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort, killProcessTree, listTargets, openClient, waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const agentDir = join(repoRoot, "services", "agent");
const dist = join(repoRoot, "apps", "ui", "dist");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(agentDir, ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");
const outDir = process.env.USET_OUT ?? join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });

const root = mkdtempSync(join(tmpdir(), "works-kartu-"));
const dataDir = join(root, "data");
const allowed = join(root, "catatan");
const outside = join(root, "arsip-luar");
mkdirSync(allowed);
mkdirSync(outside);
execFileSync(python, ["-I", join(agentDir, "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });

const SEED = `
import json, os, sys
sys.path.insert(0, sys.argv[1])
assert os.environ.get("WORKS_DATA_DIR")
import model_registry, pending_tool_calls, run_context, tools_local
from store import app_settings, audit, db
app_settings.set_outside_access(True)
audit.add_folder(sys.argv[2], "readwrite")
out = {}
for key, title, name in (("fake", "Catatan rapat", "rapat.txt"), ("real", "Daftar belanja", "belanja.txt"), ("remote", "Ringkasan mingguan", "ringkasan.txt"), ("many", "Rapikan arsip", "arsip.txt")):
    cid = db.insert("conversations", {"origin_channel": "desktop", "title": title})["id"]
    mid = db.insert("messages", {"conversation_id": cid, "role": "user", "content": "Save the notes as " + name + " in the archive folder."})["id"]
    db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (mid, cid))
    run_context.set_current(run_context.RunContext(channel="desktop", task_id=key, conversation_id=cid))
    tool, args = "write_file", {"path": os.path.join(sys.argv[3], name), "content": "Catatan", "overwrite": False}
    if key in ("real", "many"):  # real: 5 di dalam + 1 di luar; many: 10 di luar (batas jalur dialog)
        targets = [os.path.join(sys.argv[2], f"n{i}.txt") for i in range(5)] + [os.path.join(sys.argv[3], name)] if key == "real" else [os.path.join(sys.argv[3], f"arsip-{i}.txt") for i in range(10)]
        for target in targets:
            open(target, "w", encoding="utf-8").write("a")
        tool, args = "apply_patch", {"changes": [{"path": target, "old_text": "a", "new_text": "b"} for target in targets]}
    approval = dict(tools_local.dispatch_local_tool_call(tool, args)[0]["__approval__"])
    question = approval.pop("question")
    state = {"contents": [{"role": "user", "parts": [{"text": "x"}]}], "system_instruction": "s", "model": next(iter(model_registry.MODELS)), "tool_name": "ask_user_question", "tree_parent_id": mid, "tree_expected_leaf_id": mid, "approval": {**approval, "slot": 0, "results": [None], "image_parts": []}}
    pending_tool_calls.save_pending_tool_call(cid, "ask_user_question", state, questions=question["questions"])
    out[key] = cid
print(json.dumps(out))
`;
const ids = JSON.parse(execFileSync(python, ["-", agentDir, allowed, outside], { input: SEED, env: { ...process.env, WORKS_DATA_DIR: dataDir }, encoding: "utf8" }).trim().split("\n").pop());

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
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

let page;
// Sebut ekspresinya: "timeout CDP Runtime.evaluate" saja tidak menunjukkan tahap yang macet.
const ev = (expression) => page.evaluate(expression).catch((error) => {
  throw new Error(`${error.message} pada: ${expression.slice(0, 120)}`);
});
const button = (text) => `[...document.querySelectorAll("button")].find((b) => b.textContent.includes(${JSON.stringify(text)}) && !b.disabled)`;
const has = (text) => ev(`document.body.innerText.includes(${JSON.stringify(text)})`);
async function click(expr) {
  const rect = await waitFor(() => ev(`(() => { const el = ${expr}; if (!el) return null; el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect(); return r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`), 10_000);
  if (!rect) throw new Error(`tidak ditemukan: ${expr}`);
  for (const [type, buttons] of [["mouseMoved", 0], ["mousePressed", 1], ["mouseReleased", 0]]) await page.send("Input.dispatchMouseEvent", { type, x: rect.x, y: rect.y, button: type === "mouseMoved" ? "none" : "left", buttons, clickCount: 1 });
}
const size = (width, height) => page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
async function openChat(id, marker) {
  await waitFor(() => ev(`document.readyState === "complete" && document.body.innerText.includes("Settings")`), 40_000);
  // Deep link pertama sesudah start bisa terlewat sebelum ruang kerja selesai sinkron: pindah rute lalu coba lagi.
  for (let attempt = 1; attempt <= 4; attempt++) {
    await ev(`location.hash = "#/inbox"`);
    await sleep(500);
    await ev(`location.hash = "#/chat?c=${id}"`); // tanpa reload: rute yang sama dipakai skrip interaksi lain
    if (await waitFor(() => ev(`!!(${button(marker)})`), 12_000)) return attempt;
  }
  return 0;
}
/** Terang dan gelap, tiga ukuran: tanpa scroll horizontal; foto di `shotWidth`. */
async function shoot(prefix, marker, shotWidth) {
  const backgrounds = [];
  for (const theme of ["light", "dark"]) {
    await ev(`(localStorage.setItem("works.theme", "${theme}"), document.documentElement.dataset.theme = "${theme}")`);
    await waitFor(() => ev(`document.documentElement.dataset.theme === "${theme}" && !!(${button(marker)})`), 40_000);
    backgrounds.push(await ev(`getComputedStyle(document.body).backgroundColor`));
    for (const [width, height] of [[720, 600], [720, 800], [1280, 800]]) {
      await size(width, height);
      await waitFor(() => ev(`innerWidth === ${width}`), 5_000);
      await sleep(400); // transisi tata letak
      check(`${prefix} ${theme} ${width}x${height}: tanpa scroll horizontal`, await ev(`document.documentElement.scrollWidth <= document.documentElement.clientWidth`));
      if (width === shotWidth && height === 800) {
        await ev(`(${button(marker)})?.scrollIntoView({ block: "center" })`);
        await sleep(300);
        const shot = await page.send("Page.captureScreenshot", { format: "png" });
        writeFileSync(join(outDir, `${prefix}-${theme}-${width}.png`), Buffer.from(shot.data, "base64"));
      }
    }
  }
  check(`${prefix}: warna latar berbeda antara terang dan gelap`, backgrounds[0] !== backgrounds[1], backgrounds.join(" / "));
}

/** Foto HANYA jendela dialog milik proses `pid`, lalu tutup (WM_CLOSE = Cancel). Hasil: tinggi dialog dalam px logis. */
function captureDialog(pid, target) {
  const script = `
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class W {
  public delegate bool Cb(IntPtr h, IntPtr l);
  [StructLayout(LayoutKind.Sequential)] public struct R { public int L, T, Ri, B; }
  [DllImport("user32.dll")] public static extern bool EnumWindows(Cb cb, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint flags);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr h);
  public static IntPtr Find(uint pid) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p); var s = new StringBuilder(64); GetClassName(h, s, 64);
      if (p == pid && s.ToString() == "#32770" && IsWindowVisible(h)) { found = h; return false; } return true; }, IntPtr.Zero);
    return found;
  }
}
'@
[void][W]::SetProcessDPIAware()
$h = [IntPtr]::Zero
for ($i = 0; $i -lt 60 -and $h -eq [IntPtr]::Zero; $i++) { $h = [W]::Find(${pid}); if ($h -eq [IntPtr]::Zero) { Start-Sleep -Milliseconds 250 } }
if ($h -eq [IntPtr]::Zero) { exit 2 }
Start-Sleep -Milliseconds 800
$r = New-Object W+R; [void][W]::GetWindowRect($h, [ref]$r)
$bmp = New-Object Drawing.Bitmap ($r.Ri - $r.L), ($r.B - $r.T)
$g = [Drawing.Graphics]::FromImage($bmp); $dc = $g.GetHdc(); [void][W]::PrintWindow($h, $dc, 2); $g.ReleaseHdc($dc); $g.Dispose()
[int]($bmp.Height * 96 / [W]::GetDpiForWindow($h))
$bmp.Save($env:DIALOG_OUT); $bmp.Dispose()
[void][W]::PostMessage($h, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero)
`;
  const file = join(root, "foto-dialog.ps1"); // bukan `-Command -`: here-string multi-baris diam-diam tidak jalan di sana
  writeFileSync(file, script);
  return Number(execFileSync("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", file], { env: { ...process.env, DIALOG_OUT: target }, stdio: "pipe", timeout: 40_000 }));
}

const electronPath = createRequire(import.meta.url)("electron");
const baseEnv = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost" };
delete baseEnv.ELECTRON_RUN_AS_NODE;
delete baseEnv.WORKS_DISABLE_LOCAL_ACCESS;
const children = [];
let main;
let server;

try {
  console.log("\n== desktop ==");
  const port = await freePort();
  const inspectPort = await freePort();
  const electron = spawn(electronPath, [`--inspect=${inspectPort}`, desktopDir], { env: { ...baseEnv, WORKS_DEBUG_PORT: String(port), WORKS_UI_DIR: dist, WORKS_TEST_FOLDER_CONFIRM: "0" }, stdio: "ignore" });
  children.push(electron);
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  main = await openClient((await listTargets(inspectPort))[0].webSocketDebuggerUrl);
  page = await waitForPage(port);
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const pending = async (id) => ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations/${id}/pending-tool-call", { headers: { Authorization: "Bearer " + window.works.token } }); return (await r.json()).pending; })()`);

  const opened = await openChat(ids.fake, "Allow once");
  check("kartu tampil dengan Allow once", opened > 0, `percobaan ${opened}`);
  await shoot("desktop", "Allow once", 1280);
  const target = join(outside, "rapat.txt");
  await click(button("Allow once"));
  await sleep(1_500);
  check("batal: kartu tetap menunggu, berkas tidak ditulis", Boolean(await pending(ids.fake)) && !existsSync(target));
  check("batal: tombol Allow once aktif lagi, tanpa galat", Boolean(await waitFor(() => ev(`!!(${button("Allow once")}) && !document.querySelector('main [role="alert"]')`), 8_000)));
  await sleep(5_500); // jeda sesudah Cancel di folder-confirm.mjs
  await main.evaluate(`process.env.WORKS_TEST_FOLDER_CONFIRM = "1"`);
  await click(button("Allow once"));
  check("setuju lewat dialog: berkas ditulis", Boolean(await waitFor(() => existsSync(target))));
  // Tanpa penyedia AI, giliran sesudah tool gagal; yang diuji: baris kartu tidak lagi menunggu jawaban.
  const settled = await waitFor(async () => (await pending(ids.fake))?.status !== "pending", 30_000);
  check("setuju: kartu tidak lagi menunggu jawaban", Boolean(settled), JSON.stringify((await pending(ids.fake))?.status ?? "baris dihapus"));

  console.log("\n== dialog Windows asli ==");
  check("kartu kedua tampil", Boolean(await openChat(ids.real, "Allow once")));
  await main.evaluate(`delete process.env.WORKS_TEST_FOLDER_CONFIRM`);
  await click(button("Allow once"));
  try {
    captureDialog(electron.pid, join(outDir, "dialog-windows.png"));
    check("dialog Windows asli difoto lalu ditutup", existsSync(join(outDir, "dialog-windows.png")));
    check("dialog tertutup: tombol kartu aktif lagi", Boolean(await waitFor(() => ev(`!!(${button("Allow once")})`), 8_000)));
    check("dialog ditutup = Cancel: kartu tetap menunggu, berkas tidak ditulis", Boolean(await pending(ids.real)) && readFileSync(join(outside, "belanja.txt"), "utf8") === "a");
    await sleep(5_500); // jeda sesudah Cancel
    check("kartu 10 jalur luar tampil", Boolean(await openChat(ids.many, "Allow once")));
    await click(button("Allow once"));
    const height = captureDialog(electron.pid, join(outDir, "dialog-windows-10-jalur.png"));
    check("dialog 10 jalur luar muat di layar 720 px (dikurangi taskbar)", height > 0 && height <= 672, `${height} px logis`);
  } catch (error) {
    check("dialog Windows asli difoto lalu ditutup", false, String(error.message).slice(0, 200));
  }
  main.close();
  main = null;
  page.close();
  killProcessTree(electron);
  await sleep(2_000);

  console.log("\n== Web Remote (UI tanpa jembatan, proxy uji) ==");
  const token = "uji-" + "k".repeat(40);
  const backendPort = await freePort();
  const backend = spawn(python, ["main.py"], { cwd: agentDir, env: { ...baseEnv, PORT: String(backendPort), WORKS_API_TOKEN: token, WORKS_PARENT_PID: String(process.pid), WORKS_FOLDER_CONFIRM_SECRET: "r".repeat(64), PYTHONUTF8: "1" }, stdio: "ignore" });
  children.push(backend);
  const api = async (path, init = {}) => {
    const r = await fetch(`http://127.0.0.1:${backendPort}${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" } });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  const card = await waitFor(async () => (await api(`/api/conversations/${ids.remote}/pending-tool-call`)).body?.pending, 90_000);
  const direct = await api("/api/chat/ask-user-response", { method: "POST", body: JSON.stringify({ pending_id: card?.id, answers: [{ question: "q", selected: ["approve"] }] }) });
  check("jawaban setuju tanpa konfirmasi ditolak backend", direct.status === 403 && direct.body?.detail?.code === "desktop_confirmation_required", `${direct.status} ${direct.body?.detail?.code}`);

  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2", ".svg": "image/svg+xml" };
  server = createServer((req, res) => {
    const path = decodeURIComponent((req.url ?? "/").split("?")[0]);
    if (path.startsWith("/api/") || path === "/health") {
      const headers = { ...req.headers, host: `127.0.0.1:${backendPort}`, authorization: `Bearer ${token}` };
      delete headers.origin;
      delete headers.referer;
      const forward = httpRequest({ host: "127.0.0.1", port: backendPort, method: req.method, path: req.url, headers }, (reply) => {
        res.writeHead(reply.statusCode ?? 502, reply.headers);
        reply.pipe(res);
      });
      forward.on("error", () => res.end());
      req.pipe(forward);
      return;
    }
    let file = join(dist, path === "/" ? "index.html" : path);
    if (!file.startsWith(dist) || !existsSync(file) || !statSync(file).isFile()) file = join(dist, "index.html");
    res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" });
    createReadStream(file).pipe(res);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const remotePort = await freePort();
  const remote = spawn(electronPath, [`--remote-debugging-port=${remotePort}`, join(here, "fixtures", "pwa-card-main.cjs")], { env: { ...baseEnv, PWA_URL: `${base}/#/chat?c=${ids.remote}` }, stdio: "ignore" });
  children.push(remote);
  await waitForPage(remotePort, { urlIncludes: base });
  page = await connectPage(remotePort, { urlIncludes: base });
  await page.send("Page.enable");
  await page.send("Runtime.enable");

  check("Web Remote: kartu tampil dengan Deny", Boolean(await openChat(ids.remote, "Deny")));
  check("Web Remote: tanpa jembatan desktop", await ev(`!window.works?.desktop`));
  check("Web Remote: teks Approve this on your computer.", await has("Approve this on your computer."));
  check("Web Remote: tidak ada tombol Allow", await ev(`![...document.querySelectorAll("button")].some((b) => /Allow once|Allow for this chat/.test(b.textContent))`));
  await shoot("remote", "Deny", 720);
  await click(button("Deny"));
  check("Web Remote: Deny diterima, berkas tidak ditulis", Boolean(await waitFor(async () => (await api(`/api/conversations/${ids.remote}/pending-tool-call`)).body?.pending === null)) && !existsSync(join(outside, "ringkasan.txt")));
  page.close();
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  main?.close();
  server?.closeAllConnections();
  server?.close();
  for (const child of children) killProcessTree(child);
  await sleep(1_500);
  try {
    rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  } catch {
    console.log(`  folder sementara belum bisa dihapus: ${root}`);
  }
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const f of failed) console.log(`  GAGAL: ${f.name} ${f.detail}`);
process.exit(failed.length ? 1 : 0);
