import katex from "katex";
import { fixDecimalCommas, isTallMath, toDisplayStyle } from "@/lib/math-text";

/**
 * Render rumus markdown (`$...$`, `$$...$$` dari remark-math) dengan paket `katex` tingkat atas: versi yang SAMA dengan CSS
 * (`katex/dist/katex.min.css`) dan kartu rumus interaktif. Sebelumnya `rehype-katex` membawa KaTeX 0.16 sendiri sehingga HTML-nya
 * tidak cocok dengan CSS 0.18 (garis pecahan menimpa pembilang/penyebut).
 */

const CACHE_LIMIT = 400;
const cache = new Map<string, string | null>();

/** HTML KaTeX untuk satu rumus, atau null bila gagal (pemanggil menampilkan sumbernya sebagai teks). Di-cache: stream mengulang render. */
export function renderMathHtml(source: string, display: boolean): string | null {
  const key = `${display ? "d" : "i"}:${source}`;
  if (cache.has(key)) return cache.get(key) ?? null;
  let html: string | null;
  try {
    const fixed = fixDecimalCommas(source);
    // Inline berkonstruksi tinggi memakai ukuran display (seperti rumus dinamis), bukan text-style yang menyusut.
    html = katex.renderToString(!display && isTallMath(fixed) ? toDisplayStyle(fixed) : fixed, {
      displayMode: display,
      throwOnError: true,
      strict: "ignore",
      trust: false,
      maxSize: 30,
      maxExpand: 500,
    });
  } catch {
    html = null;
  }
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value as string);
  cache.set(key, html);
  return html;
}

/** "inline" / "display" bila `className` kode dari remark-math (`language-math math-inline|math-display`), selain itu null. */
export function mathKindOf(className: string | undefined): "inline" | "display" | null {
  if (!className) return null;
  if (/\bmath-display\b/.test(className)) return "display";
  if (/\bmath-inline\b/.test(className)) return "inline";
  return null;
}
