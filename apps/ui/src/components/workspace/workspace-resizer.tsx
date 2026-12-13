import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { minSplitRatioForDirection, type SplitDirection } from "@/lib/workspace";
import { cn } from "@/lib/utils";

const RESIZER_THICKNESS_PX = 8;
const KEYBOARD_STEP = 0.05;
const MIN_HORIZONTAL_PANE_PX = 190;
const MIN_VERTICAL_PANE_PX = 140;

export type WorkspaceResizerProps = {
  direction: SplitDirection;
  path: readonly number[];
  dividerIndex: number;
  ratios: readonly number[];
  onResizeSplit: (path: readonly number[], ratios: readonly number[]) => void;
  onResizeDivider: (path: readonly number[], dividerIndex: number, deltaFraction: number) => void;
};

/**
 * Pegangan pembatas antar pane split (Fase 33.3, F5).
 * Mengikuti pola pegangan resize AppSidebar (area seret 8 px, garis visual 2 px yang menyala primary saat hover/fokus/seret).
 */
export function WorkspaceResizer({
  direction,
  path,
  dividerIndex,
  ratios,
  onResizeSplit,
  onResizeDivider,
}: WorkspaceResizerProps) {
  const [dragging, setDragging] = useState(false);
  const dragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
    };
  }, []);

  const isHorizontalSplit = direction === "horizontal";

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();

    const target = event.currentTarget;
    const parentEl = target.parentElement;
    const rect = parentEl?.getBoundingClientRect();
    const rawContainerSize = isHorizontalSplit ? rect?.width ?? 0 : rect?.height ?? 0;
    const containerSize = rawContainerSize > 0 ? rawContainerSize : 800;
    const resizerCount = Math.max(0, ratios.length - 1);
    const availablePx = Math.max(1, containerSize - resizerCount * RESIZER_THICKNESS_PX);

    const startCoord = isHorizontalSplit ? event.clientX : event.clientY;
    const startRatios = [...ratios];
    const startA = startRatios[dividerIndex] ?? 0.5;
    const startB = startRatios[dividerIndex + 1] ?? 0.5;
    const pairTotal = startA + startB;

    const modelMin = Math.min(minSplitRatioForDirection(direction), 1 / Math.max(1, startRatios.length));
    const pxMin = isHorizontalSplit
      ? availablePx >= MIN_HORIZONTAL_PANE_PX * 2
        ? Math.min(MIN_HORIZONTAL_PANE_PX / availablePx, pairTotal / 2)
        : 0
      : availablePx >= MIN_VERTICAL_PANE_PX * 2
        ? Math.min(MIN_VERTICAL_PANE_PX / availablePx, pairTotal / 2)
        : 0;
    const effectiveMin = Math.min(pairTotal / 2, Math.max(modelMin, pxMin));

    try {
      target.setPointerCapture?.(event.pointerId);
    } catch {
      // jsdom atau pointer sintetis mungkin belum mendukung capture
    }

    setDragging(true);

    const onMove = (moveEvent: globalThis.PointerEvent) => {
      const coord = isHorizontalSplit ? moveEvent.clientX : moveEvent.clientY;
      const deltaPx = coord - startCoord;
      const deltaRatio = deltaPx / availablePx;
      const nextA = Math.min(Math.max(effectiveMin, startA + deltaRatio), Math.max(effectiveMin, pairTotal - effectiveMin));
      const nextB = pairTotal - nextA;
      const nextRatios = startRatios.map((r, idx) => {
        if (idx === dividerIndex) return nextA;
        if (idx === dividerIndex + 1) return nextB;
        return r;
      });
      onResizeSplit(path, nextRatios);
    };

    const cleanup = () => {
      setDragging(false);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      try {
        target.releasePointerCapture?.(event.pointerId);
      } catch {
        // abaikan
      }
      dragCleanupRef.current = null;
    };

    const onUp = () => cleanup();

    dragCleanupRef.current?.();
    dragCleanupRef.current = cleanup;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    let delta: number | null = null;
    if (isHorizontalSplit) {
      if (event.key === "ArrowLeft") delta = -KEYBOARD_STEP;
      else if (event.key === "ArrowRight") delta = KEYBOARD_STEP;
    } else {
      if (event.key === "ArrowUp") delta = -KEYBOARD_STEP;
      else if (event.key === "ArrowDown") delta = KEYBOARD_STEP;
    }
    if (delta === null) return;
    event.preventDefault();
    onResizeDivider(path, dividerIndex, delta);
  };

  const handleDoubleClick = () => {
    const startA = ratios[dividerIndex] ?? 0.5;
    const startB = ratios[dividerIndex + 1] ?? 0.5;
    const half = (startA + startB) / 2;
    const nextRatios = ratios.map((r, idx) => (idx === dividerIndex || idx === dividerIndex + 1 ? half : r));
    onResizeSplit(path, nextRatios);
  };

  const valuePct = Math.round((ratios[dividerIndex] ?? 0.5) * 100);

  return (
    <div
      role="separator"
      aria-orientation={isHorizontalSplit ? "vertical" : "horizontal"}
      aria-label={isHorizontalSplit ? "Resize split columns" : "Resize split rows"}
      aria-valuemin={14}
      aria-valuemax={86}
      aria-valuenow={valuePct}
      tabIndex={0}
      data-workspace-resizer={isHorizontalSplit ? "vertical" : "horizontal"}
      data-resizer-path={path.join(".")}
      data-resizer-index={dividerIndex}
      data-no-drag=""
      onPointerDown={handlePointerDown}
      onKeyDown={handleKeyDown}
      onDoubleClick={handleDoubleClick}
      className={cn(
        "group relative flex shrink-0 touch-none items-center justify-center bg-transparent select-none",
        isHorizontalSplit
          ? "w-2 cursor-col-resize after:h-7 after:w-0.5 hover:after:h-12 focus-visible:after:h-12"
          : "h-2 cursor-row-resize after:h-0.5 after:w-7 hover:after:w-14 focus-visible:after:w-14",
        "after:rounded-full after:bg-border after:opacity-65 after:transition-[width,height,background-color,opacity] after:duration-(--duration-fast) hover:after:bg-primary hover:after:opacity-100 focus-visible:after:bg-primary focus-visible:after:opacity-100",
        dragging && (isHorizontalSplit ? "after:h-12 after:bg-primary after:opacity-100" : "after:w-14 after:bg-primary after:opacity-100"),
      )}
    />
  );
}
