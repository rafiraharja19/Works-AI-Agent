import { useQuery } from "@tanstack/react-query";
// Adapted from Orca (stablyai/orca, MIT, Copyright (c) 2026 Lovecast Inc.): browser-pane/new-tab/BrowserNewTabPage.tsx.
// JSX structure and Tailwind classes follow the Orca source; Orca-only tokens are mapped to Works tokens (docs/status/fase-34-7c-new-tab-orca.md).
import { Globe } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { BookmarksSection } from "@/components/browser/bookmarks-section";
import { SiteFavicon } from "@/components/browser/site-favicon";
import { UnstyledButton } from "@/components/ui/unstyled";
import { LocalAppsList } from "@/components/browser/local-apps-section";
import { SuggestedTile } from "@/components/browser/suggested-tile";
import { notify } from "@/lib/notify";
import { apiJson, type BrowserHistoryEntry } from "@/lib/api";
import { buildSuggestions, type SuggestedSite } from "@/lib/browser/suggest";
import { useChatStore } from "@/lib/chat-store";
import { useWorkspaceLayout } from "@/lib/workspace";

const RECENT_LIMIT = 8;
const hostOf = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return "";
  }
};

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

  const remove = async (site: SuggestedSite) => {
    await api?.history({ action: "remove", id: site.historyId as string });
    void history.refetch();
    // Orca offers Undo here; the 34.7 history IPC has no add/restore, so Works only confirms (deviation recorded in the status doc).
    notify.action(`Removed “${site.label}” from history`);
  };
  const suggestedUrls = new Set(sites.map((s) => s.url)); // riwayat yang sudah jadi tile Suggested tidak diulang
  const recent = (history.data ?? []).filter((e) => /^https?:/i.test(e.url) && !suggestedUrls.has(e.url)).slice(0, RECENT_LIMIT);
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
            <p data-new-tab-import-hint="" className="max-w-sm text-footnote text-muted-foreground">To bring in bookmarks, history, or cookies from another browser, open the ⋯ menu and choose Import browser data.</p>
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
        <BookmarksSection onOpen={onOpen} />
        {recent.length > 0 ? (
          <Section title="History">
            <ul data-new-tab-history="" className="flex flex-col rounded-lg border border-border dark:border-foreground/20">
              {recent.map((entry, index) => (
                <li key={entry.id} className={index === 0 ? "" : "border-t border-border dark:border-foreground/20"}>
                  <UnstyledButton data-history-item="" title={entry.url} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-callout hover:bg-surface" onClick={() => onOpen(entry.url)}>
                    <SiteFavicon url={entry.url} className="size-4 shrink-0 rounded-sm" fallback={<Globe className="icon-sm shrink-0 text-muted-foreground" aria-hidden="true" />} />
                    <span className="truncate">{entry.title || hostOf(entry.url)}</span>
                    <span className="shrink-0 text-footnote text-muted-foreground">{hostOf(entry.url)}</span>
                  </UnstyledButton>
                </li>
              ))}
            </ul>
          </Section>
        ) : null}
      </div>
    </div>
  );
}
