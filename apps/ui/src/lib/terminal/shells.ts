import { useEffect, useState } from "react";

let cache: Promise<Set<string> | null> | null = null;

/** Id shell (IPC 34.4) yang terpasang; null bila tidak diketahui (web-remote atau galat). */
export function loadInstalledShells(): Promise<Set<string> | null> {
  const api = typeof window === "undefined" ? undefined : window.works?.desktop?.terminal;
  if (!api) return Promise.resolve(null);
  cache ??= api
    .shells()
    .then((list) => new Set<string>(list.map((s) => s.id)))
    .catch(() => null);
  return cache;
}

export function resetInstalledShellsCache() {
  cache = null;
}

export function useInstalledShells(): Set<string> | null {
  const [shells, setShells] = useState<Set<string> | null>(null);
  useEffect(() => {
    let live = true;
    void loadInstalledShells().then((value) => live && setShells(value));
    return () => {
      live = false;
    };
  }, []);
  return shells;
}
