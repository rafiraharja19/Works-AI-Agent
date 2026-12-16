import { useQuery } from "@tanstack/react-query";
import { Check, FolderOpen, Globe, Terminal } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { LocalAppsList } from "@/components/browser/local-apps-section";
import { UnstyledButton } from "@/components/ui/unstyled";
import { apiJson, type BrowserClearRequest, type BrowserHistoryEntry } from "@/lib/api";
import { buildSuggestions } from "@/lib/browser/suggest";
import { useChatStore } from "@/lib/chat-store";
import { useWorkspaceLayout } from "@/lib/workspace";
import { cn } from "@/lib/utils";

const DOT: Record<string, string> = { open: "bg-success", visited: "bg-muted-foreground", mentioned: "bg-accent-link" };
const STATUS_LABEL: Record<string, string> = { open: "Open in another tab", visited: "Visited before", mentioned: "Mentioned in this chat" };

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2 rounded-lg border-hairline bg-surface p-3">
      <h3 className="text-footnote font-semibold text-foreground">{title}</h3>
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

  return (
    <div data-new-tab-page={tabId} className="h-full w-full overflow-y-auto bg-background p-4">
      <div className="mx-auto flex max-w-2xl flex-col gap-3">
        <p className="text-footnote text-muted-foreground">Browser tabs run separately from your Works data.</p>
        <Section title="This workspace">
          <ul className="space-y-1 text-callout text-foreground">
            <li className="flex items-center gap-2">
              <FolderOpen className="icon-sm shrink-0 text-muted-foreground" aria-hidden="true" />
              <span data-new-tab-folder="" className="min-w-0 truncate">{folder.data?.work_folder ?? "No working folder"}</span>
            </li>
            <li className="flex items-center gap-2">
              <Terminal className="icon-sm shrink-0 text-muted-foreground" aria-hidden="true" />
              <span data-new-tab-counts="">{terminals} {terminals === 1 ? "terminal" : "terminals"} · {sideChats} side {sideChats === 1 ? "chat" : "chats"}</span>
            </li>
          </ul>
          <LocalAppsList onOpen={onOpen} />
        </Section>
        <Section title="Suggested web">
          {sites.length === 0 ? (
            <p className="text-callout text-muted-foreground">Pages you visit and links from this chat appear here.</p>
          ) : (
            <ul className="grid gap-1 sm:grid-cols-2">
              {sites.map((site) => (
                <li key={site.url}>
                  <UnstyledButton
                    type="button"
                    data-suggested-site={site.host}
                    aria-label={`Open ${site.label} (${STATUS_LABEL[site.status]})`}
                    className="flex min-h-8 w-full items-center gap-2 rounded-md px-2 py-1 text-left text-callout text-foreground hover:bg-surface-2"
                    onClick={() => onOpen(site.url)}
                  >
                    <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", DOT[site.status])} />
                    <Globe className="icon-sm shrink-0 text-muted-foreground" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate">{site.label}</span>
                    <span className="shrink-0 text-caption text-muted-foreground">{site.host}</span>
                  </UnstyledButton>
                </li>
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
          <p className="text-caption text-muted-foreground">Only the Works browser is affected. Works itself is not touched.</p>
        </Section>
        <Section title="Import browser data">
          <Button variant="secondary" size={32} disabled aria-label="Import browser data, coming in Phase 34.10">Import browser data</Button>
          <p className="text-caption text-muted-foreground">Soon (Phase 34.10)</p>
        </Section>
      </div>
    </div>
  );
}
