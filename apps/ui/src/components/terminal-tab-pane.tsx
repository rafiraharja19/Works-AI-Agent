import "@xterm/xterm/css/xterm.css";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { addTextToChat } from "@/lib/add-to-chat";
import { apiJson } from "@/lib/api";
import { useChatStore } from "@/lib/chat-store";
import { notify } from "@/lib/notify";
import { consumeResume } from "@/lib/terminal/agents";
import {
  attachTerminal,
  createTerminalSession,
  fitTerminal,
  getTerminalSession,
  pasteIntoTerminal,
  PTY_SHELL,
  restartTerminalPty,
  SHELL_LABELS,
  startTerminalPty,
  type TerminalSession,
} from "@/lib/terminal/session";
import type { WorkspaceTab } from "@/lib/workspace";

const RESIZE_DEBOUNCE_MS = 80;

async function workFolder(conversationId: string | null | undefined): Promise<string | null> {
  if (!conversationId) return null;
  try {
    const result = await apiJson<{ work_folder: string | null }>(`/api/conversations/${encodeURIComponent(conversationId)}/work-folder`);
    return result.work_folder ?? null;
  } catch {
    return null; // proses utama memakai folder home bila cwd kosong
  }
}

function Notice({ tabId, children }: { tabId: string; children: string }) {
  return (
    <div data-terminal-notice={tabId} className="flex min-h-0 flex-1 items-center justify-center bg-background p-6 text-center text-callout text-muted-foreground">
      {children}
    </div>
  );
}

/** Tab terminal aktif (34.5): xterm di atas PTY 34.4. Sesi hidup di registri modul agar bertahan saat tab disembunyikan. */
export function TerminalTabPane({ tab }: { tab: WorkspaceTab }) {
  const api = typeof window === "undefined" ? undefined : window.works?.desktop?.terminal;
  const ptyShell = tab.shellId ? PTY_SHELL[tab.shellId] : undefined;
  if (!api) return <Notice tabId={tab.id}>Terminals are available in the desktop app only.</Notice>;
  if (tab.shellId === "agent-cli" && tab.agentCliId) return <LiveTerminal tab={tab} shellId="agent-cli" agentId={tab.agentCliId} />;
  if (!tab.shellId || !ptyShell) return <Notice tabId={tab.id}>This terminal type arrives in a later update.</Notice>;
  return <LiveTerminal tab={tab} shellId={tab.shellId} />;
}

function LiveTerminal({ tab, shellId, agentId }: { tab: WorkspaceTab; shellId: NonNullable<WorkspaceTab["shellId"]>; agentId?: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const conversationId = useChatStore().conversationId;
  const conversationRef = useRef(conversationId);
  conversationRef.current = conversationId;

  const session = (getTerminalSession(tab.id) ?? createTerminalSession(tab.id, shellId, agentId ?? null)) as TerminalSession;
  useSyncExternalStore(session.subscribe, () => session.version);
  // Seleksi xterm bukan state React: tanpa ini item "Copy"/"Add to chat" tetap disabled sesuai render terakhir.
  const [hasSelection, setHasSelection] = useState(() => session.term.hasSelection());
  useEffect(() => {
    setHasSelection(session.term.hasSelection());
    const sub = session.term.onSelectionChange(() => setHasSelection(session.term.hasSelection()));
    return () => sub.dispose();
  }, [session]);

  const start = useCallback(async (restart: boolean) => {
    const cwd = await workFolder(conversationRef.current);
    const resume = consumeResume(tab.id);
    const error = await (restart ? restartTerminalPty(session, cwd, resume) : startTerminalPty(session, cwd, resume));
    if (error) notify.error(error);
  }, [session, tab.id]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    attachTerminal(session, host);
    session.term.focus();
    if (session.status === "idle") void start(false);
    let timer: number | undefined;
    const observer = new ResizeObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => fitTerminal(session), RESIZE_DEBOUNCE_MS);
    });
    observer.observe(host);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, [session, start]);

  const ended = session.status === "exited" || session.status === "failed";
  const label = agentId ? tab.title : (SHELL_LABELS[shellId] ?? "terminal");
  return (
    <div data-terminal-pane={tab.id} data-terminal-status={session.status} className="flex min-h-0 flex-1 flex-col overflow-hidden bg-background">
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <div className="min-h-0 flex-1 overflow-hidden p-2" onMouseDown={() => session.term.focus()}>
            <div ref={hostRef} aria-label={`${label} terminal`} className="size-full" />
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent>
          <ContextMenuItem
            disabled={!hasSelection}
            onSelect={() => void navigator.clipboard.writeText(session.term.getSelection()).catch(() => undefined)}
          >
            Copy
          </ContextMenuItem>
          <ContextMenuItem
            disabled={!hasSelection}
            onSelect={() => addTextToChat("terminal", "Terminal output", session.term.getSelection(), `${session.term.getSelection().split("\n").length} lines`)}
          >
            Add to chat
          </ContextMenuItem>
          <ContextMenuItem onSelect={() => void pasteIntoTerminal(session)}>Paste</ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem onSelect={() => session.term.selectAll()}>Select all</ContextMenuItem>
          <ContextMenuItem onSelect={() => session.term.clear()}>Clear</ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
      {ended ? (
        <div role="status" className="flex items-center justify-between gap-3 border-t-[0.5px] border-border bg-surface px-3 py-2 text-footnote text-muted-foreground">
          <span>{session.status === "failed" ? session.error : `Process exited (code ${session.exitCode ?? "?"})`}</span>
          <Button type="button" variant="secondary" size={32} aria-label={`Restart ${label}`} onClick={() => void start(true)}>
            Restart
          </Button>
        </div>
      ) : null}
    </div>
  );
}
