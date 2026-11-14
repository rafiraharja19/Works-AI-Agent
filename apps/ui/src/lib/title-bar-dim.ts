import { useEffect } from "react";

let layers = 0;

/** Penghitung lapisan redup: kirim IPC hanya saat berganti 0↔1. Di luar Electron tidak berbuat apa-apa. */
function change(delta: 1 | -1) {
  const before = layers;
  layers = Math.max(0, layers + delta);
  if ((before === 0) === (layers === 0)) return;
  void window.works?.desktop?.setTitleBarDim?.(layers > 0)?.catch?.(() => undefined);
}

/** Pasang di komponen yang menggambar lapisan `--overlay` supaya strip tombol jendela (digambar OS) ikut redup. */
export function useDimLayer(active = true): void {
  useEffect(() => {
    if (!active) return;
    change(1);
    return () => change(-1);
  }, [active]);
}

/** Hanya untuk tes. */
export function resetDimLayers(): void {
  layers = 0;
}
