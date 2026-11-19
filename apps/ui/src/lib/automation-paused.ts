import { useQuery } from "@tanstack/react-query";
import { apiJson } from "@/lib/api";

export type PauseSettings = { automation_paused?: boolean; automation_paused_since?: string | null };

/** Henti darurat otomasi (22.6-b): satu kunci query dengan setelan UI lain, jadi sakelar, kartu, dan lencana per baris selalu sepakat. */
export function useAutomationPause(): { paused: boolean; since: string | null; ready: boolean } {
  const query = useQuery({ queryKey: ["ui-settings"], queryFn: () => apiJson<PauseSettings>("/api/ui-settings") });
  return { paused: query.data?.automation_paused === true, since: query.data?.automation_paused_since ?? null, ready: query.data !== undefined };
}
