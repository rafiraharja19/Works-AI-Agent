/** Klien CDP minimal (WebSocket bawaan Node) untuk menguji aplikasi Electron lewat port debug. Hanya untuk uji/pengembangan. */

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
  const client = await openClient(target.webSocketDebuggerUrl);
  client.targetId = target.id;
  return client;
}

/** Klien tingkat peramban (domain `Browser`: ukuran dan status jendela, layar penuh). */
export async function connectBrowser(port) {
  const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  return openClient(version.webSocketDebuggerUrl);
}

async function openClient(url) {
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
  const send = (method, params = {}, timeout = 30_000) =>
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
