import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, Eye, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { CODE_HEADER_BG } from "@/lib/code-surface";
import { type PreviewKind, withPreviewCsp } from "@/lib/code-block-meta";
import { FRAME_HTML_MARKER, FRAME_READY_MARKER, webappFrameSrc } from "@/lib/webapp-frame";

/** Permukaan kode punya warna sendiri (`--code-bg`/`--code-fg`, berbeda dari latar halaman), jadi Button plain memakai `--code-fg`. */
const PLAIN_ON_CODE = "font-medium text-[var(--code-fg)] hover:bg-[var(--code-fg)]/10 active:bg-[var(--code-fg)]/15 [&_svg]:icon-sm";

const CAPTION = "Runs isolated without internet access; external resources (images, fonts, CDN scripts) are not loaded.";

const ESCAPE_MARKER = "__works_preview_escape__";

/** Keydown di dalam frame (origin opak) tidak sampai ke app, jadi Esc diteruskan ke induk. Capture di window: jalan sebelum skrip dokumen. */
const ESCAPE_BRIDGE_SCRIPT = `<script>window.addEventListener("keydown", function (event) {
  if (event.key === "Escape") window.parent.postMessage({ source: "${ESCAPE_MARKER}" }, "*");
}, true);</script>`;

function HtmlFrame({ html, onEscape }: { html: string; onEscape?: () => void }) {
  const ref = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    function onMessage(event: MessageEvent) {
      const frame = ref.current?.contentWindow;
      // Origin frame opak ("null"): pengirim divalidasi lewat source.
      if (!frame || event.source !== frame) return;
      const source = (event.data as { source?: unknown } | null)?.source;
      if (source === FRAME_READY_MARKER) frame.postMessage({ source: FRAME_HTML_MARKER, html }, "*");
      else if (source === ESCAPE_MARKER) onEscape?.();
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [html, onEscape]);

  return (
    <iframe
      ref={ref}
      title="Preview"
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      src={webappFrameSrc()}
      className="block size-full border-0 bg-paper"
    />
  );
}

/** Satu-satunya tempat pratinjau dirender: panel dan dialog "Open" memakai isolasi yang sama. */
function PreviewFrame({ kind, src, imageClass, onEscape }: { kind: PreviewKind; src: string; imageClass: string; onEscape?: () => void }) {
  return kind === "html" ? (
    // key: webapp-frame hanya menerima HTML sekali, jadi isi baru butuh frame baru.
    <HtmlFrame key={src} html={src} onEscape={onEscape} />
  ) : (
    <img src={src} alt="SVG image preview" className={`mx-auto block max-w-full p-3 ${imageClass}`} />
  );
}

/**
 * Phase 211: pratinjau HTML/SVG dari code block, hanya atas klik pengguna.
 * - HTML: iframe /webapp-frame.html `sandbox="allow-scripts"` tanpa allow-same-origin (origin opak, tidak bisa membaca sesi Works),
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
  const [open, setOpen] = useState(false);
  const htmlDoc = useMemo(() => (kind === "html" ? withPreviewCsp(code, ESCAPE_BRIDGE_SCRIPT) : ""), [kind, code]);
  const svgSrc = useMemo(
    () =>
      kind === "svg" ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(code.trim())}` : "",
    [kind, code],
  );

  const src = kind === "html" ? htmlDoc : svgSrc;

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
        <span className="flex items-center gap-2">
          {kind === "html" && (
            <Button variant="plain" size="sm" className={PLAIN_ON_CODE} onClick={() => setReloadKey((n) => n + 1)}>
              <RotateCcw aria-hidden />
              <span className="hidden sm:inline">Reload</span>
            </Button>
          )}
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button variant="plain" size="sm" className={PLAIN_ON_CODE} aria-label="Open" title="Open large preview">
                <ArrowUpRight aria-hidden />
                <span className="hidden sm:inline">Open</span>
              </Button>
            </DialogTrigger>
            <DialogContent
              className="flex h-[85vh] w-[calc(100vw-2rem)] max-w-5xl flex-col gap-0 overflow-hidden p-0"
              // Fokus ke dialog, bukan ke iframe, agar Esc langsung bekerja.
              onOpenAutoFocus={(event) => {
                event.preventDefault();
                (event.currentTarget as HTMLElement).focus();
              }}
            >
              <div className="border-b border-border py-3 pl-4 pr-14">
                <DialogTitle>Preview</DialogTitle>
                <DialogDescription className="mt-1 text-caption">{CAPTION}</DialogDescription>
              </div>
              <div className="min-h-0 flex-1 overflow-auto bg-paper">
                <PreviewFrame kind={kind} src={src} imageClass="max-h-full" onEscape={() => setOpen(false)} />
              </div>
            </DialogContent>
          </Dialog>
          <Button variant="plain" size="sm" className={PLAIN_ON_CODE} onClick={onClose} aria-label="Close preview" title="Close preview">
            <X aria-hidden />
          </Button>
        </span>
      </div>
      <div
        className="bg-paper p-0"
        style={{ resize: "vertical", overflow: "auto", height: kind === "html" ? 360 : "auto" }}
      >
        <PreviewFrame key={reloadKey} kind={kind} src={src} imageClass="max-h-96" />
      </div>
      <p className="bg-[var(--code-bg)] px-3.5 py-1.5 text-caption text-[var(--code-fg)]/70">
        {CAPTION}
      </p>
    </section>
  );
}
