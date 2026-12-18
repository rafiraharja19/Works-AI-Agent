// Adapted from Orca (stablyai/orca, MIT, Copyright (c) 2026 Lovecast Inc.): browser-pane/new-tab/browser-new-tab-tile.tsx.
// JSX structure and Tailwind classes follow the Orca source; Orca-only tokens are mapped to Works tokens (see docs/status/fase-34-7c-new-tab-orca.md).
import { Check, X } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { UnstyledButton } from "@/components/ui/unstyled";
import { SiteFavicon } from "@/components/browser/site-favicon";
import type { SuggestedSite } from "@/lib/browser/suggest";

const STATUS_LABEL: Record<SuggestedSite["status"], string> = { open: "Open in another tab", visited: "Visited before", mentioned: "Mentioned in this chat" };

/** Site icon = favicon from the local backend (no cookies, no agent partition), host initial as fallback. Badge only for real signals: open tab (check) and chat link (dot). */
export function SuggestedTile({ site, onOpen, onRemove }: { site: SuggestedSite; onOpen: (url: string) => void; onRemove?: (site: SuggestedSite) => void }) {
  const initial = (site.host || site.label).charAt(0).toUpperCase() || "?";
  return (
    <li className="group/tile relative min-w-0">
      <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <UnstyledButton
            type="button"
            data-suggested-site={site.host}
            aria-label={`Open ${site.label} (${STATUS_LABEL[site.status]})`}
            className="flex h-24 w-full min-w-0 flex-col items-center justify-center gap-3 rounded-2xl px-2 outline-none hover:bg-surface-2 focus-visible:bg-surface-2 @md:h-28 @md:gap-3.5"
            onClick={() => onOpen(site.url)}
          >
            <span aria-hidden="true" className="relative grid size-8 place-items-center rounded-lg bg-surface-2 text-body font-semibold text-muted-foreground group-hover/tile:bg-background">
              <SiteFavicon url={site.url} className="size-5 rounded-sm" fallback={initial} />
              {site.status === "open" ? (
                <span data-suggested-badge="open" className="absolute -bottom-1 -right-1 grid size-4 place-items-center rounded-full bg-success text-background"><Check className="icon-sm" /></span>
              ) : null}
              {site.status === "mentioned" ? <span data-suggested-badge="mentioned" className="absolute -bottom-0.5 -right-0.5 size-2 rounded-full bg-accent-link" /> : null}
            </span>
            <span className="max-w-full truncate text-body text-foreground">{site.label}</span>
          </UnstyledButton>
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={4}>
          {/* Local tooltip only: the full URL never goes into aria-label or logs (Orca: `title · url`). */}
          {site.label} · {site.url}
        </TooltipContent>
      </Tooltip>
      </TooltipProvider>
      {site.historyId && onRemove ? (
        <UnstyledButton
          type="button"
          data-suggested-remove=""
          aria-label={`Remove ${site.label} from history`}
          onClick={() => onRemove(site)}
          className="absolute right-1.5 top-1.5 grid size-6 place-items-center rounded-full border border-border bg-popover text-muted-foreground opacity-0 outline-none hover:text-foreground focus-visible:opacity-100 group-focus-within/tile:opacity-100 group-hover/tile:opacity-100"
        >
          <X className="icon-sm" aria-hidden="true" />
        </UnstyledButton>
      ) : null}
    </li>
  );
}
