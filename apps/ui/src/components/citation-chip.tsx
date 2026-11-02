import type { WebSource } from "@/lib/chat-sse";
import { setHighlightedSource, useHighlightedSource } from "@/lib/source-highlight";
import { cn } from "@/lib/utils";

/** Chip sitasi sebaris `[n]`: membuka sumber dan menyorot barisnya di kartu Sources saat disorot atau difokus (dan sebaliknya). */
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
        "mx-0.5 inline-flex min-h-4 items-center gap-0.5 rounded border border-border bg-surface-2 px-1 py-0 align-middle text-caption leading-none font-semibold text-muted-foreground no-underline! transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-background",
        active && "border-accent bg-accent text-accent-foreground",
      )}
    >
      {source.favicon ? <img src={source.favicon} alt="" className="size-2.5 shrink-0 rounded-sm" /> : null}
      <span className="max-w-[6rem] truncate">{source.domain}</span>
    </a>
  );
}
