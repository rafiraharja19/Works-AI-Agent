import { useMemo, useState } from "react";
import { Eye, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CODE_HEADER_BG } from "@/lib/code-surface";
import { type PreviewKind, withPreviewCsp } from "@/lib/code-block-meta";

/** Permukaan kode punya warna sendiri (`--code-bg`/`--code-fg`, berbeda dari latar halaman), jadi Button plain memakai `--code-fg`. */
const PLAIN_ON_CODE = "font-medium text-[var(--code-fg)] hover:bg-[var(--code-fg)]/10 active:bg-[var(--code-fg)]/15 [&_svg]:icon-sm";

/**
 * Phase 211: pratinjau HTML/SVG dari code block, hanya atas klik pengguna.
 * - HTML: iframe `sandbox="allow-scripts"` tanpa allow-same-origin (origin opak, tidak bisa membaca sesi Works),
 *   dengan CSP yang memblokir semua jaringan (dokumen harus mandiri).
 * - SVG: `<img>` dari data URL, sehingga skrip di dalam SVG tidak berjalan.
 */
export function CodePreviewPanel({
  kind,
  code,
  onClose,
}: {
  kind: PreviewKind;
  code: string;
  onClose: () => void;
}) {
  const [reloadKey, setReloadKey] = useState(0);
  const srcDoc = useMemo(() => (kind === "html" ? withPreviewCsp(code) : ""), [kind, code]);
  const svgSrc = useMemo(
    () =>
      kind === "svg" ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(code.trim())}` : "",
    [kind, code],
  );

  return (
    <section
      className="border-t border-border text-[var(--code-fg)]"
      aria-label="Preview"
      data-code-preview={kind}
    >
      <div
        className="flex h-9 items-center justify-between gap-2 py-0 pl-3.5 pr-1.5 text-callout font-medium"
        style={{ background: CODE_HEADER_BG }}
      >
        <span className="flex min-w-0 items-center gap-2">
          <Eye className="icon-sm shrink-0" aria-hidden />
          <span className="truncate">Preview</span>
        </span>
        <span className="flex items-center gap-1">
          {kind === "html" && (
            <Button variant="plain" size="sm" className={PLAIN_ON_CODE} onClick={() => setReloadKey((n) => n + 1)}>
              <RotateCcw aria-hidden />
              <span className="hidden sm:inline">Reload</span>
            </Button>
          )}
          <Button variant="plain" size="sm" className={PLAIN_ON_CODE} onClick={onClose} aria-label="Close preview" title="Close preview">
            <X aria-hidden />
          </Button>
        </span>
      </div>
      <div
        className="bg-paper p-0"
        style={{ resize: "vertical", overflow: "auto", height: kind === "html" ? 360 : "auto" }}
      >
        {kind === "html" ? (
          <iframe
            key={reloadKey}
            title="Preview"
            sandbox="allow-scripts"
            referrerPolicy="no-referrer"
            srcDoc={srcDoc}
            className="block size-full border-0 bg-paper"
          />
        ) : (
          <img
            src={svgSrc}
            alt="SVG image preview"
            className="mx-auto block max-h-96 max-w-full p-3"
          />
        )}
      </div>
      <p className="bg-[var(--code-bg)] px-3.5 py-1.5 text-caption text-[var(--code-fg)]/70">
        Runs isolated without internet access; external resources (images, fonts, CDN scripts) are not loaded.
      </p>
    </section>
  );
}
