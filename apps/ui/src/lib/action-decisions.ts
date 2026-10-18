import { useQuery } from "@tanstack/react-query";
import { appSupabase } from "@/lib/db/app-supabase";

/** Keputusan akhir satu operasi, berbentuk sama dengan hasil `/api/chat/action-response`. */
export type StoredActionDecision = {
  status: "applied" | "rejected" | "failed";
  detail?: string;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FINAL_STATUSES = new Set(["applied", "rejected", "failed"]);

export function actionDecisionsQueryKey(messageId: string | undefined) {
  return ["action_decisions", messageId] as const;
}

/**
 * Keputusan approve/reject yang sudah tersimpan untuk satu pesan (tabel `action_decisions`, RLS: hanya milik sendiri),
 * dipetakan per `op_id`. Baris `pending` diabaikan supaya operasi tetap dapat diklik; backend yang menolak eksekusi ganda.
 * Galat (mis. tabel belum ada di produksi) menghasilkan peta kosong tanpa retry, sehingga kartu berperilaku seperti
 * sebelum keputusan disimpan di server.
 */
export function useActionDecisions(messageId: string | undefined) {
  return useQuery({
    queryKey: actionDecisionsQueryKey(messageId),
    enabled: typeof messageId === "string" && UUID_PATTERN.test(messageId),
    retry: false,
    queryFn: async (): Promise<Record<string, StoredActionDecision>> => {
      const { data, error } = await appSupabase
        .from("action_decisions")
        .select("op_id, status, detail")
        .eq("message_id", messageId as string);
      if (error) return {};
      const decisions: Record<string, StoredActionDecision> = {};
      for (const row of data ?? []) {
        if (!FINAL_STATUSES.has(row.status)) continue;
        decisions[row.op_id] = {
          status: row.status as StoredActionDecision["status"],
          detail: row.detail ?? undefined,
        };
      }
      return decisions;
    },
  });
}
