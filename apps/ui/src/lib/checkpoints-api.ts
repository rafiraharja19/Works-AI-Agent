/** Klien endpoint rollback giliran (15.1-e): daftar giliran yang mengubah berkas, diff pemulihan, dan restore dari checkpoint. */

import { apiJson } from "@/lib/api";

export type CheckpointStatus = "changed" | "unchanged" | "unavailable";
export type CheckpointReason = "folder_not_allowed" | "no_copy" | "blob_missing";

export type CheckpointFile = {
  id: number;
  path: string;
  /** false = berkas dibuat oleh agent di giliran itu (restore = hapus). */
  existed: boolean;
  tool: string;
  size: number;
  status: CheckpointStatus;
  reason?: CheckpointReason;
};

export type CheckpointTurn = {
  id: string;
  created_at: string;
  tools: string[];
  files: CheckpointFile[];
};

export type CheckpointDiff = { diff: string | null; binary: boolean; truncated: boolean; reason?: string };

export type RestoreReport = {
  restored: { id: number; path: string; action: "restored" | "deleted" | "unchanged" }[];
  skipped: { id: number; path: string | null; reason: string }[];
};

export const checkpointsApi = {
  list: async (conversationId: string) => (await apiJson<{ turns: CheckpointTurn[] }>(`/api/checkpoints?conversation_id=${encodeURIComponent(conversationId)}`)).turns,
  diff: (id: number) => apiJson<CheckpointDiff>(`/api/checkpoints/${id}/diff`),
  restore: (ids: number[]) => apiJson<RestoreReport>("/api/checkpoints/restore", { method: "POST", json: { checkpoint_ids: ids } }),
};

/** Teks untuk alasan sebuah berkas tidak bisa dipulihkan atau dilewati saat restore. */
export const CHECKPOINT_REASON_LABEL: Record<string, string> = {
  folder_not_allowed: "Its folder is no longer allowed",
  no_copy: "Too large to back up",
  blob_missing: "The backup is no longer available",
  checkpoint_failed: "Couldn't save the current version first",
  not_a_file: "Not a file anymore",
  write_failed: "Couldn't write the file",
  not_found: "Backup not found",
};
