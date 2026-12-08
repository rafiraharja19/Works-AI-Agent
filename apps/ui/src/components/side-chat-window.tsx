import { useEffect, useState } from "react";
import { Eye, Pin } from "lucide-react";
import { SideChatTabBody } from "@/components/chat-side-chat";
import { IconButton } from "@/components/icon-button";
import { applyAppearance, subscribeAppearanceStorage } from "@/lib/appearance";
import { getConversation } from "@/lib/conversations";
import { tabTitle } from "@/lib/side-chat/model";
import { getSideChat, seedSideChatWindow, sendSideChat, useSideChat } from "@/lib/side-chat/store";
import { readWindowHandoff, writeWindowHandoff } from "@/lib/side-chat/window-bridge";
import { applyTheme, getThemeChoice } from "@/lib/theme";
import { applyUiSize } from "@/lib/ui-size";

/**
 * Isi jendela OS side chat (L5.5): satu tab dengan composer varian side. Tab diserahkan jendela utama lewat localStorage
 * (`window-bridge`); saat jendela ditutup atau tab dikembalikan, keadaan terakhirnya ditulis balik supaya panel melanjutkannya.
 */
export function SideChatWindow({ tabId }: { tabId: string | undefined }) {
  const state = useSideChat();
  const [onTop, setOnTop] = useState(false);
  const [ready, setReady] = useState(false);
  const [title, setTitle] = useState<string | null>(null);

  useEffect(() => {
    applyTheme(getThemeChoice());
    applyAppearance();
    applyUiSize();
    return subscribeAppearanceStorage();
  }, []);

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
    if (tab) document.title = `${"Side Chat"} · ${tabTitle(tab)}`;
  }, [tab]);

  const toggleOnTop = () => {
    const next = !onTop;
    void window.works?.desktop?.setSideChatOnTop?.(next).then(() => setOnTop(next));
  };
  const toMain = (text?: string) => void window.works?.desktop?.sendSideChatToMain?.(text);

  return (
    <div className="flex h-dvh min-h-0 flex-col bg-background text-card-foreground" data-side-chat-window={tabId ?? ""} aria-label="Side Chat" role="region">
      {tab && state ? (
        <>
          <div className="flex h-11.5 shrink-0 items-center gap-1 pl-3 pr-1.5">
            <span className="min-w-0 flex-1 truncate text-footnote font-semibold" role="tab" aria-selected="true">
              {tabTitle(tab)}
            </span>
            <IconButton label="Keep on top" size="sm" showTooltip aria-pressed={onTop} onClick={toggleOnTop} className={onTop ? "bg-accent text-accent-foreground" : undefined}>
              <Pin aria-hidden="true" />
            </IconButton>
          </div>
          <p className="mx-4 mb-2.5 mt-1 flex shrink-0 items-center gap-1.5 text-caption text-muted-foreground">
            <Eye className="icon-sm shrink-0" aria-hidden="true" />
            <span className="truncate">{`Reads ${title || "New conversation"} · nothing here is added to it`}</span>
          </p>
          <SideChatWindowBody tabId={tab.id} userName="User" onSendToMain={toMain} />
        </>
      ) : (
        <p className="m-auto px-6 text-footnote text-muted-foreground">{ready ? "No side chats yet. Use New side chat to start one." : null}</p>
      )}
    </div>
  );
}

function SideChatWindowBody({ tabId, userName, onSendToMain }: { tabId: string; userName: string; onSendToMain: (text?: string) => void }) {
  const state = useSideChat();
  const tab = state?.tabs.find((candidate) => candidate.id === tabId);
  const [draft, setDraft] = useState("");
  if (!tab) return null;
  return <SideChatTabBody key={tab.id} tab={tab} userName={userName} draft={draft} onDraft={setDraft} onSendToMain={onSendToMain} />;
}
