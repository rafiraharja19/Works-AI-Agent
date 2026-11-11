import { memo } from "react";
import { renderMathHtml } from "@/lib/math-render";
import { isTallMath } from "@/lib/math-text";

/**
 * Rumus markdown (inline/display) sebagai elemen React; helper render ada di `@/lib/math-render`.
 * Display = `static-formula` (tipografi dan jarak sama dengan kartu rumus dinamis); inline tinggi = `math-tall` (ukuran display,
 * inline-block dengan margin kecil agar tidak menempel pada baris atas/bawah). Lihat `styles.css`.
 */
export const MathCode = memo(function MathCode({ source, display }: { source: string; display: boolean }) {
  const html = renderMathHtml(source.trim(), display);
  if (html === null) {
    // Rumus rusak: tampilkan sumbernya apa adanya, bukan lubang atau galat.
    return <code className="rounded bg-surface-2 px-1 py-0.5 text-inline" style={{ fontFamily: "var(--font-code)" }}>{source}</code>;
  }
  if (display) return <div className="math math-display static-formula" dangerouslySetInnerHTML={{ __html: html }} />;
  const tall = isTallMath(source);
  return <span className={tall ? "math math-inline math-tall" : "math math-inline"} dangerouslySetInnerHTML={{ __html: html }} />;
});
