import { useQuery } from "@tanstack/react-query";
import { catalogApi, skillsApi } from "@/lib/knowledge-api";
import { apiJson } from "@/lib/api";
import { toolsCatalogApi } from "@/lib/settings-api";
import { toolsApi } from "@/lib/tools-api";

/**
 * Hitungan di label tab Skills & tools (revisi 3c R4, mockup "Installed · 14", "Waiting · 2").
 * Installed = hanya yang dipasang pengguna (KT-11, N-02): skill, plugin, tool buatan Works, dan server MCP; tool bawaan tidak dihitung; Waiting = antrean skill, tool agen, plugin, dan katalog.
 * Memakai kunci query yang sama dengan isi tab, jadi tidak ada permintaan tambahan setelah tab dibuka.
 */
/** Antrean yang menunggu keputusan pemilik; juga angka di sidebar (dengan jeda polling yang lebih longgar). */
export function useWaitingCount(interval = 8000): number {
  const plugins = useQuery({ queryKey: ["plugins"], queryFn: () => apiJson<{ installed: unknown[]; proposals: unknown[] }>("/api/plugins"), refetchInterval: interval });
  const skillQueue = useQuery({ queryKey: ["skill-proposals"], queryFn: skillsApi.proposals, refetchInterval: interval });
  const toolQueue = useQuery({ queryKey: ["supervisor-tools"], queryFn: toolsApi.list, refetchInterval: interval });
  const catalogQueue = useQuery({ queryKey: ["catalog", "queued"], queryFn: () => catalogApi.list("queued"), refetchInterval: interval });
  return (skillQueue.data?.length ?? 0) + (toolQueue.data?.waiting.length ?? 0) + (plugins.data?.proposals.length ?? 0) + (catalogQueue.data?.length ?? 0);
}

export function useSkillsToolsCounts(): { installed: number; waiting: number } {
  const skills = useQuery({ queryKey: ["skills"], queryFn: skillsApi.list });
  const tools = useQuery({ queryKey: ["tools-catalog"], queryFn: toolsCatalogApi.list, refetchInterval: 20000 });
  const plugins = useQuery({ queryKey: ["plugins"], queryFn: () => apiJson<{ installed: unknown[]; proposals: unknown[] }>("/api/plugins") });
  const waiting = useWaitingCount();
  const live = tools.data?.items.filter((item) => item.status === "active" || item.status === "available") ?? [];
  const mcpServers = new Set(live.filter((item) => item.source === "mcp").map((item) => item.name.split("__")[0]));
  return {
    installed: (skills.data?.length ?? 0) + live.filter((item) => item.source === "authored").length + mcpServers.size + (plugins.data?.installed.length ?? 0),
    waiting,
  };
}
