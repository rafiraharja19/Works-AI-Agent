import type { WebSource } from "@/lib/chat-sse";
import { setHighlightedSource, useHighlightedSource } from "@/lib/source-highlight";
import { cn } from "@/lib/utils";

/** Chip sitasi sebaris berupa nomor kotak kecil (mockup `sources`); nama domain ada di title/aria-label. Membuka sumber dan menyorot barisnya di kartu Sources saat disorot atau difokus (dan sebaliknya). */
export function CitationChip({ source, num }: { source: WebSource; num: number | string }) {
  const active = useHighlightedSource() === source.url;
  return (
    <a
      href={source.url}
      target="_blank"
      rel="noopener noreferrer"
      title={source.title}
      aria-label={`${num}. ${source.title} (${source.domain})`}
      data-cite={source.url}
      data-active={active ? "" : undefined}
      onMouseEnter={() => setHighlightedSource(source.url)}
      onMouseLeave={() => setHighlightedSource(null)}
      onFocus={() => setHighlightedSource(source.url)}
      onBlur={() => setHighlightedSource(null)}
      className={cn(
        "mx-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded border border-border bg-surface-2 px-1 align-middle text-caption leading-none font-semibold text-muted-foreground tabular-nums no-underline! transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-background",
        active && "border-accent bg-accent text-accent-foreground",
      )}
    >
      {num}
    </a>
  );
}
