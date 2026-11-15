import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Eye, Pin } from "lucide-react";
import { SideChatTabBody } from "@/components/chat-side-chat";
import { IconButton } from "@/components/icon-button";
import { useI18n } from "@/lib/i18n";
import { getConversation } from "@/lib/conversations";
import { tabTitle } from "@/lib/side-chat/model";
import { getSideChat, seedSideChatWindow, sendSideChat, useSideChat } from "@/lib/side-chat/store";
import { readWindowHandoff, writeWindowHandoff } from "@/lib/side-chat/window-bridge";

// Id tab sama dengan yang divalidasi proses utama (`validateTabId` di apps/desktop/src/side-chat-window.mjs). */
const TAB_ID = /^[A-Za-z0-9_-]{1,64}$/;

export const Route = createFileRoute("/side-chat-window")({
  validateSearch: (search: Record<string, unknown>): { tab?: string } => ({ tab: typeof search.tab === "string" && TAB_ID.test(search.tab) ? search.tab : undefined }),
  component: SideChatWindowPage,
});

/**
 * Isi jendela OS side chat (L5.5): satu tab dengan composer varian side. Tab diserahkan jendela utama lewat localStorage
 * (`window-bridge`); saat jendela ditutup atau tab dikembalikan, keadaan terakhirnya ditulis balik supaya panel melanjutkannya.
 */
function SideChatWindowPage() {
  const { tab: tabId } = Route.useSearch();
  const { t } = useI18n();
  const state = useSideChat();
  const [onTop, setOnTop] = useState(false);
  const [ready, setReady] = useState(false);
  const [title, setTitle] = useState<string | null>(null);

  useEffect(() => {
    const handoff = tabId ? readWindowHandoff(tabId) : null;
    if (handoff) {
      seedSideChatWindow(handoff.conversationId, handoff.tab);
      void getConversation(handoff.conversationId).then((row) => setTitle(row?.title || null)).catch(() => undefined);
    }
    setReady(true);
  }, [tabId]);

  const tab = state?.tabs.find((candidate) => candidate.id === tabId) ?? null;

  // Serah-terima balik: tulis tiap kali tidak ada giliran yang berjalan, dan sekali lagi saat jendela dilepas.
  useEffect(() => {
    if (tabId && state && tab && !tab.pending) writeWindowHandoff(tabId, { conversationId: state.conversationId, tab });
  }, [tabId, state, tab]);
  useEffect(() => {
    const flush = () => {
      const current = getSideChat();
      const live = current?.tabs.find((candidate) => candidate.id === tabId);
      if (tabId && current && live) writeWindowHandoff(tabId, { conversationId: current.conversationId, tab: { ...live, pending: false, messages: live.messages.filter((message) => !message.streaming) } });
    };
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, [tabId]);

  useEffect(() => {
    if (tab) document.title = `${t("bot.sideChatTitle")} · ${tabTitle(tab)}`;
  }, [tab, t]);

  const toggleOnTop = () => {
    const next = !onTop;
    void window.works?.desktop?.setSideChatOnTop?.(next).then(() => setOnTop(next));
  };
  const toMain = () => void window.works?.desktop?.sendSideChatToMain?.();

  return (
    <div className="flex h-dvh min-h-0 flex-col bg-background text-card-foreground" data-side-chat-window={tabId ?? ""} aria-label={t("bot.sideChatTitle")} role="region">
      {tab && state ? (
        <>
          <div className="flex h-11.5 shrink-0 items-center gap-1 pl-3 pr-1.5">
            <span className="min-w-0 flex-1 truncate text-footnote font-semibold" role="tab" aria-selected="true">
              {tabTitle(tab)}
            </span>
            <IconButton label={t("bot.sideChatKeepOnTop")} size="sm" showTooltip aria-pressed={onTop} onClick={toggleOnTop} className={onTop ? "bg-accent text-accent-foreground" : undefined}>
              <Pin aria-hidden="true" />
            </IconButton>
          </div>
          <p className="mx-4 mb-2.5 mt-1 flex shrink-0 items-center gap-1.5 text-caption text-muted-foreground">
            <Eye className="icon-sm shrink-0" aria-hidden="true" />
            <span className="truncate">{t("bot.sideChatReads", { title: title || t("bot.newConversation") })}</span>
          </p>
          <SideChatWindowBody tabId={tab.id} userName={t("common.user")} onSendToMain={toMain} />
        </>
      ) : (
        <p className="m-auto px-6 text-footnote text-muted-foreground">{ready ? t("bot.sideChatNoTabs") : null}</p>
      )}
    </div>
  );
}

function SideChatWindowBody({ tabId, userName, onSendToMain }: { tabId: string; userName: string; onSendToMain: () => void }) {
  const state = useSideChat();
  const tab = state?.tabs.find((candidate) => candidate.id === tabId);
  const [draft, setDraft] = useState("");
  if (!tab) return null;
  return <SideChatTabBody key={tab.id} tab={tab} userName={userName} draft={draft} onDraft={setDraft} onSendToMain={onSendToMain} />;
}
