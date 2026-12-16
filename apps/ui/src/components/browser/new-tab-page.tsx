import { useQuery } from "@tanstack/react-query";
// Adapted from Orca (stablyai/orca, MIT, Copyright (c) 2026 Lovecast Inc.): browser-pane/new-tab/BrowserNewTabPage.tsx.
// JSX structure and Tailwind classes follow the Orca source; Orca-only tokens are mapped to Works tokens (docs/status/fase-34-7c-new-tab-orca.md).
import { Check, Globe } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Checkbox } from "@/components/ui/checkbox";
import { LocalAppsList } from "@/components/browser/local-apps-section";
import { SuggestedTile } from "@/components/browser/suggested-tile";
import { notify } from "@/lib/notify";
import { apiJson, type BrowserClearRequest, type BrowserHistoryEntry } from "@/lib/api";
import { buildSuggestions, type SuggestedSite } from "@/lib/browser/suggest";
import { useChatStore } from "@/lib/chat-store";
import { useWorkspaceLayout } from "@/lib/workspace";

function Section({ title, detail, children }: { title: string; detail?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="flex min-w-0 gap-1.5 px-2 text-micro text-muted-foreground">
        <span className="shrink-0 font-semibold uppercase tracking-[0.05em]">{title}</span>
        {detail ? (
          <>
            <span aria-hidden="true">·</span>
            <span data-new-tab-detail="" className="truncate">{detail}</span>
          </>
        ) : null}
      </h2>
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

  const remove = async (site: SuggestedSite) => {
    await api?.history({ action: "remove", id: site.historyId as string });
    void history.refetch();
    // Orca offers Undo here; the 34.7 history IPC has no add/restore, so Works only confirms (deviation recorded in the status doc).
    notify.action(`Removed “${site.label}” from history`);
  };
  const folderName = folder.data?.work_folder?.split(/[\\/]/).filter(Boolean).pop();

  return (
    <div data-new-tab-page={tabId} className="@container h-full w-full overflow-y-auto bg-background">
      <div className="mx-auto flex max-w-[680px] flex-col gap-8 px-3 pb-12 pt-14 @xs:px-6">
        <Section title="This workspace" detail={folderName ?? "No working folder"}>
          <p data-new-tab-counts="" className="px-2 text-footnote text-muted-foreground">{terminals} {terminals === 1 ? "terminal" : "terminals"} · {sideChats} side {sideChats === 1 ? "chat" : "chats"}</p>
          <span data-new-tab-folder="" className="sr-only">{folder.data?.work_folder ?? "No working folder"}</span>
          <LocalAppsList onOpen={onOpen} />
        </Section>
        {sites.length === 0 && !history.isPending && !history.isError ? (
          <div data-suggested-empty="" className="flex flex-col items-center gap-2.5 px-4 pt-16 text-center">
            <div className="mb-1.5 grid size-12 place-items-center rounded-full border border-border text-muted-foreground">
              <Globe className="icon-lg" aria-hidden="true" />
            </div>
            <p className="text-headline font-semibold text-foreground">New tab</p>
            <p className="max-w-sm text-body leading-relaxed text-muted-foreground">Enter an address above. Sites you visit, dev servers running in this workspace, and links from this chat will show up here.</p>
          </div>
        ) : (
          <Section title="Suggested">
            {history.isError ? (
              <p role="alert" className="text-callout text-destructive-text">Could not load your browsing history.</p>
            ) : history.isPending && api ? (
              <Spinner label="Loading history…" className="text-footnote" />
            ) : (
              <ul data-suggested-grid="" className="grid grid-cols-2 gap-2 @md:grid-cols-4">
                {sites.map((site) => (
                  <SuggestedTile key={site.url} site={site} onOpen={onOpen} onRemove={(item) => void remove(item)} />
                ))}
              </ul>
            )}
          </Section>
        )}
        <Section title="Clear browsing data">
          <div className="flex flex-col gap-1 px-2">
            <Checkbox checked={choice.history} onChange={(v) => setChoice({ ...choice, history: v })} label="Browsing history" />
            <Checkbox checked={choice.cookies} onChange={(v) => setChoice({ ...choice, cookies: v })} label="Cookies and site data" />
            <Checkbox checked={choice.cache} onChange={(v) => setChoice({ ...choice, cache: v })} label="Cached files" />
          </div>
          <div className="flex items-center gap-3 px-2">
            <Button variant="secondary" size={32} disabled={busy || none} onClick={() => void clear()}>Clear</Button>
            {done ? <span role="status" data-clear-done="" className="flex items-center gap-1 text-footnote text-status-success-text"><Check className="icon-sm" aria-hidden="true" />{done}</span> : null}
            {failed ? <span role="alert" className="text-footnote text-destructive-text">{failed}</span> : null}
          </div>
          <p className="px-2 text-caption text-muted-foreground">Browser tabs run separately from your Works data. Only the Works browser is affected.</p>
          <div className="flex items-center justify-center gap-3">
            <Button variant="secondary" size={32} disabled aria-label="Import browser data, coming in Phase 34.10">Import browser data</Button>
            <span className="text-caption text-muted-foreground">Soon (Phase 34.10)</span>
          </div>
        </Section>
      </div>
    </div>
  );
}
