/** Hook tema kode dan preferensi nomor baris untuk CodeView dan permukaannya. */
import { useEffect, useState } from "react";
import { APPEARANCE_EVENT, getAppearance } from "./appearance";
import { loadCodeTheme, resolveCodeThemeMeta, type CodeTheme, type CodeThemeMode } from "./code-themes";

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

/** Id tema kode pilihan untuk `mode` (Settings > Appearance > Code theme), mengikuti perubahan. */
export function useCodeThemeChoice(mode: CodeThemeMode): string {
  const read = () => (mode === "dark" ? getAppearance().codeThemeDark : getAppearance().codeThemeLight);
  const [id, setId] = useState(read);
  useEffect(() => {
    const sync = () => setId(read());
    sync();
    window.addEventListener(APPEARANCE_EVENT, sync);
    return () => window.removeEventListener(APPEARANCE_EVENT, sync);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read hanya bergantung pada mode
  }, [mode]);
  return id;
}

/** Tema kode aktif (pilihan pengguna untuk mode aplikasi); `override` = pratinjau tema tertentu. Null selama dimuat (pakai warna permukaan bawaan). */
export function useCodeTheme(override?: { id: string; mode: CodeThemeMode }): CodeTheme | null {
  const appMode = useCodeThemeMode();
  const mode = override?.mode ?? appMode;
  const chosen = useCodeThemeChoice(mode);
  const id = override?.id ?? chosen;
  const [theme, setTheme] = useState<CodeTheme | null>(null);
  useEffect(() => {
    let live = true;
    loadCodeTheme(id, mode).then((t) => live && setTheme(t), () => undefined);
    return () => {
      live = false;
    };
  }, [id, mode]);
  return theme && theme.mode === mode && theme.id === resolveCodeThemeMeta(id, mode).id ? theme : null;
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
