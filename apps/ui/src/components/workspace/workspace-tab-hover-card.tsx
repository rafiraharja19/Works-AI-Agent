import {
  forwardRef,
  useState,
  type ComponentPropsWithoutRef,
  type DragEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useChatStore } from "@/lib/chat-store";
import { SAFE_NEW_TAB_URL, type WorkspaceTab } from "@/lib/workspace";
import { TAB_KIND_LABELS } from "./tab-labels";
import {
  TAB_STATUS_LABELS,
  WorkspaceTabColorDot,
  WorkspaceTabIcon,
  WorkspaceTabStatusDot,
} from "./tab-meta";
import { useWorkspaceTabProviderId } from "./use-workspace-tab-provider";

const PROVIDER_DISPLAY_NAMES: Record<string, string> = {
  anthropic: "Anthropic",
  openai: "OpenAI",
  gemini: "Gemini",
  deepseek: "DeepSeek",
  ollama: "Ollama",
  lmstudio: "LM Studio",
  openrouter: "OpenRouter",
  groq: "Groq",
  mistral: "Mistral",
  xai: "xAI",
  together: "Together",
  fireworks: "Fireworks",
  cerebras: "Cerebras",
};

function formatProviderName(providerId: string): string {
  const key = providerId.trim().toLowerCase();
  return PROVIDER_DISPLAY_NAMES[key] ?? providerId;
}

function terminalShellLabel(tab: WorkspaceTab): string {
  switch (tab.shellId) {
    case "git-bash":
      return "Git Bash";
    case "cmd":
      return "Command prompt";
    case "wsl":
      return "WSL";
    case "agent-cli":
      return tab.agentCliId?.trim() || "CLI agent";
    default:
      return "PowerShell";
  }
}

export type WorkspaceTabHoverCardProps = Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  tab: WorkspaceTab;
  active: boolean;
  children: ReactNode;
};

/**
 * Kartu pratinjau hover tab (§15.2.4) memakai primitif Tooltip Fase 29 dengan posisi di bawah WorkspaceTabBar
 * agar aman dari kontrol jendela OS. Meneruskan ref & event ContextMenu/Drag secara utuh ke pil tab.
 */
export const WorkspaceTabHoverCard = forwardRef<HTMLDivElement, WorkspaceTabHoverCardProps>(
  function WorkspaceTabHoverCard(
    { tab, active, children, onContextMenu, onDragStart, ...triggerProps },
    ref,
  ) {
    const [open, setOpen] = useState(false);
    const chatStore = useChatStore();
    const resolvedProviderId = useWorkspaceTabProviderId(tab, active);

    const displayTitle = tab.customTitle || tab.title;
    const hasCustomTitle = Boolean(tab.customTitle && tab.customTitle !== tab.title);
    const isDormant = (tab.kind === "terminal" || tab.kind === "browser") && tab.dormant !== false;

    let detailText: string | null = null;
    let detailMono = false;

    if (tab.kind === "browser") {
      detailText = tab.url || SAFE_NEW_TAB_URL;
      detailMono = true;
    } else if (tab.kind === "file-preview") {
      if (tab.filePath) {
        detailText = tab.filePath;
        detailMono = true;
      }
    } else if (tab.kind === "terminal") {
      const shell = terminalShellLabel(tab);
      detailText = isDormant ? `${shell} · Dormant` : shell;
    } else if (tab.kind === "side-chat") {
      const matchedParent = tab.conversationId
        ? chatStore.conversations.find((conv) => conv.id === tab.conversationId)?.title?.trim() ||
          (chatStore.conversationId === tab.conversationId
            ? chatStore.activeConversation?.title?.trim()
            : undefined)
        : undefined;
      detailText = matchedParent || "Parent conversation";
    } else if (tab.kind === "chat") {
      if (resolvedProviderId) {
        detailText = `Provider: ${formatProviderName(resolvedProviderId)}`;
      } else if (!tab.conversationId) {
        detailText = "New conversation";
      }
    } else if (tab.kind === "bot-chat" || tab.kind === "bot-settings") {
      if (tab.botId) {
        detailText = resolvedProviderId
          ? `Bot: ${tab.botId} · ${formatProviderName(resolvedProviderId)}`
          : `Bot: ${tab.botId}`;
      } else if (resolvedProviderId) {
        detailText = `Provider: ${formatProviderName(resolvedProviderId)}`;
      }
    }

    const handleContextMenu = (event: MouseEvent<HTMLDivElement>) => {
      setOpen(false);
      onContextMenu?.(event);
    };

    const handleDragStart = (event: DragEvent<HTMLDivElement>) => {
      setOpen(false);
      onDragStart?.(event);
    };

    return (
      <Tooltip open={open} onOpenChange={setOpen}>
        <TooltipTrigger
          asChild
          ref={ref as unknown as React.Ref<HTMLButtonElement>}
          {...(triggerProps as Record<string, unknown>)}
          onContextMenu={handleContextMenu as unknown as React.MouseEventHandler<HTMLButtonElement>}
          onDragStart={handleDragStart as unknown as React.DragEventHandler<HTMLButtonElement>}
        >
          {children}
        </TooltipTrigger>
        <TooltipContent
          side="bottom"
          align="start"
          sideOffset={12}
          data-tab-hover-card={tab.id}
          className="w-64 max-w-72 rounded-xl border-hairline-strong bg-pop p-3 text-left text-foreground shadow-popover"
        >
          <div className="flex items-start gap-2">
            <span className="mt-0.5 shrink-0">
              <WorkspaceTabIcon
                kind={tab.kind}
                providerId={resolvedProviderId}
                botAvatarUrl={tab.botAvatarUrl}
                shellId={tab.shellId}
                agentCliId={tab.agentCliId}
                url={tab.url}
                dormant={tab.dormant}
                filePath={tab.filePath}
                title={displayTitle}
              />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <WorkspaceTabColorDot color={tab.color} />
                <span className="line-clamp-2 break-words text-footnote font-medium text-foreground">
                  {displayTitle}
                </span>
              </div>
              {hasCustomTitle ? (
                <div className="mt-0.5 truncate text-caption text-muted-foreground">
                  {`Original: ${tab.title}`}
                </div>
              ) : null}
            </div>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="rounded-sm bg-surface-2 px-1.5 py-0.5 text-caption text-muted-foreground">
              {TAB_KIND_LABELS[tab.kind]}
            </span>
            {tab.isPinnedHome ? (
              <span className="rounded-sm bg-surface-2 px-1.5 py-0.5 text-caption text-muted-foreground">
                Pinned home
              </span>
            ) : tab.isPinned ? (
              <span className="rounded-sm bg-surface-2 px-1.5 py-0.5 text-caption text-muted-foreground">
                Pinned
              </span>
            ) : null}
            {tab.status !== "idle" ? (
              <span className="inline-flex items-center gap-1 rounded-sm bg-surface-2 px-1.5 py-0.5 text-caption text-foreground">
                <span aria-hidden="true" className="flex">
                  <WorkspaceTabStatusDot status={tab.status} />
                </span>
                <span>{TAB_STATUS_LABELS[tab.status]}</span>
              </span>
            ) : null}
            {isDormant ? (
              <span className="rounded-sm bg-surface-2 px-1.5 py-0.5 text-caption text-muted-foreground">
                Dormant
              </span>
            ) : null}
          </div>

          {detailText ? (
            <div
              className={
                detailMono
                  ? "mt-2 line-clamp-2 break-all border-t-[0.5px] border-border pt-1.5 font-mono text-caption text-muted-foreground"
                  : "mt-2 truncate border-t-[0.5px] border-border pt-1.5 text-caption text-muted-foreground"
              }
            >
              {detailText}
            </div>
          ) : null}
          {tab.isPreview ? <div className="mt-1.5 text-caption text-muted-foreground">Double-click to keep open</div> : null}
        </TooltipContent>
      </Tooltip>
    );
  },
);
