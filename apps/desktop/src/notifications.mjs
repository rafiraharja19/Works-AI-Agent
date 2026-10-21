/** Notifikasi OS dari backend: membaca `GET /api/notifications/stream` (kanal desktop) dan memanggil `onNotification`. */

/** Pecah buffer SSE menjadi event `{id, data}`; komentar keepalive diabaikan. */
export function parseSse(buffer) {
  const parts = buffer.split("\n\n");
  const rest = parts.pop() ?? "";
  const events = [];
  for (const part of parts) {
    const lines = part.split("\n").map((line) => line.replace(/\r$/, ""));
    const dataLines = lines.filter((line) => line.startsWith("data:")).map((line) => line.slice(5).replace(/^ /, ""));
    if (dataLines.length === 0) continue;
    const idLine = lines.find((line) => line.startsWith("id:"));
    const id = idLine ? Number.parseInt(idLine.slice(3).trim(), 10) : Number.NaN;
    try {
      events.push({ id: Number.isFinite(id) ? id : null, data: JSON.parse(dataLines.join("\n")) });
    } catch {
      // frame korup dilewati
    }
  }
  return { events, rest };
}

/** Teks aman untuk notifikasi OS: tanpa karakter kontrol, dipotong. */
export function notificationText(value, max) {
  return String(value ?? "")
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, " ")
    .trim()
    .slice(0, max);
}

/**
 * Ikuti stream notifikasi sampai `signal` dibatalkan; sambung ulang dengan jeda bertahap bila terputus.
 * @param {{ origin: string, token: string, after: number, onNotification: (n: any) => void, signal: AbortSignal, fetchImpl?: typeof fetch, retryMs?: number }} options
 */
export async function watchNotifications({ origin, token, after, onNotification, signal, fetchImpl = fetch, retryMs = 2000 }) {
  let lastId = after;
  let attempt = 0;
  while (!signal.aborted) {
    try {
      const response = await fetchImpl(`${origin}/api/notifications/stream?after=${lastId}`, { headers: { Authorization: `Bearer ${token}` }, signal });
      if (!response.ok || !response.body) throw new Error(`stream ${response.status}`);
      attempt = 0;
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const { events, rest } = parseSse(buffer);
        buffer = rest;
        for (const event of events) {
          if (event.id !== null) lastId = Math.max(lastId, event.id);
          onNotification({ ...event.data, id: event.id ?? event.data.id });
        }
      }
    } catch (error) {
      if (signal.aborted) return;
    }
    attempt += 1;
    await new Promise((resolveWait) => setTimeout(resolveWait, Math.min(retryMs * attempt, 15_000)));
  }
}
