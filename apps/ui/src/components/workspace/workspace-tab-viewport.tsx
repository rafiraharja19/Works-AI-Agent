import { AppWindow, MessageSquare, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { BotFirstScreen } from "@/components/bots/bot-first-screen";
import { agentSupportsResume, markResume } from "@/lib/terminal/agents";
import { SideChatTabPane } from "@/components/side-chat-tab-pane";
import { BrowserTabPane } from "@/components/browser-tab-pane";
import { FileTab } from "@/components/file-preview/file-tab";
import { TerminalTabPane } from "@/components/terminal-tab-pane";
import { focusPoppedOutChatWindow } from "@/lib/side-chat/window-bridge";
import { SHELL_LABELS } from "@/lib/terminal/session";
import { Button } from "@/components/ui/button";
import { SAFE_NEW_TAB_URL, type WorkspaceTab } from "@/lib/workspace";
import { TAB_KIND_LABELS } from "./tab-labels";
import { WorkspaceTabIcon } from "./tab-meta";

export type WorkspaceTabViewportProps = {
  tab: WorkspaceTab | null;
  isActive?: boolean;
  onNewTab: () => void;
  onWakeTab: (tabId: string) => void;
};

function DormantTerminal({ tab, shellLabel, onWakeTab }: { tab: WorkspaceTab; shellLabel: string; onWakeTab: (tabId: string) => void }) {
  const isAgent = tab.shellId === "agent-cli" && Boolean(tab.agentCliId);
  const [canResume, setCanResume] = useState(false);
  useEffect(() => {
    if (!isAgent || !tab.agentCliId) return;
    let live = true;
    void agentSupportsResume(tab.agentCliId).then((value) => live && setCanResume(value));
    return () => {
      live = false;
    };
  }, [isAgent, tab.agentCliId]);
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
          <p className="max-w-md text-callout text-muted-foreground">{`Session ended · Click to start ${shellLabel}`}</p>
          {isAgent ? <p className="max-w-md text-footnote text-muted-foreground">Permission prompts appear in the CLI itself.</p> : null}
        </div>
        <div className="flex items-center gap-2">
          {isAgent && canResume ? (
            <Button
              type="button"
              variant="secondary"
              size={32}
              onClick={() => {
                markResume(tab.id);
                onWakeTab(tab.id);
              }}
            >
              Resume
            </Button>
          ) : null}
          <Button type="button" variant="secondary" size={isAgent ? 32 : 28} onClick={() => onWakeTab(tab.id)}>
            {isAgent ? "New session" : `Start ${shellLabel}`}
          </Button>
        </div>
      </div>
  );
}

/**
 * Permukaan konten aman untuk state kosong maupun tab non-chat (O-3).
 * Tab `terminal` dan `browser` yang pulih dari localStorage tampil dormant tanpa auto-run atau memuat URL.
 */
export function WorkspaceTabViewport({ tab, isActive = true, onNewTab, onWakeTab }: WorkspaceTabViewportProps) {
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

  if (tab.kind === "chat" && tab.dormant === true) {
    return (
      <div
        data-workspace-dormant="chat"
        data-tab-id={tab.id}
        className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 bg-background p-6 text-center"
      >
        <div className="flex size-10 items-center justify-center rounded-xl border-[0.5px] border-border bg-surface text-muted-foreground">
          <AppWindow className="icon-lg" aria-hidden="true" />
        </div>
        <div className="space-y-1">
          <p className="text-headline font-semibold text-foreground">{tab.customTitle || tab.title}</p>
          <p className="max-w-md text-callout text-muted-foreground">
            This chat is open in a separate window. Close that window or focus it below.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="secondary" size={28} onClick={() => void focusPoppedOutChatWindow(tab)}>
            Open in window
          </Button>
          <Button type="button" variant="plain" size={28} onClick={() => onWakeTab(tab.id)}>
            Return here
          </Button>
        </div>
      </div>
    );
  }

  if (tab.kind === "side-chat") return <SideChatTabPane tab={tab} />;

  if (tab.kind === "bot-chat") {
    return (
      <BotFirstScreen
        key={tab.id}
        tabId={tab.id}
        botId={tab.botId}
        botName={tab.customTitle || tab.title}
        isActivePane={isActive}
      />
    );
  }

  // key: tanpa ini pindah tab terminal -> terminal memakai ulang host xterm, dan xterm tab lama tetap tertempel di atas yang baru.
  if (tab.kind === "terminal" && tab.dormant === false) return <TerminalTabPane key={tab.id} tab={tab} />;

  if (tab.kind === "terminal") {
    const shellLabel = (tab.shellId && SHELL_LABELS[tab.shellId]) || tab.customTitle || tab.title;
    return <DormantTerminal tab={tab} shellLabel={shellLabel} onWakeTab={onWakeTab} />;
  }

  if (tab.kind === "browser" && tab.dormant === false) return <BrowserTabPane tab={tab} />;

  if (tab.kind === "browser") {
    const savedUrl = tab.url && tab.url !== SAFE_NEW_TAB_URL ? tab.url : null;
    return (
      <div
        data-workspace-dormant="browser"
        data-tab-id={tab.id}
        className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 bg-background p-6 text-center"
      >
        <div className="flex size-10 items-center justify-center rounded-xl border-[0.5px] border-border bg-surface text-muted-foreground">
          <WorkspaceTabIcon kind={tab.kind} url={tab.url} dormant={tab.dormant} className="icon-lg" />
        </div>
        <div className="space-y-1">
          {savedUrl ? <p className="max-w-md truncate font-mono text-footnote text-muted-foreground">{savedUrl}</p> : null}
          <p className="max-w-md text-callout text-muted-foreground">Pages do not load automatically after a restart.</p>
        </div>
        <Button type="button" variant="secondary" size={28} onClick={() => onWakeTab(tab.id)}>
          Click to load
        </Button>
      </div>
    );
  }

  if (tab.kind === "file-preview" && tab.filePath) return <FileTab key={tab.id} tab={tab} />;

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
