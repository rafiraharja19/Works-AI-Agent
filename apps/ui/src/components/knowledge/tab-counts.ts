import { useQuery } from "@tanstack/react-query";
import { useSkillSuggestions } from "@/components/knowledge/memory-data";
import { catalogApi, skillsApi } from "@/lib/knowledge-api";
import { apiJson } from "@/lib/api";
import { toolsApi } from "@/lib/tools-api";

/** Antrean yang menunggu keputusan pemilik; juga angka di sidebar (dengan jeda polling yang lebih longgar). */
export function useWaitingCount(interval = 8000): number {
  const plugins = useQuery({ queryKey: ["plugins"], queryFn: () => apiJson<{ installed: unknown[]; proposals: unknown[] }>("/api/plugins"), refetchInterval: interval });
  const skillQueue = useQuery({ queryKey: ["skill-proposals"], queryFn: skillsApi.proposals, refetchInterval: interval });
  const toolQueue = useQuery({ queryKey: ["supervisor-tools"], queryFn: toolsApi.list, refetchInterval: interval });
  const catalogQueue = useQuery({ queryKey: ["catalog", "queued"], queryFn: () => catalogApi.list("queued"), refetchInterval: interval });
  const lessons = useSkillSuggestions(interval);
  return (lessons.data?.length ?? 0) + (skillQueue.data?.length ?? 0) + (toolQueue.data?.waiting.length ?? 0) + (plugins.data?.proposals.length ?? 0) + (catalogQueue.data?.length ?? 0);
}
