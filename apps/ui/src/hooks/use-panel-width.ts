import { useCallback, useState } from "react";

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function readStoredWidth(key: string, fallback: number, min: number, max: number): number {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = Number(window.localStorage.getItem(key));
    return Number.isFinite(raw) && raw > 0 ? clamp(raw, min, max) : fallback;
  } catch {
    return fallback;
  }
}

/** Lebar panel (px) yang disimpan di localStorage; selalu dijepit ke [min, max]. */
export function usePanelWidth(key: string, fallback: number, min: number, max: number) {
  const [width, setWidthState] = useState(() => readStoredWidth(key, fallback, min, max));
  const setWidth = useCallback(
    (next: number) => {
      const value = clamp(next, min, max);
      setWidthState(value);
      try {
        window.localStorage.setItem(key, String(Math.round(value)));
      } catch {
        // localStorage unavailable (e.g. private mode) — ignore
      }
    },
    [key, min, max],
  );
  return [width, setWidth] as const;
}
