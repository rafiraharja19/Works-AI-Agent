import type { ToolListGroup, ToolListItem } from "@/components/ui/tool-list";
import { describeTool } from "@/lib/tool-descriptions";

type Source = "builtin" | "mcp" | "authored" | "locked";
export type GroupableTool = { name: string; source: string; tier?: string | null; description?: string; detail?: string };

const SOURCE_LABEL: Record<Source, string> = { builtin: "Built-in", mcp: "MCP servers", authored: "Created", locked: "Not available to subagents" };

/**
 * Kelompokkan tool untuk ToolList (L3.5): satu grup "Built-in", satu grup per server MCP (nama `server__tool`, awalan server dibuang dari label),
 * satu grup "Created". `tier` selain "read" masuk subgrup "Write tools". Deskripsi kosong diisi `describeTool`.
 */
export function groupTools(tools: readonly GroupableTool[]): ToolListGroup[] {
  const groups = new Map<string, ToolListGroup & { items: ToolListItem[] }>();
  const add = (id: string, label: string, item: ToolListItem) => {
    const group = groups.get(id) ?? { id, label, items: [] };
    group.items.push(item);
    groups.set(id, group);
  };
  for (const tool of tools) {
    const source: Source = tool.source === "mcp" || tool.source === "authored" || tool.source === "locked" ? tool.source : "builtin";
    const sep = tool.name.indexOf("__");
    const server = source === "mcp" && sep > 0 ? tool.name.slice(0, sep) : "";
    const description = [tool.description || describeTool(tool.name, { kind: source === "mcp" ? "mcp" : "builtin", server }), tool.detail].filter(Boolean).join(" · ");
    // Tool terkunci (R6): abu-abu dan tidak bisa dipilih; `description` dari backend berisi alasannya.
    const locked = source === "locked";
    const item: ToolListItem = {
      name: tool.name,
      ...(server ? { label: tool.name.slice(sep + 2) } : {}),
      ...(description ? { description } : {}),
      tier: !tool.tier || tool.tier === "read" ? "read" : "write",
      ...(locked ? { disabled: true } : {}),
    };
    add(source === "mcp" ? `mcp:${server}` : source, source === "mcp" ? server || SOURCE_LABEL.mcp : SOURCE_LABEL[source], item);
  }
  const order = (g: ToolListGroup) => (g.id === "builtin" ? 0 : g.id.startsWith("mcp:") ? 1 : g.id === "locked" ? 3 : 2);
  return [...groups.values()].sort((a, b) => order(a) - order(b));
}
