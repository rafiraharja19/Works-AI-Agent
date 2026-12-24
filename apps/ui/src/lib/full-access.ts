import { useQuery } from "@tanstack/react-query";
import { isRemoteBrowser } from "@/lib/api";
import { BOT_TEAMS_QUERY_KEY, botTeamsApi } from "@/lib/bot-teams-api";
import { getConversation } from "@/lib/conversations";
import { workModeApi, type WorkMode } from "@/lib/work-mode";

/** Percakapan yang dibuka orang lain: backend tidak pernah memberinya Full access (`OTHERS_CHANNELS`). */
const FROM_OTHERS = new Set(["email", "webhook"]);
const NO_BOTS: ReadonlySet<string> = new Set();

type ChatRow = { work_mode?: string | null; effective_work_mode?: string | null; bot_id?: string | null; origin_channel?: string | null };

/** Full access yang BERLAKU: chat Bot mengikuti kebijakan Tim/Bot (mode tersimpan diabaikan backend), selain itu mode percakapan. */
export function isFullAccessChat(row: ChatRow, fullBots: ReadonlySet<string>): boolean {
  if (FROM_OTHERS.has(row.origin_channel ?? "")) return false;
  if (!row.bot_id) return row.work_mode === "full_access";
  // Web Remote tidak bisa membaca rute Bot: backend menaruh mode yang berlaku di baris percakapan.
  return isRemoteBrowser() ? row.effective_work_mode === "full_access" : fullBots.has(row.bot_id);
}

/** Bot yang mode efektifnya (hitungan backend, `policy.work_mode`) Full access. Rute Bot tidak boleh dari perangkat jauh. */
export function useFullAccessBots(enabled = true): ReadonlySet<string> {
  return (
    useQuery({
      queryKey: [...BOT_TEAMS_QUERY_KEY, "full-access-bots"],
      queryFn: async () => new Set((await botTeamsApi.listBots()).filter((bot) => bot.policy?.work_mode === "full_access").map((bot) => bot.id)),
      enabled: enabled && !isRemoteBrowser(),
      retry: false,
    }).data ?? NO_BOTS
  );
}

/** Mode yang dipakai pemilih, lencana, dan composer: satu sumber query `["work-mode", id]`. */
export function useChatMode(conversationId: string | null, { enabled = true, poll = false }: { enabled?: boolean; poll?: boolean } = {}) {
  const query = useQuery({
    queryKey: ["work-mode", conversationId ?? "new"],
    queryFn: async (): Promise<WorkMode> => {
      if (conversationId) return (await workModeApi.get(conversationId)).mode;
      return isRemoteBrowser() ? "manual" : (await workModeApi.lastMode()).last_mode;
    },
    enabled,
    refetchInterval: poll ? 2000 : false,
    retry: false,
  });
  const row = useQuery({
    queryKey: ["conversation-row", conversationId],
    queryFn: () => getConversation(conversationId!),
    enabled: enabled && !!conversationId,
    retry: false,
  }).data;
  const fullBots = useFullAccessBots(enabled && !!row?.bot_id);
  const stored = query.data ?? "manual";
  const full = row ? isFullAccessChat({ ...row, work_mode: stored, effective_work_mode: stored }, fullBots) : stored === "full_access";
  const mode: WorkMode = full ? "full_access" : stored === "full_access" ? "manual" : stored;
  return { mode, loaded: query.data !== undefined, isError: query.isError, row: row ?? null };
}
