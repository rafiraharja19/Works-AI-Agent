/**
 * Utilitas teks untuk rumus di jawaban dan kartu penjelas. Murni (tanpa React), dapat diuji dengan node.
 */

/**
 * Koma desimal di dalam rumus ("272,73") dibaca KaTeX sebagai tanda baca dan diberi spasi ("272, 73"). `{,}` memaksa koma
 * diperlakukan sebagai bagian angka. Angka yang menjadi bagian dari daftar tiga atau lebih ("1,2,3", "300,400,500") dibiarkan
 * karena di sana koma memang pemisah. Batasan: pasangan dua angka ("f(1,2)") dianggap desimal.
 */
export function fixDecimalCommas(mathSource: string): string {
  return mathSource.replace(/(?<![\d,])(\d+),(\d+)(?!\d|,\d)/g, "$1{,}$2");
}

/** Penanda markdown ringan yang diizinkan di isi kartu penjelas dibuang untuk teks polos (judul, salin). */
export function stripInlineMarkdown(text: string): string {
  return text
    .replace(/\$\$?([^$]+)\$\$?/g, "$1")
    .replace(/\*{1,3}([^*]+)\*{1,3}/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/[*`$]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Konstruksi yang tinggi (pecahan, sigma, integral, limit, binomial, matriks). Di dalam teks mengalir, KaTeX memakai text-style
 * (pecahan menyusut ~70% dan menempel pada baris tetangga); `toDisplayStyle` memberi ukuran display seperti rumus dinamis.
 * Pecahan eksplisit text-style (`\tfrac`) sengaja dikecualikan.
 */
const TALL_MATH = /\\(?:d?frac|sum|prod|int|iint|oint|lim|binom|dbinom|begin\{[pbvVB]?matrix\})/;

export function isTallMath(source: string): boolean {
  return TALL_MATH.test(source);
}

export function toDisplayStyle(source: string): string {
  const trimmed = source.trimStart();
  return trimmed.startsWith("\\displaystyle") ? source : `\\displaystyle ${source}`;
}

/**
 * `$$ rumus $$` sendirian di satu baris dibaca remark-math sebagai rumus INLINE (rata kiri). Pola ini mengenali baris seperti itu
 * (boleh berindentasi di dalam butir daftar); `displayMathBlock` memecahnya menjadi blok display (`$$` / rumus / `$$`) agar tampil
 * sebagai rumus statis di tengah, seperti kartu rumus dinamis.
 */
export const SINGLE_LINE_DISPLAY_MATH = /^([ \t]*)\$\$([^\n$]+?)\$\$[ \t]*$/gm;

export function displayMathBlock(indent: string, inner: string): string {
  return `${indent}$$\n${indent}${inner.trim()}\n${indent}$$`;
}
