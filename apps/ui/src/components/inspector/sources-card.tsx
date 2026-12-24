import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { ExternalLink, Globe } from "lucide-react";
import { InspectorCard } from "@/components/inspector/session-rail";
import type { ChatMessage } from "@/lib/chat-store";
import type { WebSource } from "@/lib/chat-sse";
import { setHighlightedSource, useHighlightedSource, useSourceFocus } from "@/lib/source-highlight";
import { isSelectableAnswer, setSelectedAnswer, useSelectedAnswer } from "@/lib/source-answer";
import { openLink } from "@/lib/open-link";
import { loadLocalFavicon } from "@/lib/favicon-cache";
import { secretsApi } from "@/lib/settings-api";
import { UnstyledButton } from "@/components/ui/unstyled";
import { cn } from "@/lib/utils";

/** Pasangan latar/teks fallback favicon (mockup `.fav`), dipilih dari hash domain. */
const TINTS = [
  "bg-accent-soft text-accent",
  "bg-status-warning-bg text-status-warning-text",
  "bg-status-success-bg text-status-success-text",
  "bg-status-danger-bg text-status-danger-text",
  "bg-status-info-bg text-status-info-text",
] as const;

/** `date_hint` ISO (YYYY-MM-DD) -> "4 days ago" (mockup 6.5); nilai yang bukan tanggal ditampilkan apa adanya. */
export function sourceAge(dateHint: string, now = Date.now()): string {
  const time = Date.parse(dateHint);
  if (!Number.isFinite(time)) return dateHint;
  const days = Math.max(0, Math.floor((now - time) / 86_400_000));
  const unit = (n: number, name: string) => `${n} ${name}${n === 1 ? "" : "s"} ago`;
  if (days < 1) return "today";
  if (days < 7) return unit(days, "day");
  if (days < 30) return unit(Math.floor(days / 7), "week");
  if (days < 365) return unit(Math.floor(days / 30), "month");
  return unit(Math.floor(days / 365), "year");
}

function Favicon({ item }: { item: WebSource }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void loadLocalFavicon(item.favicon).then((url) => live && setSrc(url));
    return () => {
      live = false;
    };
  }, [item.favicon]);
  if (src) {
    return <img src={src} alt="" className="mt-px size-4 shrink-0 rounded" onError={() => setSrc(null)} />;
  }
  const hash = [...item.domain].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return (
    <span aria-hidden="true" className={cn("mt-px flex size-4 shrink-0 items-center justify-center rounded text-caption uppercase", TINTS[hash % TINTS.length])}>
      {item.domain.charAt(0)}
    </span>
  );
}

/** Teks kosong (P10): kunci pencarian web kosong -> jelaskan dan tawarkan aksi ke Settings › Models & keys; selain itu teks bawaan. */
function useSearchOff() {
  const keys = useQuery({ queryKey: ["secrets"], queryFn: secretsApi.list });
  const tavily = keys.data?.secrets.find((secret) => secret.name === "tavily_api_key");
  return tavily !== undefined && tavily.source === "none";
}

function EmptySources({ off }: { off: boolean }) {
  const navigate = useNavigate();
  return (
    <div className="-mx-3 border-t-[0.5px] border-border px-3 pt-1.5 text-footnote text-muted-foreground">
      <p>{off ? "Web search is off. Add a search key to see sources here." : "No sources for this answer"}</p>
      {off ? (
        <UnstyledButton type="button" className="mt-0.5 rounded-control text-footnote text-accent-link outline-none hover:underline" onClick={() => void navigate({ to: "/settings", search: { section: "models", at: "keys" } })}>
          Add search key
        </UnstyledButton>
      ) : null}
    </div>
  );
}

/** Kartu Sources (R-A17, 14b 6.5): sumber web dari jawaban terpilih di kolom chat; bawaannya jawaban terbaru. Tampil selama ada jawaban. */
export function SourcesCard({ messages }: { messages: ChatMessage[] }) {
  const highlighted = useHighlightedSource();
  const selectedId = useSelectedAnswer();
  const focus = useSourceFocus();
  const listRef = useRef<HTMLUListElement>(null);
  const off = useSearchOff();
  const answers = messages.filter(isSelectableAnswer);
  // Jawaban baru (atau percakapan lain) mengembalikan pilihan ke yang terbaru.
  const latestId = answers.at(-1)?.id;
  useEffect(() => setSelectedAnswer(latestId ?? null), [latestId]);
  // Klik sitasi: pilih jawaban yang memuat sumber itu (terpilih dulu, lalu yang terbaru), lalu gulir ke barisnya.
  const seq = focus?.seq;
  useEffect(() => {
    if (!focus) return;
    const has = (m: ChatMessage) => m.webSources?.some((w) => w.url === focus.url);
    const target = [answers.find((m) => m.id === selectedId), ...[...answers].reverse()].find((m) => m && has(m));
    if (target) setSelectedAnswer(target.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hanya saat permintaan baru
  }, [seq]);
  useEffect(() => {
    if (!focus) return;
    // Tunggu render daftar sebelum menggulir.
    const id = setTimeout(() => {
      const row = [...(listRef.current?.querySelectorAll<HTMLElement>("[data-source]") ?? [])].find((el) => el.dataset.source === focus.url);
      row?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }, 80);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hanya saat permintaan baru
  }, [seq]);
  // C-05: kartu kosong disembunyikan; tanpa sumber di jawaban mana pun hanya tampil bila pencarian web mati (ada aksinya).
  if (answers.length === 0 || (!off && !answers.some((message) => (message.webSources?.length ?? 0) > 0))) return null;
  const found = answers.findIndex((message) => message.id === selectedId);
  const current = found >= 0 ? found : answers.length - 1;
  const sources = answers[current]!.webSources ?? [];
  const subtitle = current === answers.length - 1 ? "For latest answer" : `Answer ${String(current + 1)} of ${String(answers.length)}`;
  return (
    <InspectorCard title="Sources" icon={Globe} summary={String(sources.length)} defaultOpen key={seq}>
      <p data-sources-for="" className="pb-1.5 text-caption text-muted-foreground">
        {subtitle}
      </p>
      {sources.length === 0 ? (
        <EmptySources off={off} />
      ) : (
        <ul ref={listRef} className="-mx-3 -mb-2.5">
          {sources.map((item, position) => (
            <li key={item.url}>
              <a
                href={item.url}
                rel="noopener noreferrer"
                onClick={(event) => {
                  event.preventDefault();
                  void openLink(item.url, { source: "sources-card", click: event });
                }}
                onAuxClick={(event) => {
                  if (event.button !== 1) return;
                  event.preventDefault();
                  void openLink(item.url, { source: "sources-card", click: event });
                }}
                data-source={item.url}
                data-active={highlighted === item.url ? "" : undefined}
                onMouseEnter={() => setHighlightedSource(item.url)}
                onMouseLeave={() => setHighlightedSource(null)}
                onFocus={() => setHighlightedSource(item.url)}
                onBlur={() => setHighlightedSource(null)}
                className={cn("flex gap-2 border-t-[0.5px] border-border px-2.5 py-1.5 text-footnote text-inherit no-underline transition-colors duration-(--duration-fast) hover:bg-surface", highlighted === item.url && "bg-accent-soft")}
              >
                <Favicon item={item} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-foreground">{item.title}</span>
                  <span className="block truncate text-caption text-muted-foreground">
                    [{item.n ?? position + 1}] {item.domain}
                    {item.date_hint ? ` · ${sourceAge(item.date_hint)}` : ""}
                  </span>
                </span>
                {item.source_tier === "official" ? <span className="self-center rounded-full bg-status-success-bg px-[5px] text-caption text-status-success-text">Official</span> : null}
                <ExternalLink className="icon-sm shrink-0 self-center text-muted-foreground" aria-hidden="true" />
              </a>
            </li>
          ))}
        </ul>
      )}
    </InspectorCard>
  );
}
