/** Hook tema kode dan preferensi nomor baris untuk CodeView dan permukaannya. */
import { useEffect, useState } from "react";
import { APPEARANCE_EVENT, getAppearance } from "./appearance";
import { loadCodeTheme, type CodeTheme, type CodeThemeMode } from "./code-themes";

function currentMode(): CodeThemeMode {
  return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
}

/** Mode terang/gelap aplikasi (atribut `data-theme` pada <html>), mengikuti perubahan. */
export function useCodeThemeMode(): CodeThemeMode {
  const [mode, setMode] = useState<CodeThemeMode>(currentMode);
  useEffect(() => {
    const observer = new MutationObserver(() => setMode(currentMode()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);
  return mode;
}

/** Tema kode aktif; null selama dimuat (pakai warna permukaan bawaan). */
export function useCodeTheme(): CodeTheme | null {
  const mode = useCodeThemeMode();
  const [theme, setTheme] = useState<CodeTheme | null>(null);
  useEffect(() => {
    let live = true;
    loadCodeTheme(undefined, mode).then((t) => live && setTheme(t), () => undefined);
    return () => {
      live = false;
    };
  }, [mode]);
  return theme && theme.mode === mode ? theme : null;
}

/** Preferensi global "Show line numbers" (Settings > Appearance), mengikuti perubahan. */
export function useShowLineNumbers(): boolean {
  const [on, setOn] = useState(() => getAppearance().showLineNumbers);
  useEffect(() => {
    const sync = () => setOn(getAppearance().showLineNumbers);
    window.addEventListener(APPEARANCE_EVENT, sync);
    return () => window.removeEventListener(APPEARANCE_EVENT, sync);
  }, []);
  return on;
}
