import { useRef, type ReactNode } from "react";
import * as ContextMenuPrimitive from "@radix-ui/react-context-menu";
import {
  AppWindow,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Columns2,
  CopyMinus,
  LayoutGrid,
  Minimize2,
  Pencil,
  Pin,
  PinOff,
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
import { cn } from "@/lib/utils";
import {
  MAX_WORKSPACE_PANES,
  WORKSPACE_TAB_COLORS,
  countVisiblePanes,
  keepWorkspaceTab,
  useWorkspaceLayout,
  type WorkspaceTab,
  type WorkspaceTabColor,
} from "@/lib/workspace";
import { useWorkspaceActions } from "./workspace-context";
import {
  WORKSPACE_PRESET_ITEMS,
  applyPresetWithSidebarSync,
  resetWorkspaceAndSidebar,
} from "./workspace-presets";

type TabColorSwatchMeta = {
  attr: string;
  label: string;
  className: string;
};

const TAB_COLOR_SWATCHES: Record<string, TabColorSwatchMeta> = {
  none: {
    attr: "none",
    label: "No color",
    className: "border border-dashed border-muted-foreground bg-transparent",
  },
  blue: {
    attr: "blue",
    label: "Blue",
    className: "bg-status-info",
  },
  green: {
    attr: "green",
    label: "Green",
    className: "bg-status-success",
  },
  yellow: {
    attr: "yellow",
    label: "Yellow",
    className: "bg-status-warning",
  },
  red: {
    attr: "red",
    label: "Red",
    className: "bg-destructive",
  },
  purple: {
    attr: "purple",
    label: "Purple",
    className: "bg-status-pro",
  },
};

function swatchMeta(color: WorkspaceTabColor): TabColorSwatchMeta {
  return TAB_COLOR_SWATCHES[color ?? "none"]!;
}

export type WorkspaceTabContextMenuProps = {
  groupId: string;
  tab?: WorkspaceTab;
  hasClosableOtherTabs?: boolean;
  children: ReactNode;
};

/** Menu klik kanan tab & strip (§15.2.4): Split, Layout presets, Pop out (KP-4), Pin, Change title, Tab color, & Close. */
export function WorkspaceTabContextMenu({
  groupId,
  tab,
  hasClosableOtherTabs = false,
  children,
}: WorkspaceTabContextMenuProps) {
  const layout = useWorkspaceLayout();
  const actions = useWorkspaceActions();
  const { setRail } = useAppShell();
  const openingDialogRef = useRef(false);

  const visiblePanes = countVisiblePanes(layout);
  const isFilled = Boolean(layout.filledGroupId && layout.groups[layout.filledGroupId]);
  const splitDisabled = !tab || tab.isPinnedHome || visiblePanes >= MAX_WORKSPACE_PANES;
  const closeDisabled = !tab || tab.isPinned || Boolean(tab.isPinnedHome);
  const canPopOutSideChat = Boolean(
    tab &&
      (tab.kind === "side-chat" || (tab.kind === "chat" && Boolean(tab.conversationId) && !tab.dormant)) &&
      typeof window !== "undefined" &&
      window.works?.desktop?.openSideChatWindow,
  );

  const layoutSubmenu = (
    <ContextMenuSub>
      <ContextMenuSubTrigger data-tab-ctx-layout="">
        <LayoutGrid aria-hidden="true" />
        <span>Layout presets</span>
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
      <ContextMenuContent
        onCloseAutoFocus={(event) => {
          if (openingDialogRef.current) {
            openingDialogRef.current = false;
            event.preventDefault();
          }
        }}
      >
        {tab ? (
          <>
            <ContextMenuSub>
              <ContextMenuSubTrigger disabled={splitDisabled} data-tab-ctx-move-split="">
                <Columns2 aria-hidden="true" />
                <span>Move tab to split</span>
              </ContextMenuSubTrigger>
              <ContextMenuSubContent>
                <ContextMenuItem
                  disabled={splitDisabled}
                  data-tab-ctx-split="right"
                  onSelect={() => actions.moveTabToSplit(groupId, tab.id, "right")}
                >
                  <ArrowRight aria-hidden="true" />
                  <span>Right</span>
                  <ContextMenuShortcut>Ctrl+\</ContextMenuShortcut>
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
            {canPopOutSideChat ? (
              <ContextMenuItem
                data-tab-ctx-pop-out=""
                onSelect={() => {
                  void actions.popOutSideChatTab(groupId, tab.id);
                }}
              >
                <AppWindow aria-hidden="true" />
                <span>Pop out to window</span>
              </ContextMenuItem>
            ) : null}
            <ContextMenuSeparator />
            {tab.isPreview ? (
              <ContextMenuItem onSelect={() => keepWorkspaceTab(groupId, tab.id)}>
                <Check aria-hidden="true" />
                <span>Keep open</span>
              </ContextMenuItem>
            ) : null}
            <ContextMenuItem
              disabled={Boolean(tab.isPinnedHome)}
              data-tab-ctx-pin=""
              onSelect={() => actions.togglePinTab(groupId, tab.id)}
            >
              {tab.isPinned ? <PinOff aria-hidden="true" /> : <Pin aria-hidden="true" />}
              <span>{tab.isPinned ? "Unpin tab" : "Pin tab"}</span>
            </ContextMenuItem>
            <ContextMenuItem
              data-tab-ctx-rename=""
              onSelect={() => {
                openingDialogRef.current = true;
                actions.requestRenameTab(groupId, tab.id);
              }}
            >
              <Pencil aria-hidden="true" />
              <span>Change title…</span>
              <ContextMenuShortcut>F2</ContextMenuShortcut>
            </ContextMenuItem>
            <ContextMenuSeparator />
            <div data-tab-ctx-color-section="" className="px-2 py-1">
              <div className="mb-1.5 text-caption text-muted-foreground">Tab color</div>
              <div className="flex items-center gap-1.5">
                {WORKSPACE_TAB_COLORS.map((option) => {
                  const meta = swatchMeta(option);
                  const selected = tab.color === option;
                  return (
                    <ContextMenuPrimitive.Item
                      key={meta.attr}
                      aria-label={meta.label}
                      aria-checked={selected}
                      data-tab-color-option={meta.attr}
                      onSelect={() => actions.setTabColor(groupId, tab.id, option)}
                      className={cn(
                        "relative flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full p-0.5 outline-none transition-transform data-[highlighted]:scale-110",
                        selected && "ring-2 ring-foreground",
                      )}
                    >
                      <span
                        className={cn(
                          "flex size-full items-center justify-center rounded-full",
                          meta.className,
                        )}
                      >
                        {option === null ? (
                          <span
                            aria-hidden="true"
                            className="h-[0.5px] w-2.5 rotate-45 bg-muted-foreground"
                          />
                        ) : null}
                      </span>
                    </ContextMenuPrimitive.Item>
                  );
                })}
              </div>
            </div>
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
              className="text-destructive-text focus:bg-status-danger-bg focus:text-destructive-text [&>svg]:text-destructive-text"
            >
              <CopyMinus aria-hidden="true" />
              <span>Close others</span>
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
