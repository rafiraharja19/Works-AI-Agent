import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { Check, ChevronDown, ChevronUp, ListTree } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { scrollElementWithinContainer } from "@/lib/scroll-within";
import { outlineEntries, type OutlineEntry, type ResponseOutline } from "@/lib/chat/outline";
import { UnstyledButton } from "@/components/ui/unstyled";

/** Minimal jumlah heading H2 agar daftar isi berguna; jawaban pendek tidak mendapat TOC. */
export const TOC_MIN_H2 = 3;

type TocEntry = { id: string; text: string };

/**
 * Daftar isi collapsible (Phase 11). Dibangun dari DOM yang benar-benar dirender (heading H2 di dalam blok
 * `[data-chat-md]`), sehingga selalu cocok dengan tampilan (tidak ada parser Markdown kedua yang bisa berbeda).
 * Frame outline opsional tampil selama streaming; setelah final hanya H2 nyata (minimal 3) membentuk TOC.
 */
export function ChatResponseToc({
  containerRef,
  messageId,
  active,
  contentKey,
  segmentsKey,
  outline,
  reduceMotion,
}: {
  containerRef: RefObject<HTMLElement | null>;
  messageId: string;
  /** true hanya saat jawaban sudah final (bukan selama streaming). */
  active: boolean;
  /** Berubah bila isi berubah (mis. panjang teks) agar daftar dihitung ulang. */
  contentKey: string | number;
  segmentsKey?: unknown;
  outline?: ResponseOutline;
  reduceMotion?: boolean | null;
}) {
  const { t } = useI18n();
  const [entries, setEntries] = useState<TocEntry[]>([]);
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  const hadOutline = useRef(false);
  useEffect(() => {
    if (outline && !hadOutline.current) setExpanded(true);
    hadOutline.current = Boolean(outline);
  }, [outline]);

  useEffect(() => {
    if (!active && !outline) {
      setEntries([]);
      return;
    }
    const root = containerRef.current;
    if (!root) return;
    const headings = Array.from(root.querySelectorAll<HTMLElement>("[data-chat-md] h2"));
    const found: TocEntry[] = headings.map((heading, index) => {
      if (!heading.id) heading.id = `${messageId}-toc-${index + 1}`;
      return { id: heading.id, text: (heading.textContent ?? "").trim() };
    });
    setEntries(found.filter((entry) => entry.text.length > 0));
  }, [active, outline, containerRef, messageId, contentKey, segmentsKey]);

  const items: OutlineEntry[] = outline
    ? outlineEntries(outline, entries)
    : entries.map((entry) => ({ ...entry, targetId: entry.id, state: "done" }));
  if (!outline && (!active || entries.length < TOC_MIN_H2)) return null;

  const jump = (id: string) => {
    const target = document.getElementById(id);
    if (!target) return;
    const reduce = reduceMotion || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    // Hanya menggeser area scroll chat; scrollIntoView ikut menggeser pembungkus overflow-hidden (halaman terangkat).
    // Daftar isi menutup sendiri setelah navigasi sampai di heading tujuan (bukan di awal gulir, agar tinggi daftar tak berubah di tengah jalan).
    scrollElementWithinContainer(target, {
      behavior: reduce ? "auto" : "smooth",
      block: "start",
      onSettled: () => setExpanded(false),
    });
    // Fokus pindah ke heading tujuan agar pembaca layar/keyboard melanjutkan dari bagian itu.
    target.setAttribute("tabindex", "-1");
    target.focus({ preventScroll: true });
  };

  return (
    <nav
      aria-label={t(outline ? "bot.outline.navLabel" : "bot.toc.navLabel")}
      className="rounded-xl border border-border bg-surface text-body md:sticky md:top-0 md:z-10"
      data-chat-toc=""
      data-chat-outline={outline ? "" : undefined}
    >
      <UnstyledButton
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        aria-controls={listId}
        className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-muted-foreground transition-colors hover:bg-surface-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <ListTree className="size-4 shrink-0" aria-hidden="true" />
        <span className="flex-1">{t(outline ? "bot.outline.title" : "bot.toc.title")}</span>
        {/* Kurung agar accessible name pembaca layar tidak menyatukan label dengan angka ("Daftar isi4"). */}
        <span className="text-footnote">&nbsp;({items.length})</span>
        {expanded ? (
          <ChevronUp className="size-4" aria-hidden="true" />
        ) : (
          <ChevronDown className="size-4" aria-hidden="true" />
        )}
      </UnstyledButton>
      <ol
        id={listId}
        hidden={!expanded}
        className="divide-y divide-border border-t border-border px-3 py-1"
      >
        {items.map((entry) => (
          <li key={entry.id} data-outline-state={outline ? entry.state : undefined}>
            {entry.targetId ? (
              <a
                href={`#${entry.targetId}`}
                aria-current={outline && entry.state === "active" ? "step" : undefined}
                onClick={(event) => {
                  event.preventDefault();
                  jump(entry.targetId!);
                }}
                className="flex min-h-11 items-center gap-2 rounded-lg px-2 text-foreground underline-offset-2 hover:bg-surface-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                {outline &&
                  (entry.state === "done" ? (
                    <Check className="icon-sm shrink-0" aria-hidden="true" />
                  ) : (
                    <span
                      aria-hidden="true"
                      className={`size-1.5 shrink-0 rounded-full bg-accent ${reduceMotion ? "" : "motion-safe:animate-pulse"}`}
                    />
                  ))}
                {entry.text}
                {outline && (
                  <span className="sr-only">
                    {" "}
                    — {t(entry.state === "done" ? "bot.outline.done" : "bot.outline.active")}
                  </span>
                )}
              </a>
            ) : (
              <span className="flex min-h-11 items-center gap-2 px-2 text-muted-foreground">
                <span
                  className="size-1.5 shrink-0 rounded-full border border-current"
                  aria-hidden="true"
                />
                {entry.text}
                <span className="sr-only"> — {t("bot.outline.pending")}</span>
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
