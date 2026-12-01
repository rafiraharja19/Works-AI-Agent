// Uji Electron nyata jendela modal Picker (25d.5b): pendengar loopback tiruan, tanpa Google.
// Jalankan: npx electron apps/desktop/test/25d-5b-picker-modal.mjs [dir-keluaran]
// Jalur keluaran dapat diatur lewat argumen posisi pertama, `--out <dir>`, atau env `WORKS_TEST_OUT`
// (bawaan tetap `docs/status/komparasi/bukti/fase-25d-5b`).
import http from "node:http";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { BrowserWindow, app, nativeTheme, screen, session, shell } from "electron";
import { createDrivePickerWindows } from "../src/drive-picker.mjs";

const scriptFile = resolve(fileURLToPath(import.meta.url));
const here = dirname(scriptFile);
function resolveOutDir() {
  const afterScript = [];
  let seenScript = false;
  for (const arg of process.argv.slice(1)) {
    if (!seenScript) {
      if (!arg.startsWith("-") && resolve(arg) === scriptFile) seenScript = true;
      continue;
    }
    afterScript.push(arg);
  }
  for (let i = 0; i < afterScript.length; i++) {
    const a = afterScript[i];
    if (a.startsWith("--out=")) return resolve(a.slice(6));
    if (a === "--out" && afterScript[i + 1]) return resolve(afterScript[i + 1]);
    if (!a.startsWith("-")) return resolve(a);
  }
  if (process.env.WORKS_TEST_OUT) return resolve(process.env.WORKS_TEST_OUT);
  return join(here, "..", "..", "..", "docs", "status", "komparasi", "bukti", "fase-25d-5b");
}
const out = resolveOutDir();
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "log.txt"), "");
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok: Boolean(ok), detail }); const line = `${ok ? "OK  " : "GAGAL"} ${name} ${detail}`; console.log(line); appendFileSync(join(out, "log.txt"), `${line}\n`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitUntil(fn, timeout = 5000, step = 100) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await fn()) return true;
    await sleep(step);
  }
  return false;
}
const NONCE = "uji-nonce-1";

const posts = [];
const server = http.createServer((req, res) => {
  if (req.method === "POST") {
    let body = ""; req.on("data", (c) => (body += c));
    req.on("end", () => { posts.push({ url: req.url, nonce: req.headers["x-picker-nonce"], origin: req.headers.origin, body }); res.writeHead(200, { "Content-Type": "application/json" }); res.end('{"ok":true}'); });
    return;
  }
  res.writeHead(200, { "Content-Type": "text/html" });
  res.end(`<!doctype html><meta charset=utf-8><title>Works: Google Drive</title><style>:root{color-scheme:light dark;font:14px system-ui}body{margin:0;display:grid;place-items:center;height:100vh}</style>
<body><p id=status>Stand-in Picker page (no Google configuration)</p>
<a id=ext href="https://example.com/help" target="_blank">external https link</a>
<a id=acc href="https://accounts.google.com/signin">Google sign-in</a></body>`);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = `http://127.0.0.1:${server.address().port}`;
const url = `${origin}/picker?n=${NONCE}`;

app.whenReady().then(async () => {
const external = [];
const fakeShell = { openExternal: async (u) => external.push(u) };
const { width, height } = screen.getPrimaryDisplay().workAreaSize;
const parent = new BrowserWindow({ x: 0, y: 0, width: Math.min(width, 1280), height: Math.min(height, 800), show: true, title: "Works" });
await parent.loadURL("data:text/html," + encodeURIComponent("<body style='font:16px system-ui;padding:40px'><h2>Works</h2><p>Chat window stand-in behind the Picker.</p></body>"));
const picker = createDrivePickerWindows({ BrowserWindow, session, shell: fakeShell, iconPath: undefined, backgroundColor: () => (nativeTheme.shouldUseDarkColors ? "#1c1c1e" : "#ffffff") });

// Hanya isi jendela (bukan layar desktop pengguna). Tunggu jendela tampil + 2 rAF agar surface Viz siap,
// retry capturePage bila GPU melempar UnknownVizError, lalu fallback ke CDP Page.captureScreenshot di webContents.
async function waitFrames(win) {
  if (win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  if (!win.isVisible()) {
    await new Promise((r) => {
      const t = setTimeout(r, 4000);
      win.once("ready-to-show", () => (clearTimeout(t), r()));
      win.once("show", () => (clearTimeout(t), r()));
    });
    if (!win.isDestroyed() && !win.isVisible()) win.show();
  }
  await win.webContents.executeJavaScript("new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))").catch(() => {});
}
async function captureViaCdp(win) {
  const dbg = win.webContents.debugger;
  const attachedHere = !dbg.isAttached();
  if (attachedHere) dbg.attach("1.3");
  try {
    const { data } = await dbg.sendCommand("Page.captureScreenshot", { format: "png", fromSurface: true });
    const buf = Buffer.from(data, "base64");
    if (!buf.length) throw new Error("CDP Page.captureScreenshot mengembalikan buffer kosong");
    return buf;
  } finally {
    if (attachedHere && dbg.isAttached()) dbg.detach();
  }
}
async function shot(file, win) {
  await waitFrames(win);
  await sleep(150);
  let lastErr;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const img = await win.webContents.capturePage();
      const png = img.toPNG();
      if (!img.isEmpty() && png.length > 0) {
        writeFileSync(join(out, file), png);
        return;
      }
      lastErr = new Error("capturePage mengembalikan gambar kosong");
    } catch (err) {
      lastErr = err;
    }
    if (!win.isDestroyed()) win.webContents.invalidate();
    await sleep(250 * attempt);
    await waitFrames(win);
  }
  // Fallback tahan GPU saat Viz CopyOutputRequest gagal terus (UnknownVizError).
  const fallbackPng = await captureViaCdp(win).catch((cdpErr) => {
    throw new Error(`capturePage gagal (${lastErr?.message ?? lastErr}); fallback CDP gagal (${cdpErr?.message ?? cdpErr})`);
  });
  writeFileSync(join(out, file), fallbackPng);
}
const modalOf = () => BrowserWindow.getAllWindows().find((w) => w.getParentWindow() === parent);

for (const theme of ["light", "dark", "tasku-light"]) {
  nativeTheme.themeSource = theme === "dark" ? "dark" : "light";
  posts.length = 0;
  const modal = picker.open(parent, url);
  if (modal.webContents.isLoadingMainFrame()) {
    await new Promise((r) => modal.webContents.once("did-finish-load", r));
  }
  check(`${theme}: modal anak dan modal`, modal.getParentWindow() === parent && modal.isModal());
  check(`${theme}: webPreferences terkunci`, (() => { const p = modal.webContents.getLastWebPreferences(); return !p.nodeIntegration && p.contextIsolation && p.sandbox && !p.preload; })());
  check(`${theme}: tanpa menu`, !modal.isMenuBarVisible());
  await shot(`modal-${theme}.png`, modal);
  await shot(`works-${theme}.png`, parent);
  if (theme === "light") {
    // navigasi utama ke accounts.google.com ditolak, jendela tetap di Picker
    await modal.webContents.executeJavaScript("document.getElementById('acc').click()");
    await sleep(500);
    check("klik tautan accounts.google.com tidak berpindah halaman", modal.webContents.getURL() === url, modal.webContents.getURL());
    await modal.webContents.executeJavaScript("location.href='https://evil.example/'").catch(() => {});
    await sleep(500);
    check("location.href ke domain asing ditolak", modal.webContents.getURL() === url, modal.webContents.getURL());
    await modal.webContents.executeJavaScript("document.getElementById('ext').click()");
    await waitUntil(() => external.includes("https://example.com/help"), 3000);
    check("tautan https luar ke browser sistem (shell.openExternal)", external.includes("https://example.com/help") && BrowserWindow.getAllWindows().length === 2, JSON.stringify(external));
    // pengguna menutup: sesi dibatalkan lewat POST /result cancel
    modal.close();
    await waitUntil(() => posts.length >= 1 && modalOf() === undefined, 4000);
    await sleep(200);
    check("tutup manual membatalkan sesi (POST /result cancel + nonce)", posts.length === 1 && posts[0].url === "/result" && posts[0].nonce === NONCE && posts[0].origin === origin && posts[0].body === '{"action":"cancel"}', JSON.stringify(posts));
  } else {
    // halaman melapor hasil: jendela menutup sendiri tanpa pembatalan ganda
    await modal.webContents.executeJavaScript(`fetch('/result',{method:'POST',headers:{'Content-Type':'application/json','X-Picker-Nonce':'${NONCE}'},body:'{"action":"picked"}'})`);
    await waitUntil(() => modalOf() === undefined, 4000);
    await sleep(300);
    check(`${theme}: menutup sendiri setelah /result`, modalOf() === undefined);
    check(`${theme}: tidak ada pembatalan susulan`, posts.length === 1 && posts[0].body === '{"action":"picked"}', JSON.stringify(posts));
  }
}
const second = picker.open(parent, url);
const again = picker.open(parent, url);
check("satu jendela sekaligus", second === again);
second.destroy();
check("URL non-Picker ditolak", picker.open(parent, "https://accounts.google.com/") === null);
writeFileSync(join(out, "hasil.json"), JSON.stringify({ results }, null, 2));
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} lulus`);
server.close();
app.exit(failed ? 1 : 0);

}).catch((e) => {
  appendFileSync(join(out, "log.txt"), `ERR ${e.stack}` + String.fromCharCode(10));
  app.exit(2);
});
