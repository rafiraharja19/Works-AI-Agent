import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiJson } from "@/lib/api";
import { formatClock } from "@/lib/format-when";

/** Banner "controlled" dan jejak aksi browser (14b 10.4). Isi form tidak pernah ikut: server hanya mengirim waktu, origin, dan label aksi. */
export interface BrowserAction {
  time: string;
  origin: string;
  action: string;
}
export interface BrowserActivity {
  enabled: boolean;
  session: { active: boolean; origin: string; tabs: number | null; actions: number };
  actions: BrowserAction[];
}

export const browserActivityApi = {
  get: (conversationId: string) => apiJson<BrowserActivity>(`/api/browser/activity?conversation_id=${encodeURIComponent(conversationId)}`),
  stop: () => apiJson<{ session: BrowserActivity["session"] }>("/api/browser/stop", { method: "POST" }),
};

export const browserActivityKey = (conversationId: string | null) => ["browser-activity", conversationId] as const;

/** Satu query untuk banner dan kartu rail; polling hanya saat giliran berjalan atau sesi aktif. */
export function useBrowserActivity(conversationId: string | null, pending: boolean) {
  return useQuery({
    queryKey: browserActivityKey(conversationId),
    queryFn: () => browserActivityApi.get(conversationId as string),
    enabled: Boolean(conversationId),
    refetchInterval: (state) => (pending || state.state.data?.session.active ? 1500 : false),
  });
}

export function useInvalidateBrowserActivity() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: ["browser-activity"] });
}

export function formatActionTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : formatClock(date);
}
