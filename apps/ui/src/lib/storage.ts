/** Settings › Storage (36.12d): bentuk `GET /api/storage` dan aturan pilih (rencana-storage.md §2, ST-3 dan ST-4). */
import { apiJson } from "@/lib/api";
import { formatSize } from "@/lib/upload-limits";

export type StorageStatus = "safe" | "check" | "keep";
/** Folder punya `children` dan tanpa status; butir punya status dan alasan. */
export type StorageNode = { id: string; name: string; size: number; status: StorageStatus | null; reason: string | null; loses: string | null; location: string | null; count?: number; children?: StorageNode[] };
type JobState = "idle" | "running" | "done" | "cancelled" | "error";
export type CleanItem = { id: string; name: string; outcome: "cleaned" | "skipped" | "failed"; reason: string | null; freed: number; recycled: number };
export type CleanView = { state: JobState; started_at: string | null; progress: { done: number; total: number; current: string }; result: { items: CleanItem[]; freed_bytes: number; recycled_bytes: number; finished_at: string } | null };
export type CompactView = { state: "idle" | "running" | "done" | "error"; size_bytes: number; reclaimable_bytes: number; freed_bytes: number | null; message: string | null; finished_at: string | null };
export type StorageView = {
  state: JobState;
  started_at: string | null;
  progress: { entries: number; current: string };
  result: { tree: StorageNode[]; notes: string[]; disk_free: number | null; finished_at: string } | null;
  clean: CleanView;
  compact?: CompactView;
};

export const storageApi = {
  get: () => apiJson<StorageView>("/api/storage"),
  scan: () => apiJson("/api/storage/scan", { method: "POST" }),
  cancelScan: () => apiJson("/api/storage/scan/cancel", { method: "POST" }),
  clean: (ids: string[], acceptLoss: string[]) => apiJson("/api/storage/clean", { method: "POST", json: { ids, accept_loss: acceptLoss } }),
  cancelClean: () => apiJson("/api/storage/clean/cancel", { method: "POST" }),
  compact: () => apiJson("/api/storage/compact", { method: "POST" }),
};

export const STATUS_LABEL: Record<StorageStatus, string> = { safe: "Safe to clean", check: "Check first", keep: "Keep" };

/** Commit atau perubahan yang tidak bisa dipulihkan ditulis merah, sisanya oranye. */
export const lossClass = (permanent: boolean) => (permanent ? "text-destructive-text" : "text-warning");

const GB = 1024 ** 3;
export const sizeText = (bytes: number) => (bytes >= GB ? `${(bytes / GB).toFixed(1)} GB` : formatSize(bytes));
export const totalSize = (nodes: StorageNode[]) => nodes.reduce((sum, node) => sum + node.size, 0);

export const leavesOf = (node: StorageNode): StorageNode[] => (node.children ? node.children.flatMap(leavesOf) : [node]);

/** ST-3: centang folder hanya menyangkut isi Safe; butir Check dicentang sendiri; Keep tidak pernah. */
const scopeOf = (node: StorageNode) => (node.children ? leavesOf(node).filter((leaf) => leaf.status === "safe") : node.status === "keep" ? [] : [node]);

export type CheckState = "all" | "some" | "none" | null;
export function folderState(node: StorageNode, selected: ReadonlySet<string>): CheckState {
  const scope = scopeOf(node);
  if (!scope.length) return null;
  const ticked = scope.filter((leaf) => selected.has(leaf.id)).length;
  return ticked === 0 ? "none" : ticked === scope.length ? "all" : "some";
}

export function toggleNode(node: StorageNode, selected: ReadonlySet<string>): Set<string> {
  const next = new Set(selected);
  const off = folderState(node, selected) === "all";
  for (const leaf of scopeOf(node)) {
    if (off) next.delete(leaf.id);
    else next.add(leaf.id);
  }
  return next;
}

export type Picked = { node: StorageNode; parents: string[] };
/** Cermin `storage_clean._remove`: hanya cadangan dan berkas buatan chat yang masuk Recycle Bin, sisanya dihapus langsung. */
const recycles = ({ parents }: Picked) => parents[0] === "Works data" && (parents[1] === "backups" || parents.includes("ai-generated"));

export function sectionsOf(tree: StorageNode[], selected: ReadonlySet<string>) {
  const items: Picked[] = [];
  const walk = (nodes: StorageNode[], parents: string[]) => {
    for (const node of nodes) {
      if (node.children) walk(node.children, [...parents, node.name]);
      else if (selected.has(node.id) && node.status !== "keep") items.push({ node, parents });
    }
  };
  walk(tree, []);
  return {
    items,
    deleted: items.filter((item) => !recycles(item)),
    recycled: items.filter(recycles),
    /** Commit atau perubahan yang belum merge: hilang permanen, perlu centang tambahan (ST-4). */
    permanent: items.filter((item) => item.parents[0] === "Coding task copies" && item.node.loses),
  };
}

export type SortBy = "size" | "name";
export type Filter = "all" | "safe" | "check";
export type TreeRow = { node: StorageNode; depth: number; open: boolean; top: string; parent: string | null };

/** Baris yang terlihat saja (folder terlipat tidak dirender), jadi ribuan butir tetap ringan. Folder tingkat atas terbuka sejak awal. */
export function visibleRows(tree: StorageNode[], { toggled, filter, sort }: { toggled: ReadonlySet<string>; filter: Filter; sort: SortBy }): TreeRow[] {
  const matches = (node: StorageNode): boolean => filter === "all" || (node.children ? node.children.some(matches) : node.status === filter);
  const rows: TreeRow[] = [];
  const walk = (nodes: StorageNode[], depth: number, top: string, parent: string | null) => {
    const sorted = nodes.filter(matches).sort((a, b) => (sort === "size" ? b.size - a.size : 0) || a.name.localeCompare(b.name));
    for (const node of sorted) {
      const open = (depth === 0 && !!node.children) !== toggled.has(node.id);
      rows.push({ node, depth, open, top: top || node.name, parent });
      if (open && node.children) walk(node.children, depth + 1, top || node.name, node.id);
    }
  };
  walk(tree, 0, "", null);
  return rows;
}
