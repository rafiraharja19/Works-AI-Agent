/** Kontrol yang dipakai halaman Tim dan Bot (35.7). */

import { useQuery } from "@tanstack/react-query";
import { Plug } from "lucide-react";
import { BrandLogo } from "@/components/provider-logo";
import { BotAvatarContent, type AvatarFields } from "@/components/bots/bot-avatar";
import { PANE_SELECT } from "@/components/settings/pane-form";
import { Select } from "@/components/ui/select";
import { apiJson } from "@/lib/api";
import { avatarStyle, formatStyleLabel, formatWorkModeLabel, getTeamInitials, WORK_MODE_RANK, type BotStyle, type BotWorkMode } from "@/lib/bot-teams-api";
import type { SelectableModel } from "@/lib/model-command";
import { cn } from "@/lib/utils";

export const STYLE_OPTIONS = (["short", "balanced", "detailed"] as const).map((value: BotStyle) => ({ value, label: formatStyleLabel(value) }));

const WORK_MODES: BotWorkMode[] = ["manual", "plan", "auto", "full_access"];

const WORK_MODE_HINTS: Record<BotWorkMode, string> = {
  manual: "Every risky action asks you first",
  plan: "Only researches and writes a plan",
  auto: "Runs safe actions on its own",
  full_access: "Never asks before acting",
};

/** `teamMode` (halaman Bot): mode di atas batas Team ditolak server, jadi tampil nonaktif. */
export function WorkModeControl({ value, onChange, teamMode }: { value: BotWorkMode; onChange: (next: BotWorkMode) => void; teamMode?: BotWorkMode }) {
  return (
    <Select
      aria-label="Permission mode"
      className={PANE_SELECT}
      value={value}
      options={WORK_MODES.map((mode) => {
        const locked = teamMode !== undefined && WORK_MODE_RANK[mode] > WORK_MODE_RANK[teamMode];
        return { value: mode, label: formatWorkModeLabel(mode), description: locked ? `Locked: team is ${formatWorkModeLabel(teamMode)}` : WORK_MODE_HINTS[mode], wrapDescription: true, disabled: locked };
      })}
      // Memilih ulang nilai sekarang tidak menyimpan: di Bot itu akan membuat timpaan palsu.
      onValueChange={(next) => next !== value && onChange(next as BotWorkMode)}
    />
  );
}

export function ModelSelect({ value, emptyLabel, onChange }: { value: string; emptyLabel: string; onChange: (next: string) => void }) {
  const models = useQuery({
    queryKey: ["selectable-models"],
    queryFn: () => apiJson<{ selectable?: SelectableModel[] }>("/api/models"),
    retry: false,
  });
  const ids = (models.data?.selectable ?? []).map((model) => model.id);
  if (value && !ids.includes(value)) ids.unshift(value);
  return (
    <Select
      aria-label="Model"
      className={PANE_SELECT}
      value={value}
      options={[{ value: "", label: emptyLabel }, ...ids.map((id) => ({ value: id, label: id }))]}
      onValueChange={onChange}
    />
  );
}

export function EntityAvatar({ entity, name }: { entity: AvatarFields & { color_from: string; color_to: string }; name: string }) {
  const style = avatarStyle(entity.color_from, entity.color_to);
  return (
    <span
      aria-hidden="true"
      style={style.hasGradient ? { background: style.background } : undefined}
      className={cn(
        "flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full text-footnote font-semibold select-none",
        !style.hasGradient ? "bg-surface-2 text-foreground" : style.isLight ? "text-foreground" : "text-white",
      )}
    >
      <BotAvatarContent avatar={entity} fallback={getTeamInitials(name)} />
    </span>
  );
}

export const connectorLogo = (name: string) => <BrandLogo name={name} size="sm" fallback={<Plug aria-hidden="true" className="icon-sm shrink-0 text-muted-foreground" />} />;
