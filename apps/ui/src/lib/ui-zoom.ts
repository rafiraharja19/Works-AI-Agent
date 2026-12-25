/**
 * UI zoom (36.0d, Orca `ui-zoom-level.ts`): the whole window scales with Chromium zoom. The desktop main process owns the level
 * (persisted, applied before first paint, validated); this module only reads and requests it. Bounds mirror apps/desktop/src/theme.mjs.
 */
import { useEffect, useState } from "react";

export const UI_ZOOM_MIN = -3;
export const UI_ZOOM_MAX = 5;
export const UI_ZOOM_STEP = 0.5;

const desktop = () => (typeof window === "undefined" ? undefined : window.works?.desktop);

/** Remote browsers have their own zoom; Works offers none there. */
export const hasUiZoom = () => Boolean(desktop()?.setZoom);

export const zoomPercent = (level: number) => Math.round(100 * 1.2 ** level);

export function setUiZoom(level: number): void {
  void desktop()?.setZoom?.(Math.min(UI_ZOOM_MAX, Math.max(UI_ZOOM_MIN, level)));
}

export function useUiZoom(): number {
  const [level, setLevel] = useState(0);
  useEffect(() => {
    let changed = false;
    void desktop()?.getZoom?.().then((value) => !changed && setLevel(value));
    return desktop()?.onZoomChanged?.((value) => {
      changed = true;
      setLevel(value);
    });
  }, []);
  return level;
}
