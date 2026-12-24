import { useQuery } from "@tanstack/react-query";
import { apiJson, authHeaders } from "@/lib/api";
import { ASK_USER_RESPONSE_ENDPOINT } from "@/lib/chat-sse";
import { envelopeApi, type EnvelopeInput } from "@/lib/tasks-api";

export type InboxLink = { route: "knowledge" | "settings" | "chat" | "tasks"; tab?: string; section?: string; conversation?: string };
/** 8.4: data tombol keputusan kartu izin (jawab lewat jalur yang sama dengan kartu chat). */
/** 8.4b: usulan "Add to job permissions" yang dihitung backend (folder tepat / pola shell persis); `base_hash` = hash amplop saat dihitung. */
export type InboxGrant = { base_hash: string | null; envelope: EnvelopeInput; summary: string; adds?: { tools?: string[]; read_folders?: string[]; write_folders?: string[]; shell_patterns?: string[] } };
export type InboxDecision = {
  pending_id: string;
  question: string;
  tool: string;
  target: string;
  job_id: string | null;
  grant: InboxGrant | null;
  options: { id: string; label: string; tone?: "primary" | "danger" | "neutral" | null }[];
};
export type InboxItem = {
  id: string;
  kind: "skill" | "tool" | "mcp" | "plugin" | "profile" | "question" | "request" | "background" | "budget" | "screening";
  title: string;
  detail: string;
  created_at: string;
  actionable: boolean;
  link: InboxLink;
  /** Cakupan Team/Bot opsional dari backend (Fase 35.4). */
  team_id?: string | null;
  team_name?: string | null;
  bot_id?: string | null;
  bot_name?: string | null;
  /** Hanya untuk kind `background` (15.5-f). */
  background_id?: string;
  /** Hanya kartu izin yang menunggu (kind `question`). */
  decision?: InboxDecision;
  /** Hanya kind `question`. */
  waiting_kind?: "question" | "approval";
  /** Keputusan sudah diambil (di chat atau Inbox): tampil redup dengan label "Done". */
  done?: boolean;
  /** Hanya di UI (26.5): hasil kartu rahasia yang diputuskan di sini. */
  outcome?: string;
};
export type Inbox = { count: number; items: InboxItem[] };

export type SetupStep = { id: "provider" | "folders" | "docker"; done: boolean; required: boolean };
export type SetupStatus = { ready: boolean; providers_with_key: string[]; ready_providers: string[]; folders: number; docker: boolean; steps: SetupStep[] };

export const inboxApi = {
  get: () => apiJson<Inbox>("/api/inbox"),
  setup: () => apiJson<SetupStatus>("/api/setup/status"),
  /** Jawab kartu izin dari Inbox: POST yang sama dengan chat; tugas jalan di backend, jadi aliran SSE tidak dibaca. */
  decide: (decision: InboxDecision, optionId: string) => inboxApi.answer(decision.pending_id, decision.question, optionId),
  /** I-05: jawab pertanyaan berpilihan dari Inbox; pertanyaan biasa dijawab dengan label opsi (model membaca label itu). */
  answer: async (pendingId: string, question: string, selected: string) => {
    const response = await fetch(ASK_USER_RESPONSE_ENDPOINT, {
      method: "POST",
      headers: { ...authHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify({ pending_id: pendingId, answers: [{ question, selected: [selected] }] }),
    });
    void response.body?.cancel();
    if (!response.ok) throw new Error(`Could not send your decision (${response.status}). It may have expired or been answered in the chat.`);
  },
  /** Tambahkan usulan ke amplop izin job (simpan lalu setujui dengan hash yang baru); ditolak bila amplop berubah sejak usulan dihitung. */
  grantToJob: async (jobId: string, grant: InboxGrant) => {
    const current = await envelopeApi.get(jobId);
    if ((current.hash ?? null) !== grant.base_hash) throw new Error("This job's permissions changed since this request was made. Reload the Inbox and try again.");
    const saved = await envelopeApi.put(jobId, grant.envelope);
    if (!saved.hash) throw new Error("The job permissions could not be saved.");
    await envelopeApi.approve(jobId, saved.hash);
  },
  markBackgroundSeen: (id: string) => apiJson(`/api/background/${encodeURIComponent(id)}/seen`, { method: "POST" }),
};

export const KIND_LABEL: Record<InboxItem["kind"], string> = {
  skill: "Skill",
  tool: "Tool",
  mcp: "Connector",
  plugin: "Plugin",
  profile: "Suggested profile",
  question: "Question",
  request: "Works request",
  background: "Background task",
  budget: "Budget alert",
  screening: "Channel alert",
};

/** "Not now" pada kartu skill: hanya sembunyi di UI (localStorage per usulan); usulan tetap ada di Skills dan muncul lagi di perangkat lain. */
const hiddenKey = (id: string) => `works.inbox.hidden:${id}`;
export const isInboxHidden = (id: string): boolean => {
  try { return localStorage.getItem(hiddenKey(id)) === "1"; } catch { return false; }
};
export const hideInboxItem = (id: string): void => {
  try { localStorage.setItem(hiddenKey(id), "1"); } catch { /* penyimpanan tidak tersedia: sembunyi hanya sampai muat ulang */ }
};

/** Jumlah yang menunggu keputusan (badge di navigasi), tanpa kartu skill yang disembunyikan. Gagal/offline = 0 supaya navigasi tidak berisik. */
export function useInboxCount(): number {
  const query = useQuery({ queryKey: ["inbox"], queryFn: inboxApi.get, refetchInterval: 15000, retry: false });
  const hidden = (query.data?.items ?? []).filter((item) => item.kind === "skill" && item.actionable && isInboxHidden(item.id)).length;
  return Math.max(0, (query.data?.count ?? 0) - hidden);
}

export function useSetupStatus() {
  return useQuery({ queryKey: ["setup-status"], queryFn: inboxApi.setup, retry: false });
}
