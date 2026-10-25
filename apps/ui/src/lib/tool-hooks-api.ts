import { apiJson } from "@/lib/api";

export type ToolHook = {
  id: string;
  name: string;
  event: "pre_tool" | "post_tool";
  tools: string[];
  argv: string[];
  timeout: number;
  enabled: boolean;
  approved_at: string | null;
  script_hashes: Record<string, string>;
};
export type HookTestResult = { decision: "none" | "block" | "ask"; reason: string; exit: number | null; ok: boolean; note: string; output: string };

/** Pecah satu baris perintah menjadi argv (tanpa shell): bagian berkutip ganda/tunggal tetap utuh, tanda kutip dibuang. */
export function splitCommand(line: string): string[] {
  const parts: string[] = [];
  const pattern = /"([^"]*)"|'([^']*)'|(\S+)/g;
  for (let match = pattern.exec(line); match; match = pattern.exec(line)) parts.push(match[1] ?? match[2] ?? match[3] ?? "");
  return parts;
}

const enc = encodeURIComponent;

export const toolHooksApi = {
  get: () => apiJson<{ enabled: boolean; hooks: ToolHook[]; max_hooks: number }>("/api/tool-hooks"),
  setEnabled: (enabled: boolean) => apiJson("/api/tool-hooks/settings", { method: "PUT", json: { enabled } }),
  create: (input: { name: string; event: ToolHook["event"]; argv: string[]; tools?: string[]; timeout?: number }) => apiJson<ToolHook>("/api/tool-hooks", { method: "POST", json: input }),
  approve: (id: string) => apiJson<ToolHook>(`/api/tool-hooks/${enc(id)}/approve`, { method: "POST" }),
  disable: (id: string) => apiJson<ToolHook>(`/api/tool-hooks/${enc(id)}/disable`, { method: "POST" }),
  test: (id: string) => apiJson<HookTestResult>(`/api/tool-hooks/${enc(id)}/test`, { method: "POST", json: {} }),
  remove: (id: string) => apiJson(`/api/tool-hooks/${enc(id)}`, { method: "DELETE" }),
};
