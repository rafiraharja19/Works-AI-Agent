import {
  forwardRef,
  type DragEvent,
  type HTMLAttributes,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { Pin, X } from "lucide-react";
import { AgentStatusChip } from "@/components/agent-status-chip";
import { UnstyledButton } from "@/components/ui/unstyled";
import { useIsDirty } from "@/lib/docx-edit";
import { useTabGone } from "@/lib/file-preview";
import type { WorkspaceTab } from "@/lib/workspace";
import { cn } from "@/lib/utils";
import { WorkspaceTabColorDot, WorkspaceTabIcon, WorkspaceTabStatusDot } from "./tab-meta";
import { useWorkspaceTabProviderId } from "./use-workspace-tab-provider";

export type TabDropPosition = "before" | "after" | null;

type DivTriggerProps = Omit<
  HTMLAttributes<HTMLDivElement>,
  "onDragStart" | "onDragOver" | "onDragLeave" | "onDrop" | "onDragEnd" | "onContextMenu" | "onKeyDown"
>;

export type WorkspaceTabPillProps = DivTriggerProps & {
  tab: WorkspaceTab;
  active: boolean;
  dropIndicator?: TabDropPosition;
  onActivate: (tabId: string) => void;
  onClose?: (tabId: string) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLButtonElement>) => void;
  onDragStart?: (event: DragEvent<HTMLDivElement>, tab: WorkspaceTab) => void;
  onDragOver?: (event: DragEvent<HTMLDivElement>, tab: WorkspaceTab) => void;
  onDragLeave?: (event: DragEvent<HTMLDivElement>, tab: WorkspaceTab) => void;
  onDrop?: (event: DragEvent<HTMLDivElement>, tab: WorkspaceTab) => void;
  onDragEnd?: (event: DragEvent<HTMLDivElement>) => void;
  onContextMenu?: (event: MouseEvent<HTMLDivElement>) => void;
};

export const WorkspaceTabPill = forwardRef<HTMLDivElement, WorkspaceTabPillProps>(
  function WorkspaceTabPill(
    {
      tab,
      active,
      dropIndicator = null,
      onActivate,
      onClose,
      onKeyDown,
      onDragStart,
      onDragOver,
      onDragLeave,
      onDrop,
      onDragEnd,
      onContextMenu,
      className,
      onMouseDown,
      onAuxClick,
      ...rest
    },
    ref,
  ) {
    const displayTitle = tab.customTitle || tab.title;
    const closable = !tab.isPinned && !tab.isPinnedHome && Boolean(onClose);
    const resolvedProviderId = useWorkspaceTabProviderId(tab, active);
    const gone = useTabGone(`${tab.id}\n${tab.filePath}`);
    const unsaved = useIsDirty(tab.id);

    return (
      <div
        ref={ref}
        {...rest}
        data-tab-id={tab.id}
        data-tab-kind={tab.kind}
        data-tab-color={tab.color ?? "none"}
        data-tab-active={active ? "true" : "false"}
        data-tab-pinned={tab.isPinned ? "true" : "false"}
        data-tab-pinned-home={tab.isPinnedHome ? "true" : "false"}
        data-drop-position={dropIndicator ?? undefined}
        draggable={!tab.isPinnedHome}
        onMouseDown={(event) => {
          onMouseDown?.(event);
          if (event.button === 1) event.preventDefault();
        }}
        onAuxClick={(event) => {
          onAuxClick?.(event);
          if (event.button === 1) {
            event.preventDefault();
            if (closable) onClose?.(tab.id);
          }
        }}
        onDragStart={(event) => {
          (rest as { onDragStart?: (e: DragEvent<HTMLDivElement>) => void }).onDragStart?.(event);
          onDragStart?.(event, tab);
        }}
        onDragOver={(event) => onDragOver?.(event, tab)}
        onDragLeave={(event) => onDragLeave?.(event, tab)}
        onDrop={(event) => onDrop?.(event, tab)}
        onDragEnd={(event) => onDragEnd?.(event)}
        onContextMenu={(event) => {
          event.stopPropagation();
          onContextMenu?.(event);
        }}
        className={cn(
          "group/tab relative inline-flex h-8 max-w-40 min-w-0 shrink-0 items-center rounded-md border-[0.5px] text-footnote select-none transition-colors duration-(--duration-fast) ease-(--ease-standard)",
          active
            ? "border-border-strong bg-selected text-foreground"
            : "border-transparent text-muted-foreground hover:bg-surface-2 hover:text-foreground",
          className,
        )}
      >
        {dropIndicator === "before" ? (
          <span
            aria-hidden="true"
            data-drop-marker="before"
            className="pointer-events-none absolute inset-y-0.5 left-0 w-0.5 rounded-full bg-primary"
          />
        ) : null}
        {dropIndicator === "after" ? (
          <span
            aria-hidden="true"
            data-drop-marker="after"
            className="pointer-events-none absolute inset-y-0.5 right-0 w-0.5 rounded-full bg-primary"
          />
        ) : null}
        <UnstyledButton
          type="button"
          role="tab"
          aria-selected={active}
          tabIndex={active ? 0 : -1}
          onClick={() => onActivate(tab.id)}
          onKeyDown={onKeyDown}
          className={cn(
            "flex h-full min-w-0 flex-1 items-center gap-1.5 rounded-md pl-2 text-left cursor-pointer",
            closable ? "pr-1" : "pr-2",
          )}
        >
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
          <WorkspaceTabColorDot color={tab.color} />
          <span className={cn("truncate", tab.isPreview && "italic", gone && "line-through")}>{displayTitle}</span>
          {gone ? <span className="sr-only">(deleted)</span> : null}
          {unsaved ? <span data-unsaved="" aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-foreground" /> : null}
          {unsaved ? <span className="sr-only">(unsaved changes)</span> : null}
          <WorkspaceTabStatusDot status={tab.status} />
          {tab.kind === "terminal" && tab.shellId === "agent-cli" ? <AgentStatusChip tabId={tab.id} compact /> : null}
          {tab.isPinned ? (
            <Pin className="icon-sm shrink-0 text-muted-foreground opacity-65" aria-hidden="true" />
          ) : null}
        </UnstyledButton>
        {closable ? (
          <UnstyledButton
            type="button"
            aria-label="Close tab"
            title="Close tab"
            onClick={(event) => {
              event.stopPropagation();
              onClose?.(tab.id);
            }}
            className="mr-1 flex size-5 shrink-0 items-center justify-center rounded-sm text-muted-foreground cursor-pointer transition-colors hover:bg-surface-2 hover:text-foreground"
          >
            <X className="icon-sm" aria-hidden="true" />
          </UnstyledButton>
        ) : null}
      </div>
    );
  },
);
