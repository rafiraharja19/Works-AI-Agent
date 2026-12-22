/** Kontrol yang dipakai halaman Tim dan Bot (35.7). */

import { useQuery } from "@tanstack/react-query";
import { Plug } from "lucide-react";
import { BrandLogo } from "@/components/provider-logo";
import { BotAvatarContent, type AvatarFields } from "@/components/bots/bot-avatar";
import { PANE_SELECT } from "@/components/settings/pane-form";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { apiJson } from "@/lib/api";
import { avatarStyle, formatStyleLabel, formatWorkModeLabel, getTeamInitials, type BotStyle, type BotWorkMode } from "@/lib/bot-teams-api";
import type { SelectableModel } from "@/lib/model-command";
import { cn } from "@/lib/utils";

export const STYLE_OPTIONS = (["short", "balanced", "detailed"] as const).map((value: BotStyle) => ({ value, label: formatStyleLabel(value) }));

/** Settings tidak menyalakan Full access; hanya menampilkannya bila sudah aktif agar bisa diturunkan. */
const WORK_MODES: BotWorkMode[] = ["manual", "plan", "auto"];

export function WorkModeControl({ value, onChange }: { value: BotWorkMode; onChange: (next: BotWorkMode) => void }) {
  const modes = value === "full_access" ? [...WORK_MODES, value] : WORK_MODES;
  return (
    <SegmentedControl
      variant="pane"
      label="Permission mode"
      value={value}
      options={modes.map((mode) => ({ value: mode, label: formatWorkModeLabel(mode) }))}
      onChange={onChange}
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
