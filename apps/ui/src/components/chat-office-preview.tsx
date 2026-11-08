import { useEffect, useMemo, useState } from "react";
import { Download, Loader2 } from "lucide-react";
import {
  MAX_OFFICE_ROWS,
  parseOfficePreview,
  type OfficePreview,
  type OfficeSheet,
} from "@/lib/office-preview";
import type { PreviewKind } from "@/lib/file-preview";
import { useI18n } from "@/lib/i18n";
import { UnstyledButton } from "@/components/ui/unstyled";

type OfficeKind = Extract<PreviewKind, "docx" | "xlsx" | "csv" | "pptx">;

type State =
  { status: "loading" } | { status: "error" } | { status: "ready"; preview: OfficePreview };

function safeThemeValue(value: string): string {
  return value.length > 0 && value.length < 80 && !/[;{}<>]/.test(value) ? value : "";
}

function documentThemeCss(): string {
  if (typeof document === "undefined") return "body{background:#fff;color:#111}";
  const styles = getComputedStyle(document.documentElement);
  const background = safeThemeValue(styles.getPropertyValue("--bg").trim()) || "#ffffff";
  const foreground = safeThemeValue(styles.getPropertyValue("--fg").trim()) || "#111111";
  const border = safeThemeValue(styles.getPropertyValue("--border").trim()) || "#d4d4d4";
  return `html,body{margin:0;background:${background};color:${foreground};font-family:ui-sans-serif,system-ui,sans-serif;line-height:1.6}body{padding:1.25rem;overflow-wrap:anywhere}a{color:inherit;text-decoration:underline}img{max-width:100%;height:auto}table{max-width:100%;border-collapse:collapse}th,td{border:1px solid ${border};padding:.4rem;text-align:left}`;
}

function docxSource(html: string, css: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'"><style>${css}</style></head><body>${html}</body></html>`;
}

function Spreadsheet({ sheets }: { sheets: OfficeSheet[] }) {
  const { t } = useI18n();
  const [sheetIndex, setSheetIndex] = useState(0);
  useEffect(() => setSheetIndex(0), [sheets]);
  const sheet = sheets[sheetIndex] ?? sheets[0];
  if (!sheet)
    return <p className="p-4 text-body text-muted-foreground">{t("bot.officePreviewEmpty")}</p>;
  const rows = sheet.rows.slice(0, MAX_OFFICE_ROWS);
  const headers = rows[0] ?? [];
  const data = rows.slice(1);
  return (
    <div className="flex h-full min-h-0 flex-col rounded-lg border border-border bg-background">
      {sheets.length > 1 && (
        <div
          className="flex shrink-0 gap-1 overflow-x-auto border-b border-border p-2"
          role="tablist"
        >
          {sheets.map((entry, index) => (
            <UnstyledButton
              type="button"
              key={entry.name}
              role="tab"
              aria-selected={index === sheetIndex}
              onClick={() => setSheetIndex(index)}
              className={`whitespace-nowrap rounded-md px-2.5 py-1 text-footnote font-semibold ${
                index === sheetIndex
                  ? "bg-accent text-accent-foreground"
                  : "text-muted-foreground hover:bg-surface-2"
              }`}
            >
              {entry.name}
            </UnstyledButton>
          ))}
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full border-collapse text-left text-footnote">
          <thead className="sticky top-0 z-(--z-raised) bg-surface">
            <tr>
              {headers.map((header, index) => (
                <th
                  key={`${header}-${index}`}
                  className="min-w-28 border-b border-border px-3 py-2 font-semibold"
                >
                  {header || "—"}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((row, rowIndex) => (
              <tr
                key={rowIndex}
                className="border-b border-border/70 align-top hover:bg-surface-2/40"
              >
                {headers.map((_, cellIndex) => (
                  <td key={cellIndex} className="min-w-28 px-3 py-2 break-words">
                    {row[cellIndex] ?? ""}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && (
          <p className="p-4 text-body text-muted-foreground">{t("bot.officePreviewEmpty")}</p>
        )}
      </div>
      {sheet.rows.length > MAX_OFFICE_ROWS && (
        <p className="shrink-0 border-t border-border px-3 py-2 text-footnote text-muted-foreground">
          {t("bot.officePreviewRowsLimited", { shown: MAX_OFFICE_ROWS, total: sheet.rows.length })}
        </p>
      )}
    </div>
  );
}

export function ChatOfficePreview({
  blob,
  kind,
  name,
  onDownload,
}: {
  blob: Blob;
  kind: OfficeKind;
  name: string;
  onDownload: () => void;
}) {
  const { t } = useI18n();
  const [state, setState] = useState<State>({ status: "loading" });
  const [themeVersion, setThemeVersion] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setState({ status: "loading" });
    void parseOfficePreview(kind, blob)
      .then((preview) => !cancelled && setState({ status: "ready", preview }))
      .catch(() => !cancelled && setState({ status: "error" }));
    return () => {
      cancelled = true;
    };
  }, [blob, kind]);
  useEffect(() => {
    const observer = new MutationObserver(() => setThemeVersion((version) => version + 1));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "data-theme"],
    });
    return () => observer.disconnect();
  }, []);
  const css = useMemo(documentThemeCss, [themeVersion]);

  if (state.status === "loading") {
    return (
      <div
        role="status"
        className="flex h-full items-center justify-center gap-2 text-body text-muted-foreground"
      >
        <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
        {t("bot.officePreviewLoading")}
      </div>
    );
  }
  if (state.status === "error") {
    return (
      <div
        role="alert"
        className="flex h-full flex-col items-center justify-center gap-3 rounded-lg border border-border bg-background p-6 text-center"
      >
        <p className="max-w-sm text-body text-muted-foreground">
          {t("bot.officePreviewParseFailed")}
        </p>
        <UnstyledButton
          type="button"
          onClick={onDownload}
          className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-1.5 text-footnote font-semibold text-foreground hover:border-accent hover:bg-accent/10"
        >
          <Download className="icon-sm" aria-hidden />
          {t("bot.previewDownload")}
        </UnstyledButton>
      </div>
    );
  }
  const { preview } = state;
  if (preview.kind === "docx") {
    return (
      <iframe
        title={name}
        sandbox=""
        srcDoc={docxSource(preview.html, css)}
        className="h-full min-h-[24rem] w-full rounded-lg border border-border bg-background"
      />
    );
  }
  if (preview.kind === "xlsx" || preview.kind === "csv")
    return <Spreadsheet sheets={preview.sheets} />;
  return (
    <div className="h-full overflow-auto space-y-3 rounded-lg border border-border bg-background p-3">
      <p className="text-footnote text-muted-foreground">{t("bot.officePreviewPptxNote")}</p>
      {preview.slides.map((paragraphs, index) => (
        <article key={index} className="rounded-lg border border-border bg-surface p-4">
          <h3 className="mb-2 text-body font-semibold">
            {t("bot.officePreviewSlide", { number: index + 1 })}
          </h3>
          {paragraphs.length ? (
            paragraphs.map((paragraph, paragraphIndex) => (
              <p key={paragraphIndex} className="text-body leading-relaxed">
                {paragraph}
              </p>
            ))
          ) : (
            <p className="text-body text-muted-foreground">—</p>
          )}
        </article>
      ))}
      {preview.truncated && (
        <p className="text-footnote text-muted-foreground">
          {t("bot.officePreviewSlidesLimited", { count: 100 })}
        </p>
      )}
    </div>
  );
}
