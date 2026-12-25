import { Fragment, useState, type CSSProperties, type DragEvent, type FocusEvent, type MouseEvent, type ReactNode } from "react";
import {
  MAX_WORKSPACE_PANES,
  activateWorkspaceTab,
  collectLeafGroupIds,
  getActiveTab,
  openWorkspaceTab,
  useWorkspaceLayout,
  type SplitEdge,
  type TabGroupLayoutNode,
  type WorkspaceTab,
} from "@/lib/workspace";
import { SplitPanesContext } from "@/lib/workspace/split-panes";
import { cn } from "@/lib/utils";
import { useWorkspaceActions } from "./workspace-context";
import {
  clearActiveWorkspaceDrag,
  readWorkspaceDrag,
  setActiveWorkspaceDrag,
} from "./workspace-drag";
import { WorkspaceResizer } from "./workspace-resizer";
import { WorkspaceTabBar } from "./workspace-tab-bar";
import { UnsavedDialog } from "@/components/file-preview/unsaved-dialog";
import { WorkspaceTabViewport } from "./workspace-tab-viewport";

const SPLIT_EDGE_THRESHOLD = 0.22;
const MIN_PANE_WIDTH_PX = 190;
const MIN_PANE_HEIGHT_PX = 140;

const SPLIT_OVERLAY_CLASSES: Record<SplitEdge, string> = {
  left: "inset-y-1 left-1 right-1/2",
  right: "inset-y-1 left-1/2 right-1",
  top: "inset-x-1 top-1 bottom-1/2",
  bottom: "inset-x-1 top-1/2 bottom-1",
};

function minHorizontalSlots(node: TabGroupLayoutNode): number {
  if (node.type === "leaf") return 1;
  if (node.direction === "horizontal") {
    return node.children.reduce((sum, child) => sum + minHorizontalSlots(child), 0);
  }
  return Math.max(1, ...node.children.map(minHorizontalSlots));
}

function minVerticalSlots(node: TabGroupLayoutNode): number {
  if (node.type === "leaf") return 1;
  if (node.direction === "vertical") {
    return node.children.reduce((sum, child) => sum + minVerticalSlots(child), 0);
  }
  return Math.max(1, ...node.children.map(minVerticalSlots));
}

function detectSplitEdge(event: DragEvent<HTMLElement>): SplitEdge | null {
  const rect = event.currentTarget.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;

  const xFrac = (event.clientX - rect.left) / rect.width;
  const yFrac = (event.clientY - rect.top) / rect.height;

  const candidates: Array<{ edge: SplitEdge; distance: number }> = [];
  if (xFrac <= SPLIT_EDGE_THRESHOLD) candidates.push({ edge: "left", distance: xFrac });
  if (xFrac >= 1 - SPLIT_EDGE_THRESHOLD) candidates.push({ edge: "right", distance: 1 - xFrac });
  if (yFrac <= SPLIT_EDGE_THRESHOLD) candidates.push({ edge: "top", distance: yFrac });
  if (yFrac >= 1 - SPLIT_EDGE_THRESHOLD) candidates.push({ edge: "bottom", distance: 1 - yFrac });

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => a.distance - b.distance);
  return candidates[0]!.edge;
}

export type PaneEdgePlacement = {
  isTopRow: boolean;
  isLeftEdge: boolean;
  isRightEdge: boolean;
};

const ROOT_PLACEMENT: PaneEdgePlacement = {
  isTopRow: true,
  isLeftEdge: true,
  isRightEdge: true,
};

export type WorkspaceSplitViewProps = {
  renderPaneActions?: (ctx: {
    groupId: string;
    isActive: boolean;
    visiblePanes: number;
    isFilled: boolean;
    activeTab: WorkspaceTab | null;
    isTopRow: boolean;
    isRightEdge: boolean;
  }) => ReactNode;
  /** Render badan penuh untuk setiap pane (aktif maupun tidak aktif; 34.17e menghapus Read-only preview). */
  renderPaneBody?: (ctx: {
    groupId: string;
    activeTab: WorkspaceTab | null;
    isActive: boolean;
    visiblePanes: number;
    isFilled: boolean;
  }) => ReactNode;
  /** Alias kompatibilitas untuk tes lama: dipanggil untuk setiap pane chat bila `renderPaneBody` tidak diberikan. */
  renderActivePaneBody?: (ctx: {
    groupId: string;
    activeTab: WorkspaceTab | null;
    isActive: boolean;
  }) => ReactNode;
};

/**
 * Merender pohon split pane 1–4 grup rekursif beserta resizer, swap ⋮⋮, Fill ⤢/⤡, dan drag-to-split tepi (Fase 33.3 & 34.17e).
 */
export function WorkspaceSplitView({
  renderPaneActions,
  renderPaneBody,
  renderActivePaneBody,
}: WorkspaceSplitViewProps) {
  const layout = useWorkspaceLayout();
  const actions = useWorkspaceActions();

  const [splitDropPreview, setSplitDropPreview] = useState<{
    groupId: string;
    edge: SplitEdge;
  } | null>(null);
  const [swapTargetGroupId, setSwapTargetGroupId] = useState<string | null>(null);
  const [hoverGroupId, setHoverGroupId] = useState<string | null>(null);

  const visibleGroupIds = collectLeafGroupIds(layout.root);
  const visiblePanes = visibleGroupIds.length;
  const isMultiPane = visiblePanes > 1;
  const filledGroupId =
    layout.filledGroupId &&
    layout.groups[layout.filledGroupId] &&
    visibleGroupIds.includes(layout.filledGroupId)
      ? layout.filledGroupId
      : null;

  const clearDragVisuals = () => {
    setSplitDropPreview(null);
    setSwapTargetGroupId(null);
    setHoverGroupId(null);
  };

  const handlePaneSwapDragStart = (groupId: string) => {
    setActiveWorkspaceDrag({ kind: "pane-swap", sourceGroupId: groupId });
  };

  const handlePaneDragEnd = () => {
    clearActiveWorkspaceDrag();
    clearDragVisuals();
  };

  const handlePaneDragOver = (event: DragEvent<HTMLDivElement>, groupId: string) => {
    const drag = readWorkspaceDrag(event);
    if (!drag) return;

    if (drag.kind === "pane-swap") {
      if (drag.sourceGroupId === groupId) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
      setSplitDropPreview(null);
      setSwapTargetGroupId((current) => (current === groupId ? current : groupId));
      return;
    }

    if (drag.kind === "chat") {
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
      return;
    }

    // Biarkan WorkspaceTabBar menangani drop di strip tab tanpa memicu split-edge overlay.
    if (event.target instanceof Element && event.target.closest("[data-workspace-tab-bar]")) {
      setSplitDropPreview((current) => (current?.groupId === groupId ? null : current));
      return;
    }

    const sourceGroup = layout.groups[drag.sourceGroupId];
    const canSplitTarget =
      visiblePanes < MAX_WORKSPACE_PANES &&
      (drag.sourceGroupId !== groupId || (sourceGroup?.tabs.length ?? 0) > 1);

    const edge = canSplitTarget ? detectSplitEdge(event) : null;
    if (edge) {
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
      setSwapTargetGroupId(null);
      setSplitDropPreview((current) =>
        current?.groupId === groupId && current.edge === edge ? current : { groupId, edge },
      );
      return;
    }

    if (drag.sourceGroupId && drag.sourceGroupId !== groupId) {
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
      setSplitDropPreview((current) => (current?.groupId === groupId ? null : current));
    }
  };

  // Capture agar jalan juga saat strip tab menghentikan propagasi dragover; menandai pane tujuan untuk blur.
  const handlePaneDragOverCapture = (event: DragEvent<HTMLDivElement>, groupId: string) => {
    const drag = readWorkspaceDrag(event);
    if (!drag || drag.kind === "pane-swap") return;
    if (drag.kind === "tab" && drag.sourceGroupId === groupId) return;
    setHoverGroupId((current) => (current === groupId ? current : groupId));
  };

  const handlePaneDragLeave = (event: DragEvent<HTMLDivElement>, groupId: string) => {
    const related = event.relatedTarget;
    if (related instanceof Node && event.currentTarget.contains(related)) return;
    setSplitDropPreview((current) => (current?.groupId === groupId ? null : current));
    setSwapTargetGroupId((current) => (current === groupId ? null : current));
    setHoverGroupId((current) => (current === groupId ? null : current));
  };

  const handlePaneDrop = (event: DragEvent<HTMLDivElement>, groupId: string) => {
    const drag = readWorkspaceDrag(event);
    clearDragVisuals();
    clearActiveWorkspaceDrag();
    if (!drag) return;

    if (drag.kind === "pane-swap") {
      event.preventDefault();
      if (drag.sourceGroupId !== groupId) {
        actions.swapGroups(drag.sourceGroupId, groupId);
      }
      return;
    }

    if (drag.kind === "chat") {
      event.preventDefault();
      // O-B: izinkan percakapan yang sama dibuka di dua pane berbeda; dedupe hanya di dalam pane tujuan.
      const existingInTarget = layout.groups[groupId]?.tabs.find(
        (tab) => tab.kind === "chat" && tab.conversationId === drag.conversationId,
      );
      if (existingInTarget) {
        activateWorkspaceTab(groupId, existingInTarget.id);
      } else {
        openWorkspaceTab(
          { kind: "chat", conversationId: drag.conversationId, title: drag.title },
          { groupId },
        );
      }
      actions.activateGroup(groupId);
      return;
    }

    const sourceGroupId = drag.sourceGroupId || layout.activeGroupId;
    const sourceGroup = layout.groups[sourceGroupId];
    const canSplitTarget =
      visiblePanes < MAX_WORKSPACE_PANES &&
      (sourceGroupId !== groupId || (sourceGroup?.tabs.length ?? 0) > 1);
    const edge = canSplitTarget
      ? detectSplitEdge(event) ?? (splitDropPreview?.groupId === groupId ? splitDropPreview.edge : null)
      : null;

    if (edge) {
      event.preventDefault();
      actions.dragTabToSplit(sourceGroupId, drag.tabId, groupId, edge);
      return;
    }

    if (sourceGroupId !== groupId) {
      event.preventDefault();
      actions.moveTabToGroup(sourceGroupId, drag.tabId, groupId);
    }
  };

  const shouldIgnorePaneActivation = (target: EventTarget | null) =>
    target instanceof Element &&
    Boolean(
      target.closest("[data-pane-swap-handle], [data-pane-fill-toggle], [data-pane-menu], [data-tab-id], [aria-label='New tab']"),
    );

  const handlePaneClick = (event: MouseEvent<HTMLDivElement>, groupId: string, isActive: boolean) => {
    if (isActive || shouldIgnorePaneActivation(event.target)) return;
    actions.activateGroup(groupId);
  };

  const handlePaneFocusCapture = (event: FocusEvent<HTMLDivElement>, groupId: string, isActive: boolean) => {
    if (isActive || shouldIgnorePaneActivation(event.target)) return;
    actions.activateGroup(groupId);
  };

  const renderLeafPane = (groupId: string, placement: PaneEdgePlacement, style?: CSSProperties) => {
    const isActive = groupId === layout.activeGroupId;
    const activeTab = getActiveTab(layout, groupId);
    const isFilled = filledGroupId === groupId;
    const splitEdge = splitDropPreview?.groupId === groupId ? splitDropPreview.edge : null;
    const isSwapTarget = swapTargetGroupId === groupId;

    return (
      <div
        key={groupId}
        data-workspace-pane={groupId}
        data-pane-group={groupId}
        data-active-pane={isActive ? "true" : "false"}
        data-pane-top-row={placement.isTopRow ? "true" : "false"}
        data-pane-left-edge={placement.isLeftEdge ? "true" : "false"}
        data-pane-right-edge={placement.isRightEdge ? "true" : "false"}
        data-pane-swap-target={isSwapTarget ? "true" : undefined}
        style={style}
        onClick={(event) => handlePaneClick(event, groupId, isActive)}
        onFocusCapture={(event) => handlePaneFocusCapture(event, groupId, isActive)}
        onDragOverCapture={(event) => handlePaneDragOverCapture(event, groupId)}
        onDropCapture={() => setHoverGroupId(null)}
        onDragOver={(event) => handlePaneDragOver(event, groupId)}
        onDragLeave={(event) => handlePaneDragLeave(event, groupId)}
        onDrop={(event) => handlePaneDrop(event, groupId)}
        className={cn(
          "relative flex min-h-0 min-w-0 flex-col overflow-hidden bg-background",
          !style && "flex-1",
          isSwapTarget && "ring-2 ring-inset ring-accent",
        )}
      >
        <WorkspaceTabBar
          groupId={groupId}
          isTopRow={placement.isTopRow}
          isLeftEdge={placement.isLeftEdge}
          isRightEdge={placement.isRightEdge}
          isActivePane={isActive}
          showPaneControls={isMultiPane}
          isFilled={isFilled}
          onToggleFill={() => actions.toggleFillGroup(groupId)}
          onClosePane={() => actions.closeGroup(groupId)}
          onPaneSwapDragStart={handlePaneSwapDragStart}
          onPaneDragEnd={handlePaneDragEnd}
          actions={renderPaneActions?.({
            groupId,
            isActive,
            visiblePanes,
            isFilled,
            activeTab,
            isTopRow: placement.isTopRow,
            isRightEdge: placement.isRightEdge,
          })}
        />

        <SplitPanesContext value={isMultiPane && !isFilled}>
          {renderPaneBody ? (
            renderPaneBody({ groupId, activeTab, isActive, visiblePanes, isFilled })
          ) : !activeTab || activeTab.kind !== "chat" ? (
            isActive && renderActivePaneBody ? (
              renderActivePaneBody({ groupId, activeTab, isActive })
            ) : (
              <WorkspaceTabViewport
                tab={activeTab}
                onNewTab={() => actions.openNewChat(groupId)}
                onWakeTab={(tabId) => actions.wakeTab(groupId, tabId)}
              />
            )
          ) : (
            renderActivePaneBody?.({ groupId, activeTab, isActive }) ?? null
          )}
        </SplitPanesContext>

        {hoverGroupId === groupId && !splitEdge ? (
          <div
            aria-hidden="true"
            data-pane-drop-blur=""
            className="pointer-events-none absolute inset-0 z-(--z-raised) bg-primary/10 backdrop-blur-sm ring-2 ring-inset ring-primary"
          />
        ) : null}

        {splitEdge ? (
          <div
            aria-hidden="true"
            data-split-drop-zone={splitEdge}
            className={cn(
              "pointer-events-none absolute z-(--z-raised) rounded-md border-[1.5px] border-dashed border-primary bg-primary/10",
              SPLIT_OVERLAY_CLASSES[splitEdge],
            )}
          />
        ) : null}
      </div>
    );
  };

  const renderNode = (
    node: TabGroupLayoutNode,
    path: number[],
    placement: PaneEdgePlacement,
    style?: CSSProperties,
  ): ReactNode => {
    if (node.type === "leaf") {
      return renderLeafPane(node.groupId, placement, style);
    }

    const isHorizontal = node.direction === "horizontal";

    return (
      <div
        key={`split-${path.join(".") || "root"}`}
        data-workspace-split={node.direction}
        style={style}
        className={cn(
          "flex min-h-0 min-w-0",
          !style && "flex-1",
          isHorizontal ? "flex-row" : "flex-col",
        )}
      >
        {node.children.map((child, idx) => {
          const ratio = node.ratios[idx] ?? 1 / node.children.length;
          const childStyle: CSSProperties = isHorizontal
            ? {
                flex: `${ratio} 1 0%`,
                minWidth: minHorizontalSlots(child) * MIN_PANE_WIDTH_PX,
              }
            : {
                flex: `${ratio} 1 0%`,
                minHeight: minVerticalSlots(child) * MIN_PANE_HEIGHT_PX,
              };
          const childPlacement: PaneEdgePlacement = isHorizontal
            ? {
                isTopRow: placement.isTopRow,
                isLeftEdge: placement.isLeftEdge && idx === 0,
                isRightEdge: placement.isRightEdge && idx === node.children.length - 1,
              }
            : {
                isTopRow: placement.isTopRow && idx === 0,
                isLeftEdge: placement.isLeftEdge,
                isRightEdge: placement.isRightEdge,
              };
          const childKey = child.type === "leaf" ? child.groupId : `node-${path.join(".")}-${idx}`;

          return (
            <Fragment key={childKey}>
              {renderNode(child, [...path, idx], childPlacement, childStyle)}
              {idx < node.children.length - 1 ? (
                <WorkspaceResizer
                  direction={node.direction}
                  path={path}
                  dividerIndex={idx}
                  ratios={node.ratios}
                  onResizeSplit={actions.resizeSplit}
                  onResizeDivider={actions.resizeSplitDivider}
                />
              ) : null}
            </Fragment>
          );
        })}
      </div>
    );
  };

  if (filledGroupId) {
    return (
      <div
        data-workspace-split-canvas=""
        className="flex min-h-0 min-w-0 flex-1 overflow-x-auto overflow-y-hidden"
      >
        {renderLeafPane(filledGroupId, ROOT_PLACEMENT)}
        <UnsavedDialog />
      </div>
    );
  }

  return (
    <div
      data-workspace-split-canvas=""
      className="flex min-h-0 min-w-0 flex-1 overflow-x-auto overflow-y-hidden"
    >
      {renderNode(layout.root, [], ROOT_PLACEMENT)}
      <UnsavedDialog />
    </div>
  );
}
