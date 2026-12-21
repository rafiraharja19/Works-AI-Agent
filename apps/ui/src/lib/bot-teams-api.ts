import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isToday, isYesterday, format, subDays } from "date-fns";
import { apiJson } from "@/lib/api";
import { notify } from "@/lib/notify";
import { DEFAULT_TEAM_ID } from "@/lib/workspace/persistence";

export type BotAvatarKind = "initials" | "preset" | "image" | "animation";
export type BotWorkMode = "manual" | "plan" | "auto" | "full_access";
export type TeamQuietHours = {
  enabled?: boolean;
  start?: string;
  end?: string;
  timezone?: string;
};

export type BotSummary = {
  id: string;
  slug: string;
  name: string;
  role_tag: string;
  is_boss: boolean;
  archived: boolean;
  color_from: string;
  color_to: string;
  avatar_kind: BotAvatarKind;
  avatar_ref: string | null;
  avatar_poster_ref: string | null;
  avatar_mime: string | null;
};

export type BotRecord = BotSummary & {
  team_id: string;
  description: string;
  policy?: Record<string, unknown> | null;
};

export type BotTeamSummary = {
  id: string;
  slug: string;
  name: string;
  description: string;
  color_from: string;
  color_to: string;
  avatar_kind: BotAvatarKind;
  avatar_ref: string | null;
  avatar_poster_ref: string | null;
  avatar_mime: string | null;
  pinned: boolean;
  sidebar_order: number;
  is_default: boolean;
  archived: boolean;
  default_engine: string;
  default_model: string | null;
  default_style: string;
  default_work_mode: BotWorkMode;
  muted: boolean;
  muted_until?: string | null;
  quiet_hours?: TeamQuietHours | null;
  created_at: string;
  updated_at: string;
  boss_id: string | null;
  bot_count: number;
  non_boss_count: number;
  bots: BotSummary[];
};

export type BotTeamUpdateInput = {
  pinned?: boolean;
  sidebar_order?: number;
};

export const BOT_TEAMS_QUERY_KEY = ["bot-teams"] as const;

export const DEFAULT_GENERAL_TEAM: BotTeamSummary = {
  id: DEFAULT_TEAM_ID,
  slug: DEFAULT_TEAM_ID,
  name: "General",
  description: "Everyday chats and older bots",
  color_from: "",
  color_to: "",
  avatar_kind: "initials",
  avatar_ref: null,
  avatar_poster_ref: null,
  avatar_mime: null,
  pinned: true,
  sidebar_order: 0,
  is_default: true,
  archived: false,
  default_engine: "works",
  default_model: null,
  default_style: "balanced",
  default_work_mode: "manual",
  muted: false,
  created_at: "",
  updated_at: "",
  boss_id: null,
  bot_count: 0,
  non_boss_count: 0,
  bots: [],
};

const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

export function isValidHexColor(value: string | null | undefined): value is string {
  return typeof value === "string" && HEX_COLOR_RE.test(value.trim());
}

/** Per O-35-5: kunci DB/localStorage `id='umum'` tampil sebagai "General" sampai i18n 36.0b (bila belum diganti nama khusus). */
export function teamDisplayName(team: Pick<BotTeamSummary, "id" | "name">): string {
  const trimmed = team.name.trim();
  if (team.id === DEFAULT_TEAM_ID && (!trimmed || trimmed.toLowerCase() === "umum")) {
    return "General";
  }
  return trimmed || (team.id === DEFAULT_TEAM_ID ? "General" : team.id);
}

export function getTeamInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
}

function hexLuminance(hex: string): number {
  const clean = hex.trim().slice(1);
  const full = clean.length === 3
    ? clean.split("").map((ch) => ch + ch).join("")
    : clean.slice(0, 6);
  const r = Number.parseInt(full.slice(0, 2), 16) / 255;
  const g = Number.parseInt(full.slice(2, 4), 16) / 255;
  const b = Number.parseInt(full.slice(4, 6), 16) / 255;
  const toLinear = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function avatarStyle(colorFrom: string | null | undefined, colorTo: string | null | undefined): {
  background?: string;
  isLight: boolean;
  hasGradient: boolean;
} {
  if (!isValidHexColor(colorFrom) || !isValidHexColor(colorTo)) {
    return { isLight: false, hasGradient: false };
  }
  const from = colorFrom.trim();
  const to = colorTo.trim();
  const avgLum = (hexLuminance(from) + hexLuminance(to)) / 2;
  return {
    background: `linear-gradient(135deg, ${from}, ${to})`,
    isLight: avgLum > 0.45,
    hasGradient: true,
  };
}

export function sortTeamsForSidebar(teams: BotTeamSummary[]): BotTeamSummary[] {
  return [...teams]
    .filter((team) => !team.archived)
    .sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (a.sidebar_order !== b.sidebar_order) return a.sidebar_order - b.sidebar_order;
      if (a.is_default !== b.is_default) return a.is_default ? -1 : 1;
      if (a.created_at && b.created_at && a.created_at !== b.created_at) {
        return a.created_at.localeCompare(b.created_at);
      }
      return teamDisplayName(a).localeCompare(teamDisplayName(b));
    });
}

export function sortBotsBossFirst(bots: BotSummary[]): BotSummary[] {
  return [...bots]
    .filter((bot) => !bot.archived)
    .sort((a, b) => {
      if (a.is_boss !== b.is_boss) return a.is_boss ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
}

export function formatTeamTime(dateIso: string | null | undefined, now = Date.now()): string {
  if (!dateIso) return "";
  const date = new Date(dateIso);
  if (Number.isNaN(date.getTime())) return "";
  if (isToday(date)) return format(date, "p");
  if (isYesterday(date)) return "Yesterday";
  if (date > subDays(new Date(now), 6)) return format(date, "EEE");
  return format(date, "MMM d");
}

export const botTeamsApi = {
  async listTeams(includeArchived = false): Promise<BotTeamSummary[]> {
    const query = includeArchived ? "?include_archived=true" : "";
    const body = await apiJson<{ teams?: BotTeamSummary[] }>(`/api/bot-teams${query}`);
    return Array.isArray(body.teams) ? body.teams : [];
  },
  async listBots(teamId?: string, includeArchived = false): Promise<BotRecord[]> {
    const params = new URLSearchParams();
    if (teamId) params.set("team_id", teamId);
    if (includeArchived) params.set("include_archived", "true");
    const suffix = params.toString() ? `?${params.toString()}` : "";
    const body = await apiJson<{ bots?: BotRecord[] }>(`/api/bots${suffix}`);
    return Array.isArray(body.bots) ? body.bots : [];
  },
  async updateTeam(teamId: string, patch: BotTeamUpdateInput): Promise<BotTeamSummary> {
    const body = await apiJson<{ team: BotTeamSummary }>(`/api/bot-teams/${encodeURIComponent(teamId)}`, {
      method: "PATCH",
      json: patch,
    });
    return body.team;
  },
};

export function useBotTeams() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: BOT_TEAMS_QUERY_KEY,
    queryFn: () => botTeamsApi.listTeams(false),
    retry: false,
    staleTime: 30_000,
  });

  const hasRemoteTeams = Array.isArray(query.data) && query.data.length > 0;
  const teams = sortTeamsForSidebar(hasRemoteTeams ? query.data! : [DEFAULT_GENERAL_TEAM]);
  const isFallback = !hasRemoteTeams;

  const updateMutation = useMutation({
    mutationFn: ({ teamId, patch }: { teamId: string; patch: BotTeamUpdateInput }) =>
      botTeamsApi.updateTeam(teamId, patch),
    onMutate: async ({ teamId, patch }) => {
      await queryClient.cancelQueries({ queryKey: BOT_TEAMS_QUERY_KEY });
      const previous = queryClient.getQueryData<BotTeamSummary[]>(BOT_TEAMS_QUERY_KEY);
      if (previous) {
        queryClient.setQueryData<BotTeamSummary[]>(
          BOT_TEAMS_QUERY_KEY,
          previous.map((team) => (team.id === teamId ? { ...team, ...patch } : team)),
        );
      }
      return { previous };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(BOT_TEAMS_QUERY_KEY, ctx.previous);
      }
      notify.error("Could not update team. Try again.");
    },
    onSuccess: (updated) => {
      queryClient.setQueryData<BotTeamSummary[]>(BOT_TEAMS_QUERY_KEY, (current) => {
        if (!current) return [updated];
        return current.map((team) => (team.id === updated.id ? updated : team));
      });
    },
  });

  const togglePin = useCallback(
    (teamId: string, nextPinned: boolean) => {
      if (isFallback) return;
      updateMutation.mutate({ teamId, patch: { pinned: nextPinned } });
    },
    [isFallback, updateMutation],
  );

  const reorderTeam = useCallback(
    (teamId: string, sidebarOrder: number) => {
      if (isFallback) return;
      updateMutation.mutate({ teamId, patch: { sidebar_order: sidebarOrder } });
    },
    [isFallback, updateMutation],
  );

  return {
    teams,
    isFallback,
    isLoading: query.isLoading,
    error: query.error,
    togglePin,
    reorderTeam,
  };
}

export function useTeamBots(teamId?: string) {
  return useQuery({
    queryKey: ["bots", teamId ?? "all"] as const,
    queryFn: () => botTeamsApi.listBots(teamId, false),
    retry: false,
    staleTime: 30_000,
  });
}
