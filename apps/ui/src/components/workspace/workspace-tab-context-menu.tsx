import type { ReactNode } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Columns2,
  CopyMinus,
  LayoutGrid,
  Minimize2,
  RotateCcw,
  X,
} from "lucide-react";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { useAppShell } from "@/lib/app-shell";
import {
  MAX_WORKSPACE_PANES,
  countVisiblePanes,
  useWorkspaceLayout,
  type WorkspaceTab,
} from "@/lib/workspace";
import { useWorkspaceActions } from "./workspace-context";
import {
  WORKSPACE_PRESET_ITEMS,
  applyPresetWithSidebarSync,
  resetWorkspaceAndSidebar,
} from "./workspace-presets";

export type WorkspaceTabContextMenuProps = {
  groupId: string;
  tab?: WorkspaceTab;
  hasClosableOtherTabs?: boolean;
  children: ReactNode;
};

/** Menu klik kanan tab & strip (poin 4 revisi pemilik, selaras Orca): Move Tab to Split, Layout Presets, Reset & Close. */
export function WorkspaceTabContextMenu({
  groupId,
  tab,
  hasClosableOtherTabs = false,
  children,
}: WorkspaceTabContextMenuProps) {
  const layout = useWorkspaceLayout();
  const actions = useWorkspaceActions();
  const { setRail } = useAppShell();

  const visiblePanes = countVisiblePanes(layout);
  const isFilled = Boolean(layout.filledGroupId && layout.groups[layout.filledGroupId]);
  const splitDisabled = !tab || tab.isPinnedHome || visiblePanes >= MAX_WORKSPACE_PANES;
  const closeDisabled = !tab || tab.isPinned || Boolean(tab.isPinnedHome);

  const layoutSubmenu = (
    <ContextMenuSub>
      <ContextMenuSubTrigger data-tab-ctx-layout="">
        <LayoutGrid aria-hidden="true" />
        <span>Layout Presets</span>
      </ContextMenuSubTrigger>
      <ContextMenuSubContent>
        {WORKSPACE_PRESET_ITEMS.map((item) => {
          const active = layout.preset === item.id;
          return (
            <ContextMenuItem
              key={item.id}
              data-workspace-preset={item.id}
              onSelect={() => applyPresetWithSidebarSync(item.id, actions.applyPreset, setRail)}
            >
              {active ? (
                <Check className="text-accent-link" aria-hidden="true" />
              ) : (
                <span className="inline-block w-4 shrink-0" aria-hidden="true" />
              )}
              <span>{`${item.label} · ${item.description}`}</span>
            </ContextMenuItem>
          );
        })}
        <ContextMenuSeparator />
        {isFilled ? (
          <ContextMenuItem
            data-workspace-exit-fill=""
            onSelect={() => {
              if (layout.filledGroupId) actions.toggleFillGroup(layout.filledGroupId);
            }}
          >
            <Minimize2 aria-hidden="true" />
            <span>Restore split layout</span>
          </ContextMenuItem>
        ) : null}
        <ContextMenuItem
          data-workspace-reset=""
          onSelect={() => resetWorkspaceAndSidebar(actions.resetProportions)}
        >
          <RotateCcw aria-hidden="true" />
          <span>Reset proportions</span>
        </ContextMenuItem>
      </ContextMenuSubContent>
    </ContextMenuSub>
  );

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent>
        {tab ? (
          <>
            <ContextMenuSub>
              <ContextMenuSubTrigger disabled={splitDisabled} data-tab-ctx-move-split="">
                <Columns2 aria-hidden="true" />
                <span>Move Tab to Split</span>
              </ContextMenuSubTrigger>
              <ContextMenuSubContent>
                <ContextMenuItem
                  disabled={splitDisabled}
                  data-tab-ctx-split="right"
                  onSelect={() => actions.moveTabToSplit(groupId, tab.id, "right")}
                >
                  <ArrowRight aria-hidden="true" />
                  <span>Right</span>
                </ContextMenuItem>
                <ContextMenuItem
                  disabled={splitDisabled}
                  data-tab-ctx-split="left"
                  onSelect={() => actions.moveTabToSplit(groupId, tab.id, "left")}
                >
                  <ArrowLeft aria-hidden="true" />
                  <span>Left</span>
                </ContextMenuItem>
                <ContextMenuItem
                  disabled={splitDisabled}
                  data-tab-ctx-split="bottom"
                  onSelect={() => actions.moveTabToSplit(groupId, tab.id, "bottom")}
                >
                  <ArrowDown aria-hidden="true" />
                  <span>Down</span>
                </ContextMenuItem>
                <ContextMenuItem
                  disabled={splitDisabled}
                  data-tab-ctx-split="top"
                  onSelect={() => actions.moveTabToSplit(groupId, tab.id, "top")}
                >
                  <ArrowUp aria-hidden="true" />
                  <span>Up</span>
                </ContextMenuItem>
              </ContextMenuSubContent>
            </ContextMenuSub>
            {layoutSubmenu}
            <ContextMenuSeparator />
            <ContextMenuItem
              disabled={closeDisabled}
              data-tab-ctx-close=""
              onSelect={() => actions.closeTab(groupId, tab.id)}
            >
              <X aria-hidden="true" />
              <span>Close</span>
              <ContextMenuShortcut>Ctrl+W</ContextMenuShortcut>
            </ContextMenuItem>
            <ContextMenuItem
              disabled={!hasClosableOtherTabs}
              data-tab-ctx-close-others=""
              onSelect={() => actions.closeOtherTabs(groupId, tab.id)}
            >
              <CopyMinus aria-hidden="true" />
              <span>Close Others</span>
            </ContextMenuItem>
          </>
        ) : (
          <>
            {layoutSubmenu}
            <ContextMenuSeparator />
            {isFilled ? (
              <ContextMenuItem
                data-workspace-exit-fill=""
                onSelect={() => {
                  if (layout.filledGroupId) actions.toggleFillGroup(layout.filledGroupId);
                }}
              >
                <Minimize2 aria-hidden="true" />
                <span>Restore split layout</span>
              </ContextMenuItem>
            ) : null}
            <ContextMenuItem
              data-workspace-reset=""
              onSelect={() => resetWorkspaceAndSidebar(actions.resetProportions)}
            >
              <RotateCcw aria-hidden="true" />
              <span>Reset proportions</span>
            </ContextMenuItem>
          </>
        )}
      </ContextMenuContent>
    </ContextMenu>
  );
}
