import { useId, useState } from "react";
import { Link } from "@tanstack/react-router";
import { BookOpen, ChevronDown, ChevronUp, ExternalLink } from "lucide-react";
import { useI18n, type Translate } from "@/lib/i18n";
import { categoryMeta, isEventCategory } from "@/lib/works-data";
import type { SourceItem } from "@/lib/chat-sse";
import { setChatOpen } from "@/lib/chat-store";

function categoryLabel(category: string | null, t: Translate): string {
  if (!category) return "";
  if (isEventCategory(category)) return t(categoryMeta[category].labelKey);
  return category;
}

export function ChatSourcePanel({ sources }: { sources: SourceItem[] }) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const listId = useId();

  if (sources.length === 0) return null;

  return (
    <div className="rounded-xl border border-border bg-card text-xs">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        aria-controls={listId}
        className="flex min-h-11 w-full items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <BookOpen className="size-4 shrink-0" aria-hidden="true" />
        <span className="flex-1 text-left">
          {t("bot.sourcesToggle", { n: String(sources.length) })}
        </span>
        {expanded ? (
          <ChevronUp className="size-4 shrink-0" />
        ) : (
          <ChevronDown className="size-4 shrink-0" />
        )}
      </button>
      <ul
        id={listId}
        hidden={!expanded}
        className="divide-y divide-border border-t border-border px-3"
      >
        {sources.map((item) => (
          <li key={item.id}>
            <Link
              to="/dashboard"
              search={{ open_agenda_id: item.id }}
              onClick={() => setChatOpen(false)}
              className="flex min-h-11 items-center justify-between gap-2 rounded-lg px-2 py-2 transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-foreground">{item.title}</span>
                <span className="block truncate text-muted-foreground">
                  {[
                    categoryLabel(item.category, t),
                    item.course,
                    item.day_label ? `${item.day_label} ${item.date_label ?? ""}`.trim() : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
              <ExternalLink
                className="size-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
