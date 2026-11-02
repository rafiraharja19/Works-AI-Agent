import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Brain, LoaderCircle, Search } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { loadConversation } from "@/lib/chat-store";
import { NOTIFICATION_FOCUS_EVENT } from "@/lib/chat-notifications";
import {
  listConversations,
  type ConversationRow,
  type ConversationTitleMatch,
  type MessageContentMatch,
  searchConversationTitles,
  searchMessageContents,
} from "@/lib/conversations";
import { memoryApi, type Memory } from "@/lib/knowledge-api";
import { useI18n } from "@/lib/i18n";
import { UnstyledButton } from "@/components/ui/unstyled";

type SearchEntry = {
  /** `memory`: hasil dari memori agent (membuka Knowledge); bawaan percakapan. */
  kind?: "conversation" | "memory";
  conversationId: string;
  title: string | null;
  content?: string;
  messageId?: string;
  date: string;
  archived: boolean;
};

function highlightMatch(value: string, query: string) {
  const needle = query.trim();
  if (!needle) return value;
  const escapedNeedle = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts = value.split(new RegExp(`(${escapedNeedle})`, "gi"));
  return parts.map((part, index) =>
    part.toLocaleLowerCase() === needle.toLocaleLowerCase() ? (
      <mark key={index} className="rounded-sm bg-accent/25 px-0.5 text-foreground">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

function relativeDate(date: string, lang: "id" | "en") {
  const difference = new Date(date).getTime() - Date.now();
  const units: Array<[Intl.RelativeTimeFormatUnit, number]> = [
    ["year", 365 * 24 * 60 * 60 * 1000],
    ["month", 30 * 24 * 60 * 60 * 1000],
    ["week", 7 * 24 * 60 * 60 * 1000],
    ["day", 24 * 60 * 60 * 1000],
    ["hour", 60 * 60 * 1000],
    ["minute", 60 * 1000],
  ];
  const [unit, milliseconds] = units.find(([, value]) => Math.abs(difference) >= value) ?? [
    "minute",
    60 * 1000,
  ];
  return new Intl.RelativeTimeFormat(lang === "id" ? "id-ID" : "en-US", { numeric: "auto" }).format(
    Math.round(difference / milliseconds),
    unit,
  );
}

function asRecentEntry(conversation: ConversationRow): SearchEntry {
  return {
    conversationId: conversation.id,
    title: conversation.title,
    date: conversation.last_message_at ?? conversation.updated_at,
    archived: conversation.archived,
  };
}

export function ChatHistorySearchModal({
  open,
  onOpenChange,
  searchFns,
  onSelect = loadConversation,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect?: (id: string, messageId?: string) => Promise<void>;
  /** Injeksi pencarian untuk fixture dev; produksi memakai backend lokal. */
  searchFns?: {
    titles: typeof searchConversationTitles;
    contents: typeof searchMessageContents;
    recent?: (limit: number) => Promise<ConversationRow[]>;
    memories?: (query: string) => Promise<Memory[]>;
  };
}) {
  const { lang, t } = useI18n();
  const [query, setQuery] = useState("");
  const [titleResults, setTitleResults] = useState<ConversationTitleMatch[]>([]);
  const [contentResults, setContentResults] = useState<MessageContentMatch[]>([]);
  const [recentResults, setRecentResults] = useState<ConversationRow[]>([]);
  const [memoryResults, setMemoryResults] = useState<Memory[]>([]);
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [retryToken, setRetryToken] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setTitleResults([]);
    setContentResults([]);
    setRecentResults([]);
    setMemoryResults([]);
    setLoading(false);
    setError(false);
    setActiveIndex(0);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    let cancelled = false;
    const timeout = window.setTimeout(
      () => {
        setLoading(true);
        setError(false);
        const titles = searchFns?.titles ?? searchConversationTitles;
        const contents = searchFns?.contents ?? searchMessageContents;
        const recent = searchFns?.recent ?? listConversations;
        const memories = searchFns?.memories ?? memoryApi.search; // gagal memori tidak menggagalkan hasil percakapan
        const request = trimmed
          ? Promise.all([titles(trimmed), contents(trimmed), memories(trimmed).catch(() => [] as Memory[])]).then(([titles, contents, memories]) => ({
              titles,
              contents,
              recent: [],
              memories,
            }))
          : recent(5).then((recent) => ({ titles: [], contents: [], recent, memories: [] as Memory[] }));
        void request
          .then((results) => {
            if (cancelled) return;
            setTitleResults(results.titles);
            setContentResults(results.contents);
            setRecentResults(results.recent);
            setMemoryResults(results.memories);
          })
          .catch(() => {
            if (cancelled) return;
            setTitleResults([]);
            setContentResults([]);
            setRecentResults([]);
            setMemoryResults([]);
            setError(true);
          })
          .finally(() => {
            if (!cancelled) setLoading(false);
          });
      },
      trimmed ? 300 : 0,
    );

    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, [open, query, retryToken, searchFns]);

  const results = useMemo<SearchEntry[]>(() => {
    if (!query.trim()) return recentResults.map(asRecentEntry);
    const grouped = new Map<string, SearchEntry>();
    for (const result of titleResults) {
      grouped.set(result.conversationId, {
        conversationId: result.conversationId,
        title: result.title,
        date: result.updatedAt,
        archived: result.archived,
      });
    }
    for (const result of contentResults) {
      const existing = grouped.get(result.conversationId);
      if (existing?.content) continue;
      grouped.set(result.conversationId, {
        conversationId: result.conversationId,
        title: existing?.title ?? result.title,
        content: result.content,
        messageId: result.messageId,
        date: existing?.date ?? result.createdAt,
        archived: result.archived,
      });
    }
    const memoryEntries: SearchEntry[] = memoryResults.map((memory) => ({
      kind: "memory",
      conversationId: `memory:${memory.id}`,
      title: null,
      content: memory.content,
      date: memory.last_used_at ?? memory.created_at,
      archived: false,
    }));
    return [...grouped.values(), ...memoryEntries];
  }, [contentResults, memoryResults, query, recentResults, titleResults]);

  useEffect(() => {
    setActiveIndex((index) => Math.min(index, Math.max(results.length - 1, 0)));
  }, [results.length]);

  const handleSelect = async (result: SearchEntry) => {
    if (result.kind === "memory") {
      onOpenChange(false);
      void navigate({ to: "/knowledge", search: { tab: "memory" } });
      return;
    }
    await onSelect(result.conversationId, result.messageId);
    onOpenChange(false);
    if (!result.messageId) return;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        window.dispatchEvent(
          new CustomEvent(NOTIFICATION_FOCUS_EVENT, { detail: { messageId: result.messageId } }),
        );
      });
    });
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!results.length) return;
      setActiveIndex(
        (index) => (index + (event.key === "ArrowDown" ? 1 : -1) + results.length) % results.length,
      );
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const selected = results[activeIndex];
      if (selected) void handleSelect(selected);
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      onOpenChange(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[80vh] overflow-y-auto">
        <DialogTitle>{t("bot.historySearchModalTitle")}</DialogTitle>
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 icon-sm -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={t("bot.historySearchPlaceholder")}
            aria-label={t("bot.historySearchPlaceholder")}
            aria-controls="history-search-results"
            aria-activedescendant={
              results[activeIndex] ? `history-search-option-${activeIndex}` : undefined
            }
            className="min-h-10 w-full rounded-lg border border-border bg-background py-1.5 pl-8 pr-2.5 text-body text-foreground placeholder:text-muted-foreground transition-colors focus:border-accent"
          />
        </div>
        {loading ? (
          <p
            className="flex items-center justify-center gap-2 py-6 font-mono text-footnote text-muted-foreground"
            role="status"
          >
            <LoaderCircle
              className="size-4 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
            {t("bot.historySearchLoading")}
          </p>
        ) : error ? (
          <div role="alert" className="space-y-3 py-6 text-center">
            <p className="font-mono text-footnote text-destructive-text">{t("bot.historySearchError")}</p>
            <UnstyledButton
              type="button"
              onClick={() => setRetryToken((token) => token + 1)}
              className="rounded-lg border border-border px-3 py-1.5 text-footnote font-semibold text-foreground transition-colors hover:border-accent hover:bg-accent/10"
            >
              {t("bot.historySearchRetry")}
            </UnstyledButton>
          </div>
        ) : results.length === 0 ? (
          <p className="py-6 text-center font-mono text-footnote text-muted-foreground">
            {query.trim() ? t("bot.historyNoResults") : t("bot.historyNoRecent")}
          </p>
        ) : (
          <div
            id="history-search-results"
            role="listbox"
            aria-label={t("bot.historySearchResults")}
            className="space-y-1"
          >
            {results.map((result, index) => (
              <UnstyledButton
                key={result.conversationId}
                id={`history-search-option-${index}`}
                type="button"
                role="option"
                aria-selected={index === activeIndex}
                onMouseMove={() => setActiveIndex(index)}
                onClick={() => void handleSelect(result)}
                className={`w-full rounded-lg px-3 py-2 text-left transition-colors ${
                  index === activeIndex ? "bg-surface-2" : "hover:bg-surface-2"
                }`}
              >
                <span className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate text-body font-semibold text-foreground">
                    {result.kind === "memory" ? (
                      <span className="inline-flex items-center gap-1.5">
                        <Brain className="icon-sm shrink-0 text-muted-foreground" aria-hidden="true" />
                        Memory
                      </span>
                    ) : (
                      highlightMatch(result.title || t("bot.newChatTitle"), query)
                    )}
                    {result.archived && (
                      <span className="ml-2 rounded border border-border px-1.5 text-footnote text-muted-foreground">
                        {t("bot.archivedBadge")}
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 text-footnote text-muted-foreground">
                    {relativeDate(result.date, lang)}
                  </span>
                </span>
                {result.content && (
                  <span className="line-clamp-2 mt-1 block text-footnote text-muted-foreground">
                    {highlightMatch(result.content, query)}
                  </span>
                )}
              </UnstyledButton>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
