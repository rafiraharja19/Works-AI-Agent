/**
 * Fase 34.15 / G-4: cookie impor di Electron nyata. Server HTTP lokal uji (host palsu dipetakan ke 127.0.0.1 lewat --host-resolver-rules, karena impor membuang host loopback).
 * Dibuktikan: (1) cookie terkirim dari tab pemilik, (2) TIDAK dari tab agen, (3) jar terenkripsi terbaca lewat session.cookies.get di proses main setelah restart,
 * (4) nilai tidak ada sebagai teks biasa di berkas jar Chromium. Inspector Node (--inspect) hanya untuk uji ini, dibuka di port acak loopback.
 */
import { execFileSync, spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
const HOST = "works-cookie-test.example";
const SECRET = "G4-SECRET-VALUE-" + Math.random().toString(36).slice(2, 10);
const results = [];
const check = (name, ok, detail = "") => { results.push(Boolean(ok)); console.log(`${ok ? "OK   " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`); };
async function waitFor(fn, timeout = 25_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { try { const v = await fn(); if (v) return v; } catch { /* ulang */ } await sleep(250); }
  return null;
}

const hits = [];
const web = await new Promise((resolve) => {
  const server = createServer((req, res) => {
    hits.push({ path: req.url, cookie: req.headers.cookie ?? "" });
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end(`<!doctype html><title>${req.url}</title><body>g4 ${req.url}`);
  });
  server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
});
const base = `http://${HOST}:${web.port}`;

const dataDir = mkdtempSync(join(tmpdir(), "works-g4-"));
const fileDir = mkdtempSync(join(tmpdir(), "works-g4-file-"));
const future = Math.floor(Date.now() / 1000) + 86_400 * 30;
const cookieFile = join(fileDir, "cookies.txt");
writeFileSync(cookieFile, `# Netscape HTTP Cookie File\n${HOST}\tFALSE\t/\tFALSE\t${future}\tsid\t${SECRET}\n`);

// G4_ELECTRON_EXE: salinan electron.exe dengan fuse CookieEncryption=on (Electron dev tidak menyalakan fuse; build terpasang ya, lihat G-5).
const electronExe = process.env.G4_ELECTRON_EXE || createRequire(import.meta.url)("electron");
const expectEncrypted = process.env.G4_EXPECT_ENCRYPTED === "1";
let child;
let page;
async function launch(withDialog) {
  const debugPort = await freePort();
  const inspectPort = await freePort();
  const apiFile = join(dataDir, `agent-api-${debugPort}.json`);
  const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(debugPort), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost," + HOST, WORKS_TEST_AGENT_API_FILE: apiFile, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"), ...(withDialog ? { WORKS_TEST_OPEN_DIALOG: cookieFile } : {}) };
  delete env.ELECTRON_RUN_AS_NODE;
  child = spawn(electronExe, [`--inspect=127.0.0.1:${inspectPort}`, `--host-resolver-rules=MAP ${HOST} 127.0.0.1`, desktopDir], { env, stdio: "ignore" });
  page = await waitForPage(debugPort, { timeout: 90_000 });
  await waitFor(() => page.evaluate(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const targets = await (await fetch(`http://127.0.0.1:${inspectPort}/json/list`)).json();
  const ws = new WebSocket(targets[0].webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data); pending.get(d.id)?.(d); };
  const mainEval = (expression) => new Promise((resolve) => {
    const n = ++id;
    pending.set(n, (d) => resolve(d.result?.exceptionDetails ? { error: d.result.exceptionDetails.exception?.description ?? "err" } : { value: d.result?.result?.value, error: d.error?.message }));
    ws.send(JSON.stringify({ id: n, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true, includeCommandLineAPI: true } }));
  });
  return { apiFile, mainEval, ws };
}
const cookiesIn = (mainEval, partition) => mainEval(`Promise.resolve(require("electron")).then((e) => e.session.fromPartition(${JSON.stringify(partition)}).cookies.get({}).then((l) => JSON.stringify(l.map((c) => ({ n: c.name, d: c.domain, v: c.value })))))`);

try {
  // ---- sesi 1: impor + kirim dari tab pemilik dan tab agen ----
  let s = await launch(true);
  const probe = await s.mainEval(`typeof process.pid`);
  check("inspector main proses tersedia", probe.value === "number", JSON.stringify(probe));
  const pick = await page.evaluate(`window.works.desktop.cookies.pick()`);
  check("pick pratinjau domain uji", pick?.status === "preview" && pick.domains?.some((d) => d.domain === HOST), JSON.stringify(pick).slice(0, 200));
  const commit = await page.evaluate(`window.works.desktop.cookies.commit({ token: ${JSON.stringify(pick.token)}, domains: [${JSON.stringify(HOST)}] })`);
  check("commit mengimpor 1 cookie", commit?.imported === 1 && commit.failed === 0, JSON.stringify(commit));

  await page.evaluate(`window.works.desktop.browser.open({ tabId: "owner-g4", url: ${JSON.stringify(base + "/owner")}, bounds: { x: 0, y: 0, width: 400, height: 300 } })`);
  const ownerHit = await waitFor(() => hits.find((h) => h.path === "/owner"));
  check("tab pemilik: cookie terkirim", ownerHit?.cookie === `sid=${SECRET}`, `Cookie: ${ownerHit?.cookie?.replace(SECRET, "<SECRET>")}`);

  const conn = await waitFor(() => JSON.parse(readFileSync(s.apiFile, "utf8")), 40_000);
  const rpc = async (method, params) => (await fetch(`http://127.0.0.1:${conn.port}/rpc`, { method: "POST", headers: { "Content-Type": "application/json", "X-Works-Token": conn.token }, body: JSON.stringify({ method, params }) })).json();
  const opened = await rpc("tab.open", { url: base + "/agent" });
  check("tab agen dibuka", opened.result?.tabId?.startsWith("agent-"), JSON.stringify(opened).slice(0, 160));
  const agentHit = await waitFor(() => hits.find((h) => h.path === "/agent"));
  check("tab agen: permintaan sampai ke server", !!agentHit);
  check("tab agen: cookie TIDAK terkirim", agentHit && agentHit.cookie === "", `Cookie: "${agentHit?.cookie}"`);
  // navigasi ulang agen ke halaman lain agar bukan kebetulan cache
  const lease = (await rpc("lease.acquire", { tabId: opened.result.tabId })).result;
  await rpc("navigate", { leaseId: lease?.leaseId, url: base + "/agent2" });
  const agent2 = await waitFor(() => hits.find((h) => h.path === "/agent2"));
  check("tab agen (navigasi kedua): cookie TIDAK terkirim", agent2 && agent2.cookie === "", `Cookie: "${agent2?.cookie}"`);

  const ownerRaw = await cookiesIn(s.mainEval, "persist:works-browser"); const owner = JSON.parse(ownerRaw.value ?? "[]");
  const agent = JSON.parse((await cookiesIn(s.mainEval, "persist:works-agent-tab")).value ?? "[]");
  check("session.cookies.get pemilik memuat sid", owner.some((c) => c.n === "sid" && c.v === SECRET));
  check("session.cookies.get partisi agen kosong dari sid", !agent.some((c) => c.n === "sid"), `jumlah cookie agen: ${agent.length}`);

  // ---- restart ----
  // keluar normal (app.quit) agar jar ditulis ke disk; proses utama sampai 20 dtk lalu dipaksa
  const exited = new Promise((r) => child.once("exit", r));
  s.mainEval(`require("electron").app.quit()`);
  await Promise.race([exited, sleep(20_000)]);
  s.ws.close();
  killProcessTree(child);
  await sleep(2_000);
  hits.length = 0;
  s = await launch(false);
  const owner2 = JSON.parse((await cookiesIn(s.mainEval, "persist:works-browser")).value ?? "[]");
  check("setelah restart: jar terenkripsi terbaca, sid utuh", owner2.some((c) => c.n === "sid" && c.v === SECRET), `jumlah ${owner2.length}`);
  await page.evaluate(`window.works.desktop.browser.open({ tabId: "owner-g4b", url: ${JSON.stringify(base + "/owner-restart")}, bounds: { x: 0, y: 0, width: 400, height: 300 } })`);
  const again = await waitFor(() => hits.find((h) => h.path === "/owner-restart"));
  check("setelah restart: tab pemilik masih mengirim cookie", again?.cookie === `sid=${SECRET}`);
  s.ws.close();
  killProcessTree(child);
  await sleep(3_000);

  // ---- jar di disk tidak berisi nilai polos ----
  const leaks = [];
  const walk = (dir) => { for (const e of readdirSync(dir, { withFileTypes: true })) { const p = join(dir, e.name); if (e.isDirectory()) walk(p); else { try { if (readFileSync(p).includes(SECRET)) leaks.push(p.replace(dataDir, "<data>")); } catch { /* terkunci */ } } } };
  walk(dataDir);
  check(expectEncrypted ? "fuse on: nilai cookie TIDAK polos di berkas mana pun di data dir" : "fuse off (Electron dev): nilai cookie polos di jar (pembanding)", expectEncrypted ? leaks.length === 0 : leaks.length > 0, leaks.join(", "));
} catch (error) {
  check("skrip tanpa galat", false, String(error?.stack ?? error));
} finally {
  killProcessTree(child);
  web.server.close();
}
console.log(results.every(Boolean) ? "SEMUA OK" : "ADA YANG GAGAL");
process.exit(results.every(Boolean) ? 0 : 1);
