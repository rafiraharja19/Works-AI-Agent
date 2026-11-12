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

/** Kategori yang boleh diminta renderer (kejadian chat); kategori job/inbox/update hanya dari stream backend. */
export const RENDERER_NOTIFY_CATEGORIES = Object.freeze(["response_done", "needs_answer", "needs_approval", "background_done"]);

/** Rute yang boleh dibuka dari klik notifikasi (daftar putih; hash lain ditolak, bukan dipotong). */
const ROUTE_PATTERN = /^#\/(chat(\?c=[A-Za-z0-9_-]{1,64})?|inbox|tasks\?tab=notifications|settings\?section=[a-z-]{1,32})$/;

/**
 * Validasi argumen `desktop:notify` dari renderer: hanya {title, body, category, route}; kunci lain dan tipe salah ditolak.
 * @returns {{ title: string, body: string, category: string, route: string } | null}
 */
export function normalizeNotifyRequest(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  if (Object.keys(raw).some((key) => !["title", "body", "category", "route"].includes(key))) return null;
  const { title, body, category, route } = raw;
  if (typeof title !== "string" || typeof body !== "string" || typeof category !== "string") return null;
  if (!RENDERER_NOTIFY_CATEGORIES.includes(category)) return null;
  if (route !== undefined && (typeof route !== "string" || !ROUTE_PATTERN.test(route))) return null;
  return { title: notificationText(title, 120) || "Works", body: notificationText(body, 300), category, route: route ?? "#/chat" };
}

/** Menit sejak tengah malam (jam lokal) dari "HH:MM". */
const minutesOf = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** Apakah `now` (jam lokal) jatuh dalam jam tenang; rentang boleh melewati tengah malam, dan from == to berarti tidak pernah (bukan sepanjang hari). */
export function isQuietNow(quietHours, now = new Date()) {
  if (!quietHours?.enabled) return false;
  const from = minutesOf(quietHours.from);
  const to = minutesOf(quietHours.to);
  const current = now.getHours() * 60 + now.getMinutes();
  if (from === to) return false;
  return from < to ? current >= from && current < to : current >= from || current < to;
}

/** Aturan tampil: pengaturan global, kategori, jam tenang (item tetap masuk Inbox), dan "hanya saat jendela tidak fokus". */
export function shouldShowNotification(settings, category, windowFocused, now = new Date()) {
  if (!settings.notifications) return false;
  if (settings.notifyEvents[category] === false) return false;
  if (isQuietNow(settings.quietHours, now)) return false;
  if (settings.notifyOnlyUnfocused && windowFocused) return false;
  return true;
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
