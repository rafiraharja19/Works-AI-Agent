import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { minSplitRatioForDirection, type SplitDirection } from "@/lib/workspace";
import { cn } from "@/lib/utils";

const RESIZER_THICKNESS_PX = 1;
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
 * Pegangan pembatas antar pane split rata tepi (Fase 33.3, F5).
 * Garis dasar 1 px menyambung antar pane dengan hit target melayang 8 px dan sorotan 2 px primary saat hover/fokus/seret.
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
        "group relative z-(--z-raised) shrink-0 touch-none bg-foreground/12 select-none",
        isHorizontalSplit ? "w-px cursor-col-resize" : "h-px cursor-row-resize",
      )}
    >
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-auto absolute flex items-center justify-center",
          isHorizontalSplit ? "inset-y-0 -inset-x-1 cursor-col-resize" : "inset-x-0 -inset-y-1 cursor-row-resize",
        )}
      >
        <span
          className={cn(
            "rounded-full bg-primary transition-opacity duration-(--duration-fast)",
            isHorizontalSplit ? "h-full w-0.5" : "h-0.5 w-full",
            dragging ? "opacity-100" : "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100",
          )}
        />
      </div>
    </div>
  );
}
