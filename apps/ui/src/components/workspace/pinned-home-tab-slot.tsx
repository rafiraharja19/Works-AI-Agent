import type { KeyboardEvent } from "react";
import type { WorkspaceTab } from "@/lib/workspace";
import { WorkspaceTabContextMenu } from "./workspace-tab-context-menu";
import { WorkspaceTabHoverCard } from "./workspace-tab-hover-card";
import { WorkspaceTabPill } from "./workspace-tab-pill";

export type PinnedHomeTabSlotProps = {
  groupId: string;
  allTabs: readonly WorkspaceTab[];
  tabs: readonly WorkspaceTab[];
  activeTabId: string | null;
  onActivate: (tabId: string) => void;
  onTabKeyDown?: (event: KeyboardEvent<HTMLButtonElement>, tabId: string) => void;
};

/** Slot terpisah di ujung kiri WorkspaceTabBar untuk tab `isPinnedHome` (tanpa tombol tutup). */
export function PinnedHomeTabSlot({
  groupId,
  allTabs,
  tabs,
  activeTabId,
  onActivate,
  onTabKeyDown,
}: PinnedHomeTabSlotProps) {
  if (tabs.length === 0) return null;

  return (
    <div
      data-pinned-home-slot=""
      className="mr-0.5 flex shrink-0 items-center gap-1 border-r border-border-strong pr-1.5"
    >
      {tabs.map((tab) => {
        const hasClosableOtherTabs = allTabs.some(
          (candidate) => candidate.id !== tab.id && !candidate.isPinned && !candidate.isPinnedHome,
        );
        return (
          <WorkspaceTabContextMenu
            key={tab.id}
            groupId={groupId}
            tab={tab}
            hasClosableOtherTabs={hasClosableOtherTabs}
          >
            <WorkspaceTabHoverCard tab={tab} active={tab.id === activeTabId}>
              <WorkspaceTabPill
                tab={tab}
                active={tab.id === activeTabId}
                onActivate={onActivate}
                onKeyDown={onTabKeyDown ? (event) => onTabKeyDown(event, tab.id) : undefined}
              />
            </WorkspaceTabHoverCard>
          </WorkspaceTabContextMenu>
        );
      })}
    </div>
  );
}
