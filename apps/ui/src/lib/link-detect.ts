// Deteksi URL di teks bebas (komposer & bubble user) untuk Inline Link Favicon.
// Hanya http(s):// dan www.; skema lain (javascript:, data:, mailto:) sengaja tidak dikenali.

export type DetectedLink = {
  /** Offset karakter awal/akhir (eksklusif) di teks sumber. */
  start: number;
  end: number;
  /** Teks URL persis seperti diketik user. */
  url: string;
  /** Alamat tujuan yang aman diklik (selalu http/https). */
  href: string;
  /** Hostname tanpa awalan `www.`, mis. `instagram.com`. */
  domain: string;
};

export type TextSegment = { text: string; link?: DetectedLink };

const URL_PATTERN = /(?<![\w@./])(?:https?:\/\/|www\.)[^\s<>"'`]+/gi;
const TRAILING_PUNCTUATION = /[.,;:!?'"*_~]+$/;
const CLOSERS: Record<string, string> = { ")": "(", "]": "[", "}": "{" };

/** Buang tanda baca penutup kalimat dan kurung penutup yang tidak punya pasangan di dalam URL. */
function trimUrl(raw: string): string {
  let url = raw;
  for (;;) {
    const before = url;
    url = url.replace(TRAILING_PUNCTUATION, "");
    const last = url.at(-1);
    if (last && CLOSERS[last]) {
      const opens = url.split(CLOSERS[last]).length - 1;
      const closes = url.split(last).length - 1;
      if (closes > opens) url = url.slice(0, -1);
    }
    if (url === before) return url;
  }
}

/** Normalisasi `www.instagram.com` → `instagram.com`. */
export function domainOf(hostname: string): string {
  return hostname.toLowerCase().replace(/^www\./, "");
}

/** URL valid http(s) berikut domainnya, atau null bila teks bukan alamat yang bisa dibuka. */
export function parseLink(url: string): { href: string; domain: string } | null {
  const candidate = /^www\./i.test(url) ? `https://${url}` : url;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (!parsed.hostname.includes(".")) return null;
    return { href: parsed.href, domain: domainOf(parsed.hostname) };
  } catch {
    return null;
  }
}

/** Semua URL di `text`, berurutan dan tidak saling tumpang tindih. */
export function findLinks(text: string): DetectedLink[] {
  const links: DetectedLink[] = [];
  for (const match of text.matchAll(URL_PATTERN)) {
    const url = trimUrl(match[0]);
    const parsed = parseLink(url);
    if (!parsed) continue;
    const start = match.index ?? 0;
    links.push({ start, end: start + url.length, url, ...parsed });
  }
  return links;
}

/** Pecah teks menjadi potongan teks biasa dan potongan link, menjaga urutan & isi persis. */
export function splitLinks(text: string): TextSegment[] {
  const segments: TextSegment[] = [];
  let cursor = 0;
  for (const link of findLinks(text)) {
    if (link.start > cursor) segments.push({ text: text.slice(cursor, link.start) });
    segments.push({ text: link.url, link });
    cursor = link.end;
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor) });
  return segments;
}
