import type { KeyboardEvent } from "react";
import type { WorkspaceTab } from "@/lib/workspace";
import { WorkspaceTabPill } from "./workspace-tab-pill";

export type PinnedHomeTabSlotProps = {
  tabs: readonly WorkspaceTab[];
  activeTabId: string | null;
  onActivate: (tabId: string) => void;
  onTabKeyDown?: (event: KeyboardEvent<HTMLButtonElement>, tabId: string) => void;
};

/** Slot terpisah di ujung kiri WorkspaceTabBar untuk tab `isPinnedHome` (tanpa tombol tutup). */
export function PinnedHomeTabSlot({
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
      {tabs.map((tab) => (
        <WorkspaceTabPill
          key={tab.id}
          tab={tab}
          active={tab.id === activeTabId}
          onActivate={onActivate}
          onKeyDown={onTabKeyDown ? (event) => onTabKeyDown(event, tab.id) : undefined}
        />
      ))}
    </div>
  );
}
