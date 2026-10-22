import { useQuery } from "@tanstack/react-query";
import { apiJson } from "@/lib/api";

export type InboxLink = { route: "knowledge" | "settings" | "chat" | "tasks"; tab?: string; section?: string; conversation?: string };
export type InboxItem = {
  id: string;
  kind: "skill" | "tool" | "mcp" | "plugin" | "question" | "request";
  title: string;
  detail: string;
  created_at: string;
  actionable: boolean;
  link: InboxLink;
};
export type Inbox = { count: number; items: InboxItem[] };

export type SetupStep = { id: "provider" | "folders" | "docker"; done: boolean; required: boolean };
export type SetupStatus = { ready: boolean; providers_with_key: string[]; folders: number; docker: boolean; steps: SetupStep[] };

export const inboxApi = {
  get: () => apiJson<Inbox>("/api/inbox"),
  setup: () => apiJson<SetupStatus>("/api/setup/status"),
};

export const KIND_LABEL: Record<InboxItem["kind"], string> = {
  skill: "Skill",
  tool: "Tool",
  mcp: "MCP server",
  plugin: "Plugin",
  question: "Question",
  request: "Agent request",
};

/** Jumlah yang menunggu keputusan (badge di navigasi). Gagal/offline = 0 supaya navigasi tidak berisik. */
export function useInboxCount(): number {
  const query = useQuery({ queryKey: ["inbox"], queryFn: inboxApi.get, refetchInterval: 15000, retry: false });
  return query.data?.count ?? 0;
}

export function useSetupStatus() {
  return useQuery({ queryKey: ["setup-status"], queryFn: inboxApi.setup, retry: false });
}
