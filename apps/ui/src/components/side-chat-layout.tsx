import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { GripHorizontal } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import {
  clampFloat,
  clampPanelSize,
  fitsSplit,
  isHorizontalSplit,
  resizeFloat,
  setSideChatLayout,
  useSideChatLayout,
  type FloatRect,
} from "@/lib/side-chat/layout";
import { cn } from "@/lib/utils";

type Edge = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
const EDGES: Edge[] = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];
const KEY_STEP = 24;

const HANDLE_CLASS: Record<Edge, string> = {
  n: "inset-x-2 -top-1 h-2 cursor-ns-resize",
  s: "inset-x-2 -bottom-1 h-2 cursor-ns-resize",
  e: "inset-y-2 -right-1 w-2 cursor-ew-resize",
  w: "inset-y-2 -left-1 w-2 cursor-ew-resize",
  ne: "-right-1 -top-1 h-3 w-3 cursor-nesw-resize",
  nw: "-left-1 -top-1 h-3 w-3 cursor-nwse-resize",
  se: "-bottom-1 -right-1 h-3 w-3 cursor-nwse-resize",
  sw: "-bottom-1 -left-1 h-3 w-3 cursor-nesw-resize",
};

/** Seret dengan pointer capture; `move` dipanggil tiap gerakan dengan selisih dari titik awal, `end` sekali di akhir. */
function trackPointer(event: ReactPointerEvent<HTMLElement>, move: (dx: number, dy: number) => void, end: (dx: number, dy: number) => void) {
  event.preventDefault();
  const startX = event.clientX;
  const startY = event.clientY;
  const target = event.currentTarget;
  target.setPointerCapture(event.pointerId);
  const onMove = (e: PointerEvent) => move(e.clientX - startX, e.clientY - startY);
  const onEnd = (e: PointerEvent) => {
    target.removeEventListener("pointermove", onMove);
    target.removeEventListener("pointerup", onEnd);
    target.removeEventListener("pointercancel", onEnd);
    end(e.clientX - startX, e.clientY - startY);
  };
  target.addEventListener("pointermove", onMove);
  target.addEventListener("pointerup", onEnd);
  target.addEventListener("pointercancel", onEnd);
}

/**
 * Tata letak panel Side Chat (14b.10c-3/4): kiri, kanan, atas, bawah (berdampingan dengan main chat dan bisa diubah ukurannya),
 * Fill (menutupi main chat), dan mengambang di dalam area chat. Main chat selalu tetap terpasang (stream dan gulirnya terjaga);
 * ia hanya menyempit lewat flex (tanpa `transform`, K3) atau menjadi `inert` saat tertutup panel. Bila ruang tak cukup untuk
 * dua area berdampingan, panel otomatis menjadi overlay penuh.
 */
export function SideChatLayout({ open, main, panel }: { open: boolean; main: ReactNode; panel: ReactNode }) {
  const { t } = useI18n();
  const layout = useSideChatLayout();
  const containerRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [dragSize, setDragSize] = useState<number | null>(null);
  const [dragRect, setDragRect] = useState<FloatRect | null>(null);

  // Ukuran dibaca dari offsetWidth/offsetHeight, satu kali per frame (K4).
  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    let frame = 0;
    const measure = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        setBox((current) => (current.width === element.offsetWidth && current.height === element.offsetHeight ? current : { width: element.offsetWidth, height: element.offsetHeight }));
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(frame);
    };
  }, []);

  const { position } = layout;
  const side = position !== "float" ? position : null;
  const horizontal = side ? isHorizontalSplit(side) : true;
  const measuredSize = horizontal ? box.width : box.height;
  const available = measuredSize || 10_000; // sebelum terukur: anggap lapang
  const measured = box.width > 0 && box.height > 0;
  const size = side ? clampPanelSize(side, dragSize ?? (horizontal ? layout.width : layout.height), available) : 0;
  const mode: "closed" | "split" | "overlay" | "fill" | "float" = !open
    ? "closed"
    : layout.fill
      ? "fill"
      : position === "float"
        ? "float"
        : !measured || fitsSplit(side!, size, measuredSize)
          ? "split"
          : "overlay";
  const floatBounds = { width: box.width || 10_000, height: box.height || 10_000 };
  const rect = clampFloat(dragRect ?? layout.float, floatBounds);

  const separatorKeys = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!side) return;
    const grow = side === "right" || side === "bottom" ? (horizontal ? "ArrowLeft" : "ArrowUp") : horizontal ? "ArrowRight" : "ArrowDown";
    const shrink = side === "right" || side === "bottom" ? (horizontal ? "ArrowRight" : "ArrowDown") : horizontal ? "ArrowLeft" : "ArrowUp";
    if (event.key !== grow && event.key !== shrink) return;
    event.preventDefault();
    const next = clampPanelSize(side, size + (event.key === grow ? KEY_STEP : -KEY_STEP), available);
    setSideChatLayout(horizontal ? { width: next } : { height: next });
  };

  const startSeparatorDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!side) return;
    const sign = side === "right" || side === "bottom" ? -1 : 1; // separator ke arah main memperbesar panel
    const start = size;
    const pick = (dx: number, dy: number) => clampPanelSize(side, start + sign * (horizontal ? dx : dy), available);
    trackPointer(event, (dx, dy) => setDragSize(pick(dx, dy)), (dx, dy) => {
      setDragSize(null);
      setSideChatLayout(horizontal ? { width: pick(dx, dy) } : { height: pick(dx, dy) });
    });
  };

  const startMove = (event: ReactPointerEvent<HTMLElement>) => {
    const start = rect;
    const bounds = floatBounds;
    trackPointer(event, (dx, dy) => setDragRect(clampFloat({ ...start, x: start.x + dx, y: start.y + dy }, bounds)), (dx, dy) => {
      setDragRect(null);
      setSideChatLayout({ float: clampFloat({ ...start, x: start.x + dx, y: start.y + dy }, bounds) });
    });
  };

  const startResize = (edge: Edge) => (event: ReactPointerEvent<HTMLElement>) => {
    const start = rect;
    const bounds = floatBounds;
    trackPointer(event, (dx, dy) => setDragRect(resizeFloat(start, edge, dx, dy, bounds)), (dx, dy) => {
      setDragRect(null);
      setSideChatLayout({ float: resizeFloat(start, edge, dx, dy, bounds) });
    });
  };

  // Panah menggeser jendela mengambang; Shift+panah mengubah ukurannya (sudut kanan-bawah).
  const floatKeys = (event: ReactKeyboardEvent<HTMLElement>) => {
    const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!delta) return;
    event.preventDefault();
    const bounds = floatBounds;
    const [dx, dy] = [delta[0]! * 16, delta[1]! * 16];
    setSideChatLayout({ float: event.shiftKey ? resizeFloat(rect, "se", dx, dy, bounds) : clampFloat({ ...rect, x: rect.x + dx, y: rect.y + dy }, bounds) });
  };

  const directionClass = { left: "flex-row-reverse", right: "flex-row", top: "flex-col-reverse", bottom: "flex-col" }[side ?? "right"];
  const borderClass = { left: "border-r", right: "border-l", top: "border-b", bottom: "border-t" }[side ?? "right"];
  const panelStyle: CSSProperties | undefined =
    mode === "split" ? (horizontal ? { width: size } : { height: size }) : mode === "float" ? { left: rect.x, top: rect.y, width: rect.width, height: rect.height } : undefined;

  return (
    <div ref={containerRef} data-side-chat-layout={mode} className={cn("relative flex h-full min-h-0 w-full min-w-0", directionClass)}>
      <div className="min-h-0 min-w-0 flex-1" inert={mode === "fill" || mode === "overlay" ? true : undefined}>
        {main}
      </div>
      {mode === "split" && side ? (
        <div
          role="separator"
          aria-orientation={horizontal ? "vertical" : "horizontal"}
          aria-label={t("bot.sideChatResize")}
          aria-valuenow={size}
          aria-valuemin={horizontal ? 280 : 200}
          tabIndex={0}
          onPointerDown={startSeparatorDrag}
          onKeyDown={separatorKeys}
          className={cn("shrink-0 touch-none transition-colors hover:bg-border focus-visible:bg-border-strong ", horizontal ? "w-1 cursor-ew-resize" : "h-1 cursor-ns-resize")}
        />
      ) : null}
      {mode !== "closed" ? (
        <div
          data-side-chat-wrapper={mode}
          style={panelStyle}
          className={cn(
            "flex min-h-0 min-w-0 flex-col bg-background",
            mode === "split" && cn("shrink-0 overflow-hidden", borderClass, "border-border"),
            mode === "split" && horizontal && "side-chat-enter",
            (mode === "fill" || mode === "overlay") && "absolute inset-0 z-(--z-sidechat)",
            mode === "float" && "absolute z-(--z-sidechat) rounded-xl border border-border shadow-(--shadow-window)",
          )}
        >
          {mode === "float" ? (
            <>
              <div
                role="button"
                tabIndex={0}
                aria-label={t("bot.sideChatMoveWindow")}
                onPointerDown={startMove}
                onKeyDown={floatKeys}
                className="flex h-5 shrink-0 cursor-grab touch-none items-center justify-center rounded-t-xl text-muted-foreground hover:bg-surface-2 focus-visible:bg-surface-2 active:cursor-grabbing"
              >
                <GripHorizontal className="icon-sm" aria-hidden="true" />
              </div>
              {EDGES.map((edge) => (
                <div key={edge} data-resize-handle={edge} onPointerDown={startResize(edge)} className={cn("absolute z-(--z-raised) touch-none", HANDLE_CLASS[edge])} />
              ))}
            </>
          ) : null}
          <div className="min-h-0 flex-1 overflow-hidden rounded-b-xl" style={mode === "split" && horizontal ? { minWidth: size } : undefined}>
            {panel}
          </div>
        </div>
      ) : null}
    </div>
  );
}
