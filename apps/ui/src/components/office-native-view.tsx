/** Tampilan asli Office (34.19b): penampil kanvas `@silurus/ooxml` dengan bilah bawah milik Works. Hanya baca. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Loader2, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { UnstyledButton } from "@/components/ui/unstyled";
import { csvDelimiter, docxTooLong, MAX_DOCX_PAGES, nativeOptions, TOO_MANY_PAGES } from "@/lib/office-native";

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
  scrollToSlide?: (index: number) => void;
};

type Deck = {
  readonly slideCount: number;
  readonly slideWidth: number;
  readonly slideHeight: number;
  renderSlide(canvas: HTMLCanvasElement, index: number, options: { width: number }): Promise<void>;
  destroy(): void;
};

/** Gambar kecil digambar saat pertama terlihat, supaya presentasi panjang tidak digambar semua di muka. */
function Thumbnail({ deck, index, current, onPick }: { deck: Deck; index: number; current: boolean; onPick: (index: number) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const node = canvas.current!;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      // Gagal menggambar gambar kecil tidak menjatuhkan tampilan; slide besarnya punya jalur galat sendiri.
      void deck.renderSlide(node, index, { width: 112 }).catch(() => undefined);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [deck, index]);
  return (
    <UnstyledButton
      type="button"
      aria-label={`Slide ${index + 1}`}
      aria-current={current || undefined}
      onClick={() => onPick(index)}
      className={`flex w-full items-start gap-1.5 rounded-item p-1 text-footnote ${current ? "bg-surface-2 text-foreground" : "text-muted-foreground"}`}
    >
      <span className="w-5 shrink-0 text-right tabular-nums">{index + 1}</span>
      <canvas ref={canvas} aria-hidden className="w-28! bg-background" style={{ aspectRatio: `${deck.slideWidth} / ${deck.slideHeight}`, height: "auto" }} />
    </UnstyledButton>
  );
}

export function NativeOfficeView({
  blob,
  kind,
  initialSheet = 0,
  onSheetChange,
  onFail,
  openApp,
}: {
  blob: Blob;
  kind: "docx" | "xlsx" | "csv" | "pptx";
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
  // Slide yang dipilih pengguna: slide terakhir tidak bisa digulir sampai atas, jadi laporan gulir diabaikan.
  const picked = useRef(false);
  const [ready, setReady] = useState(false);
  const [scale, setScale] = useState(1);
  const [sheets, setSheets] = useState<string[]>([]);
  const [sheet, setSheet] = useState(0);
  const [delimiter, setDelimiter] = useState<keyof typeof DELIMITER_NAMES>(",");
  const [pages, setPages] = useState({ total: 0, complete: true });
  const [tooLong, setTooLong] = useState<{ blob: Blob; message: string } | null>(null);
  const [deck, setDeck] = useState<Deck | null>(null);
  const [slide, setSlide] = useState(0);

  useEffect(() => {
    let cancelled = false;
    // Wadah sendiri per pemasangan: pustaka menambah elemen di sekitar kanvas.
    const host = stage.current!.appendChild(document.createElement("div"));
    host.className = "absolute inset-0";
    let presentation: Deck | undefined;
    const release = () => {
      viewer.current?.destroy();
      viewer.current = null;
      presentation?.destroy();
      presentation = undefined;
    };
    let stopped = false; // terlalu panjang: galat sesudah dilepas bukan kegagalan gambar
    const fail = () => {
      if (!cancelled && !stopped) onFail(blob);
    };
    setReady(false);
    setDeck(null);
    setSlide(0);
    picked.current = false;
    const options = { ...nativeOptions(), comments: true, onError: fail, onPartFailure: fail, onScaleChange: setScale };
    const showPages = (total: number, complete: boolean) => {
      if (cancelled || stopped) return;
      setPages({ total, complete });
      if (total <= MAX_DOCX_PAGES) return;
      stopped = true;
      setTooLong({ blob, message: TOO_MANY_PAGES });
      queueMicrotask(release); // dipanggil dari dalam penampil; dilepas sesudah kembali
    };
    const openDocument = async () => {
      const [{ DocxScrollViewer }, { chartEx }] = await Promise.all([import("@silurus/ooxml/docx"), import("@silurus/ooxml/chart-ex")]);
      const data = await blob.arrayBuffer();
      if (cancelled) return;
      const reason = await docxTooLong(data);
      if (cancelled) return;
      if (reason) {
        stopped = true;
        return setTooLong({ blob, message: reason });
      }
      // Selalu di worker: tata letak Word besar tidak boleh membekukan jendela (uji 34.19a §6).
      const created = new DocxScrollViewer(host, {
        ...options,
        chartEx,
        mode: "worker",
        progressiveLayout: true,
        showTrackedChanges: true,
        background: "transparent",
        onVisiblePageChange: (_top, total, complete) => showPages(total, complete),
        // Tata letak bertahap: total akhir tidak dilaporkan `onVisiblePageChange` bila halaman terlihat tetap.
        onLayoutComplete: (error) => (error ? fail() : showPages(created.pageCount, true)),
      });
      viewer.current = created;
      await created.load(data);
      if (cancelled || stopped) return;
      if (created.partFailures.length) return fail();
      showPages(created.pageCount, created.layoutComplete);
      setScale(created.getScale());
      setReady(true);
    };
    const openSlides = async () => {
      const [{ PptxPresentation, PptxScrollViewer }, { chartEx }] = await Promise.all([import("@silurus/ooxml/pptx"), import("@silurus/ooxml/chart-ex")]);
      const data = await blob.arrayBuffer();
      if (cancelled) return;
      // Presentasi dimuat sendiri supaya kolom gambar kecil dan tampilan utama memakai satu salinan.
      const loaded = await PptxPresentation.load(data, { ...nativeOptions(), chartEx });
      if (cancelled) return loaded.destroy();
      presentation = loaded;
      const created = PptxScrollViewer.fromPresentation(host, loaded, {
        comments: true,
        enableHyperlinks: false,
        background: "transparent",
        onError: fail,
        onPartFailure: fail,
        onScaleChange: setScale,
        onVisibleSlideChange: (top) => !cancelled && !picked.current && setSlide(top),
      });
      viewer.current = created;
      if (created.partFailures.length) return fail();
      setDeck(loaded);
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
    void (kind === "docx" ? openDocument() : kind === "pptx" ? openSlides() : openSheet()).catch(fail);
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

  const scrolled = () => {
    picked.current = false;
  };
  const goToSlide = (index: number) => {
    picked.current = true;
    setSlide(index);
    viewer.current?.scrollToSlide?.(index);
  };

  if (tooLong?.blob === blob) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 bg-background p-6 text-center">
        <p className="max-w-sm text-body text-muted-foreground">{tooLong.message}</p>
        {openApp}
      </div>
    );
  }

  return (
    <div className="@container flex h-full min-h-[24rem] flex-col bg-background">
      <div className="flex min-h-0 flex-1">
        {deck && (
          <nav aria-label="Slides" className="w-40 shrink-0 space-y-1 overflow-y-auto border-r-[0.5px] border-border p-1.5 @max-[600px]:hidden">
            {Array.from({ length: deck.slideCount }, (_, index) => (
              <Thumbnail key={index} deck={deck} index={index} current={index === slide} onPick={goToSlide} />
            ))}
          </nav>
        )}
        <div ref={stage} data-testid="office-stage" onWheel={scrolled} onPointerDown={scrolled} onKeyDown={scrolled} className={`relative min-w-0 flex-1 overflow-hidden ${kind === "docx" || kind === "pptx" ? "bg-surface-2" : ""}`}>
          {!ready && (
            <div role="status" className="flex h-full items-center justify-center gap-2 text-body text-muted-foreground">
              <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
              Preparing Office preview…
            </div>
          )}
        </div>
      </div>
      <div className="flex min-h-9 shrink-0 items-center gap-2 border-t-[0.5px] border-border px-2 text-footnote text-muted-foreground">
        {kind === "pptx" && deck && (
          <>
            <Button variant="plain" size={24} square aria-label="Previous slide" disabled={slide <= 0} onClick={() => goToSlide(slide - 1)}>
              <ChevronLeft aria-hidden />
            </Button>
            <span className="min-w-20 text-center tabular-nums text-foreground">{`Slide ${slide + 1} of ${deck.slideCount}`}</span>
            <Button variant="plain" size={24} square aria-label="Next slide" disabled={slide >= deck.slideCount - 1} onClick={() => goToSlide(slide + 1)}>
              <ChevronRight aria-hidden />
            </Button>
          </>
        )}
        <div className="min-w-0 flex-1 overflow-x-auto">
          {kind === "docx" ? ready && `${pages.total}${pages.complete ? "" : "+"} ${pages.total === 1 && pages.complete ? "page" : "pages"}` : kind === "csv" ? `CSV · ${DELIMITER_NAMES[delimiter]} · UTF-8` : sheets.length > 0 && <SheetTabs names={sheets} index={sheet} onChange={goToSheet} />}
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
