import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isToday, isYesterday, format, subDays } from "date-fns";
import type { AvatarFields } from "@/components/bots/bot-avatar";
import { ApiError, apiFetch, apiJson } from "@/lib/api";
import { toBase64 } from "@/lib/avatar-file";
import avatarColors from "@/lib/bot-avatar-colors.json";
import { notify } from "@/lib/notify";
import { DEFAULT_TEAM_ID } from "@/lib/workspace/persistence";

export type BotAvatarKind = "initials" | "preset" | "image" | "animation";
export type BotWorkMode = "manual" | "plan" | "auto" | "full_access";
export type BotStyle = "short" | "balanced" | "detailed";
export type BotAvatarColorPreset = {
  id: string;
  label: string;
  from: string;
  to: string;
};

export const BOT_AVATAR_COLORS: readonly BotAvatarColorPreset[] = avatarColors;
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
  avatar_meta?: Record<string, unknown> | null;
};

export type BotRecord = BotSummary & {
  team_id: string;
  description: string;
  policy?: Record<string, unknown> | null;
  notify_prefs?: BotNotifyPrefs | null;
  look_around_cfg?: LookAroundCfg | null;
  upkeep_cfg?: UpkeepCfg | null;
  stale_after_hours?: number;
  background_model?: string;
};

/** Notifikasi per Bot (35.7b). Kunci yang tidak ada berarti bawaan: tidak dibisukan, ketiga jenis menyala. */
export type BotNotifyPrefs = { muted?: boolean; needs_attention?: boolean; done?: boolean; failed?: boolean };

/** `FieldPolicy` dari `bot_policy` (server): UI menampilkannya apa adanya, tidak menghitung ulang. */
export type PolicyField<T> = {
  value: T;
  source: "inherited" | "overridden" | "global_default";
  team_value: T;
  bot_override: T | null;
  clamped: boolean;
  dropped: string[];
};

export type BotPolicyFields = {
  allowed_tools: PolicyField<string[]>;
  allowed_skills: PolicyField<string[]>;
  allowed_mcp: PolicyField<string[]>;
  allowed_folders: PolicyField<string[]>;
  work_mode: PolicyField<BotWorkMode>;
  max_usd_per_month: PolicyField<number | null>;
  model: PolicyField<string | null>;
  style: PolicyField<BotStyle>;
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
  avatar_meta?: Record<string, unknown> | null;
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
  allowed_folders?: string[];
  allowed_tools?: string[];
  allowed_skills?: string[];
  allowed_mcp?: string[];
  max_usd_per_month?: number | null;
  channel_routes?: Record<string, unknown>;
  created_at: string;
  updated_at: string;
  boss_id: string | null;
  bot_count: number;
  non_boss_count: number;
  bots: BotSummary[];
};

export type BotTeamUpdateInput = Partial<
  Pick<
    BotTeamSummary,
    | "name"
    | "description"
    | "color_from"
    | "color_to"
    | "avatar_kind"
    | "avatar_ref"
    | "avatar_poster_ref"
    | "avatar_mime"
    | "pinned"
    | "sidebar_order"
    | "default_model"
    | "default_style"
    | "default_work_mode"
    | "muted"
    | "quiet_hours"
    | "allowed_folders"
    | "allowed_tools"
    | "allowed_skills"
    | "allowed_mcp"
    | "max_usd_per_month"
    | "channel_routes"
  >
>;

export type BotUpdateInput = Partial<AvatarFields> & {
  notify_prefs?: BotNotifyPrefs;
  name?: string;
  description?: string;
  color_from?: string;
  color_to?: string;
  model_override?: string | null;
  style_override?: BotStyle | null;
  work_mode_override?: BotWorkMode | null;
  allowed_folders_override?: string[] | null;
  allowed_tools_override?: string[] | null;
  allowed_skills_override?: string[] | null;
  allowed_mcp_override?: string[] | null;
  max_usd_per_month_override?: number | null;
  look_around_cfg?: Pick<LookAroundCfg, "enabled" | "frequency" | "weekdays_only" | "look_for">;
  upkeep_cfg?: Pick<UpkeepCfg, "enabled" | "schedule">;
  stale_after_hours?: number;
};

export type TeamDetailResponse = {
  team: BotTeamSummary;
  docs: { notes?: { content?: string } | null };
  ignored: { allowed_tools: string[]; allowed_skills: string[]; allowed_mcp: string[]; allowed_folders: string[] };
};

export type PolicyOptions = { tools: string[]; skills: string[]; mcp: string[]; folders: string[] };

export type BotTeamCreateInput = {
  slug: string;
  name: string;
  description?: string;
  color_from?: string;
  color_to?: string;
  pinned?: boolean;
  sidebar_order?: number;
  default_engine?: string;
  default_style?: BotStyle;
  default_work_mode?: Exclude<BotWorkMode, "full_access">;
};

export type BotCreateInput = {
  team_id: string;
  slug: string;
  name: string;
  role_tag?: string;
  description?: string;
  color_from?: string;
  color_to?: string;
  style_override?: BotStyle | null;
  work_mode_override?: Exclude<BotWorkMode, "full_access"> | null;
  avatar_kind?: BotAvatarKind;
  avatar_ref?: string | null;
  avatar_poster_ref?: string | null;
  avatar_mime?: string | null;
  avatar_meta?: Record<string, unknown> | null;
};

export type BotCreateResponse = {
  bot: BotRecord;
  policy: Record<string, unknown> | null;
};

export type BotTeamCreateResponse = {
  team: BotTeamSummary;
  boss: BotRecord | null;
};

export type BotDetailResponse = {
  bot: BotRecord;
  /** Team sedang dibisukan atau dalam jam tenang (dihitung server). */
  team_silenced?: boolean;
  policy: (Record<string, unknown> & { fields?: BotPolicyFields }) | null;
  docs?: {
    soul?: BotDoc | null;
    memory?: BotDoc | null;
  };
};

export type BotDocKind = "soul" | "memory";
/** Baris MEMORY Bot (`bot`) atau catatan Team (`team`), 31e.11b1. `key` = sidik isi baris; `version` = versi dokumennya. */
export type LineKind = "bot" | "team";
export type MemoryLine = { key: string; text: string; pinned: boolean; origin: BotDocSource | null };
export type LineList = { version: number; lines: MemoryLine[] };
const linesPath = (kind: LineKind, id: string) => (kind === "bot" ? `/api/bots/${encodeURIComponent(id)}/memory-lines` : `/api/bot-teams/${encodeURIComponent(id)}/note-lines`);
export type BotDoc = { content?: string; version?: number; updated_at?: string };
export type BotDocSource = "owner" | "bot_chat" | "upkeep" | "import" | "undo";
export type BotRevision = { doc_kind: BotDocKind; version: number; source: BotDocSource; summary: string; created_at: string };
export type BotHistory = { revisions: BotRevision[]; entries: { text: string; source: BotDocSource; created_at: string }[] };

export type LookFrequency = "daily_8" | "twice_daily" | "every_4h" | "every_2h";
export type LookSuggestion = { id: string; title: string; detail?: string; created_at: string };
/** `bots.look_around_cfg`: setelan + keadaan yang ditulis server. Semua opsional: Bot lama belum punya. */
export type LookAroundCfg = {
  enabled?: boolean;
  frequency?: LookFrequency;
  weekdays_only?: boolean;
  look_for?: string;
  suggestions?: LookSuggestion[];
  last_run_at?: string | null;
  last_result?: "suggested" | "nothing" | "failed" | null;
  last_count?: number;
  last_error?: string | null;
  consecutive_failures?: number;
};
export type UpkeepSchedule = "weekly" | "daily";
export type UpkeepCfg = {
  enabled?: boolean;
  schedule?: UpkeepSchedule;
  consecutive_failures?: number;
  last_run_at?: string | null;
  last_result?: string | null;
  last_error?: string | null;
  last_changes?: { merged?: number; archived?: number } | null;
  last_version?: number | null;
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

export function formatRoleTag(roleTag: string | null | undefined): string {
  const clean = (roleTag ?? "").trim();
  if (!clean || clean.toLowerCase() === "umum") return "General";
  return clean
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => (part.length <= 2 ? part.toUpperCase() : part[0]!.toUpperCase() + part.slice(1)))
    .join(" ");
}

/** Urutan batas mode kerja; harus sama dengan `bot_policy.WORK_MODE_ORDER` (dijaga work-mode-rank.test.ts). */
export const WORK_MODE_RANK: Record<BotWorkMode, number> = { plan: 0, manual: 1, auto: 2, full_access: 3 };

export function formatWorkModeLabel(mode: string | null | undefined): string {
  switch (mode) {
    case "plan":
      return "Plan";
    case "auto":
      return "Auto";
    case "full_access":
      return "Full access";
    default:
      return "Manual";
  }
}

export function formatStyleLabel(style: string | null | undefined): string {
  switch (style) {
    case "short":
      return "Short";
    case "detailed":
      return "Detailed";
    default:
      return "Balanced";
  }
}

export function slugifyEntityName(name: string, fallback = "item"): string {
  const base = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32)
    .replace(/-+$/g, "");
  return base || fallback;
}

export function extractBotApiError(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case "team_slug_exists":
      case "team_id_exists":
        return "A team with that name already exists. Try a different name.";
      case "bot_slug_exists":
      case "bot_id_exists":
        return "A bot with that name already exists in this team.";
      case "team_not_found":
        return "The selected team could not be found.";
      case "team_archived":
        return "This team is archived. Choose an active team.";
      case "policy_widening_forbidden":
        return error.message || "Bot settings cannot exceed the team policy.";
      case "invalid_slug":
        return "Use letters or numbers in the name.";
      default:
        return error.message || fallback;
    }
  }
  if (error instanceof Error && error.message.trim()) return error.message;
  return fallback;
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

export type DraftBot = {
  name: string;
  role_tag: string;
  description: string;
  soul: string;
  color_from: string;
  color_to: string;
  avatar_ref: string | null;
  engine: string;
  style: string;
  work_mode: string;
  tools: string[];
  skills: string[];
  mcp: string[];
  folders: string[];
};
export type TeamDraft = {
  team: { name: string; description: string; color_from: string; color_to: string };
  bots: DraftBot[];
};
export type TeamDraftResponse = { draft: TeamDraft; warnings: { bot: number; code: string; message: string }[] };

export type TemplateBot = DraftBot & {
  schedule: { name: string; instruction: string; kind: string; spec: Record<string, unknown> } | null;
  offers: string[];
};
export type TeamTemplate = TeamDraft["team"] & { id: string; bots: TemplateBot[]; warnings: TeamDraftResponse["warnings"] };
export type BotTemplate = { id: string; bot: TemplateBot; warnings: TeamDraftResponse["warnings"] };

export const botTeamsApi = {
  async listTemplates(): Promise<{ teams: TeamTemplate[]; bots: BotTemplate[] }> {
    return apiJson("/api/bot-templates");
  },
  async createTeamFromTemplate(templateId: string): Promise<BotTeamCreateResponse> {
    return apiJson<BotTeamCreateResponse>(`/api/bot-templates/${encodeURIComponent(templateId)}/use`, { method: "POST", json: {} });
  },
  async createBotFromTemplate(templateId: string, teamId: string): Promise<BotCreateResponse> {
    return apiJson<BotCreateResponse>(`/api/bot-templates/${encodeURIComponent(templateId)}/use`, { method: "POST", json: { team_id: teamId } });
  },
  /** Templat buatan pemilik: berkas `.md` tanpa memori, catatan, folder, atau kanal. */
  async exportTeam(teamId: string): Promise<string> {
    return (await apiFetch(`/api/bot-teams/${encodeURIComponent(teamId)}/export`)).text();
  },
  async draftTeam(description: string, signal?: AbortSignal): Promise<TeamDraftResponse> {
    return apiJson<TeamDraftResponse>("/api/bot-teams/draft", { method: "POST", json: { description }, signal });
  },
  async createTeamFromDraft(draft: TeamDraft): Promise<BotTeamCreateResponse> {
    return apiJson<BotTeamCreateResponse>("/api/bot-teams/from-draft", { method: "POST", json: { draft } });
  },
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
  async createTeam(input: BotTeamCreateInput): Promise<BotTeamCreateResponse> {
    return apiJson<BotTeamCreateResponse>("/api/bot-teams", {
      method: "POST",
      json: input,
    });
  },
  async uploadAvatar(data: Blob, poster?: Blob): Promise<AvatarFields> {
    return apiJson<AvatarFields>("/api/bot-avatars", {
      method: "POST",
      json: { data: await toBase64(data), ...(poster ? { poster: await toBase64(poster) } : {}) },
    });
  },
  async createBot(input: BotCreateInput): Promise<BotCreateResponse> {
    return apiJson<BotCreateResponse>("/api/bots", {
      method: "POST",
      json: input,
    });
  },
  async getBot(botId: string): Promise<BotDetailResponse> {
    return apiJson<BotDetailResponse>(`/api/bots/${encodeURIComponent(botId)}`);
  },
  async getTeam(teamId: string): Promise<TeamDetailResponse> {
    return apiJson<TeamDetailResponse>(`/api/bot-teams/${encodeURIComponent(teamId)}`);
  },
  async policyOptions(): Promise<PolicyOptions> {
    return apiJson<PolicyOptions>("/api/bot-policy-options");
  },
  async lines(kind: LineKind, id: string): Promise<LineList> {
    return apiJson<LineList>(linesPath(kind, id));
  },
  /** `key` null = tambah. Versi lama ditolak (`doc_version_conflict`). */
  async saveLine(kind: LineKind, id: string, key: string | null, text: string, expectedVersion: number): Promise<LineList> {
    return apiJson<LineList>(key === null ? linesPath(kind, id) : `${linesPath(kind, id)}/${encodeURIComponent(key)}`, { method: key === null ? "POST" : "PUT", json: { text, expected_version: expectedVersion } });
  },
  async forgetLine(kind: LineKind, id: string, key: string, expectedVersion: number): Promise<LineList> {
    return apiJson<LineList>(`${linesPath(kind, id)}/${encodeURIComponent(key)}?expected_version=${expectedVersion}`, { method: "DELETE" });
  },
  async pinLine(kind: LineKind, id: string, key: string, pinned: boolean): Promise<LineList> {
    return apiJson<LineList>(`${linesPath(kind, id)}/${encodeURIComponent(key)}/pin`, { method: pinned ? "PUT" : "DELETE" });
  },
  /** Tanpa `hard` server mengarsipkan. */
  async removeTeam(teamId: string, hard: boolean): Promise<unknown> {
    return apiJson(`/api/bot-teams/${encodeURIComponent(teamId)}${hard ? "?hard=true" : ""}`, { method: "DELETE" });
  },
  async updateBot(botId: string, patch: BotUpdateInput): Promise<unknown> {
    return apiJson(`/api/bots/${encodeURIComponent(botId)}`, { method: "PATCH", json: patch });
  },
  async moveBot(botId: string, targetTeamId: string): Promise<unknown> {
    return apiJson(`/api/bots/${encodeURIComponent(botId)}/move`, { method: "POST", json: { target_team_id: targetTeamId } });
  },
  async duplicateBot(bot: Pick<BotSummary, "id" | "slug" | "name">, targetTeamId: string): Promise<unknown> {
    return apiJson(`/api/bots/${encodeURIComponent(bot.id)}/duplicate`, {
      method: "POST",
      json: { target_team_id: targetTeamId, slug: bot.slug, name: bot.name },
    });
  },
  async archiveBot(botId: string): Promise<unknown> {
    return apiJson(`/api/bots/${encodeURIComponent(botId)}`, { method: "DELETE" });
  },
  /** Server menolak (409 `doc_version_conflict`) bila `expectedVersion` sudah usang; `keepCurrent` = "Use theirs". */
  async saveBotDoc(botId: string, kind: BotDocKind, content: string, expectedVersion: number, summary: string, keepCurrent = false): Promise<unknown> {
    return apiJson(`/api/bots/${encodeURIComponent(botId)}/docs/${kind}`, {
      method: "PUT",
      json: { content, summary, expected_version: expectedVersion, keep_current: keepCurrent },
    });
  },
  async restoreBotDoc(botId: string, kind: BotDocKind, version: number, expectedVersion: number): Promise<unknown> {
    return apiJson(`/api/bots/${encodeURIComponent(botId)}/docs/${kind}/restore`, { method: "POST", json: { version, expected_version: expectedVersion } });
  },
  async lookNow(botId: string): Promise<unknown> {
    return apiJson(`/api/bots/${encodeURIComponent(botId)}/look-around/run`, { method: "POST" });
  },
  async dismissSuggestion(botId: string, suggestionId: string): Promise<unknown> {
    return apiJson(`/api/bots/${encodeURIComponent(botId)}/look-around/suggestions/${encodeURIComponent(suggestionId)}/dismiss`, { method: "POST" });
  },
  async tidyNow(botId: string): Promise<unknown> {
    return apiJson(`/api/bots/${encodeURIComponent(botId)}/upkeep/run`, { method: "POST" });
  },
  async undoTidy(botId: string): Promise<unknown> {
    return apiJson(`/api/bots/${encodeURIComponent(botId)}/upkeep/undo`, { method: "POST" });
  },
  async botHistory(botId: string): Promise<BotHistory> {
    return apiJson<BotHistory>(`/api/bots/${encodeURIComponent(botId)}/history`);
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

  const onTeamCreated = (created: BotTeamCreateResponse) => {
    queryClient.setQueryData<BotTeamSummary[]>(BOT_TEAMS_QUERY_KEY, (current) => {
      if (!current) return [created.team];
      const exists = current.some((team) => team.id === created.team.id);
      return exists
        ? current.map((team) => (team.id === created.team.id ? created.team : team))
        : [...current, created.team];
    });
    void queryClient.invalidateQueries({ queryKey: BOT_TEAMS_QUERY_KEY });
  };

  const createTeamMutation = useMutation({
    mutationFn: (input: BotTeamCreateInput) => botTeamsApi.createTeam(input),
    onSuccess: onTeamCreated,
  });

  const draftSaveMutation = useMutation({
    mutationFn: (draft: TeamDraft) => botTeamsApi.createTeamFromDraft(draft),
    onSuccess: (created) => {
      onTeamCreated(created);
      void queryClient.invalidateQueries({ queryKey: ["bots"] });
    },
  });

  const teamTemplateMutation = useMutation({
    mutationFn: (templateId: string) => botTeamsApi.createTeamFromTemplate(templateId),
    onSuccess: (created) => {
      onTeamCreated(created);
      void queryClient.invalidateQueries({ queryKey: ["bots"] });
    },
  });

  const botTemplateMutation = useMutation({
    mutationFn: ({ templateId, teamId }: { templateId: string; teamId: string }) => botTeamsApi.createBotFromTemplate(templateId, teamId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: BOT_TEAMS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: ["bots"] });
    },
  });

  const createBotMutation = useMutation({
    mutationFn: (input: BotCreateInput) => botTeamsApi.createBot(input),
    onSuccess: (created) => {
      const summary: BotSummary = {
        id: created.bot.id,
        slug: created.bot.slug,
        name: created.bot.name,
        role_tag: created.bot.role_tag,
        is_boss: created.bot.is_boss,
        archived: created.bot.archived,
        color_from: created.bot.color_from,
        color_to: created.bot.color_to,
        avatar_kind: created.bot.avatar_kind,
        avatar_ref: created.bot.avatar_ref,
        avatar_poster_ref: created.bot.avatar_poster_ref,
        avatar_mime: created.bot.avatar_mime,
        avatar_meta: created.bot.avatar_meta,
      };
      queryClient.setQueryData<BotTeamSummary[]>(BOT_TEAMS_QUERY_KEY, (current) => {
        if (!current) return current;
        return current.map((team) => {
          if (team.id !== created.bot.team_id) return team;
          if (team.bots.some((bot) => bot.id === summary.id)) return team;
          return {
            ...team,
            bot_count: team.bot_count + 1,
            non_boss_count: summary.is_boss ? team.non_boss_count : team.non_boss_count + 1,
            bots: [...team.bots, summary],
          };
        });
      });
      void queryClient.invalidateQueries({ queryKey: BOT_TEAMS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: ["bots"] });
    },
  });

  return {
    teams,
    isFallback,
    isLoading: query.isLoading,
    error: query.error,
    togglePin,
    reorderTeam,
    createTeam: createTeamMutation.mutateAsync,
    createTeamFromDraft: draftSaveMutation.mutateAsync,
    createBot: createBotMutation.mutateAsync,
    createTeamFromTemplate: teamTemplateMutation.mutateAsync,
    createBotFromTemplate: botTemplateMutation.mutateAsync,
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

export function useBotDetail(botId?: string) {
  return useQuery({
    queryKey: ["bot-detail", botId ?? ""] as const,
    queryFn: () => botTeamsApi.getBot(botId!),
    enabled: Boolean(botId),
    retry: false,
    staleTime: 30_000,
  });
}
