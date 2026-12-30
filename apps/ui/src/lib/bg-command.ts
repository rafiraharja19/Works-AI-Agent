import { apiJson } from "@/lib/api";

/** `/bg <tugas>` di composer. Tanpa tugas tetap perintah (menampilkan petunjuk); bukan perintah bila nama berbeda (`/bgx`). */
export function parseBgCommand(text: string): { instruction?: string } | null {
  const match = /^\/bg(?:\s+([\s\S]*))?$/i.exec(text.trim());
  if (!match) return null;
  const instruction = match[1]?.trim();
  return instruction ? { instruction: instruction.slice(0, 4000) } : {};
}

export type BackgroundRun = {
  id: string;
  kind: "bg" | "delegate";
  title: string;
  status: "running" | "completed" | "failed" | "needs_approval" | "cancelled";
  conversation_id: string | null;
  source_conversation_id: string | null;
  error: string | null;
  created_at: string;
  finished_at: string | null;
  seen_at: string | null;
};

export type BackgroundProcess = {
  id: string;
  command: string;
  label: string;
  status: "running" | "exited" | "stopped";
  exit_code: number | null;
  started_at: number;
  finished_at: number | null;
};

export const backgroundApi = {
  list: async (limit = 30) => (await apiJson<{ runs: BackgroundRun[]; max_active: number }>(`/api/background?limit=${limit}`)).runs,
  cancel: (id: string) => apiJson<BackgroundRun>(`/api/background/${encodeURIComponent(id)}/cancel`, { method: "POST" }),
  start: (instruction: string, conversationId: string | null, skills?: string[]) =>
    apiJson<BackgroundRun>("/api/background", {
      method: "POST",
      json: { instruction, ...(conversationId ? { conversation_id: conversationId } : {}), ...(skills?.length ? { skills } : {}) },
    }),
  /** Daftarkan giliran chat yang sedang berjalan sebagai tugas latar (409 `already_background` = sudah). */
  adopt: (taskId: string, conversationId: string) =>
    apiJson<BackgroundRun>("/api/background/adopt", { method: "POST", json: { task_id: taskId, conversation_id: conversationId } }),
  seen: (id: string) => apiJson<BackgroundRun>(`/api/background/${encodeURIComponent(id)}/seen`, { method: "POST" }),
  listProcesses: async (conversationId: string) =>
    (await apiJson<{ processes: BackgroundProcess[] }>(`/api/background/processes?conversation_id=${encodeURIComponent(conversationId)}`)).processes,
  stopProcess: (processId: string, conversationId: string) =>
    apiJson<BackgroundProcess>(`/api/background/processes/${encodeURIComponent(processId)}/stop`, {
      method: "POST",
      json: { conversation_id: conversationId },
    }),
};
