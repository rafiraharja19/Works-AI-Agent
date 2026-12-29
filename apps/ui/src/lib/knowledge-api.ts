/** Klien tipis untuk memori agent, skill, dan pemulihan backup. (Pencarian pesan memakai `searchMessageContents` di conversations.ts.) */

import { apiJson } from "@/lib/api";

const enc = encodeURIComponent;

// --- memori -------------------------------------------------------------------------------------------------------------

export type MemoryKind = "fact" | "episode" | "procedure" | "preference";

export type Memory = {
  id: string;
  kind: MemoryKind;
  content: string;
  importance: number;
  source: string;
  use_count: number;
  created_at: string;
  last_used_at: string | null;
  /** Keadaan curator (15.4-c): stale = lama tidak dipakai, archived = disembunyikan dari agent. */
  state?: "active" | "stale" | "archived";
  score?: number;
  via?: string[];
  /** Asal yang dicatat saat disimpan (31e.9b); null = tidak diketahui. */
  origin?: "owner_said" | "owner_approved" | "outside" | "import" | null;
  /** Until milik pemilik (31e.11b1); lewat = tidak dikirim lagi. */
  expires_at?: string | null;
  superseded_at?: string | null;
  /** Hanya pada daftar pemilik, bukan hasil cari. */
  pinned?: boolean;
  in_profile?: boolean;
  version_count?: number;
};

export const memoryApi = {
  list: async (kind?: MemoryKind, offset = 0, limit = 50) =>
    apiJson<{ memories: Memory[]; total: number }>(`/api/memories?limit=${limit}&offset=${offset}${kind ? `&kind=${kind}` : ""}`),
  search: async (q: string) => (await apiJson<{ memories: Memory[] }>(`/api/memories/search?q=${enc(q)}&k=10`)).memories,
  add: (content: string, kind: MemoryKind, importance: number) =>
    apiJson<Memory & { duplicate: boolean }>("/api/memories", { method: "POST", json: { content, kind, importance } }),
  update: (id: string, changes: { content?: string; kind?: MemoryKind; importance?: number; state?: "active" }) =>
    apiJson<Memory>(`/api/memories/${enc(id)}`, { method: "PATCH", json: changes }),
  remove: (id: string) => apiJson(`/api/memories/${enc(id)}`, { method: "DELETE" }),
  setPinned: (id: string, pinned: boolean) => apiJson(`/api/memories/${enc(id)}/pin`, { method: pinned ? "PUT" : "DELETE" }),
  setUntil: (id: string, expiresAt: string | null) => apiJson(`/api/memories/${enc(id)}/until`, { method: "PUT", json: { expires_at: expiresAt } }),
  history: async (id: string) => (await apiJson<{ memories: Memory[] }>(`/api/memories/${enc(id)}/history`)).memories,
  restore: (id: string) => apiJson(`/api/memories/${enc(id)}/restore`, { method: "POST" }),
};

// --- skill --------------------------------------------------------------------------------------------------------------

export type Skill = {
  name: string;
  description: string;
  revision: number;
  source: string;
  origin: string | null;
  license: string | null;
  requested_tools: string[];
  enabled: boolean;
  tampered: boolean;
  use_count: number;
  success_count: number;
  fail_count: number;
  approved_at: string | null;
  deleted_at?: string | null;
  versions?: Array<{ revision: number }>;
  content?: { instructions?: string } | null;
};

export type SkillProposal = {
  name: string;
  kind: "new" | "update";
  description: string;
  source: string;
  origin: string | null;
  requested_tools: string[];
  warnings: string[];
  diff: string | null;
  proposed_by: string;
  created_at: string;
  content?: string | null;
  files?: Array<{ path: string; size: number }>;
};

export type InstallResult = { ok: boolean; unchanged?: boolean; report: { errors?: string[] }; proposal?: SkillProposal };

export const skillsApi = {
  list: async () => (await apiJson<{ skills: Skill[] }>("/api/skills")).skills,
  detail: (name: string) => apiJson<Skill>(`/api/skills/${enc(name)}`),
  proposals: async () => (await apiJson<{ proposals: SkillProposal[] }>("/api/skill-proposals")).proposals,
  proposal: (name: string) => apiJson<SkillProposal>(`/api/skill-proposals/${enc(name)}`),
  install: (source: "folder" | "zip" | "git", location: string, subdir?: string) =>
    apiJson<InstallResult>("/api/skills/install", { method: "POST", json: { source, location, ...(subdir ? { subdir } : {}) } }),
  approve: (name: string) => apiJson(`/api/skill-proposals/${enc(name)}/approve`, { method: "POST" }),
  reject: (name: string) => apiJson(`/api/skill-proposals/${enc(name)}/reject`, { method: "POST" }),
  rollback: (name: string) => apiJson(`/api/skills/${enc(name)}/rollback`, { method: "POST" }),
  setEnabled: (name: string, enabled: boolean) => apiJson(`/api/skills/${enc(name)}/enabled`, { method: "POST", json: { enabled } }),
  remove: (name: string) => apiJson(`/api/skills/${enc(name)}`, { method: "DELETE" }),
  /** Skill buatan agent yang dihapus lunak (Fase 9.5); folder dan versinya masih ada sehingga bisa dipulihkan. */
  deleted: async () => (await apiJson<{ skills: Skill[] }>("/api/skills?include_deleted=true")).skills.filter((skill) => Boolean(skill.deleted_at)),
  restore: (name: string) => apiJson(`/api/skills/${enc(name)}/restore`, { method: "POST" }),
};

// --- katalog (15.9-e) ---------------------------------------------------------------------------------------------------

export type CatalogItem = {
  id: string;
  kind: "skill" | "mcp" | "plugin";
  name: string;
  source: string;
  url: string | null;
  subdir: string | null;
  commit_sha: string | null;
  license: string | null;
  tree_hash: string;
  /** Risiko diturunkan dari kode skrip (`static_scan`), bukan dari klaim README. */
  risk: "low" | "medium" | "high";
  categories: string[];
  runtimes: string[];
  env_names: string[];
  api_hosts: string[];
  has_scripts: boolean;
  summary: string;
  review_status: "new" | "queued" | "approved" | "rejected";
  image: string | null;
  updated_at: string;
  warnings?: string[];
  /** Disetujui oleh kebijakan otomatis (folder manifes pemilik), bukan oleh pemilik. */
  auto_approved?: boolean;
  /** Nama terpasang bila berbeda dari nama asli (nama asli sudah dipakai sumber lain). */
  install_as?: string | null;
};

export type CatalogDetail = CatalogItem & {
  content: string | null;
  files: { path: string; size: number }[];
  findings: { category: string; file: string; line: number }[];
  installed_revision: number | null;
  will_install_as?: string | null;
  install_problem?: string | null;
};

export type CatalogImport = { repo: string; commit: string; queued: CatalogItem[]; skipped: { path: string; code: string; message: string }[]; truncated: boolean };

export type RecommendedItem = {
  id: string;
  kind: "skill" | "mcp" | "plugin";
  repo: string;
  path: string;
  commit_sha: string;
  license: string;
  tier: 1 | 2 | 3;
  windows: "ok" | "needs_bins" | "unsupported";
  summary: string | null;
  suggested_profiles: string[];
  state: "available" | "queued" | "approved" | "rejected" | "new";
  /** Id baris katalog (ada bila item pernah diantre); dipakai untuk mengatur ulang item yang ditolak. */
  catalog_id?: string | null;
  installable: boolean;
  unmet: { kind: string; name: string; hint?: string | null }[];
  source?: "bundled" | "folder";
  auto_approved?: boolean;
};

export type SyncResult = { id: string; kind: string; status: "approved" | "verified" | "queued" | "failed" | "invalid" | "skipped" | "deferred" | "already_installed"; detail: string };
export type SyncJob = { status: "idle" | "running" | "done" | "failed"; started_at: string | null; finished_at: string | null; total: number; done: number; results: SyncResult[]; error: string | null };
export type AutoApproveStatus = { enabled: boolean; folder: string; folder_exists: boolean; items: number; errors: { file: string; id: string; message: string }[]; sync: SyncJob };

export const autoApproveApi = {
  get: () => apiJson<AutoApproveStatus>("/api/catalog/auto-approve"),
  save: (body: { enabled?: boolean; folder?: string | null }) => apiJson<AutoApproveStatus>("/api/catalog/auto-approve", { method: "PUT", json: body }),
  sync: () => apiJson<SyncJob>("/api/catalog/sync", { method: "POST" }),
  job: () => apiJson<SyncJob>("/api/catalog/sync"),
  revoke: () => apiJson<{ revoked: string[]; kept: { name: string; reason: string }[] }>("/api/catalog/revoke-auto", { method: "POST" }),
};

export type UpdateCheck = { id: string; kind: string; pinned_commit: string; upstream_commit: string | null; update_available: boolean; error: string | null };

export type ManifestStatus = { source: "bundled" | "remote"; sequence: number; bundled_sequence: number; refresh_available: boolean };
export type RefreshResult = { updated: boolean; sequence: number; added: string[]; removed: string[]; items: number };

export const recommendedApi = {
  list: () => apiJson<{ items: RecommendedItem[]; manifest?: ManifestStatus }>("/api/catalog/recommended"),
  refresh: () => apiJson<RefreshResult>("/api/catalog/recommended/refresh", { method: "POST" }),
  install: (id: string) => apiJson<{ queued: unknown[] }>(`/api/catalog/recommended/${enc(id)}/install`, { method: "POST" }),
  checkUpdates: async () => (await apiJson<{ items: UpdateCheck[] }>("/api/catalog/recommended/check-updates", { method: "POST" })).items,
};

export const catalogApi = {
  list: async (status?: CatalogItem["review_status"]) => (await apiJson<{ items: CatalogItem[] }>(`/api/catalog${status ? `?status=${status}` : ""}`)).items,
  detail: (id: string) => apiJson<CatalogDetail>(`/api/catalog/${enc(id)}`),
  importRepo: (url: string, subdir?: string) => apiJson<CatalogImport>("/api/catalog/import", { method: "POST", json: { url, ...(subdir ? { subdir } : {}) } }),
  approve: (id: string) => apiJson<CatalogItem>(`/api/catalog/${enc(id)}/approve`, { method: "POST" }),
  reject: (id: string) => apiJson<CatalogItem>(`/api/catalog/${enc(id)}/reject`, { method: "POST" }),
  remove: (id: string) => apiJson(`/api/catalog/${enc(id)}`, { method: "DELETE" }),
};

// --- pemulihan backup ---------------------------------------------------------------------------------------------------

export type RestoreSummary = { restored_version: number; conversations: number; messages: number; secrets_kept: number; safety_copy: string; restart_recommended: boolean; skipped_folders?: string[] };

export const restoreApi = {
  restore: (name: string) => apiJson<RestoreSummary>(`/api/backups/${enc(name)}/restore`, { method: "POST", json: { confirm: "restore" } }),
};

/** Pecah cuplikan pencarian ber-sorotan (`[kata]`) menjadi potongan teks biasa dan sorotan. */
export function splitHighlight(snippet: string): Array<{ text: string; mark: boolean }> {
  const parts: Array<{ text: string; mark: boolean }> = [];
  const pattern = /\[([^\]]*)\]/g;
  let last = 0;
  for (const match of snippet.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > last) parts.push({ text: snippet.slice(last, index), mark: false });
    parts.push({ text: match[1], mark: true });
    last = index + match[0].length;
  }
  if (last < snippet.length) parts.push({ text: snippet.slice(last), mark: false });
  return parts;
}
