import { useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { UnstyledButton } from "@/components/ui/unstyled";
import {
  activateWorkspaceTab,
  closeWorkspaceTab,
  openNewChatWorkspaceTab,
  reorderWorkspaceTab,
  useWorkspaceLayout,
  type WorkspaceTab,
} from "@/lib/workspace";
import { startNewConversation } from "@/lib/chat-store";
import { cn } from "@/lib/utils";
import { PinnedHomeTabSlot } from "./pinned-home-tab-slot";
import { WorkspaceTabPill, type TabDropPosition } from "./workspace-tab-pill";

const TAB_DRAG_MIME = "application/x-works-tab-id";

export type WorkspaceTabBarProps = {
  groupId?: string;
  onNewTab?: () => void;
  onActivateTab?: (groupId: string, tabId: string) => void;
  onCloseTab?: (groupId: string, tabId: string) => void;
  onReorderTab?: (groupId: string, tabId: string, targetIndex: number) => void;
  actions?: ReactNode;
  className?: string;
};

export function WorkspaceTabBar({
  groupId,
  onNewTab,
  onActivateTab,
  onCloseTab,
  onReorderTab,
  actions,
  className,
}: WorkspaceTabBarProps) {
  const layout = useWorkspaceLayout();
  const targetGroupId = groupId ?? layout.activeGroupId;
  const group = layout.groups[targetGroupId];
  const tabs = group?.tabs ?? [];
  const homeTabs = tabs.filter((tab) => tab.isPinnedHome);
  const regularTabs = tabs.filter((tab) => !tab.isPinnedHome);
  const activeTabId = group?.activeTabId ?? tabs[0]?.id ?? null;

  const draggingTabIdRef = useRef<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ tabId: string; position: Exclude<TabDropPosition, null> } | null>(null);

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

  const handleNewTab = () => {
    if (onNewTab) {
      onNewTab();
      return;
    }
    openNewChatWorkspaceTab({ groupId: targetGroupId });
    startNewConversation();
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

  const resolveDropPosition = (event: DragEvent<HTMLDivElement>, targetTab: WorkspaceTab, sourceTabId: string): Exclude<TabDropPosition, null> => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width > 0 && event.clientX > 0) {
      return event.clientX < rect.left + rect.width / 2 ? "before" : "after";
    }
    const sourceIndex = tabs.findIndex((t) => t.id === sourceTabId);
    const targetIndex = tabs.findIndex((t) => t.id === targetTab.id);
    if (sourceIndex !== -1 && targetIndex !== -1 && sourceIndex < targetIndex) {
      return "after";
    }
    return "before";
  };

  const readDraggedTabId = (event: DragEvent<HTMLElement>): string | null => {
    return (
      event.dataTransfer?.getData(TAB_DRAG_MIME) ||
      event.dataTransfer?.getData("text/plain") ||
      draggingTabIdRef.current
    );
  };

  const handleDragStart = (event: DragEvent<HTMLDivElement>, tab: WorkspaceTab) => {
    if (tab.isPinnedHome) {
      event.preventDefault();
      return;
    }
    draggingTabIdRef.current = tab.id;
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData(TAB_DRAG_MIME, tab.id);
      event.dataTransfer.setData("text/plain", tab.id);
    }
  };

  const handleDragOverTab = (event: DragEvent<HTMLDivElement>, targetTab: WorkspaceTab) => {
    const sourceTabId = readDraggedTabId(event);
    if (!sourceTabId || sourceTabId === targetTab.id || targetTab.isPinnedHome) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
    const position = resolveDropPosition(event, targetTab, sourceTabId);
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
    event.preventDefault();
    event.stopPropagation();
    const sourceTabId = readDraggedTabId(event);
    const position =
      dropTarget?.tabId === targetTab.id
        ? dropTarget.position
        : sourceTabId
          ? resolveDropPosition(event, targetTab, sourceTabId)
          : "before";
    draggingTabIdRef.current = null;
    setDropTarget(null);

    if (!sourceTabId || sourceTabId === targetTab.id || targetTab.isPinnedHome) return;
    const withoutSource = tabs.filter((tab) => tab.id !== sourceTabId);
    const targetIndexInWithout = withoutSource.findIndex((tab) => tab.id === targetTab.id);
    if (targetIndexInWithout === -1) return;

    const insertIndex = position === "after" ? targetIndexInWithout + 1 : targetIndexInWithout;
    handleReorder(sourceTabId, insertIndex);
  };

  const handleDragOverStrip = (event: DragEvent<HTMLDivElement>) => {
    const sourceTabId = readDraggedTabId(event);
    if (!sourceTabId) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
  };

  const handleDropOnStrip = (event: DragEvent<HTMLDivElement>) => {
    const sourceTabId = readDraggedTabId(event);
    draggingTabIdRef.current = null;
    setDropTarget(null);
    if (!sourceTabId) return;
    event.preventDefault();
    handleReorder(sourceTabId, Math.max(0, tabs.length - 1));
  };

  const handleDragEnd = () => {
    draggingTabIdRef.current = null;
    setDropTarget(null);
  };

  return (
    <div
      data-workspace-tab-bar=""
      data-group-id={targetGroupId}
      className={cn(
        "workspace-tab-bar flex h-9 shrink-0 items-center gap-1 border-b-[0.5px] border-border bg-surface px-1.5",
        className,
      )}
    >
      <div
        role="tablist"
        aria-label="Workspace tabs"
        className="flex min-w-0 flex-1 items-center gap-1"
      >
        <PinnedHomeTabSlot
          tabs={homeTabs}
          activeTabId={activeTabId}
          onActivate={handleActivate}
          onTabKeyDown={handleTabKeyDown}
        />
        <div
          data-workspace-tab-strip=""
          className="flex min-w-0 items-center gap-1 overflow-x-auto"
          onDragOver={handleDragOverStrip}
          onDrop={handleDropOnStrip}
        >
          {regularTabs.map((tab) => (
            <WorkspaceTabPill
              key={tab.id}
              tab={tab}
              active={tab.id === activeTabId}
              dropIndicator={dropTarget?.tabId === tab.id ? dropTarget.position : null}
              onActivate={handleActivate}
              onClose={handleClose}
              onKeyDown={(event) => handleTabKeyDown(event, tab.id)}
              onDragStart={handleDragStart}
              onDragOver={handleDragOverTab}
              onDragLeave={handleDragLeaveTab}
              onDrop={handleDropOnTab}
              onDragEnd={handleDragEnd}
            />
          ))}
        </div>
        <UnstyledButton
          type="button"
          aria-label="New tab"
          title="New tab"
          onClick={handleNewTab}
          className="flex size-[26px] shrink-0 items-center justify-center rounded-md text-muted-foreground cursor-pointer transition-colors hover:bg-surface-2 hover:text-foreground"
        >
          <Plus className="icon-md" aria-hidden="true" />
        </UnstyledButton>
      </div>
      {actions ? (
        <div data-workspace-tab-actions="" className="flex shrink-0 items-center gap-0.5 pl-1">
          {actions}
        </div>
      ) : null}
    </div>
  );
}
