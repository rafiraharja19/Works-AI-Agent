/** Tampilan asli Office (34.19b): penampil kanvas `@silurus/ooxml` dengan bilah bawah milik Works. Hanya baca. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Loader2, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { UnstyledButton } from "@/components/ui/unstyled";
import { csvDelimiter, MAX_DOCX_PAGES, nativeOptions } from "@/lib/office-native";

const DELIMITER_NAMES = { ",": "comma", ";": "semicolon", "\t": "tab", "|": "pipe" };

export function SheetTabs({ names, index, onChange }: { names: string[]; index: number; onChange: (index: number) => void }) {
  return (
    <div
      role="tablist"
      aria-label="Sheets"
      className="inline-flex gap-0.5 rounded-control bg-surface-2 p-0.5"
      onKeyDown={(event) => {
        const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
        if (!step) return;
        event.preventDefault();
        const next = (index + step + names.length) % names.length;
        onChange(next);
        event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
      }}
    >
      {names.map((name, i) => (
        <UnstyledButton
          type="button"
          key={name}
          role="tab"
          aria-selected={i === index}
          tabIndex={i === index ? 0 : -1}
          onClick={() => onChange(i)}
          className={`whitespace-nowrap rounded-item px-3 py-1 text-callout ${i === index ? "bg-background font-semibold text-foreground" : "text-muted-foreground"}`}
        >
          {name}
        </UnstyledButton>
      ))}
    </div>
  );
}

type Viewer = {
  getScale(): number;
  zoomIn(): void;
  zoomOut(): void;
  destroy(): void;
  goToSheet?: (index: number) => Promise<void>;
};

export function NativeOfficeView({
  blob,
  kind,
  initialSheet = 0,
  onSheetChange,
  onFail,
  openApp,
}: {
  blob: Blob;
  kind: "docx" | "xlsx" | "csv";
  initialSheet?: number;
  onSheetChange?: (index: number) => void;
  /** Dipanggil dengan `blob` yang gagal digambar; harus stabil (setter state). */
  onFail: (blob: Blob) => void;
  /** Tombol buka di aplikasi asli, untuk dokumen yang terlalu panjang. */
  openApp?: ReactNode;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const viewer = useRef<Viewer | null>(null);
  const firstSheet = useRef(initialSheet);
  const [ready, setReady] = useState(false);
  const [scale, setScale] = useState(1);
  const [sheets, setSheets] = useState<string[]>([]);
  const [sheet, setSheet] = useState(0);
  const [delimiter, setDelimiter] = useState<keyof typeof DELIMITER_NAMES>(",");
  const [pages, setPages] = useState(0);
  const [tooLong, setTooLong] = useState<Blob | null>(null);

  useEffect(() => {
    let cancelled = false;
    // Wadah sendiri per pemasangan: pustaka menambah elemen di sekitar kanvas.
    const host = stage.current!.appendChild(document.createElement("div"));
    host.className = "absolute inset-0";
    const release = () => {
      viewer.current?.destroy();
      viewer.current = null;
    };
    let stopped = false; // terlalu panjang: galat sesudah dilepas bukan kegagalan gambar
    const fail = () => {
      if (!cancelled && !stopped) onFail(blob);
    };
    setReady(false);
    const options = { ...nativeOptions(), comments: true, onError: fail, onPartFailure: fail, onScaleChange: setScale };
    const showPages = (total: number) => {
      if (cancelled || stopped) return;
      setPages(total);
      if (total <= MAX_DOCX_PAGES) return;
      stopped = true;
      setTooLong(blob);
      queueMicrotask(release); // dipanggil dari dalam penampil; dilepas sesudah kembali
    };
    const openDocument = async () => {
      const [{ DocxScrollViewer }, { chartEx }] = await Promise.all([import("@silurus/ooxml/docx"), import("@silurus/ooxml/chart-ex")]);
      const data = await blob.arrayBuffer();
      if (cancelled) return;
      // Selalu di worker: tata letak Word besar tidak boleh membekukan jendela (uji 34.19a §6).
      const created = new DocxScrollViewer(host, {
        ...options,
        chartEx,
        mode: "worker",
        progressiveLayout: true,
        showTrackedChanges: true,
        background: "transparent",
        onVisiblePageChange: (_top, total) => showPages(total),
      });
      viewer.current = created;
      await created.load(data);
      if (cancelled || stopped) return;
      if (created.partFailures.length) return fail();
      showPages(created.pageCount);
      setScale(created.getScale());
      setReady(true);
    };
    const openSheet = async () => {
      const [{ XlsxSheetViewer }, { chartEx }] = await Promise.all([import("@silurus/ooxml/xlsx"), import("@silurus/ooxml/chart-ex")]);
      const separator = kind === "csv" ? await csvDelimiter(blob) : undefined;
      const data = await blob.arrayBuffer();
      if (cancelled) return;
      const canvas = host.appendChild(document.createElement("canvas"));
      canvas.className = "size-full";
      const created = new XlsxSheetViewer(canvas, { ...options, chartEx });
      viewer.current = created;
      await created.load(data, separator ? { format: "delimited-text", delimiter: separator } : undefined);
      if (cancelled) return;
      if (created.partFailures.length) return fail();
      const names = created.sheetNames;
      const start = firstSheet.current < names.length ? firstSheet.current : 0;
      if (start) await created.goToSheet(start);
      if (cancelled) return;
      if (separator) setDelimiter(separator);
      setSheets(names);
      setSheet(start);
      setScale(created.getScale());
      setReady(true);
    };
    void (kind === "docx" ? openDocument() : openSheet()).catch(fail);
    return () => {
      cancelled = true;
      release();
      host.remove();
    };
  }, [blob, kind, onFail]);

  const zoom = (direction: 1 | -1) => {
    const current = viewer.current;
    if (!current) return;
    if (direction === 1) current.zoomIn();
    else current.zoomOut();
    setScale(current.getScale());
  };
  const goToSheet = (index: number) => {
    setSheet(index);
    onSheetChange?.(index);
    void viewer.current?.goToSheet?.(index).catch(() => onFail(blob));
  };

  if (tooLong === blob) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 bg-background p-6 text-center">
        <p className="max-w-sm text-body text-muted-foreground">{`This document has more than ${MAX_DOCX_PAGES} pages. Open it in Word to read it.`}</p>
        {openApp}
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-[24rem] flex-col bg-background">
      <div ref={stage} className={`relative min-h-0 flex-1 overflow-hidden ${kind === "docx" ? "bg-surface-2" : ""}`}>
        {!ready && (
          <div role="status" className="flex h-full items-center justify-center gap-2 text-body text-muted-foreground">
            <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
            Preparing Office preview…
          </div>
        )}
      </div>
      <div className="flex min-h-9 shrink-0 items-center gap-2 border-t-[0.5px] border-border px-2 text-footnote text-muted-foreground">
        <div className="min-w-0 flex-1 overflow-x-auto">
          {kind === "docx" ? ready && `${pages} ${pages === 1 ? "page" : "pages"}` : kind === "csv" ? `CSV · ${DELIMITER_NAMES[delimiter]} · UTF-8` : sheets.length > 0 && <SheetTabs names={sheets} index={sheet} onChange={goToSheet} />}
        </div>
        <Button variant="plain" size={24} square aria-label="Zoom out" disabled={!ready} onClick={() => zoom(-1)}>
          <ZoomOut aria-hidden />
        </Button>
        <span className="min-w-11 text-center tabular-nums text-foreground">{`${Math.round(scale * 100)}%`}</span>
        <Button variant="plain" size={24} square aria-label="Zoom in" disabled={!ready} onClick={() => zoom(1)}>
          <ZoomIn aria-hidden />
        </Button>
      </div>
    </div>
  );
}
