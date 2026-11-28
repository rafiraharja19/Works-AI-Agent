// Uji Electron nyata jendela modal Picker (25d.5b): pendengar loopback tiruan, tanpa Google. Jalankan: npx electron test/25d-5b-picker-modal.mjs
import http from "node:http";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BrowserWindow, app, nativeTheme, screen, session, shell } from "electron";
import { createDrivePickerWindows } from "../src/drive-picker.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "..", "..", "..", "docs", "status", "komparasi", "bukti", "fase-25d-5b");
mkdirSync(out, { recursive: true });
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok: Boolean(ok), detail }); const line = `${ok ? "OK  " : "GAGAL"} ${name} ${detail}`; console.log(line); appendFileSync(join(out, "log.txt"), `${line}\n`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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

// Hanya isi jendela (capturePage), bukan layar: tangkapan layar penuh memuat jendela lain milik pengguna.
async function shot(file, win) {
  await sleep(500);
  writeFileSync(join(out, file), (await win.webContents.capturePage()).toPNG());
}
const modalOf = () => BrowserWindow.getAllWindows().find((w) => w.getParentWindow() === parent);

for (const theme of ["light", "dark", "tasku-light"]) {
  nativeTheme.themeSource = theme === "dark" ? "dark" : "light";
  posts.length = 0;
    const modal = picker.open(parent, url);
  await new Promise((r) => modal.webContents.once("did-finish-load", r));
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
    await sleep(500);
    check("tautan https luar ke browser sistem (shell.openExternal)", external.includes("https://example.com/help") && BrowserWindow.getAllWindows().length === 2, JSON.stringify(external));
    // pengguna menutup: sesi dibatalkan lewat POST /result cancel
    modal.close();
    await sleep(700);
    check("tutup manual membatalkan sesi (POST /result cancel + nonce)", posts.length === 1 && posts[0].url === "/result" && posts[0].nonce === NONCE && posts[0].origin === origin && posts[0].body === '{"action":"cancel"}', JSON.stringify(posts));
  } else {
    // halaman melapor hasil: jendela menutup sendiri tanpa pembatalan ganda
    await modal.webContents.executeJavaScript(`fetch('/result',{method:'POST',headers:{'Content-Type':'application/json','X-Picker-Nonce':'${NONCE}'},body:'{"action":"picked"}'})`);
    await sleep(1200);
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
