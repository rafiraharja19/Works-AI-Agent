import { ExternalLink } from "lucide-react";
import { InspectorCard } from "@/components/inspector/session-rail";
import type { ChatMessage } from "@/lib/chat-store";
import { setHighlightedSource, useHighlightedSource } from "@/lib/source-highlight";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Kartu Sources (R-A17): sumber web dari jawaban terakhir yang punya sumber, menggantikan accordion di bawah jawaban. Disembunyikan bila tidak ada. */
export function SourcesCard({ messages }: { messages: ChatMessage[] }) {
  const { t } = useI18n();
  const highlighted = useHighlightedSource();
  const answer = [...messages].reverse().find((message) => message.role === "bot" && message.webSources?.length);
  const sources = answer?.webSources ?? [];
  if (sources.length === 0) return null;
  return (
    <InspectorCard title="Sources" summary={String(sources.length)}>
      <ul className="space-y-1">
        {sources.map((item, index) => (
          <li key={item.url}>
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              data-source={item.url}
              data-active={highlighted === item.url ? "" : undefined}
              onMouseEnter={() => setHighlightedSource(item.url)}
              onMouseLeave={() => setHighlightedSource(null)}
              onFocus={() => setHighlightedSource(item.url)}
              onBlur={() => setHighlightedSource(null)}
              className={cn(
                "flex min-h-8 items-center gap-2 rounded-md px-2 py-1 text-footnote transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                highlighted === item.url && "bg-accent/10 ring-1 ring-accent",
              )}
            >
              <img src={item.favicon} alt="" className="icon-sm shrink-0 rounded-sm" onError={(event) => (event.currentTarget.style.visibility = "hidden")} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold text-foreground">{item.title}</span>
                <span className="block truncate text-muted-foreground">
                  [{item.n ?? index + 1}] {item.domain}
                  {item.source_tier && item.source_tier !== "other" ? ` · ${t(`bot.webSourceTier.${item.source_tier}` as const)}` : ""}
                  {item.date_hint ? ` · ${t("bot.webSourceDate", { date: item.date_hint })}` : ""}
                </span>
              </span>
              <ExternalLink className="icon-sm shrink-0 text-muted-foreground" aria-hidden="true" />
            </a>
          </li>
        ))}
      </ul>
    </InspectorCard>
  );
}
