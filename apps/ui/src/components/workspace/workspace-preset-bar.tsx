import { useCallback, useState } from "react";
import { LayoutGrid, Minimize2, PanelLeftOpen, RotateCcw } from "lucide-react";
import { IconButton } from "@/components/icon-button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { UnstyledButton } from "@/components/ui/unstyled";
import { resetSidebarWidth, useAppShell } from "@/lib/app-shell";
import {
  countVisiblePanes,
  useWorkspaceLayout,
  type WorkspaceBuiltInPreset,
} from "@/lib/workspace";
import { cn } from "@/lib/utils";
import { useWorkspaceActions } from "./workspace-context";

const WORKSPACE_PRESET_ITEMS: ReadonlyArray<{
  id: WorkspaceBuiltInPreset;
  label: string;
  description: string;
}> = [
  { id: "1", label: "1", description: "1 pane" },
  { id: "2x1", label: "2×1", description: "2 columns" },
  { id: "1x2", label: "1×2", description: "2 rows" },
  { id: "1+3", label: "1+3", description: "1 left and 3 stacked right" },
  { id: "2x2", label: "2×2", description: "2×2 grid" },
  { id: "4x1", label: "4×1", description: "4 columns" },
];

function PresetGlyph({ id }: { id: WorkspaceBuiltInPreset }) {
  return (
    <svg viewBox="0 0 16 16" className="icon-sm shrink-0" fill="none" stroke="currentColor" strokeWidth="1.25" aria-hidden="true">
      <rect x="1.5" y="2.5" width="13" height="11" rx="1.5" />
      {id === "2x1" ? <line x1="8" y1="2.5" x2="8" y2="13.5" /> : null}
      {id === "1x2" ? <line x1="1.5" y1="8" x2="14.5" y2="8" /> : null}
      {id === "1+3" ? (
        <>
          <line x1="8" y1="2.5" x2="8" y2="13.5" />
          <line x1="8" y1="6.2" x2="14.5" y2="6.2" />
          <line x1="8" y1="9.8" x2="14.5" y2="9.8" />
        </>
      ) : null}
      {id === "2x2" ? (
        <>
          <line x1="8" y1="2.5" x2="8" y2="13.5" />
          <line x1="1.5" y1="8" x2="14.5" y2="8" />
        </>
      ) : null}
      {id === "4x1" ? (
        <>
          <line x1="4.75" y1="2.5" x2="4.75" y2="13.5" />
          <line x1="8" y1="2.5" x2="8" y2="13.5" />
          <line x1="11.25" y1="2.5" x2="11.25" y2="13.5" />
        </>
      ) : null}
    </svg>
  );
}

function useWorkspacePresetControls() {
  const layout = useWorkspaceLayout();
  const actions = useWorkspaceActions();
  const { setRail } = useAppShell();
  const visiblePanes = countVisiblePanes(layout);

  const selectPreset = useCallback(
    (preset: WorkspaceBuiltInPreset) => {
      actions.applyPreset(preset);
      if (preset === "4x1") {
        setRail(true);
      } else if (preset === "1" || preset === "2x1") {
        setRail(false);
      }
    },
    [actions, setRail],
  );

  const resetAll = useCallback(() => {
    actions.resetProportions();
    resetSidebarWidth();
  }, [actions]);

  const exitFill = useCallback(() => {
    if (layout.filledGroupId) {
      actions.toggleFillGroup(layout.filledGroupId);
    }
  }, [actions, layout.filledGroupId]);

  return { layout, visiblePanes, selectPreset, resetAll, exitFill };
}

/** Pemicu popover preset kolase saat mode 1 pane agar tab bar tetap ringkas 36 px. */
export function WorkspaceLayoutTrigger() {
  const [open, setOpen] = useState(false);
  const { layout, selectPreset, resetAll } = useWorkspacePresetControls();

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <IconButton
          label="Split & collage presets"
          size={28}
          showTooltip
          data-workspace-layout-trigger=""
          data-no-drag=""
        >
          <LayoutGrid aria-hidden="true" />
        </IconButton>
      </PopoverTrigger>
      <PopoverContent
        tone="panel"
        align="end"
        data-workspace-preset-menu=""
        className="w-60 p-2"
      >
        <div className="mb-1.5 flex items-center justify-between px-1">
          <span className="text-footnote font-medium text-foreground">Split &amp; collage presets</span>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {WORKSPACE_PRESET_ITEMS.map((item) => {
            const active = layout.preset === item.id;
            return (
              <UnstyledButton
                key={item.id}
                type="button"
                aria-label={item.description}
                aria-pressed={active}
                title={item.description}
                data-workspace-preset={item.id}
                onClick={() => {
                  selectPreset(item.id);
                  setOpen(false);
                }}
                className={cn(
                  "flex h-8 items-center justify-center gap-1 rounded-md border-[0.5px] px-2 text-footnote cursor-pointer transition-colors",
                  active
                    ? "border-primary bg-primary font-medium text-primary-foreground"
                    : "border-border bg-card text-muted-foreground hover:bg-surface-2 hover:text-foreground",
                )}
              >
                <PresetGlyph id={item.id} />
                <span>{item.label}</span>
              </UnstyledButton>
            );
          })}
        </div>
        <div className="mt-2 border-t-[0.5px] border-border pt-1.5">
          <UnstyledButton
            type="button"
            data-workspace-reset=""
            onClick={() => {
              resetAll();
              setOpen(false);
            }}
            className="flex h-7 w-full items-center justify-center gap-1.5 rounded-md border-[0.5px] border-border bg-surface-2 px-2 text-footnote text-muted-foreground cursor-pointer transition-colors hover:text-foreground"
          >
            <RotateCcw className="icon-sm" aria-hidden="true" />
            <span>Reset proportions</span>
          </UnstyledButton>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/**
 * Bilah teratas jendela saat multi-pane aktif (Fase 33.3, F5).
 * Mengenakan `.workspace-top-bar` untuk area geser Electron dan clearance `titleBarOverlay`.
 */
export function WorkspacePresetBar() {
  const { layout, selectPreset, resetAll, exitFill } = useWorkspacePresetControls();
  const { docked, toggleSidebar } = useAppShell();
  const isFilled = Boolean(layout.filledGroupId && layout.groups[layout.filledGroupId]);

  return (
    <div
      data-workspace-preset-bar=""
      className="workspace-top-bar flex h-9 shrink-0 items-center justify-between gap-2 border-b-[0.5px] border-border bg-surface px-2"
    >
      <div
        role="toolbar"
        aria-label="Split & collage presets"
        className="flex min-w-0 flex-1 flex-nowrap items-center gap-1 overflow-x-auto"
      >
        {!docked ? (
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
        <span className="hidden shrink-0 pr-1 text-caption text-muted-foreground sm:inline">
          Layout
        </span>
        {WORKSPACE_PRESET_ITEMS.map((item) => {
          const active = layout.preset === item.id;
          return (
            <UnstyledButton
              key={item.id}
              type="button"
              aria-label={item.description}
              aria-pressed={active}
              title={item.description}
              data-workspace-preset={item.id}
              data-no-drag=""
              onClick={() => selectPreset(item.id)}
              className={cn(
                "flex h-[26px] shrink-0 items-center gap-1 rounded-md border-[0.5px] px-2 text-footnote cursor-pointer transition-colors",
                active
                  ? "border-primary bg-primary font-medium text-primary-foreground"
                  : "border-border bg-card text-muted-foreground hover:bg-surface-2 hover:text-foreground",
              )}
            >
              <PresetGlyph id={item.id} />
              <span>{item.label}</span>
            </UnstyledButton>
          );
        })}
        {layout.preset === "custom" ? (
          <span
            data-workspace-preset-custom=""
            className="shrink-0 rounded-md border-[0.5px] border-border bg-surface-2 px-1.5 py-0.5 text-caption text-muted-foreground"
          >
            Custom
          </span>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {isFilled ? (
          <UnstyledButton
            type="button"
            data-workspace-exit-fill=""
            data-no-drag=""
            onClick={exitFill}
            className="flex h-[26px] shrink-0 items-center gap-1 rounded-md border-[0.5px] border-border-strong bg-selected px-2 text-footnote font-medium text-foreground cursor-pointer transition-colors hover:bg-surface-2"
          >
            <Minimize2 className="icon-sm" aria-hidden="true" />
            <span>Exit fill</span>
          </UnstyledButton>
        ) : null}
        <UnstyledButton
          type="button"
          aria-label="Reset proportions"
          title="Reset proportions and sidebar width"
          data-workspace-reset=""
          data-no-drag=""
          onClick={resetAll}
          className="flex h-[26px] shrink-0 items-center gap-1 rounded-md border-[0.5px] border-border bg-transparent px-2 text-footnote text-muted-foreground cursor-pointer transition-colors hover:bg-surface-2 hover:text-foreground"
        >
          <RotateCcw className="icon-sm" aria-hidden="true" />
          <span>Reset</span>
        </UnstyledButton>
      </div>
    </div>
  );
}
