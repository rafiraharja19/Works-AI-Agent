import { useRef } from "react";

/**
 * Pegangan tarik tipis di tepi dalam panel (tanpa garis/ikon permanen).
 * `side` = sisi panel tempat pegangan berada: "right" untuk panel kiri, "left" untuk panel kanan.
 */
export function PanelResizeHandle({
  side,
  width,
  onChange,
  label,
}: {
  side: "left" | "right";
  width: number;
  onChange: (width: number) => void;
  label: string;
}) {
  const drag = useRef<{ startX: number; startWidth: number } | null>(null);
  const direction = side === "right" ? 1 : -1;
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      tabIndex={0}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { startX: event.clientX, startWidth: width };
      }}
      onPointerMove={(event) => {
        if (!drag.current) return;
        onChange(drag.current.startWidth + (event.clientX - drag.current.startX) * direction);
      }}
      onPointerUp={() => {
        drag.current = null;
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
      onKeyDown={(event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        const step = event.key === "ArrowRight" ? 16 : -16;
        onChange(width + step * direction);
      }}
      className={`absolute inset-y-0 z-30 w-1.5 cursor-col-resize touch-none bg-transparent transition-colors hover:bg-accent/40 focus-visible:bg-accent/40 focus-visible:outline-none ${side === "right" ? "right-0" : "left-0"}`}
    />
  );
}
