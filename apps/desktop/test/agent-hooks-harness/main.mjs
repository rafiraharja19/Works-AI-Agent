// Uji 34.5b di Electron nyata: preload.cjs + terminal-pty.mjs + agent-hooks.mjs + node-pty ASLI; hook dipanggil dengan curl.exe dari dalam shell PTY. Halaman dilayani dari origin loopback sementara.
import { app, BrowserWindow, ipcMain } from "electron";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createAgentHooks } from "../../src/agent-hooks.mjs";
import { createPtyLeases, createTerminalPty } from "../../src/terminal-pty.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let failed = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "OK   " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};

const server = createServer((_req, res) => res.writeHead(200, { "content-type": "text/html" }).end("<!doctype html><title>t</title><p>uji</p>"));
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;

process.env.WORKS_DATA_DIR = "must-not-leak"; // harus dibuang filter E-1
process.env.ANTHROPIC_API_KEY = "must-not-leak";
const dataDir = mkdtempSync(join(tmpdir(), "works-agent-hooks-"));
const logs = [];
const agentHooks = createAgentHooks({ dataDir, log: (line) => logs.push(line) });
const leases = createPtyLeases();
const terminalPty = createTerminalPty({
  agentHooks,
  pty: createRequire(import.meta.url)("node-pty"),
  leases,
  // agen palsu = cmd.exe: env hook hanya disuntik ke tab agen (shell biasa tidak menerimanya)
  detectAgentList: () => [{ agent: { id: "claude" }, file: "C:\\Windows\\System32\\cmd.exe" }],
  assertTrusted: (event) => {
    if (!(event.senderFrame?.url ?? "").startsWith(`${origin}/`)) throw new Error("pengirim tidak dipercaya");
  },
});
ipcMain.on("works:connection", (event) => (event.returnValue = { apiBase: "", token: "", version: "uji", platform: "win32" }));
ipcMain.handle("terminal:shells", (e) => terminalPty.shells(e));
ipcMain.handle("terminal:open", async (e, r) => (await agentHooks.ensure(), terminalPty.open(e, r)));
ipcMain.handle("terminal:write", (e, id, d) => terminalPty.write(e, id, d));
ipcMain.handle("terminal:resize", (e, id, c, r) => terminalPty.resize(e, id, c, r));
ipcMain.handle("terminal:kill", (e, id) => terminalPty.kill(e, id));


const settingsFiles = () => { try { return readdirSync(join(dataDir, "agent-hooks")); } catch { return []; } };
const processes = () => JSON.parse(execFileSync("powershell.exe", ["-NoProfile", "-Command", "Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name | ConvertTo-Json -Compress"], { stdio: "pipe" }).toString());
function descendants() {
  const all = processes();
  const mine = new Set([process.pid]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const p of all) if (mine.has(p.ParentProcessId) && !mine.has(p.ProcessId)) (mine.add(p.ProcessId), (grew = true));
  }
  return all.filter((p) => mine.has(p.ProcessId) && /^(cmd|curl)\.exe$/i.test(p.Name)).map((p) => p.ProcessId);
}

app.on("window-all-closed", () => {});
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { preload: join(here, "..", "..", "src", "preload.cjs"), sandbox: true, contextIsolation: true } });
  await win.loadURL(`${origin}/`);
  const run = (code) => win.webContents.executeJavaScript(`(async () => { ${code} })()`);
  const waitFor = async (code, ms = 15000) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(150)) if (await run(code)) return true;
    return false;
  };
  try {
    await run(`window.__out = {}; window.__st = []; window.works.desktop.terminal.onData((id, d) => { window.__out[id] = (window.__out[id] ?? "") + d; }); window.works.desktop.terminal.onAgentStatus((id, s, src) => window.__st.push([id, s, src]));`);
    const a = await run(`return await window.works.desktop.terminal.open({ agent: "claude", cwd: ${JSON.stringify(tmpdir())} })`);
    const write = (text) => run(`await window.works.desktop.terminal.write(${JSON.stringify(a.id)}, ${JSON.stringify(text + "\r")})`);
    const out = (re) => waitFor(`return new RegExp(${JSON.stringify(re)}).test(window.__out[${JSON.stringify(a.id)}] ?? "")`);
    const post = (event, token) => `curl.exe -s -m 3 -w "[code:%{http_code}]" -X POST -H "Content-Type: application/json" ${token ? '-H "X-Works-Token: %WORKS_AGENT_HOOK_TOKEN%"' : ""} -H "X-Works-Pane: %WORKS_PANE_KEY%" -d "{}" "http://127.0.0.1:%WORKS_AGENT_HOOK_PORT%/hook/claude/${event}"`;
    const statuses = () => run("return window.__st");

    await write("echo K1=%WORKS_PANE_KEY%& echo K2=%WORKS_DATA_DIR%& echo K3=%ANTHROPIC_API_KEY%& echo K4=%WORKS_AGENT_HOOK_TOKEN:~0,4%");
    check("env hook ada di PTY (pane key = id sesi)", await out(`K1=${a.id}`));
    check("WORKS_DATA_DIR dan ANTHROPIC_API_KEY tetap dibuang (E-1)", await out("K2=%WORKS_DATA_DIR%") && await out("K3=%ANTHROPIC_API_KEY%"));

    await write(post("UserPromptSubmit", true));
    check("POST dengan token dari env: 200 dan status working lewat hook", (await out("\\{\\}\\[code:200\\]")) && (await waitFor("return window.__st.some((s) => s[1] === 'working' && s[2] === 'hook')")), JSON.stringify(await statuses()));
    const n = (await statuses()).length;
    await write(post("Stop", false));
    check("POST tanpa token ditolak (403) dan status tidak berubah", (await out("\\[code:403\\]")) && (await statuses()).length === n);
    await write(post("Stop", true));
    check("Stop: status done", await waitFor("return window.__st.some((s) => s[1] === 'done' && s[2] === 'hook')"));

    await write('powershell -NoProfile -Command "[Console]::Out.Write([char]27 + \']7501;waiting\' + [char]7)"');
    // OSC 7501 hanya dipakai bila hook tidak ada; hook "done" masih segar, jadi status efektif tetap done (prioritas hook > OSC).
    await sleep(1500);
    const last = (await statuses()).at(-1);
    check("prioritas: OSC tidak menimpa hook yang masih segar", last?.[1] === "done" && last?.[2] === "hook", JSON.stringify(last));

    const [flag, file] = agentHooks.claudeLaunchArgs(a.id);
    check("berkas settings sementara dibuat di folder data Works", flag === "--settings" && existsSync(file) && file.startsWith(join(dataDir, "agent-hooks")) && settingsFiles().length === 1, file);
    const before = descendants();
    await run(`await window.works.desktop.terminal.kill(${JSON.stringify(a.id)})`);
    await sleep(1000);
    check("tutup tab: berkas settings terhapus, status pane dibersihkan, tidak ada proses yatim", settingsFiles().length === 0 && agentHooks.status(a.id).status === "unknown" && terminalPty.active === 0, `hidup=${descendants().filter((p) => before.includes(p))}`);

    const b = await run(`return await window.works.desktop.terminal.open({ agent: "claude" })`);
    agentHooks.claudeLaunchArgs(b.id);
    const live = descendants();
    win.destroy();
    await sleep(1500);
    check("jendela ditutup: 0 berkas settings, 0 proses yatim", settingsFiles().length === 0 && terminalPty.active === 0 && descendants().filter((p) => live.includes(p)).length === 0);
    check("log hanya id/event/status (tanpa token)", logs.length > 0 && !logs.some((l) => /works-|%WORKS|[0-9a-f]{48}/.test(l)), logs.slice(0, 2).join(" | "));
    const port = agentHooks.port;
    agentHooks.dispose();
    const closed = await fetch(`http://127.0.0.1:${port}/`, { method: "POST" }).then(() => false, () => true);
    check("dispose menutup server hook", closed && agentHooks.port === 0);
    terminalPty.dispose();
  } catch (error) {
    failed++;
    console.log(`GAGAL galat tak terduga — ${error?.stack?.split("\n").slice(0, 3).join(" | ")}`);
  }
  console.log("SELESAI");
  server.close();
  app.exit(failed ? 1 : 0);
});
