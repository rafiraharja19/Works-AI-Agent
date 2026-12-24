import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from "react";
import { GripVertical, Maximize2, Minimize2, MoreVertical, PanelLeftOpen, Plus, X } from "lucide-react";
import { IconButton } from "@/components/icon-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TooltipProvider } from "@/components/ui/tooltip";
import { UnstyledButton } from "@/components/ui/unstyled";
import { useAppShell } from "@/lib/app-shell";
import {
  activateWorkspaceTab,
  closeWorkspaceTab,
  keepWorkspaceTab,
  moveWorkspaceTabToGroup,
  reorderWorkspaceTab,
  useWorkspaceLayout,
  type WorkspaceTab,
} from "@/lib/workspace";
import { cn } from "@/lib/utils";
import { NewTabMenu } from "./new-tab-menu";
import { PinnedHomeTabSlot } from "./pinned-home-tab-slot";
import {
  PANE_SWAP_DRAG_MIME,
  TAB_DRAG_MIME,
  TAB_GROUP_DRAG_MIME,
  clearActiveWorkspaceDrag,
  getActiveWorkspaceDrag,
  setActiveWorkspaceDrag,
} from "./workspace-drag";
import { WorkspaceTabContextMenu } from "./workspace-tab-context-menu";
import { WorkspaceTabHoverCard } from "./workspace-tab-hover-card";
import { WorkspaceTabPill, type TabDropPosition } from "./workspace-tab-pill";

export type WorkspaceTabBarProps = {
  groupId?: string;
  isTopRow?: boolean;
  isLeftEdge?: boolean;
  isRightEdge?: boolean;
  isActivePane?: boolean;
  showPaneControls?: boolean;
  isFilled?: boolean;
  onToggleFill?: () => void;
  onClosePane?: () => void;
  onPaneSwapDragStart?: (groupId: string, event: DragEvent<HTMLElement>) => void;
  onPaneDragEnd?: () => void;
  onNewTab?: () => void;
  onActivateTab?: (groupId: string, tabId: string) => void;
  onCloseTab?: (groupId: string, tabId: string) => void;
  onReorderTab?: (groupId: string, tabId: string, targetIndex: number) => void;
  onMoveTabToGroup?: (sourceGroupId: string, tabId: string, targetGroupId: string, targetIndex?: number) => void;
  actions?: ReactNode;
  className?: string;
};

export function WorkspaceTabBar({
  groupId,
  isTopRow = false,
  isLeftEdge = false,
  isRightEdge = false,
  showPaneControls = false,
  isFilled = false,
  onToggleFill,
  onClosePane,
  onPaneSwapDragStart,
  onPaneDragEnd,
  onNewTab,
  onActivateTab,
  onCloseTab,
  onReorderTab,
  onMoveTabToGroup,
  actions,
  className,
}: WorkspaceTabBarProps) {
  const layout = useWorkspaceLayout();
  const { docked, toggleSidebar } = useAppShell();
  const targetGroupId = groupId ?? layout.activeGroupId;
  const group = layout.groups[targetGroupId];
  const tabs = group?.tabs ?? [];
  const homeTabs = tabs.filter((tab) => tab.isPinnedHome);
  const regularTabs = tabs.filter((tab) => !tab.isPinnedHome);
  const activeTabId = group?.activeTabId ?? tabs[0]?.id ?? null;

  const barRef = useRef<HTMLDivElement>(null);
  const draggingTabIdRef = useRef<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ tabId: string; position: Exclude<TabDropPosition, null> } | null>(null);

  useEffect(() => {
    if (!activeTabId) return;
    const escapedId = typeof CSS !== "undefined" && typeof CSS.escape === "function"
      ? CSS.escape(activeTabId)
      : activeTabId.replace(/"/g, '\\"');
    const tabEl = barRef.current?.querySelector<HTMLElement>(`[data-tab-id="${escapedId}"]`);
    if (tabEl && typeof tabEl.scrollIntoView === "function") {
      tabEl.scrollIntoView({ inline: "nearest", block: "nearest" });
    }
  }, [activeTabId]);

  const handleActivate = (tabId: string) => {
    if (onActivateTab) {
      onActivateTab(targetGroupId, tabId);
      return;
    }
    activateWorkspaceTab(targetGroupId, tabId);
  };

  const handleClose = (tabId: string) => {
    if (onCloseTab) {
      onCloseTab(targetGroupId, tabId);
      return;
    }
    closeWorkspaceTab(targetGroupId, tabId);
  };

  const handleReorder = (tabId: string, targetIndex: number) => {
    if (onReorderTab) {
      onReorderTab(targetGroupId, tabId, targetIndex);
      return;
    }
    reorderWorkspaceTab(targetGroupId, tabId, targetIndex);
  };

  const handleMoveToGroup = (sourceGroupId: string, tabId: string, targetIndex?: number) => {
    if (onMoveTabToGroup) {
      onMoveTabToGroup(sourceGroupId, tabId, targetGroupId, targetIndex);
      return;
    }
    moveWorkspaceTabToGroup(sourceGroupId, tabId, targetGroupId, targetIndex);
  };

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, tabId: string) => {
    if (tabs.length <= 1) return;
    const currentIndex = tabs.findIndex((t) => t.id === tabId);
    if (currentIndex === -1) return;

    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") nextIndex = (currentIndex + 1) % tabs.length;
    else if (event.key === "ArrowLeft") nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = tabs.length - 1;

    if (nextIndex === null) return;
    const nextTab = tabs[nextIndex];
    if (!nextTab) return;
    event.preventDefault();
    handleActivate(nextTab.id);
    window.requestAnimationFrame(() => {
      document.querySelector<HTMLElement>(`[data-tab-id="${CSS.escape(nextTab.id)}"] [role="tab"]`)?.focus();
    });
  };

  const resolveDropPosition = (
    event: DragEvent<HTMLDivElement>,
    targetTab: WorkspaceTab,
    sourceTabId: string,
    sourceGroupId: string,
  ): Exclude<TabDropPosition, null> => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width > 0 && event.clientX > 0) {
      return event.clientX < rect.left + rect.width / 2 ? "before" : "after";
    }
    if (sourceGroupId === targetGroupId) {
      const sourceIndex = tabs.findIndex((t) => t.id === sourceTabId);
      const targetIndex = tabs.findIndex((t) => t.id === targetTab.id);
      if (sourceIndex !== -1 && targetIndex !== -1 && sourceIndex < targetIndex) {
        return "after";
      }
    }
    return "before";
  };

  const readDraggedTab = (event: DragEvent<HTMLElement>): { tabId: string; sourceGroupId: string } | null => {
    const active = getActiveWorkspaceDrag();
    if (active) {
      return active.kind === "tab" ? { tabId: active.tabId, sourceGroupId: active.sourceGroupId } : null;
    }

    const mimeTabId = event.dataTransfer?.getData(TAB_DRAG_MIME);
    if (mimeTabId) {
      const sourceGroupId = event.dataTransfer?.getData(TAB_GROUP_DRAG_MIME) || targetGroupId;
      return { tabId: mimeTabId, sourceGroupId };
    }

    const fallbackId = event.dataTransfer?.getData("text/plain") || draggingTabIdRef.current;
    if (fallbackId) {
      return { tabId: fallbackId, sourceGroupId: targetGroupId };
    }
    return null;
  };

  const handleDragStart = (event: DragEvent<HTMLDivElement>, tab: WorkspaceTab) => {
    if (tab.isPinnedHome) {
      event.preventDefault();
      return;
    }
    draggingTabIdRef.current = tab.id;
    setActiveWorkspaceDrag({ kind: "tab", tabId: tab.id, sourceGroupId: targetGroupId });
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData(TAB_DRAG_MIME, tab.id);
      event.dataTransfer.setData(TAB_GROUP_DRAG_MIME, targetGroupId);
      event.dataTransfer.setData("text/plain", tab.id);
    }
  };

  const handleDragOverTab = (event: DragEvent<HTMLDivElement>, targetTab: WorkspaceTab) => {
    const drag = readDraggedTab(event);
    if (!drag || targetTab.isPinnedHome) return;
    if (drag.sourceGroupId === targetGroupId && drag.tabId === targetTab.id) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
    const position = resolveDropPosition(event, targetTab, drag.tabId, drag.sourceGroupId);
    setDropTarget((current) =>
      current?.tabId === targetTab.id && current.position === position ? current : { tabId: targetTab.id, position },
    );
  };

  const handleDragLeaveTab = (event: DragEvent<HTMLDivElement>, targetTab: WorkspaceTab) => {
    const related = event.relatedTarget;
    if (related instanceof Node && event.currentTarget.contains(related)) return;
    setDropTarget((current) => (current?.tabId === targetTab.id ? null : current));
  };

  const handleDropOnTab = (event: DragEvent<HTMLDivElement>, targetTab: WorkspaceTab) => {
    const drag = readDraggedTab(event);
    const position =
      dropTarget?.tabId === targetTab.id
        ? dropTarget.position
        : drag
          ? resolveDropPosition(event, targetTab, drag.tabId, drag.sourceGroupId)
          : "before";
    draggingTabIdRef.current = null;
    clearActiveWorkspaceDrag();
    setDropTarget(null);

    if (!drag || targetTab.isPinnedHome) return;
    if (drag.sourceGroupId === targetGroupId && drag.tabId === targetTab.id) return;
    event.preventDefault();
    event.stopPropagation();

    if (drag.sourceGroupId === targetGroupId) {
      const withoutSource = tabs.filter((tab) => tab.id !== drag.tabId);
      const targetIndexInWithout = withoutSource.findIndex((tab) => tab.id === targetTab.id);
      if (targetIndexInWithout === -1) return;
      const insertIndex = position === "after" ? targetIndexInWithout + 1 : targetIndexInWithout;
      handleReorder(drag.tabId, insertIndex);
      return;
    }

    const targetIndex = tabs.findIndex((tab) => tab.id === targetTab.id);
    if (targetIndex === -1) return;
    const insertIndex = position === "after" ? targetIndex + 1 : targetIndex;
    handleMoveToGroup(drag.sourceGroupId, drag.tabId, insertIndex);
  };

  const handleDragOverStrip = (event: DragEvent<HTMLDivElement>) => {
    const drag = readDraggedTab(event);
    if (!drag) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
  };

  const handleDropOnStrip = (event: DragEvent<HTMLDivElement>) => {
    const drag = readDraggedTab(event);
    draggingTabIdRef.current = null;
    clearActiveWorkspaceDrag();
    setDropTarget(null);
    if (!drag) return;
    event.preventDefault();
    event.stopPropagation();
    if (drag.sourceGroupId === targetGroupId) {
      handleReorder(drag.tabId, Math.max(0, tabs.length - 1));
    } else {
      handleMoveToGroup(drag.sourceGroupId, drag.tabId, tabs.length);
    }
  };

  const handleDragEnd = () => {
    draggingTabIdRef.current = null;
    clearActiveWorkspaceDrag();
    setDropTarget(null);
    onPaneDragEnd?.();
  };

  const handleSwapDragStart = (event: DragEvent<HTMLDivElement>) => {
    setActiveWorkspaceDrag({ kind: "pane-swap", sourceGroupId: targetGroupId });
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData(PANE_SWAP_DRAG_MIME, targetGroupId);
      event.dataTransfer.setData("text/plain", targetGroupId);
    }
    onPaneSwapDragStart?.(targetGroupId, event);
  };

  const handleSwapDragEnd = () => {
    clearActiveWorkspaceDrag();
    onPaneDragEnd?.();
  };

  return (
    <TooltipProvider delayDuration={350} skipDelayDuration={120}>
      <div
        ref={barRef}
        data-workspace-tab-bar=""
        data-group-id={targetGroupId}
        onDragOver={handleDragOverStrip}
        onDrop={handleDropOnStrip}
        className={cn(
          "workspace-tab-bar flex h-12 shrink-0 items-center gap-1 bg-background px-1.5",
          isTopRow && "workspace-top-drag",
          isTopRow && isRightEdge && "workspace-titlebar-clearance",
          className,
        )}
      >
      {isTopRow && isLeftEdge && !docked ? (
        <IconButton
          label="Open navigation"
          size={28}
          onClick={toggleSidebar}
          data-no-drag=""
          data-sidebar-overlay-trigger=""
        >
          <PanelLeftOpen aria-hidden="true" />
        </IconButton>
      ) : null}
      {showPaneControls ? (
        <div
          draggable
          aria-label="Drag to swap pane"
          title="Drag to swap pane"
          data-pane-swap-handle={targetGroupId}
          data-no-drag=""
          onDragStart={handleSwapDragStart}
          onDragEnd={handleSwapDragEnd}
          className="flex h-8 w-5 shrink-0 cursor-grab items-center justify-center rounded-sm text-muted-foreground hover:bg-surface-2 hover:text-foreground active:cursor-grabbing"
        >
          <GripVertical className="icon-sm" aria-hidden="true" />
        </div>
      ) : null}
      <div
        role="tablist"
        aria-label="Workspace tabs"
        className="flex h-full min-w-0 flex-1 items-center gap-1"
      >
        <PinnedHomeTabSlot
          groupId={targetGroupId}
          allTabs={tabs}
          tabs={homeTabs}
          activeTabId={activeTabId}
          onActivate={handleActivate}
          onTabKeyDown={handleTabKeyDown}
        />
        <WorkspaceTabContextMenu groupId={targetGroupId}>
          <div
            data-workspace-tab-strip=""
            className="workspace-tab-strip flex min-w-0 items-center gap-1 overflow-x-auto"
            onDragOver={handleDragOverStrip}
            onDrop={handleDropOnStrip}
          >
            {regularTabs.map((tab) => {
              const hasClosableOtherTabs = tabs.some(
                (candidate) => candidate.id !== tab.id && !candidate.isPinned && !candidate.isPinnedHome,
              );
              return (
                <WorkspaceTabContextMenu
                  key={tab.id}
                  groupId={targetGroupId}
                  tab={tab}
                  hasClosableOtherTabs={hasClosableOtherTabs}
                >
                  <WorkspaceTabHoverCard tab={tab} active={tab.id === activeTabId}>
                    <WorkspaceTabPill
                      tab={tab}
                      active={tab.id === activeTabId}
                      dropIndicator={dropTarget?.tabId === tab.id ? dropTarget.position : null}
                      onActivate={handleActivate}
                      onClose={handleClose}
                      onDoubleClick={tab.isPreview ? () => keepWorkspaceTab(targetGroupId, tab.id) : undefined}
                      onKeyDown={(event) => handleTabKeyDown(event, tab.id)}
                      onDragStart={handleDragStart}
                      onDragOver={handleDragOverTab}
                      onDragLeave={handleDragLeaveTab}
                      onDrop={handleDropOnTab}
                      onDragEnd={handleDragEnd}
                    />
                  </WorkspaceTabHoverCard>
                </WorkspaceTabContextMenu>
              );
            })}
          </div>
        </WorkspaceTabContextMenu>
        {onNewTab ? (
          <UnstyledButton
            type="button"
            aria-label="New tab"
            title="New tab"
            data-no-drag=""
            onClick={onNewTab}
            className="flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground cursor-pointer transition-colors hover:bg-surface-2 hover:text-foreground"
          >
            <Plus className="icon-md" aria-hidden="true" />
          </UnstyledButton>
        ) : (
          <NewTabMenu groupId={targetGroupId}>
            <UnstyledButton
              type="button"
              aria-label="New tab"
              title="New tab"
              data-no-drag=""
              className="flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground cursor-pointer transition-colors hover:bg-surface-2 hover:text-foreground"
            >
              <Plus className="icon-md" aria-hidden="true" />
            </UnstyledButton>
          </NewTabMenu>
        )}
        <WorkspaceTabContextMenu groupId={targetGroupId}>
          <div
            data-workspace-tab-spacer=""
            className="h-full min-w-0 flex-1"
            onDragOver={handleDragOverStrip}
            onDrop={handleDropOnStrip}
          />
        </WorkspaceTabContextMenu>
      </div>
      {actions || showPaneControls ? (
        <div data-workspace-tab-actions="" className="flex shrink-0 items-center gap-0.5 pl-1">
          {actions}
          {showPaneControls ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <UnstyledButton
                  type="button"
                  aria-label="Panel menu"
                  title="Panel menu"
                  data-pane-menu={targetGroupId}
                  data-no-drag=""
                  onClick={(event) => event.stopPropagation()}
                  className="flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground cursor-pointer transition-colors hover:bg-surface-2 hover:text-foreground"
                >
                  <MoreVertical className="icon-sm" aria-hidden="true" />
                </UnstyledButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem data-pane-fill-toggle={targetGroupId} onClick={() => onToggleFill?.()}>
                  {isFilled ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}
                  {isFilled ? "Restore split layout" : "Fill panel"}
                </DropdownMenuItem>
                <DropdownMenuItem data-pane-close={targetGroupId} onClick={() => onClosePane?.()}>
                  <X aria-hidden="true" />
                  Close panel
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      ) : null}
      </div>
    </TooltipProvider>
  );
}
