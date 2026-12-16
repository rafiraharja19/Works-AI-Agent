import type { BrowserHistoryEntry } from "@/lib/api";

export type SuggestedSite = { url: string; label: string; host: string; status: "open" | "visited" | "mentioned"; historyId?: string };

export const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5] as const;

/** Langkah zoom berikutnya (+1/-1) dari faktor sekarang; tetap di batas 25%..500%. */
export function stepZoom(current: number, direction: 1 | -1): number {
  const index = ZOOM_STEPS.findIndex((step) => step >= current - 0.001);
  const base = index === -1 ? ZOOM_STEPS.length - 1 : index;
  return ZOOM_STEPS[Math.min(ZOOM_STEPS.length - 1, Math.max(0, base + direction))] ?? 1;
}

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};
const keyOf = (url: string) => {
  try {
    const u = new URL(url);
    return `${u.origin}${u.pathname}`.replace(/\/$/, "");
  } catch {
    return url;
  }
};

/**
 * Suggested Web: tab browser lain yang sedang terbuka, riwayat, dan tautan yang disebut di percakapan (hanya http/https), tanpa duplikat.
 * Hanya teks; dirender sebagai teks React.
 */
export function buildSuggestions(input: { openUrls: string[]; history: BrowserHistoryEntry[]; mentioned: { url: string; title?: string }[]; limit?: number }): SuggestedSite[] {
  const limit = input.limit ?? 6;
  const seen = new Set<string>();
  const out: SuggestedSite[] = [];
  const open = new Set(input.openUrls.map(keyOf));
  const add = (url: string, label: string | undefined, status: SuggestedSite["status"]) => {
    if (!/^https?:\/\//i.test(url)) return;
    const key = keyOf(url);
    if (seen.has(key)) return;
    seen.add(key);
    const host = hostOf(url);
    out.push({ url, label: (label || host || url).slice(0, 80), host, status: open.has(key) ? "open" : status });
  };
  for (const url of input.openUrls) add(url, undefined, "open");
  for (const entry of input.history) add(entry.url, entry.title, "visited");
  for (const item of input.mentioned) add(item.url, item.title, "mentioned");
  // × di kartu menghapus entri riwayat yang sama (jalur 34.7); tanpa entri riwayat = tanpa ×.
  const ids = new Map(input.history.map((h) => [keyOf(h.url), h.id]));
  return out.slice(0, limit).map((site) => ({ ...site, historyId: ids.get(keyOf(site.url)) }));
}

/** Kelompokkan riwayat (terbaru dulu) per hari lokal: "Today", "Yesterday", lalu tanggal. */
export function groupHistoryByDay(entries: BrowserHistoryEntry[], now = Date.now()): { label: string; entries: BrowserHistoryEntry[] }[] {
  const day = (t: number) => new Date(t).setHours(0, 0, 0, 0);
  const today = day(now);
  const groups = new Map<number, BrowserHistoryEntry[]>();
  for (const entry of entries) groups.set(day(entry.at), [...(groups.get(day(entry.at)) ?? []), entry]);
  return [...groups.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([d, list]) => ({ label: d === today ? "Today" : d === today - 86_400_000 ? "Yesterday" : new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }), entries: list }));
}
