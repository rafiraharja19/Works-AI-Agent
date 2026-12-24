import { useQuery } from "@tanstack/react-query";
import type { PluginRow } from "@/components/settings/plugins-section";
import { apiJson } from "@/lib/api";
import type { Skill } from "@/lib/knowledge-api";
import { toolsCatalogApi } from "@/lib/settings-api";
import { toolLabel } from "@/lib/tool-descriptions";
import { toolsApi, type RegistryTool } from "@/lib/tools-api";

export const pluginsQuery = { queryKey: ["plugins"], queryFn: () => apiJson<{ installed: PluginRow[]; proposals: PluginRow[] }>("/api/plugins") };

/** Satu tool yang bisa dipakai: buatan Works (`made`), bawaan, atau dari connector. */
export type ToolItem = { name: string; label: string; source: "made" | "builtin" | "mcp"; description: string; approval: boolean; made?: RegistryTool };

export function connectorOf(item: ToolItem): string | null {
  return item.source === "mcp" ? item.name.split("__")[0]! : null;
}

export function skillState(skill: Skill): string {
  return skill.tampered ? "Changed on disk: blocked" : skill.enabled ? "On" : "Off";
}

export function toolState(item: ToolItem): string {
  if (item.made) return `Made by Works · v${item.made.versions.find((version) => version.status === "aktif")?.version} · Active`;
  return item.source === "builtin" ? "Built in" : `From connector ${connectorOf(item)}`;
}

export function useToolItems() {
  const registry = useQuery({ queryKey: ["supervisor-tools"], queryFn: toolsApi.list, refetchInterval: 8000 });
  const catalog = useQuery({ queryKey: ["tools-catalog"], queryFn: toolsCatalogApi.list, refetchInterval: 20000 });
  const made: ToolItem[] = (registry.data?.tools ?? [])
    .filter((tool) => tool.versions.some((version) => version.status === "aktif"))
    .map((tool) => ({ name: tool.name, label: tool.name, source: "made", description: "", approval: true, made: tool }));
  // "authored" di katalog adalah cermin registry di atas, jadi dilewati.
  const rest: ToolItem[] = (catalog.data?.items ?? [])
    .filter((item) => item.source !== "authored" && (item.status === "active" || item.status === "available"))
    .map((item) => ({ name: item.name, label: toolLabel(item.name, item.name), source: item.source === "mcp" ? "mcp" : "builtin", description: item.description ?? "", approval: item.approval }));
  return { items: [...made, ...rest], queries: [registry, catalog] };
}
