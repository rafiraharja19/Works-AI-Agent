import type { WebSource } from "@/lib/chat-sse";
import { focusSource, setHighlightedSource, useHighlightedSource } from "@/lib/source-highlight";
import { UnstyledButton } from "@/components/ui/unstyled";
import { cn } from "@/lib/utils";

/** Sitasi sebaris `.cite` (mockup 14b): nomor kecil. Hover/fokus menyorot baris di kartu Sources; klik membuka rail, kartu, dan menggulir ke sumber N. Tautan keluar ada di baris kartu. */
export function CitationChip({ source, num }: { source: WebSource; num: number | string }) {
  const active = useHighlightedSource() === source.url;
  return (
    <UnstyledButton
      type="button"
      title={source.title}
      aria-label={`${num}. ${source.title} (${source.domain})`}
      data-cite={source.url}
      data-active={active ? "" : undefined}
      onClick={() => focusSource(source.url)}
      onMouseEnter={() => setHighlightedSource(source.url)}
      onMouseLeave={() => setHighlightedSource(null)}
      onFocus={() => setHighlightedSource(source.url)}
      onBlur={() => setHighlightedSource(null)}
      className={cn(
        "relative mx-px inline-flex h-4 min-w-4 cursor-pointer before:absolute before:-inset-1 before:content-['']  items-center justify-center rounded border-hairline bg-surface px-1 align-[2px] font-sans text-caption leading-none text-muted-foreground transition-colors duration-(--duration-fast) hover:border-accent hover:bg-accent-soft hover:text-accent-link",
        active && "border-accent bg-accent-soft text-accent-link",
      )}
    >
      {num}
    </UnstyledButton>
  );
}
