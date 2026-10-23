import { useMemo, useState } from "react";
import { Eye, RotateCcw, X } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { CODE_HEADER_BG } from "@/lib/code-surface";
import { type PreviewKind, withPreviewCsp } from "@/lib/code-block-meta";

const ACTION_CLASS =
  "flex min-h-7 shrink-0 items-center gap-1 rounded-md px-2 py-0.5 transition-colors hover:bg-[var(--code-fg)]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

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
  const { t } = useI18n();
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
      aria-label={t("bot.codePreviewTitle")}
      data-code-preview={kind}
    >
      <div
        className="flex min-h-9 items-center justify-between gap-2 px-3 py-1 text-xs"
        style={{ background: CODE_HEADER_BG }}
      >
        <span className="flex min-w-0 items-center gap-1.5 font-medium">
          <Eye className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate">{t("bot.codePreviewTitle")}</span>
        </span>
        <span className="flex items-center gap-1">
          {kind === "html" && (
            <button
              type="button"
              className={ACTION_CLASS}
              onClick={() => setReloadKey((n) => n + 1)}
            >
              <RotateCcw className="size-3" aria-hidden />
              <span className="hidden sm:inline">{t("bot.codePreviewReload")}</span>
            </button>
          )}
          <button
            type="button"
            className={ACTION_CLASS}
            onClick={onClose}
            aria-label={t("bot.codePreviewClose")}
            title={t("bot.codePreviewClose")}
          >
            <X className="size-3" aria-hidden />
          </button>
        </span>
      </div>
      <div
        className="bg-white p-0"
        style={{ resize: "vertical", overflow: "auto", height: kind === "html" ? 360 : "auto" }}
      >
        {kind === "html" ? (
          <iframe
            key={reloadKey}
            title={t("bot.codePreviewTitle")}
            sandbox="allow-scripts"
            referrerPolicy="no-referrer"
            srcDoc={srcDoc}
            className="block size-full border-0 bg-white"
          />
        ) : (
          <img
            src={svgSrc}
            alt={t("bot.codePreviewSvgAlt")}
            className="mx-auto block max-h-96 max-w-full p-3"
          />
        )}
      </div>
      <p className="bg-[var(--code-bg)] px-3 py-1.5 text-caption opacity-70">
        {t("bot.codePreviewNote")}
      </p>
    </section>
  );
}
