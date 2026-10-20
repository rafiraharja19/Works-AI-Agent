import { useQuery } from "@tanstack/react-query";
import { apiJson } from "@/lib/api";

/** Keputusan akhir satu operasi, berbentuk sama dengan hasil `/api/chat/action-response`. */
export type StoredActionDecision = {
  status: "applied" | "rejected" | "failed";
  detail?: string;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
      try {
        const body = await apiJson<{ decisions: Record<string, StoredActionDecision> }>(
          `/api/messages/${encodeURIComponent(messageId as string)}/action-decisions`,
        );
        return body.decisions;
      } catch {
        return {};
      }
    },
  });
}
