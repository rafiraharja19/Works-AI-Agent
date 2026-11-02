import { useId, useState } from "react";
import { BookOpen, ChevronDown, ChevronUp, ExternalLink } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import type { WebSource } from "@/lib/chat-sse";
import { UnstyledButton } from "@/components/ui/unstyled";

export function ChatWebSourcePanel({ sources }: { sources: WebSource[] }) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(true);
  const listId = useId();

  if (sources.length === 0) return null;

  return (
    <div className="rounded-xl border border-border bg-surface text-footnote">
      <UnstyledButton
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        aria-controls={listId}
        className="flex min-h-11 w-full items-center gap-1.5 rounded-lg px-3 py-2 text-body text-muted-foreground transition-colors hover:bg-surface-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <BookOpen className="size-4 shrink-0" aria-hidden="true" />
        <span className="flex-1 text-left">
          {t("bot.webSourcesToggle", { n: String(sources.length) })}
        </span>
        {expanded ? (
          <ChevronUp className="size-4 shrink-0" />
        ) : (
          <ChevronDown className="size-4 shrink-0" />
        )}
      </UnstyledButton>
      <ul
        id={listId}
        hidden={!expanded}
        className="divide-y divide-border border-t border-border px-3"
      >
        {sources.map((item) => (
          <li key={item.url}>
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-11 items-center justify-between gap-2 rounded-lg px-2 py-2 transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <span className="flex min-w-0 flex-1 items-center gap-2">
                <img
                  src={item.favicon}
                  alt=""
                  className="size-3.5 shrink-0 rounded-sm"
                  onError={(event) => {
                    event.currentTarget.style.visibility = "hidden";
                  }}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-foreground">{item.title}</span>
                  <span className="block truncate text-muted-foreground">
                    {item.n ? `[${item.n}] ` : ""}
                    {item.domain}
                    {item.source_tier && item.source_tier !== "other"
                      ? ` · ${t(`bot.webSourceTier.${item.source_tier}` as const)}`
                      : ""}
                    {item.date_hint ? ` · ${t("bot.webSourceDate", { date: item.date_hint })}` : ""}
                  </span>
                </span>
              </span>
              <ExternalLink
                className="size-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
