import { useQuery } from "@tanstack/react-query";
// Layout adapted from Orca (stablyai/orca, MIT, Copyright (c) 2026 Lovecast Inc.): browser-pane/new-tab/BrowserNewTabPage.tsx.
import { Check } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Checkbox } from "@/components/ui/checkbox";
import { LocalAppsList } from "@/components/browser/local-apps-section";
import { SuggestedTile } from "@/components/browser/suggested-tile";
import { apiJson, type BrowserClearRequest, type BrowserHistoryEntry } from "@/lib/api";
import { buildSuggestions } from "@/lib/browser/suggest";
import { useChatStore } from "@/lib/chat-store";
import { useWorkspaceLayout } from "@/lib/workspace";

function Section({ title, detail, children }: { title: string; detail?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="flex min-w-0 items-baseline gap-2 text-footnote font-semibold text-muted-foreground">
        <span>{title}</span>
        {detail ? <span data-new-tab-detail="" className="min-w-0 truncate font-normal">· {detail}</span> : null}
      </h3>
      {children}
    </section>
  );
}

/** Halaman tab baru (34.7, D3): dirender di DOM Works; tidak ada WebContentsView sampai ada URL. */
export function NewTabPage({ tabId, onOpen }: { tabId: string; onOpen: (url: string) => void }) {
  const api = window.works?.desktop?.browser;
  const chat = useChatStore();
  const layout = useWorkspaceLayout();
  const tabs = Object.values(layout.groups).flatMap((group) => group.tabs);
  const terminals = tabs.filter((t) => t.kind === "terminal" && t.dormant !== true).length;
  const sideChats = tabs.filter((t) => t.kind === "side-chat").length;
  const folder = useQuery({
    queryKey: ["work-folder", chat.conversationId],
    enabled: Boolean(chat.conversationId),
    queryFn: () => apiJson<{ work_folder: string | null }>(`/api/conversations/${encodeURIComponent(chat.conversationId as string)}/work-folder`),
  });
  const history = useQuery({ queryKey: ["browser-history", "new-tab"], queryFn: () => (api ? api.history({ action: "list" }) : Promise.resolve([] as BrowserHistoryEntry[])), staleTime: 0 });
  const mentioned = chat.messages.flatMap((m) => (m.webSources ?? []).map((w) => ({ url: w.url, title: w.title })));
  const openUrls = tabs.filter((t) => t.kind === "browser" && t.id !== tabId && t.url && /^https?:/i.test(t.url)).map((t) => t.url as string);
  const sites = buildSuggestions({ openUrls, history: history.data ?? [], mentioned });

  const [choice, setChoice] = useState<Required<BrowserClearRequest>>({ history: true, cookies: false, cache: false });
  const [done, setDone] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const clear = async () => {
    if (!api) return;
    setBusy(true);
    setDone(null);
    setFailed(null);
    try {
      const result = await api.clearData(choice);
      const parts = [result.history && "history", result.cookies && "cookies and site data", result.cache && "cache"].filter(Boolean);
      setDone(`Cleared ${parts.join(", ")}.`);
      void history.refetch();
    } catch {
      setFailed("Could not clear browsing data.");
    } finally {
      setBusy(false);
    }
  };
  const none = !choice.history && !choice.cookies && !choice.cache;

  const remove = async (id: string) => {
    await api?.history({ action: "remove", id });
    void history.refetch();
  };
  const folderName = folder.data?.work_folder?.split(/[\\/]/).filter(Boolean).pop();

  return (
    <div data-new-tab-page={tabId} className="@container h-full w-full overflow-y-auto bg-background p-4">
      <div className="mx-auto flex max-w-3xl flex-col gap-6 pb-16">
        <Section title="This workspace" detail={folderName ?? "No working folder"}>
          <p data-new-tab-counts="" className="text-callout text-foreground">{terminals} {terminals === 1 ? "terminal" : "terminals"} · {sideChats} side {sideChats === 1 ? "chat" : "chats"}</p>
          <span data-new-tab-folder="" className="sr-only">{folder.data?.work_folder ?? "No working folder"}</span>
          <LocalAppsList onOpen={onOpen} />
        </Section>
        <Section title="Suggested">
          {history.isError ? (
            <p role="alert" className="text-callout text-destructive-text">Could not load your browsing history.</p>
          ) : history.isPending && api ? (
            <Spinner label="Loading history…" className="text-footnote" />
          ) : sites.length === 0 ? (
            <p data-suggested-empty="" className="text-callout text-muted-foreground">Pages you visit and links from this chat appear here.</p>
          ) : (
            <ul data-suggested-grid="" className="grid grid-cols-2 gap-2 @md:grid-cols-4">
              {sites.map((site) => (
                <SuggestedTile key={site.url} site={site} onOpen={onOpen} onRemove={(id) => void remove(id)} />
              ))}
            </ul>
          )}
        </Section>
        <Section title="Clear browsing data">
          <div className="flex flex-col gap-1">
            <Checkbox checked={choice.history} onChange={(v) => setChoice({ ...choice, history: v })} label="Browsing history" />
            <Checkbox checked={choice.cookies} onChange={(v) => setChoice({ ...choice, cookies: v })} label="Cookies and site data" />
            <Checkbox checked={choice.cache} onChange={(v) => setChoice({ ...choice, cache: v })} label="Cached files" />
          </div>
          <div className="flex items-center gap-3">
            <Button variant="secondary" size={32} disabled={busy || none} onClick={() => void clear()}>Clear</Button>
            {done ? <span role="status" data-clear-done="" className="flex items-center gap-1 text-footnote text-status-success-text"><Check className="icon-sm" aria-hidden="true" />{done}</span> : null}
            {failed ? <span role="alert" className="text-footnote text-destructive-text">{failed}</span> : null}
          </div>
          <p className="text-caption text-muted-foreground">Browser tabs run separately from your Works data. Only the Works browser is affected.</p>
          <div className="flex items-center gap-3 border-t-hairline pt-3">
            <Button variant="secondary" size={32} disabled aria-label="Import browser data, coming in Phase 34.10">Import browser data</Button>
            <span className="text-caption text-muted-foreground">Soon (Phase 34.10)</span>
          </div>
        </Section>
      </div>
    </div>
  );
}
