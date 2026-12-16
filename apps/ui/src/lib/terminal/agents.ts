import { useEffect, useState } from "react";

export type InstalledAgent = { id: string; label: string; resume: boolean };

/** Niat "Resume" per tab, hanya di memori (tanpa id sesi tersimpan); dipakai sekali saat tab dijalankan. */
const pendingResume = new Set<string>();
export const markResume = (tabId: string) => void pendingResume.add(tabId);
export const consumeResume = (tabId: string) => pendingResume.delete(tabId);

let cache: Promise<InstalledAgent[] | null> | null = null;

/** Agent terpasang menurut proses utama (deteksi tanpa menjalankan apa pun); null bila tidak diketahui. */
export function loadInstalledAgents(refresh = false): Promise<InstalledAgent[] | null> {
  const api = typeof window === "undefined" ? undefined : window.works?.desktop?.terminal;
  if (!api?.agents) return Promise.resolve(null);
  if (refresh || !cache) cache = api.agents(refresh).catch(() => null);
  return cache;
}
export function resetInstalledAgentsCache() {
  cache = null;
}

export function useInstalledAgents(): InstalledAgent[] | null {
  const [agents, setAgents] = useState<InstalledAgent[] | null>(null);
  useEffect(() => {
    let live = true;
    void loadInstalledAgents().then((value) => live && setAgents(value));
    return () => {
      live = false;
    };
  }, []);
  return agents;
}

/** Apakah agent mendukung Resume (katalog di proses utama); tanpa data -> false. */
export async function agentSupportsResume(agentId: string): Promise<boolean> {
  const list = await loadInstalledAgents();
  return list?.find((a) => a.id === agentId)?.resume === true;
}
