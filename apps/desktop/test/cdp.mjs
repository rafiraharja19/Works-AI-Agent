/** Klien CDP minimal (WebSocket bawaan Node) untuk menguji aplikasi Electron lewat port debug. Hanya untuk uji/pengembangan. */

export async function listTargets(port) {
  const response = await fetch(`http://127.0.0.1:${port}/json`);
  return response.json();
}

export async function connectPage(port, { urlIncludes = "app://works" } = {}) {
  const targets = await listTargets(port);
  const target = targets.find((item) => item.type === "page" && item.url.includes(urlIncludes));
  if (!target) throw new Error(`halaman ${urlIncludes} tidak ditemukan: ${targets.map((t) => t.url).join(", ")}`);
  const socket = new WebSocket(target.webSocketDebuggerUrl);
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
  const send = (method, params = {}) =>
    new Promise((ok, reject) => {
      const id = ++nextId;
      pending.set(id, { resolve: ok, reject });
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
    close: () => socket.close(),
  };
}
