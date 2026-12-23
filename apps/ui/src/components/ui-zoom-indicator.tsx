import { useEffect, useState } from "react";
import { ZoomIn } from "lucide-react";
import { zoomPercent } from "@/lib/ui-zoom";

const VISIBLE_MS = 1500;

/** "UI Zoom 110%" in the middle of the window after a change. The live region stays mounted so screen readers announce it. */
export function UiZoomIndicator() {
  const [shown, setShown] = useState<{ level: number } | null>(null);
  useEffect(() => window.works?.desktop?.onZoomChanged?.((level) => setShown({ level })), []);
  useEffect(() => {
    if (!shown) return;
    const timer = window.setTimeout(() => setShown(null), VISIBLE_MS);
    return () => window.clearTimeout(timer);
  }, [shown]);
  return (
    <div role="status" className="pointer-events-none fixed inset-0 z-(--z-toast) grid place-items-center">
      {shown && (
        <div data-zoom-indicator="" className="flex items-center gap-3 rounded-full border-[0.5px] border-hairline-strong bg-popover px-5 py-2.5 text-footnote text-muted-foreground shadow-popover animate-in fade-in-0 motion-reduce:animate-none">
          <ZoomIn aria-hidden="true" className="size-4" />
          UI Zoom <span className="text-body font-semibold tabular-nums text-foreground">{zoomPercent(shown.level)}%</span>
        </div>
      )}
    </div>
  );
}
