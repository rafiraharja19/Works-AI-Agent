// Proses utama harness: CSP, pelayanan berkas, dan nama skema sama dengan Works; penyadap = proxy lokal + webRequest.
import { app, BrowserWindow, protocol, net, session } from "electron";
import { createServer } from "node:http";
import { readFileSync, writeFileSync, appendFileSync, mkdirSync, existsSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = process.env.REPO || join(here, "../..").replace(/\\/g, "/");
const { buildCsp } = await import(pathToFileURL(`${repo}/apps/desktop/src/csp.mjs`));
const { resolveStaticPath, mimeFor, responseHeaders } = await import(pathToFileURL(`${repo}/apps/desktop/src/static-files.mjs`));
const out = join(here, "out");
for (const d of ["saved", "shots"]) mkdirSync(join(out, d), { recursive: true });
const cases = JSON.parse(readFileSync(process.argv[2], "utf8"));
const results = join(out, process.argv[3] || "results.jsonl");

const proxied = [];
const served = []; // berkas bundel yang benar-benar diambil renderer/worker per kasus
const proxy = createServer((req, res) => { proxied.push(req.url); res.writeHead(403).end(); });
proxy.on("connect", (req, socket) => { proxied.push(`CONNECT ${req.url}`); socket.end("HTTP/1.1 403 Forbidden\r\n\r\n"); });
await new Promise((r) => proxy.listen(0, "127.0.0.1", r));
app.commandLine.appendSwitch("proxy-server", `127.0.0.1:${proxy.address().port}`);
app.commandLine.appendSwitch("proxy-bypass-list", "<-loopback>");
app.setPath("userData", join(out, "userdata"));
protocol.registerSchemesAsPrivileged([{ scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
app.on("window-all-closed", () => {});
// Electron menunda "ready" sampai modul ESM selesai dievaluasi: jangan await whenReady di tingkat atas.
void app.whenReady().then(async () => {

const csp = buildCsp({ backendOrigin: "http://127.0.0.1:8765" });
protocol.handle("app", async (request) => {
  const url = new URL(request.url);
  if (url.pathname === "/save") {
    writeFileSync(join(out, "saved", url.searchParams.get("name").replace(/[^\w.-]/g, "_")), Buffer.from(await request.arrayBuffer()));
    return new Response("ok");
  }
  const sample = url.pathname.startsWith("/samples/");
  const file = resolveStaticPath(sample ? join(here, "samples") : join(out, "dist"), sample ? url.pathname.slice(8) : url.pathname);
  if (!file || !existsSync(file)) return new Response("Not found", { status: 404 });
  if (!sample) served.push([url.pathname.slice(1), statSync(file).size]);
  const upstream = await net.fetch(pathToFileURL(file).toString());
  return new Response(upstream.body, { status: 200, headers: responseHeaders(url.pathname, mimeFor(file), csp) });
});

const requests = [];
session.defaultSession.webRequest.onBeforeRequest((d, cb) => { if (!d.url.startsWith(pathToFileURL(here).href) && !/^(app:\/\/works\/|data:|blob:|devtools:)/.test(d.url)) requests.push(d.url.slice(0, 200)); cb({}); });
// Bukti penyadap hidup: satu permintaan sengaja dari proses utama harus tercatat.
await net.fetch("http://canary.invalid/").catch(() => {});
console.log("canary", JSON.stringify({ proxied, requests }));
proxied.length = 0; requests.length = 0;

for (const c of cases) {
  const win = new BrowserWindow({ width: c.width || 1280, height: c.height || 800, show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  win.showInactive();
  const r = { ...c, console: [], csp: [], errors: [] };
  let done;
  const finished = new Promise((res) => { done = res; });
  win.webContents.on("console-message", (e) => {
    const m = e.message;
    if (m.startsWith("RESULT ")) { Object.assign(r, JSON.parse(m.slice(7))); done(); }
    else if (m.startsWith("CSPV ")) r.csp.push(JSON.parse(m.slice(5)));
    else if (m.startsWith("TYPE ")) void type(win, JSON.parse(m.slice(5)));
    else if (/^(ERR|FONTERR) /.test(m)) r.errors.push(m.slice(0, 300));
    else if (e.level === "warning" || e.level === "error") r.console.push(m.slice(0, 250));
  });
  win.webContents.on("render-process-gone", (_e, d) => { r.gone = d.reason; done(); });
  const peak = { renderer: 0, all: 0 };
  let pid = 0, froze = 0;
  const watch = setInterval(() => {
    if (!win.isDestroyed()) pid ||= win.webContents.getOSProcessId();
    const metrics = app.getAppMetrics();
    const mine = metrics.find((m) => m.pid === pid);
    const mb = mine ? mine.memory.workingSetSize / 1024 : 0;
    peak.renderer = Math.max(peak.renderer, mb);
    peak.all = Math.max(peak.all, metrics.reduce((a, m) => a + m.memory.workingSetSize / 1024, 0));
    if (mb > 1500 && !r.killed) { r.killed = "memori > 1500 MB"; win.webContents.forcefullyCrashRenderer(); }
  }, 100);
  const t0 = Date.now();
  void win.loadURL(`app://works/index.html?${new URLSearchParams(c)}`);
  await Promise.race([finished, sleep(c.timeout || 90000).then(() => { r.killed ||= "waktu habis"; })]);
  if (!r.killed && !r.gone && !win.isDestroyed()) {
    const png = await Promise.race([win.webContents.capturePage(), sleep(10000)]);
    if (png) writeFileSync(join(out, "shots", `${c.id}.png`), png.toPNG());
  }
  clearInterval(watch);
  r.wallMs = Date.now() - t0;
  r.peakRendererMB = Math.round(peak.renderer);
  r.peakAllMB = Math.round(peak.all);
  r.served = served.splice(0);
  r.requests = requests.splice(0);
  r.proxied = proxied.splice(0);
  appendFileSync(results, `${JSON.stringify(r)}\n`);
  console.log(c.id, r.ok ?? "-", `ms=${r.ms} long=${r.longestTaskMs} gap=${r.maxGapMs} mem=${r.peakRendererMB} csp=${r.csp.length} net=${r.requests.length + r.proxied.length} ${r.killed || r.gone || r.error || ""}`);
  if (!win.isDestroyed()) { if (r.killed && !r.gone) win.webContents.forcefullyCrashRenderer(); win.destroy(); }
  await sleep(300);
}
proxy.close();
app.quit();
});

async function type(win, text) {
  const p = await win.webContents.executeJavaScript(`(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) if (n.textContent.includes("Paragraf biasa")) { const r = document.createRange(); r.selectNodeContents(n); const b = r.getClientRects()[0]; return { x: Math.round(b.left + 4), y: Math.round(b.top + b.height / 2) }; } return null; })()`);
  if (!p) return console.log("TYPE: target tidak ketemu");
  win.webContents.focus();
  for (const type of ["mouseDown", "mouseUp"]) win.webContents.sendInputEvent({ type, ...p, button: "left", clickCount: 1 });
  await sleep(300);
  await win.webContents.insertText(text);
}
