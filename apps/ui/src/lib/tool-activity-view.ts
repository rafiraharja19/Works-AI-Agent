import { useQuery } from "@tanstack/react-query";
import { apiJson } from "@/lib/api";

export type ToolActivityView = "collapsed" | "expanded";

/** Setelan "Tool activity" (`/api/ui-settings`): keadaan awal grup aktivitas di bawah jawaban. Bawaan collapsed sampai terbaca. */
export function useToolActivityView(): ToolActivityView {
  const query = useQuery({ queryKey: ["ui-settings"], queryFn: () => apiJson<{ tool_activity_view?: ToolActivityView }>("/api/ui-settings"), staleTime: 60_000 });
  return query.data?.tool_activity_view === "expanded" ? "expanded" : "collapsed";
}
