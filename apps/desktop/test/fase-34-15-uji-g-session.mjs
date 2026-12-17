/**
 * Fase 34.15 / uji live G (langkah 31-33): sesi Electron dev TANPA env WORKS_TEST_*; dialog "Open" Windows ASLI diisi lewat fase-34-15-dialog-input.ps1.
 * Siapkan berkas+situs uji di folder sementara, ambil slot Electron (maks 2 serentak), seed kunci Gemini (ciphertext, DB pemilik mode=ro), jalankan app, tulis session.json.
 * Berhenti saat berkas `stop` muncul di folder sesi. Slot dilepas saat Electron ditutup / galat.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
const sessionDir = mkdtempSync(join(tmpdir(), "works-g-"));
const HOST1 = "works-g-site.example", HOST2 = "works-g-other.example";
const SECRETS = { sid: "G-SECRET-SID-" + Math.random().toString(36).slice(2, 10), other: "G-SECRET-OTHER-" + Math.random().toString(36).slice(2, 10) };

const hits = [];
const web = await new Promise((resolve) => {
  const server = createServer((req, res) => {
    const cookie = req.headers.cookie ?? "";
    hits.push({ host: req.headers.host, path: req.url, cookie: cookie ? "(ada)" : "" });
    const logged = /(?:^|; )sid=/.test(cookie);
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(`<!doctype html><meta charset="utf-8"><title>${req.url} ${logged ? "LOGGED-IN" : "ANON"}</title><body style="font:20px system-ui;padding:24px"><h1>Situs uji ${req.headers.host}</h1><p id="state">${logged ? "STATUS: LOGGED IN (cookie sid ada)" : "STATUS: NOT LOGGED IN (tanpa cookie)"}</p><p>path ${req.url}</p>`);
  });
  server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
});
const url = (host, path) => `http://${host}:${web.port}${path}`;
const future = Math.floor(Date.now() / 1000) + 86_400 * 30;
const fileDir = join(sessionDir, "berkas"); mkdirSync(fileDir);
writeFileSync(join(fileDir, "bookmarks-uji.html"), `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8"><TITLE>Bookmarks</TITLE><H1>Bookmarks</H1>
<DL><p>
<DT><H3>Folder Kerja</H3><DL><p><DT><A HREF="${url(HOST1, "/bm/kerja-1")}">Kerja Satu</A><DT><A HREF="${url(HOST1, "/bm/kerja-2")}">Kerja Dua</A></DL><p>
<DT><H3>Folder Pribadi</H3><DL><p><DT><A HREF="${url(HOST1, "/bm/pribadi-1")}">Pribadi Satu</A></DL><p>
<DT><H3>Folder Belanja</H3><DL><p><DT><A HREF="${url(HOST1, "/bm/belanja-1")}">Belanja Satu</A><DT><A HREF="${url(HOST1, "/bm/belanja-2")}">Belanja Dua</A><DT><A HREF="${url(HOST1, "/bm/belanja-3")}">Belanja Tiga</A></DL><p>
</DL><p>`);
const ck = (name, domain, value) => ({ name, value, domain, path: "/", secure: false, httpOnly: false, hostOnly: true, expirationDate: future });
writeFileSync(join(fileDir, "cookies-uji.json"), JSON.stringify([ck("sid", HOST1, SECRETS.sid), ck("sid", HOST2, SECRETS.other), ck("token", HOST2, SECRETS.other)]));

// ---- slot Electron (atomik; mkdir gagal = terpakai) ----
const slotsDir = "C:/Users/user/AppData/Local/Temp/orch/electron-slots";
mkdirSync(slotsDir, { recursive: true });
let slot = null;
while (!slot) {
  for (const n of ["slot1", "slot2"]) {
    try { mkdirSync(join(slotsDir, n)); slot = join(slotsDir, n); writeFileSync(join(slot, "owner.txt"), String(process.pid)); break; } catch { /* terpakai */ }
  }
  if (!slot) { console.log("slot penuh, tunggu 60 dtk"); await sleep(60_000); }
}
const releaseSlot = () => { try { rmSync(slot, { recursive: true, force: true }); } catch { /* sudah hilang */ } };
let child;
const cleanup = () => { try { if (child) killProcessTree(child); } catch { /* */ } web.server.close(); releaseSlot(); };
process.on("SIGINT", () => { cleanup(); process.exit(1); });

try {
  const dataDir = join(sessionDir, "data");
  const ownerDb = join(process.env.APPDATA ?? "", "Works", "works.db");
  const seedOut = execFileSync(python, ["-I", join(here, "fase-34-9c-live-seed.py"), dataDir, ownerDb], { encoding: "utf8", env: { ...process.env, WORKS_DATA_DIR: dataDir } }).trim();
  console.log(`seed: ${seedOut.split(/\r?\n/).pop()}`);
  const debugPort = await freePort();
  const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_PYTHON: python, NO_PROXY: `127.0.0.1,localhost,${HOST1},${HOST2}`, WORKS_DEBUG_PORT: String(debugPort), WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist") };
  for (const k of Object.keys(env)) if (k.startsWith("WORKS_TEST_")) delete env[k];
  delete env.ELECTRON_RUN_AS_NODE;
  child = spawn(createRequire(import.meta.url)("electron"), [`--host-resolver-rules=MAP ${HOST1} 127.0.0.1, MAP ${HOST2} 127.0.0.1`, desktopDir], { env, stdio: "ignore" });
  writeFileSync(join(sessionDir, "session.json"), JSON.stringify({ pid: child.pid, debugPort, dataDir, sessionDir, fileDir, HOST1, HOST2, webPort: web.port, secrets: SECRETS, slot }));
  console.log("SESSION " + sessionDir);
  while (!existsSync(join(sessionDir, "stop")) && child.exitCode === null) {
    writeFileSync(join(sessionDir, "hits.json"), JSON.stringify(hits));
    await sleep(500);
  }
} finally {
  cleanup();
  console.log("sesi selesai, slot dilepas");
}
