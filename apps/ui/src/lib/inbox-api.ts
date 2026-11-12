import { useQuery } from "@tanstack/react-query";
import { apiJson, authHeaders } from "@/lib/api";
import { ASK_USER_RESPONSE_ENDPOINT } from "@/lib/chat-sse";

export type InboxLink = { route: "knowledge" | "settings" | "chat" | "tasks"; tab?: string; section?: string; conversation?: string };
/** 8.4: data tombol keputusan kartu izin (jawab lewat jalur yang sama dengan kartu chat). */
export type InboxDecision = {
  pending_id: string;
  question: string;
  tool: string;
  target: string;
  job_id: string | null;
  options: { id: string; label: string; tone?: "primary" | "danger" | "neutral" | null }[];
};
export type InboxItem = {
  id: string;
  kind: "skill" | "tool" | "mcp" | "plugin" | "profile" | "question" | "request" | "background";
  title: string;
  detail: string;
  created_at: string;
  actionable: boolean;
  link: InboxLink;
  /** Hanya untuk kind `background` (15.5-f). */
  background_id?: string;
  /** Hanya kartu izin yang menunggu (kind `question`). */
  decision?: InboxDecision;
  /** Keputusan sudah diambil (di chat atau Inbox): tampil redup dengan label "Done". */
  done?: boolean;
};
export type Inbox = { count: number; items: InboxItem[] };

export type SetupStep = { id: "provider" | "folders" | "docker"; done: boolean; required: boolean };
export type SetupStatus = { ready: boolean; providers_with_key: string[]; folders: number; docker: boolean; steps: SetupStep[] };

export const inboxApi = {
  get: () => apiJson<Inbox>("/api/inbox"),
  setup: () => apiJson<SetupStatus>("/api/setup/status"),
  /** Jawab kartu izin dari Inbox: POST yang sama dengan chat; tugas jalan di backend, jadi aliran SSE tidak dibaca. */
  decide: async (decision: InboxDecision, optionId: string) => {
    const response = await fetch(ASK_USER_RESPONSE_ENDPOINT, {
      method: "POST",
      headers: { ...authHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify({ pending_id: decision.pending_id, answers: [{ question: decision.question, selected: [optionId] }] }),
    });
    void response.body?.cancel();
    if (!response.ok) throw new Error(`Could not send your decision (${response.status}). It may have expired or been answered in the chat.`);
  },
  markBackgroundSeen: (id: string) => apiJson(`/api/background/${encodeURIComponent(id)}/seen`, { method: "POST" }),
};

export const KIND_LABEL: Record<InboxItem["kind"], string> = {
  skill: "Skill",
  tool: "Tool",
  mcp: "MCP server",
  plugin: "Plugin",
  profile: "Suggested profile",
  question: "Question",
  request: "Agent request",
  background: "Background task",
};

/** Jumlah yang menunggu keputusan (badge di navigasi). Gagal/offline = 0 supaya navigasi tidak berisik. */
export function useInboxCount(): number {
  const query = useQuery({ queryKey: ["inbox"], queryFn: inboxApi.get, refetchInterval: 15000, retry: false });
  return query.data?.count ?? 0;
}

export function useSetupStatus() {
  return useQuery({ queryKey: ["setup-status"], queryFn: inboxApi.setup, retry: false });
}
