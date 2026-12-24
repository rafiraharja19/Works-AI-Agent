import { useQuery } from "@tanstack/react-query";
import { botItemsApi, type BotItem } from "@/lib/bot-items-api";

export const botItemsKey = (teamId: string) => ["bot-items", teamId] as const;

export function useBotItems(teamId: string, enabled: boolean) {
  return useQuery({
    queryKey: botItemsKey(teamId),
    queryFn: () => botItemsApi.list(teamId).then((data) => data.items),
    enabled,
    refetchInterval: 3000,
    retry: false,
  });
}

export function countNeedsYou(items: BotItem[] | undefined): number {
  return items?.filter((item) => item.status === "needs_you").length ?? 0;
}
