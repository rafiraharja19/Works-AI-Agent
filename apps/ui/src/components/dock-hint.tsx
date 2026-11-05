import type { ComponentType } from "react";

/**
 * Pil petunjuk kecil di dock, di atas composer (14b R-dock, N14b-82). Hanya teks dan ikon; 14b.12 memakainya ulang untuk pesan kecil
 * pengganti toast.
 */
export function DockHint({ text, icon: Icon }: { text: string; icon: ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" }> }) {
  return (
    <div role="status" data-dock-hint="" className="mx-auto flex w-full max-w-(--chat-column-width) justify-center px-4 pb-2">
      <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-2 px-3 py-1 text-footnote text-foreground">
        <Icon className="icon-sm" aria-hidden="true" />
        {text}
      </span>
    </div>
  );
}
