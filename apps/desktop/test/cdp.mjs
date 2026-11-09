/** Klien CDP minimal (WebSocket bawaan Node) untuk menguji aplikasi Electron lewat port debug. Hanya untuk uji/pengembangan. */

import { spawn } from "node:child_process";
import { createServer } from "node:net";

/** Port bebas dari OS (bukan acak 19000+): beberapa tes Electron berjalan bersamaan di mesin yang sama. */
export function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

export async function listTargets(port) {
  const response = await fetch(`http://127.0.0.1:${port}/json`);
  return response.json();
}

export async function connectPage(port, { urlIncludes = "app://works" } = {}) {
  const targets = await listTargets(port);
  const target = targets.find((item) => item.type === "page" && item.url.includes(urlIncludes));
  if (!target) throw new Error(`halaman ${urlIncludes} tidak ditemukan: ${targets.map((t) => t.url).join(", ")}`);
  const client = await openClient(target.webSocketDebuggerUrl, () => restoreWindow(port));
  client.targetId = target.id;
  return client;
}

/** Klien tingkat peramban (domain `Browser`: ukuran dan status jendela, layar penuh). */
export async function connectBrowser(port) {
  const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  return openClient(version.webSocketDebuggerUrl);
}

/**
 * Akar T6: jendela Electron yang diminimalkan OS (sesi lain/pengguna di mesin bersama) membuat compositor berhenti, dan Page.captureScreenshot tidak
 * pernah dijawab (document.visibilityState tetap "visible", jadi tidak bisa dipakai mendeteksinya). CDP Electron tidak punya Browser.setWindowBounds,
 * maka jendela proses browser dipulihkan lewat Win32 (SW_RESTORE hanya bila IsIconic). Satu proses PowerShell hidup per port agar tiap capture murah.
 */
const restorers = new Map();
async function restoreWindow(port) {
  if (process.platform !== "win32") return;
  if (!restorers.has(port)) {
    const browser = await connectBrowser(port);
    const pid = (await browser.send("SystemInfo.getProcessInfo")).processInfo.find((p) => p.type === "browser")?.id;
    browser.close();
    if (!Number.isInteger(pid)) return;
    const script = `Add-Type -Namespace W -Name U -MemberDefinition '[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c); [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);'; $p = Get-Process -Id ${pid}; while ($null -ne [Console]::In.ReadLine()) { $p.Refresh(); $h = $p.MainWindowHandle; if ($h -ne 0 -and [W.U]::IsIconic($h)) { [void][W.U]::ShowWindow($h, 9) }; [Console]::Out.WriteLine('ok') }`; // 9 = SW_RESTORE
    const child = spawn("powershell", ["-NoProfile", "-NonInteractive", "-Command", script], { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] });
    child.unref();
    child.stdin.unref?.();
    child.stdout.unref?.();
    restorers.set(port, child);
  }
  const child = restorers.get(port);
  await new Promise((done) => {
    const timer = setTimeout(done, 10_000);
    child.stdout.once("data", () => (clearTimeout(timer), done()));
    child.stdin.write("r\n");
  });
  await new Promise((r) => setTimeout(r, 300)); // beri waktu Chromium menggambar frame pertama setelah restore
}

async function openClient(url, restore) {
  const socket = new WebSocket(url);
  await new Promise((resolveOpen, reject) => {
    socket.addEventListener("open", resolveOpen, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  let nextId = 0;
  const pending = new Map();
  const listeners = [];
  socket.addEventListener("message", (message) => {
    const data = JSON.parse(message.data);
    if (data.id && pending.has(data.id)) {
      const { resolve: ok, reject } = pending.get(data.id);
      pending.delete(data.id);
      data.error ? reject(new Error(data.error.message)) : ok(data.result);
    } else if (data.method) {
      for (const listener of listeners) listener(data);
    }
  });
  let closed = false;
  socket.addEventListener("close", () => {
    closed = true;
    for (const { reject } of pending.values()) reject(new Error("koneksi CDP tertutup (halaman mati?)"));
    pending.clear();
  });
  const sendRaw = (method, params = {}, timeout = 30_000) =>
    new Promise((ok, reject) => {
      if (closed) return reject(new Error("koneksi CDP tertutup (halaman mati?)"));
      const id = ++nextId;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`timeout CDP ${method}`));
      }, timeout);
      pending.set(id, { resolve: (value) => (clearTimeout(timer), ok(value)), reject: (error) => (clearTimeout(timer), reject(error)) });
      socket.send(JSON.stringify({ id, method, params }));
    });
  // Sebelum screenshot pastikan jendela tidak diminimalkan (lihat restoreWindow).
  const send = async (method, params, timeout) => {
    if (method === "Page.captureScreenshot" && restore) await restore().catch(() => {});
    return sendRaw(method, params, timeout);
  };
  return {
    send,
    on: (listener) => listeners.push(listener),
    /** Evaluasi ekspresi di halaman (await didukung) dan kembalikan nilainya. */
    async evaluate(expression) {
      const result = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
      return result.result.value;
    },
    get closed() {
      return closed;
    },
    close: () => socket.close(),
  };
}
