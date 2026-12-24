/** Penampil yang dipakai bersama modal pratinjau dan tab berkas. CSV memakai `ChatTablePreview`, Office `ChatOfficePreview`. */
import { ChatMarkdown, type MarkdownDoc } from "@/components/chat-markdown";
import { CodeSelectionMenu } from "@/components/code-selection-menu";
import { CodeView } from "@/components/code-view";
import { normalizeCodeLanguage } from "@/lib/code-block-meta";
import { cn } from "@/lib/utils";

const CARD = "mx-auto w-full max-w-(--chat-column-width) rounded-lg border-hairline";

/** Modal selalu membungkus baris; tab berkas mengikuti "Word wrap" (mati: kode melebar, isi tab yang digulir ke samping). */
type ViewerProps = { text: string; name: string; lineNumbers: boolean; className?: string; highlightLines?: readonly number[]; wrap?: boolean };

const UNWRAPPED = "w-max min-w-full";
// Baris kosong tepat sesudah `---` pertama berarti garis pemisah, bukan front matter.
const FRONT_MATTER = /^\uFEFF?---[ \t]*\r?\n(?!\r?\n)([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

/** `frontMatter` kosong: teks dirender apa adanya (modal). `false` menyembunyikannya, `true` menampilkannya dalam kotak. */
export function MarkdownViewer({ text, name, lineNumbers, source, className, highlightLines, wrap = true, doc, frontMatter }: ViewerProps & { source: boolean; doc?: MarkdownDoc; frontMatter?: boolean }) {
  if (source) {
    return (
      <CodeView
        code={text.replace(/\n$/, "")}
        language="markdown"
        lineNumbers={lineNumbers}
        highlightLines={highlightLines}
        wrap={wrap}
        label={name}
        className={cn(CARD, className, !wrap && UNWRAPPED)}
      />
    );
  }
  const matter = frontMatter === undefined ? null : FRONT_MATTER.exec(text);
  return (
    <article className={cn(CARD, "bg-background p-5", className)}>
      {matter && frontMatter && (
        <div data-front-matter="" className="mb-4.5 rounded-lg border-hairline-strong px-3.5 py-2 font-mono text-footnote whitespace-pre-wrap wrap-anywhere text-muted-foreground">
          {matter[1]}
        </div>
      )}
      <ChatMarkdown fileLinks={false} doc={doc} text={matter ? text.slice(matter[0].length) : text} />
    </article>
  );
}

export function CodeViewer({ text, name, lineNumbers, className, highlightLines, wrap = true }: ViewerProps) {
  return (
    <CodeSelectionMenu name={name}>
      <CodeView
        code={text.replace(/\n$/, "")}
        language={normalizeCodeLanguage(name.includes(".") ? name.split(".").pop() : undefined)}
        lineNumbers={lineNumbers}
        highlightLines={highlightLines}
        wrap={wrap}
        label={name}
        className={cn(CARD, className, !wrap && UNWRAPPED)}
      />
    </CodeSelectionMenu>
  );
}

export const ZOOM_STEPS = [25, 50, 75, 100, 125, 150, 200, 300] as const;

type ImageProps = {
  src: string;
  alt: string;
  /** Kosong = pas jendela. Modal memberi persen lebar jendela, tab memberi piksel asli kali zoom. */
  width?: string;
  onSize?: (size: { w: number; h: number }) => void;
  onError?: () => void;
  className?: string;
};

export function ImageViewer({ src, alt, width, onSize, onError, className }: ImageProps) {
  return (
    <div className={cn("flex min-h-full items-center justify-center rounded-lg border-hairline bg-background p-4", className)}>
      <img
        src={src}
        alt={alt}
        onLoad={(event) => {
          const { naturalWidth, naturalHeight } = event.currentTarget;
          if (naturalWidth && naturalHeight) onSize?.({ w: naturalWidth, h: naturalHeight });
        }}
        onError={onError}
        style={width === undefined ? undefined : { width, maxWidth: "none" }}
        className={width === undefined ? "max-h-full max-w-full rounded object-contain" : "h-auto rounded object-contain"}
      />
    </div>
  );
}

/**
 * Penampil PDF bawaan Chromium: halaman dan zoom ada di bilahnya sendiri. Di Electron, JavaScript di dalam PDF tidak
 * berjalan, dan tautan hanya bereaksi bila diklik (lalu disaring `will-navigate` di proses utama).
 */
export function PdfViewer({ url, page, title, className }: { url: string; page: number; title: string; className?: string }) {
  return (
    <iframe
      key={`${url}#page=${page}`}
      src={`${url}#page=${page}`}
      title={title}
      className={cn("h-full min-h-[24rem] w-full rounded-lg border-hairline bg-paper", className)}
    />
  );
}
