import { memo } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkMath from "remark-math";
import { MathCode } from "@/components/math-code";
import { mathKindOf } from "@/lib/math-render";

/**
 * Isi kartu penjelas (Mode Explain): hanya penekanan ringan dan rumus. `**tebal**`, `*miring*`, `` `kode` ``, dan `$rumus$` tampil;
 * heading, daftar, tabel, tautan, dan gambar tidak diizinkan (dibuka bungkusnya, teksnya tetap terbaca) agar kartu tetap ringkas dan aman.
 */

const PLUGINS = [remarkMath];
const DISALLOWED = [
  "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "a", "img", "blockquote",
  "table", "thead", "tbody", "tr", "th", "td", "pre", "hr",
];

const COMPONENTS: Components = {
  p({ children }) {
    return <>{children}</>;
  },
  strong({ children }) {
    return <strong className="font-semibold text-foreground">{children}</strong>;
  },
  em({ children }) {
    return <em className="italic text-foreground/90">{children}</em>;
  },
  code({ className, children }) {
    const kind = mathKindOf(className);
    if (kind) return <MathCode source={String(children ?? "")} display={kind === "display"} />;
    return <code className="rounded bg-secondary px-1 py-0.5 font-mono text-[0.85em] text-foreground">{children}</code>;
  },
};

export const ExplainRichText = memo(function ExplainRichText({ text, clamp = false }: { text: string; clamp?: boolean }) {
  return (
    <div
      className={`explain-rich mt-1 text-callout leading-relaxed text-muted-foreground${clamp ? " line-clamp-4" : ""}`}
    >
      <ReactMarkdown remarkPlugins={PLUGINS} disallowedElements={DISALLOWED} unwrapDisallowed components={COMPONENTS}>
        {text}
      </ReactMarkdown>
    </div>
  );
});
