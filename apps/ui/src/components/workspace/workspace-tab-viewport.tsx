import { MessageSquare, Plus } from "lucide-react";
import { SideChatTabPane } from "@/components/side-chat-tab-pane";
import { Button } from "@/components/ui/button";
import { SAFE_NEW_TAB_URL, type WorkspaceTab } from "@/lib/workspace";
import { TAB_KIND_LABELS } from "./tab-labels";
import { WorkspaceTabIcon } from "./tab-meta";

export type WorkspaceTabViewportProps = {
  tab: WorkspaceTab | null;
  onNewTab: () => void;
  onWakeTab: (tabId: string) => void;
};

/**
 * Permukaan konten aman untuk state kosong maupun tab non-chat (O-3).
 * Tab `terminal` dan `browser` yang pulih dari localStorage tampil dormant tanpa auto-run atau memuat URL.
 */
export function WorkspaceTabViewport({ tab, onNewTab, onWakeTab }: WorkspaceTabViewportProps) {
  if (!tab) {
    return (
      <div
        data-workspace-empty=""
        className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 bg-background p-6 text-center"
      >
        <div className="flex size-10 items-center justify-center rounded-xl border-[0.5px] border-border bg-surface text-muted-foreground">
          <MessageSquare className="icon-lg" aria-hidden="true" />
        </div>
        <div className="space-y-1">
          <h2 className="text-headline font-semibold text-foreground">No tabs open</h2>
          <p className="max-w-sm text-callout text-muted-foreground">
            Open a new tab to start a conversation.
          </p>
        </div>
        <Button type="button" variant="primary" size={32} onClick={onNewTab}>
          <Plus className="icon-md" aria-hidden="true" />
          New tab
        </Button>
      </div>
    );
  }

  if (tab.kind === "side-chat") return <SideChatTabPane tab={tab} />;

  if (tab.kind === "terminal") {
    const dormant = tab.dormant !== false;
    return (
      <div
        data-workspace-dormant="terminal"
        data-tab-id={tab.id}
        className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 bg-background p-6 text-center"
      >
        <div className="flex size-10 items-center justify-center rounded-xl border-[0.5px] border-border bg-surface text-muted-foreground">
          <WorkspaceTabIcon
            kind={tab.kind}
            shellId={tab.shellId}
            agentCliId={tab.agentCliId}
            className="icon-lg"
          />
        </div>
        <div className="space-y-1">
          <div className="flex items-center justify-center gap-2">
            <span className="rounded-md border-[0.5px] border-border bg-surface px-1.5 py-0.5 text-caption text-muted-foreground">
              {dormant ? "Dormant" : "Ready"}
            </span>
          </div>
          <p className="max-w-md text-callout text-muted-foreground">
            {dormant
              ? "Session ended. Terminal sessions do not restart automatically after reload."
              : "Interactive terminal tabs will be enabled in a future update."}
          </p>
        </div>
        {dormant ? (
          <Button type="button" variant="secondary" size={28} onClick={() => onWakeTab(tab.id)}>
            Start session
          </Button>
        ) : null}
      </div>
    );
  }

  if (tab.kind === "browser") {
    const dormant = tab.dormant !== false;
    const savedUrl = tab.url || SAFE_NEW_TAB_URL;
    return (
      <div
        data-workspace-dormant="browser"
        data-tab-id={tab.id}
        className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 bg-background p-6 text-center"
      >
        <div className="flex size-10 items-center justify-center rounded-xl border-[0.5px] border-border bg-surface text-muted-foreground">
          <WorkspaceTabIcon
            kind={tab.kind}
            url={tab.url}
            dormant={tab.dormant}
            className="icon-lg"
          />
        </div>
        <div className="space-y-1">
          <div className="flex items-center justify-center gap-2">
            <span className="rounded-md border-[0.5px] border-border bg-surface px-1.5 py-0.5 text-caption text-muted-foreground">
              {dormant ? "Dormant" : "Ready"}
            </span>
          </div>
          <p className="max-w-md truncate font-mono text-footnote text-muted-foreground">{savedUrl}</p>
          <p className="max-w-md text-callout text-muted-foreground">
            {dormant
              ? "External pages do not load automatically after reload."
              : "Browser tabs will load pages interactively in a future update."}
          </p>
        </div>
        {dormant ? (
          <Button type="button" variant="secondary" size={28} onClick={() => onWakeTab(tab.id)}>
            Load page
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <div
      data-workspace-placeholder={tab.kind}
      data-tab-id={tab.id}
      className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 bg-background p-6 text-center"
    >
      <div className="flex size-10 items-center justify-center rounded-xl border-[0.5px] border-border bg-surface text-muted-foreground">
        <WorkspaceTabIcon
          kind={tab.kind}
          botAvatarUrl={tab.botAvatarUrl}
          filePath={tab.filePath}
          title={tab.customTitle || tab.title}
          className="icon-lg"
        />
      </div>
      <div className="space-y-1">
        <div className="flex items-center justify-center gap-2">
          <span className="rounded-md border-[0.5px] border-border bg-surface px-1.5 py-0.5 text-caption text-muted-foreground">
            {TAB_KIND_LABELS[tab.kind]}
          </span>
        </div>
        {tab.filePath ? (
          <p className="max-w-md truncate font-mono text-footnote text-muted-foreground">{tab.filePath}</p>
        ) : null}
        <p className="max-w-md text-callout text-muted-foreground">
          This tab view will be enabled in a future update.
        </p>
      </div>
    </div>
  );
}
