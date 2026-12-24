import { useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import {
  MAX_OFFICE_ROWS,
  officePreviewText,
  parseOfficePreview,
  type OfficePreview,
  type OfficeSheet,
} from "@/lib/office-preview";
import type { PreviewKind } from "@/lib/file-preview";
import { UnstyledButton } from "@/components/ui/unstyled";
import { PreviewThemeContext, readThemedStyle } from "@/lib/use-code-theme";
import type { CodeThemeMode } from "@/lib/code-themes";

type OfficeKind = Extract<PreviewKind, "docx" | "xlsx" | "csv" | "pptx">;

type State =
  { status: "loading" } | { status: "error" } | { status: "ready"; preview: OfficePreview };

const NUMBER_CELL = /^[-+(]?(?:Rp|[$€£¥])?\s?[\d.,\s]+[%)]?$/;

function safeThemeValue(value: string): string {
  return value.length > 0 && value.length < 80 && !/[;{}<>]/.test(value) ? value : "";
}

function documentThemeCss(scoped: CodeThemeMode | null): string {
  if (typeof document === "undefined") return "body{background:Canvas;color:CanvasText}";
  return readThemedStyle(scoped, (styles) => themeCss(styles, scoped ?? document.documentElement.dataset.theme));
}

function themeCss(styles: CSSStyleDeclaration, theme: string | undefined): string {
  const background = safeThemeValue(styles.getPropertyValue("--bg").trim()) || "Canvas";
  const foreground = safeThemeValue(styles.getPropertyValue("--fg").trim()) || "CanvasText";
  const border = safeThemeValue(styles.getPropertyValue("--border").trim()) || "GrayText";
  // Gaya bilah gulir aplikasi tidak menembus iframe; tanpa ini jalurnya putih di tema gelap.
  const thumb = safeThemeValue(styles.getPropertyValue("--border-strong").trim()) || "GrayText";
  const scrollbar = `::-webkit-scrollbar{width:8px;height:8px}::-webkit-scrollbar-track{background:transparent}::-webkit-scrollbar-thumb{background:${thumb};border-radius:8px;border:2px solid transparent;background-clip:content-box}`;
  const scheme = theme === "dark" ? "dark" : "light";
  return `:root{color-scheme:${scheme}}${scrollbar}html,body{margin:0;background:${background};color:${foreground};font-family:ui-sans-serif,system-ui,sans-serif;line-height:1.6}body{padding:1.25rem;overflow-wrap:anywhere}a{color:inherit;text-decoration:underline}img{max-width:100%;height:auto}table{max-width:100%;border-collapse:collapse}th,td{border:1px solid ${border};padding:.4rem;text-align:left}`;
}

// Klik tautan di iframe ber-CSP mengosongkan pratinjau. DOM, bukan regex, supaya teks `href="..."` tetap utuh.
function withoutLinks(html: string): string {
  const { body } = new DOMParser().parseFromString(html, "text/html");
  for (const link of body.querySelectorAll("[href]")) link.removeAttribute("href");
  return body.innerHTML;
}

function docxSource(html: string, css: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'"><style>${css}</style></head><body>${withoutLinks(html)}</body></html>`;
}

function Spreadsheet({ sheets, initialSheet, onSheetChange }: { sheets: OfficeSheet[]; initialSheet: number; onSheetChange?: (index: number) => void }) {
  // Tanpa efek reset: `sheets` baru selalu lewat keadaan loading (komponen ini dipasang ulang), dan efek mount yang
  // tertunda pernah menimpa pilihan sheet kembali ke 0.
  const [sheetIndex, setIndex] = useState(initialSheet);
  const setSheetIndex = (index: number) => {
    setIndex(index);
    onSheetChange?.(index);
  };
  const sheet = sheets[sheetIndex] ?? sheets[0];
  if (!sheet)
    return <p className="p-4 text-body text-muted-foreground">There is no data to show.</p>;
  const rows = sheet.rows.slice(0, MAX_OFFICE_ROWS);
  const headers = rows[0] ?? [];
  const data = rows.slice(1);
  const numeric = headers.map(
    (_, c) => data.length > 0 && data.every((r) => !r[c] || NUMBER_CELL.test(r[c])),
  );
  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      {sheets.length > 1 && (
        <div className="shrink-0 overflow-x-auto border-t-[0.5px] border-border px-3.5 py-2.5">
          <div
            role="tablist"
            aria-label="Sheets"
            className="inline-flex gap-0.5 rounded-control bg-surface-2 p-0.5"
            onKeyDown={(event) => {
              const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
              if (!step) return;
              event.preventDefault();
              const next = (sheetIndex + step + sheets.length) % sheets.length;
              setSheetIndex(next);
              event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
            }}
          >
            {sheets.map((entry, index) => (
              <UnstyledButton
                type="button"
                key={entry.name}
                role="tab"
                aria-selected={index === sheetIndex}
                tabIndex={index === sheetIndex ? 0 : -1}
                onClick={() => setSheetIndex(index)}
                className={`whitespace-nowrap rounded-item px-3 py-1 text-callout ${
                  index === sheetIndex ? "bg-background font-semibold" : "text-muted-foreground"
                }`}
              >
                {entry.name}
              </UnstyledButton>
            ))}
          </div>
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full border-collapse text-left text-callout">
          <thead>
            <tr>
              {headers.map((header, index) => (
                <th
                  key={`${header}-${index}`}
                  className={`sticky top-0 z-(--z-raised) min-w-28 whitespace-nowrap bg-background border-t-[0.5px] border-border px-3.5 py-[7px] text-footnote font-semibold text-muted-foreground ${
                    numeric[index] ? "text-right" : ""
                  }`}
                >
                  {header || "—"}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((row, rowIndex) => (
              <tr key={rowIndex} className="align-top hover:bg-surface">
                {headers.map((_, cellIndex) => (
                  <td
                    key={cellIndex}
                    className={`min-w-28 border-t-[0.5px] border-border px-3.5 py-[7px] break-words ${
                      numeric[cellIndex] ? "text-right tabular-nums" : ""
                    }`}
                  >
                    {row[cellIndex] ?? ""}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && (
          <p className="p-4 text-body text-muted-foreground">There is no data to show.</p>
        )}
      </div>
      {sheet.rows.length > MAX_OFFICE_ROWS && (
        <p className="shrink-0 border-t-[0.5px] border-border px-3.5 py-2.5 text-footnote text-muted-foreground">
          {`Showing ${MAX_OFFICE_ROWS.toLocaleString("en-US")} of ${sheet.rows.length.toLocaleString("en-US")} rows`}
        </p>
      )}
    </div>
  );
}

export function ChatOfficePreview({
  blob,
  kind,
  name,
  downloadAction,
  onTextReady,
  errorText = "This Office file could not be previewed. Download it to open it in a compatible app.",
  initialSheet = 0,
  onSheetChange,
}: {
  blob: Blob;
  kind: OfficeKind;
  name: string;
  /** Tombol simpan bersama (SaveMenu) untuk keadaan galat. */
  downloadAction: ReactNode;
  onTextReady?: (text: string) => void;
  errorText?: string;
  /** Lembar yang terbuka; tab berkas mengingatnya supaya muat ulang otomatis tidak melompat ke lembar pertama. */
  initialSheet?: number;
  onSheetChange?: (index: number) => void;
}) {
  const [state, setState] = useState<State>({ status: "loading" });
  const [themeVersion, setThemeVersion] = useState(0);
  const scoped = useContext(PreviewThemeContext);
  useEffect(() => {
    let cancelled = false;
    setState({ status: "loading" });
    void parseOfficePreview(kind, blob)
      .then((preview) => {
        if (cancelled) return;
        setState({ status: "ready", preview });
        onTextReady?.(officePreviewText(preview));
      })
      .catch(() => !cancelled && setState({ status: "error" }));
    return () => {
      cancelled = true;
    };
  }, [blob, kind, onTextReady]);
  useEffect(() => {
    const observer = new MutationObserver(() => setThemeVersion((version) => version + 1));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "data-theme"],
    });
    return () => observer.disconnect();
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- themeVersion = pemicu baca ulang token saat tema aplikasi berganti
  const css = useMemo(() => documentThemeCss(scoped), [themeVersion, scoped]);

  if (state.status === "loading") {
    return (
      <div
        role="status"
        className="flex h-full items-center justify-center gap-2 text-body text-muted-foreground"
      >
        <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
        Preparing Office preview…
      </div>
    );
  }
  if (state.status === "error") {
    return (
      <div
        role="alert"
        className="flex h-full flex-col items-center justify-center gap-3 rounded-lg border-hairline bg-background p-6 text-center"
      >
        <p className="max-w-sm text-body text-muted-foreground">{errorText}</p>
        {downloadAction}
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
        className="h-full min-h-[24rem] w-full rounded-lg border-hairline bg-background"
      />
    );
  }
  if (preview.kind === "xlsx" || preview.kind === "csv")
    return <Spreadsheet sheets={preview.sheets} initialSheet={initialSheet} onSheetChange={onSheetChange} />;
  return (
    <div className="h-full overflow-auto space-y-3 rounded-lg border-hairline bg-background p-3">
      <p className="text-footnote text-muted-foreground">Images and layout are not shown.</p>
      {preview.slides.map((paragraphs, index) => (
        <article key={index} className="rounded-lg border-hairline bg-surface p-4">
          <h3 className="mb-2 text-body font-semibold">
            {`Slide ${index + 1}`}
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
          {`Only the first ${100} slides are shown.`}
        </p>
      )}
    </div>
  );
}
