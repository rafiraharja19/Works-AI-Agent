import { apiJson } from "@/lib/api";

const enc = encodeURIComponent;

export type PluginSource = "folder" | "zip" | "git";

export const pluginsApi = {
  install: (source: PluginSource, location: string) => apiJson("/api/plugins/install", { method: "POST", json: { source, location } }),
  approve: (name: string) => apiJson(`/api/plugins/${enc(name)}/approve`, { method: "POST" }),
  reject: (name: string) => apiJson(`/api/plugins/${enc(name)}/reject`, { method: "POST" }),
  remove: (name: string) => apiJson(`/api/plugins/${enc(name)}`, { method: "DELETE" }),
};
