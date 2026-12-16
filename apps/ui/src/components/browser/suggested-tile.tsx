// Layout adapted from Orca (stablyai/orca, MIT, Copyright (c) 2026 Lovecast Inc.):
// browser-pane/new-tab/browser-new-tab-tile.tsx. Re-implemented with Works kit and tokens; no source copied.
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { UnstyledButton } from "@/components/ui/unstyled";
import type { SuggestedSite } from "@/lib/browser/suggest";

const STATUS_LABEL: Record<SuggestedSite["status"], string> = { open: "Open in another tab", visited: "Visited before", mentioned: "Mentioned in this chat" };

/** Ikon situs = inisial host (tanpa permintaan favicon keluar). Lencana hanya untuk sinyal nyata: tab terbuka (centang) dan tautan percakapan (titik). */
export function SuggestedTile({ site, onOpen, onRemove }: { site: SuggestedSite; onOpen: (url: string) => void; onRemove?: (id: string) => void }) {
  const initial = (site.host || site.label).charAt(0).toUpperCase() || "?";
  return (
    <li className="group/tile relative min-w-0">
      <UnstyledButton
        type="button"
        data-suggested-site={site.host}
        aria-label={`Open ${site.label} (${STATUS_LABEL[site.status]})`}
        className="flex w-full min-w-0 flex-col items-center gap-1 rounded-lg p-2 hover:bg-surface-2"
        onClick={() => onOpen(site.url)}
      >
        <span className="relative flex size-10 items-center justify-center rounded-lg border-hairline bg-surface-2 text-callout font-semibold text-muted-foreground">
          <span aria-hidden="true">{initial}</span>
          {site.status === "open" ? (
            <span data-suggested-badge="open" aria-hidden="true" className="absolute -bottom-1 -right-1 flex size-4 items-center justify-center rounded-full bg-success text-background"><Check className="icon-sm" /></span>
          ) : null}
          {site.status === "mentioned" ? <span data-suggested-badge="mentioned" aria-hidden="true" className="absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full border-hairline bg-accent-link" /> : null}
        </span>
        <span className="w-full truncate text-center text-footnote text-foreground">{site.label}</span>
      </UnstyledButton>
      {site.historyId && onRemove ? (
        <Button
          variant="plain"
          size={24}
          square
          data-suggested-remove={site.host}
          aria-label={`Remove ${site.label} from history`}
          className="absolute right-1 top-1 opacity-0 transition-opacity group-hover/tile:opacity-100 focus-visible:opacity-100"
          onClick={() => onRemove(site.historyId as string)}
        >
          <X className="icon-sm" aria-hidden="true" />
        </Button>
      ) : null}
    </li>
  );
}
