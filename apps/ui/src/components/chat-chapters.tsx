import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Bookmark, ChevronDown } from "lucide-react";
import { apiJson } from "@/lib/api";
import { notify } from "@/lib/notify";
import { UnstyledButton } from "@/components/ui/unstyled";
import { useI18n } from "@/lib/i18n";

/** Chapters (14b 7.7, mockup side-chat `.chap` / `.toc`): API 3.4 di `conversations.py`. */
export type Chapter = { message_id: string; title: string };

export const TOC_WIDE_MIN_PX = 860;

type ChaptersApi = {
  chapters: Chapter[];
  byMessage: Map<string, Chapter>;
  tocOpen: boolean;
  setTocOpen: (open: boolean) => void;
  /** Pasang chapter (judul bawaan dari `titleOf`) atau lepas bila sudah ada. */
  toggle: (messageId: string) => Promise<void>;
  rename: (messageId: string, title: string) => Promise<void>;
};

const ChaptersContext = createContext<ChaptersApi | null>(null);
export const useChapters = () => useContext(ChaptersContext);
export const ChaptersProvider = ChaptersContext.Provider;

/** Daftar chapter percakapan; urutan mengikuti `order` (jalur aktif), cabang tidak aktif disaring. Update optimistik, rollback + toast saat galat. */
export function useChaptersState(conversationId: string | null, order: string[], titleOf: (messageId: string) => string): ChaptersApi {
  const { t } = useI18n();
  const [all, setAll] = useState<Chapter[]>([]);
  const [tocOpen, setTocOpen] = useState(false);
  const allRef = useRef(all);
  allRef.current = all;
  const orderKey = order.join("\n");
  const hasMessages = order.length > 0 ? 1 : 0;

  useEffect(() => {
    setAll([]);
    setTocOpen(false);
    if (!conversationId) return;
    let live = true;
    apiJson<{ chapters: Chapter[] }>(`/api/conversations/${encodeURIComponent(conversationId)}/chapters`)
      .then((data) => live && setAll(data.chapters))
      .catch(() => {}); // tanpa chapter pun riwayat tetap terbuka
    return () => {
      live = false;
    };
    // Muat ulang saat percakapan berganti atau saat pesan pertama selesai dimuat.
  }, [conversationId, hasMessages]);

  const chapters = useMemo(() => {
    const byId = new Map(all.map((c) => [c.message_id, c]));
    return order.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- orderKey mewakili isi `order`
  }, [all, orderKey]);
  const byMessage = useMemo(() => new Map(chapters.map((c) => [c.message_id, c])), [chapters]);

  const mutate = useCallback(
    async (next: Chapter[], request: () => Promise<unknown>) => {
      const before = allRef.current;
      setAll(next);
      try {
        await request();
      } catch {
        setAll(before);
        notify.error(t("chapters.failed"));
      }
    },
    [t],
  );

  const toggle = useCallback(
    async (messageId: string) => {
      const current = allRef.current;
      const path = `/api/messages/${encodeURIComponent(messageId)}/chapter`;
      if (current.some((c) => c.message_id === messageId))
        return mutate(current.filter((c) => c.message_id !== messageId), () => apiJson(path, { method: "DELETE" }));
      const title = titleOf(messageId).trim().slice(0, 80) || t("chapters.untitled");
      return mutate([...current, { message_id: messageId, title }], () => apiJson(path, { method: "PUT", json: { title } }));
    },
    [mutate, t, titleOf],
  );

  const rename = useCallback(
    async (messageId: string, raw: string) => {
      const title = raw.trim().slice(0, 80);
      const current = allRef.current;
      if (!conversationId || !title || current.find((c) => c.message_id === messageId)?.title === title) return;
      return mutate(
        current.map((c) => (c.message_id === messageId ? { ...c, title } : c)),
        () => apiJson(`/api/conversations/${encodeURIComponent(conversationId)}/chapters/${encodeURIComponent(messageId)}`, { method: "PATCH", json: { title } }),
      );
    },
    [conversationId, mutate],
  );

  return { chapters, byMessage, tocOpen, setTocOpen, toggle, rename };
}

/** Divider di atas giliran yang di-pin. Dobel-klik judul = rename (Enter simpan, Esc batal). */
export function ChapterDivider({ chapter }: { chapter: Chapter }) {
  const { t } = useI18n();
  const api = useChapters();
  const [editing, setEditing] = useState(false);
  const commit = (value: string) => {
    setEditing(false);
    void api?.rename(chapter.message_id, value);
  };
  return (
    <div
      data-chapter-id={chapter.message_id}
      className="mt-[22px] mb-1 flex items-center gap-2.5 text-footnote text-muted-foreground before:h-0 before:flex-1 before:border-t-[0.5px] before:border-border-strong after:h-0 after:flex-1 after:border-t-[0.5px] after:border-border-strong"
    >
      <span className="inline-flex min-w-0 items-center gap-1.5 px-1 text-foreground">
        <Bookmark className="icon-sm shrink-0" aria-hidden />
        {editing ? (
          <input
            autoFocus
            aria-label={t("chapters.rename")}
            defaultValue={chapter.title}
            maxLength={80}
            onFocus={(e) => e.currentTarget.select()}
            onBlur={(e) => commit(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") commit(e.currentTarget.value);
              else if (e.key === "Escape") setEditing(false);
            }}
            className="w-[200px] rounded-control border-[0.5px] border-border-strong bg-background px-1.5 py-px font-[inherit] text-foreground outline-none"
          />
        ) : (
          <b title={t("chapters.rename")} onDoubleClick={() => setEditing(true)} className="truncate font-medium">
            {chapter.title}
          </b>
        )}
      </span>
    </div>
  );
}

/** Daftar `.toc`: kolom ≥ 860px selalu terbuka tanpa latar; lebih sempit = tombol "Chapters · N". */
export function ChapterToc({ wide, onNavigate }: { wide: boolean; onNavigate: (messageId: string) => void }) {
  const { t } = useI18n();
  const api = useChapters();
  if (!api || api.chapters.length === 0) return null;
  const { chapters, tocOpen, setTocOpen } = api;
  const go = (id: string) => {
    onNavigate(id);
    setTocOpen(false);
  };
  return (
    <div
      data-chapter-toc=""
      data-wide={wide}
      // 11.1i SC1: bentuk tombol = baris sendiri di atas kolom (aliran normal, tidak menimpa teks saat digulir); lebar = daftar melayang.
      className={wide ? "absolute top-2.5 z-(--z-raised) flex flex-col items-end" : "relative z-(--z-raised) flex h-11 shrink-0 items-center justify-end"}
      style={{ right: wide ? "calc(var(--insw) + 16px)" : undefined, paddingRight: wide ? undefined : "calc(var(--insw) + 16px)" }}
    >
      {!wide && (
        <UnstyledButton
          type="button"
          aria-expanded={tocOpen}
          onClick={() => setTocOpen(!tocOpen)}
          className="inline-flex h-7 items-center gap-1.5 rounded-control border-[0.5px] border-border bg-background px-2.5 text-footnote text-muted-foreground hover:bg-surface hover:text-foreground"
        >
          <Bookmark className="icon-sm" aria-hidden />
          {t("chapters.title")} · {chapters.length}
          <ChevronDown className="icon-sm" aria-hidden />
        </UnstyledButton>
      )}
      {(wide || tocOpen) && (
        <nav
          aria-label={t("chapters.title")}
          className={wide ? "w-[200px] p-1" : "absolute top-full mt-0.5 w-[200px] rounded-card border-[0.5px] border-border-strong bg-background p-1"}
        >
          {chapters.map((c) => (
            <a
              key={c.message_id}
              role="button"
              tabIndex={0}
              onClick={() => go(c.message_id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  go(c.message_id);
                }
              }}
              className="flex cursor-pointer items-center gap-2 rounded-control px-2 py-[5px] text-footnote text-muted-foreground before:size-1.5 before:shrink-0 before:rounded-full before:bg-border-strong hover:bg-surface hover:text-foreground"
            >
              <span className="truncate">{c.title}</span>
            </a>
          ))}
        </nav>
      )}
    </div>
  );
}
