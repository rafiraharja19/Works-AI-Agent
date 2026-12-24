/** Klien tipis untuk tool buatan agent yang diperiksa supervisor (Fase 9.6): antrean persetujuan, daftar aktif, tarik. */

import { apiJson } from "@/lib/api";

const enc = encodeURIComponent;

export type ToolPermissions = {
  network: string[];
  mounts: { path: string; access: "ro" | "rw" }[];
  env: string[];
  limits: Record<string, number>;
  functions: string[];
};

export type ToolChanges = {
  is_new: boolean;
  widens: boolean;
  has_rw_mount: boolean;
  network_added: string[];
  network_removed: string[];
  mounts_added: { path: string; access: string }[];
  env_added: string[];
  limits_increased: Record<string, { from: number; to: number }>;
};

export type ToolCard = {
  name: string;
  version: number;
  description: string | null;
  permissions: ToolPermissions;
  changes: ToolChanges;
  active_version: number | null;
  tests: { stage: string; passed: boolean; detail: string }[];
  blockers: string[];
  runs_now: boolean;
  unsupported: string | null;
  env_set: Record<string, boolean>;
};

/** Manifest mentah satu versi; kunci yang tidak diisi memakai bawaan backend. */
type ToolManifest = { description?: string; network?: string[]; mounts?: ToolPermissions["mounts"]; env?: string[]; cpu?: number; memory_mb?: number; timeout_seconds?: number; functions?: { name: string }[] };
export type RegistryTool = { name: string; kind: string; versions: { version: number; status: string; manifest?: ToolManifest | null; tests?: { stage: string; passed: boolean; detail?: string | null }[] | null }[] };

export const toolsApi = {
  list: () => apiJson<{ waiting: ToolCard[]; tools: RegistryTool[] }>("/api/supervisor/tools"),
  approve: (name: string) => apiJson(`/api/supervisor/tools/${enc(name)}/approve`, { method: "POST" }),
  reject: (name: string) => apiJson(`/api/supervisor/tools/${enc(name)}/reject`, { method: "POST" }),
  setEnv: (name: string, variable: string, value: string) => apiJson(`/api/supervisor/tools/${enc(name)}/env/${enc(variable)}`, { method: "PUT", json: { value } }),
  clearEnv: (name: string, variable: string) => apiJson(`/api/supervisor/tools/${enc(name)}/env/${enc(variable)}`, { method: "DELETE" }),
  withdraw: (name: string) => apiJson(`/api/supervisor/registry/${enc(name)}/withdraw`, { method: "POST" }),
};
