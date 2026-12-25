/** 36.10c: bentuk dan panggilan `/api/resources` (36.10a/b), serta susunan Team › chat › proses untuk panel. */
import { apiJson } from "@/lib/api";

export type ResourceView = "works" | "pc";
export type ResourceGroup = "works" | "agents" | "terms" | "browser" | "models";

export type ResourceRow = {
  id: string;
  group: ResourceGroup;
  kind: string;
  name: string;
  cpu: number | null;
  memory: number;
  processes: number;
  team: { id: string; name: string } | null;
  chat: { id: string; title: string } | null;
  target: string | null;
  stoppable: boolean;
  confirm: boolean;
  unused: boolean;
};

export type WorksData = { view: "works"; desktop: boolean; total_memory: number; memory: number; committed_memory: number; cpu: number | null; rows: ResourceRow[] };
export type PcRow = { id: string; name: string; section: "works" | "apps" | "windows"; processes: number; cpu: number | null; memory: number };
export type PcData = { view: "pc"; desktop: boolean; total: number; used: number; available: number; percent: number; works: number; other_apps: number; windows: number; cpu: number | null; rows: PcRow[] };

export const readResources = (view: ResourceView) => apiJson<WorksData | PcData>(`/api/resources?view=${view}`);
export const stopResource = (id: string, confirm: boolean) => apiJson<{ stopped: boolean }>("/api/resources/stop", { method: "POST", json: { id, confirm } });
export const stopUnusedResources = (ids: string[]) => apiJson<{ stopped: number; failed: number }>("/api/resources/stop-unused", { method: "POST", json: { confirm: true, ids } });

const VIEW_KEY = "works.resources.view";
export function loadResourceView(): ResourceView {
  try {
    return localStorage.getItem(VIEW_KEY) === "pc" ? "pc" : "works";
  } catch {
    return "works";
  }
}
export function saveResourceView(view: ResourceView): void {
  try {
    localStorage.setItem(VIEW_KEY, view);
  } catch {
    // penyimpanan penuh atau diblokir: pilihan hanya berlaku sesi ini
  }
}

/** RM-6: peringatan bila memori yang dicadangkan Works mencapai 60% dan 80% dari total. */
export function memoryTone({ committed_memory, total_memory }: WorksData): "high" | "full" | null {
  const reserved = total_memory ? committed_memory / total_memory : 0;
  return reserved >= 0.8 ? "full" : reserved >= 0.6 ? "high" : null;
}

export function formatMemory(bytes: number): string {
  const mb = bytes / 1024 ** 2;
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`;
}
export const formatCpu = (cpu: number | null): string => (cpu === null ? "—" : `${Math.round(cpu)}%`);

export const GROUP_LABELS: Record<ResourceGroup, string> = { works: "Works", agents: "Agents", terms: "Terminals", browser: "Browser", models: "Local models" };

export type TreeNode = { key: string; label: string; cpu: number | null; memory: number; row?: ResourceRow; children?: TreeNode[] };

const total = (nodes: TreeNode[]): Pick<TreeNode, "cpu" | "memory"> => ({
  cpu: nodes.some((node) => node.cpu === null) ? null : nodes.reduce((sum, node) => sum + (node.cpu ?? 0), 0),
  memory: nodes.reduce((sum, node) => sum + node.memory, 0),
});

/** Team › chat › proses. Baris tanpa chat masuk ke Team dari `teamOf` (tab terminal milik Team tertentu), selain itu ke kelompoknya. */
export function buildTree(rows: ResourceRow[], teamOf: (row: ResourceRow) => ResourceRow["team"]): TreeNode[] {
  type Draft = { key: string; label: string; items: (ResourceRow | Draft)[] };
  const top = new Map<string, Draft>();
  const chats = new Map<string, Draft>();
  for (const row of rows) {
    const team = row.team ?? teamOf(row);
    const key = team ? `team:${team.id}` : `group:${row.group}`;
    let node = top.get(key);
    if (!node) top.set(key, (node = { key, label: team ? team.name : GROUP_LABELS[row.group], items: [] }));
    if (!row.chat) {
      node.items.push(row);
      continue;
    }
    let chat = chats.get(row.chat.id);
    if (!chat) {
      chats.set(row.chat.id, (chat = { key: `chat:${row.chat.id}`, label: row.chat.title, items: [] }));
      node.items.push(chat);
    }
    chat.items.push(row);
  }
  const finish = (item: ResourceRow | Draft): TreeNode => {
    if (!("items" in item)) return { key: item.id, label: item.name, cpu: item.cpu, memory: item.memory, row: item };
    const children = item.items.map(finish);
    return { key: item.key, label: item.label, children, ...total(children) };
  };
  return [...top.values()].map(finish);
}
