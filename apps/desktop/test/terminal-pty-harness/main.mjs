// Aplikasi Electron minimal untuk uji 34.4: preload.cjs ASLI + terminal-pty.mjs ASLI + node-pty ASLI. Halaman dilayani dari origin loopback sementara.
import { app, BrowserWindow, ipcMain } from "electron";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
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

const leases = createPtyLeases();
const terminalPty = createTerminalPty({
  pty: createRequire(import.meta.url)("node-pty"),
  leases,
  assertTrusted: (event) => {
    if (!(event.senderFrame?.url ?? "").startsWith(`${origin}/`)) throw new Error("pengirim tidak dipercaya");
  },
});
ipcMain.on("works:connection", (event) => (event.returnValue = { apiBase: "", token: "", version: "uji", platform: "win32" }));
ipcMain.handle("terminal:shells", (e) => terminalPty.shells(e));
ipcMain.handle("terminal:open", (e, r) => terminalPty.open(e, r));
ipcMain.handle("terminal:write", (e, id, d) => terminalPty.write(e, id, d));
ipcMain.handle("terminal:resize", (e, id, c, r) => terminalPty.resize(e, id, c, r));
ipcMain.handle("terminal:kill", (e, id) => terminalPty.kill(e, id));

const processes = () => JSON.parse(execFileSync("powershell.exe", ["-NoProfile", "-Command", "Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name | ConvertTo-Json -Compress"], { stdio: "pipe" }).toString());
/** pid cmd.exe/ping.exe keturunan proses Electron ini. */
function shellDescendants() {
  const all = processes();
  const mine = new Set([process.pid]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const p of all) if (mine.has(p.ParentProcessId) && !mine.has(p.ProcessId)) (mine.add(p.ProcessId), (grew = true));
  }
  return all.filter((p) => mine.has(p.ProcessId) && /^(cmd|ping)\.exe$/i.test(p.Name)).map((p) => p.ProcessId);
}
const alive = (pids) => { const now = new Set(processes().map((p) => p.ProcessId)); return pids.filter((pid) => now.has(pid)); };

// Jangan `await app.whenReady()` di level atas: modul ESM utama menahan event ready sampai evaluasinya selesai (deadlock).
app.on("window-all-closed", () => {}); // jendela uji ditutup sengaja; proses harus tetap hidup untuk memeriksa yatim
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { preload: join(here, "..", "..", "src", "preload.cjs"), sandbox: true, contextIsolation: true } });
  await win.loadURL(`${origin}/`);
  const run = (code) => win.webContents.executeJavaScript(`(async () => { ${code} })()`);
  const attempt = (expr) => run(`try { return { ok: await (${expr}) }; } catch (e) { return { err: String(e.message ?? e) }; }`);

  try {
    await run(`window.__out = {}; window.works.desktop.terminal.onData((id, d) => { window.__out[id] = (window.__out[id] ?? "") + d; }); window.__exits = []; window.works.desktop.terminal.onExit((id, c) => window.__exits.push([id, c]));`);
    const waitOut = async (id, re, ms = 15000) => {
      for (const end = Date.now() + ms; Date.now() < end; await sleep(150)) if (await run(`return new RegExp(${JSON.stringify(re)}).test(window.__out[${JSON.stringify(id)}] ?? "")`)) return true;
      return false;
    };

    const shells = await run(`return await window.works.desktop.terminal.shells()`);
    check("shells(): cmd dan powershell terdeteksi, tanpa jalur biner", ["cmd", "powershell"].every((id) => shells.some((s) => s.id === id)) && shells.every((s) => Object.keys(s).sort().join() === "id,label"), shells.map((s) => s.id).join(","));

    for (const bad of [`"C:\\\\Windows\\\\System32\\\\cmd.exe"`, `"cmd.exe"`, `"unknown"`, `{}`]) check(`open menolak shell ${bad}`, Boolean((await attempt(`window.works.desktop.terminal.open({ shell: ${bad} })`)).err));

    const a = await run(`return await window.works.desktop.terminal.open({ shell: "cmd", cwd: ${JSON.stringify(tmpdir())}, cols: 80, rows: 24 })`);
    check("open cmd", /^[0-9a-f-]{36}$/.test(a.id), a.id);
    await run(`await window.works.desktop.terminal.write(${JSON.stringify(a.id)}, "echo MARK&echo 1234\\r")`);
    check("tulis perintah dan baca keluaran", await waitOut(a.id, "MARK\\r?\\n1234"));
    check("resize", (await attempt(`window.works.desktop.terminal.resize(${JSON.stringify(a.id)}, 100, 30)`)).ok === true);
    await run(`await window.works.desktop.terminal.write(${JSON.stringify(a.id)}, "mode con\\r")`);
    check("ukuran konsol berubah ke 100 kolom", await waitOut(a.id, "Columns:\\s+100"));
    check("resize/write tidak sah ditolak", (await attempt(`window.works.desktop.terminal.resize(${JSON.stringify(a.id)}, 0, 30)`)).err !== undefined && (await attempt(`window.works.desktop.terminal.write("nope", "x")`)).err !== undefined);

    // batas 6: a + 5 lagi, ke-7 ditolak
    const ids = [a.id];
    for (let i = 0; i < 5; i++) ids.push((await run(`return await window.works.desktop.terminal.open({ shell: "cmd" })`)).id);
    check("PTY ke-7 ditolak", /terlalu banyak/.test((await attempt(`window.works.desktop.terminal.open({ shell: "cmd" })`)).err ?? ""));

    // kill: anak shell (ping) ikut mati
    const before = new Set(shellDescendants());
    await run(`await window.works.desktop.terminal.write(${JSON.stringify(ids[1])}, "ping -n 120 127.0.0.1 >nul\\r")`);
    await sleep(1500);
    const pingPids = shellDescendants().filter((pid) => !before.has(pid));
    check("ping anak shell berjalan", pingPids.length >= 1, pingPids.join(","));
    const killed = await attempt(`window.works.desktop.terminal.kill(${JSON.stringify(ids[1])})`);
    await sleep(1000);
    check("kill: sesi, shell, dan ping mati; slot kembali", killed.ok === true && terminalPty.active === 5 && leases.active === 5 && alive(pingPids).length === 0, `aktif=${terminalPty.active} hidup=${alive(pingPids)}`);
    check("write ke sesi yang sudah di-kill ditolak", Boolean((await attempt(`window.works.desktop.terminal.write(${JSON.stringify(ids[1])}, "x")`)).err));

    // reload renderer: semua PTY dibersihkan
    const preReload = shellDescendants();
    await Promise.all([new Promise((resolve) => win.webContents.once("did-finish-load", resolve)), win.webContents.reload()]);
    await sleep(1500);
    check("reload renderer membersihkan seluruh PTY", terminalPty.active === 0 && leases.active === 0 && alive(preReload).length === 0, `aktif=${terminalPty.active} hidup=${alive(preReload)}`);

    // tutup jendela: tanpa yatim (shell + ping)
    const c = await run(`return await window.works.desktop.terminal.open({ shell: "cmd" })`);
    await run(`await window.works.desktop.terminal.write(${JSON.stringify(c.id)}, "ping -n 120 127.0.0.1 >nul\\r")`);
    await sleep(1500);
    const live = shellDescendants();
    check("sebelum tutup: ada cmd/ping hidup", live.length >= 2, live.join(","));
    win.destroy();
    await sleep(1500);
    check("jendela ditutup: tidak ada proses yatim", terminalPty.active === 0 && leases.active === 0 && alive(live).length === 0, `hidup=${alive(live)}`);
    terminalPty.dispose();
  } catch (error) {
    failed++;
    console.log(`GAGAL galat tak terduga — ${error?.stack?.split("\n").slice(0, 3).join(" | ")}`);
  }
  console.log("SELESAI");
  server.close();
  app.exit(failed ? 1 : 0);
});
