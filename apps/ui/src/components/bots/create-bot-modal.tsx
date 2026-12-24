import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Check, ChevronRight, LayoutTemplate } from "lucide-react";
import { AvatarPicker, INITIALS_AVATAR } from "@/components/bots/avatar-picker";
import { BotAvatarContent, type AvatarFields } from "@/components/bots/bot-avatar";
import { TemplateGallery } from "@/components/bots/template-gallery";
import { PaneCard, Row } from "@/components/kit";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Select } from "@/components/ui/select";
import { SwitchRow } from "@/components/ui/switch";
import { UnstyledButton } from "@/components/ui/unstyled";
import {
  BOT_AVATAR_COLORS,
  avatarStyle,
  extractBotApiError,
  formatStyleLabel,
  formatWorkModeLabel,
  getTeamInitials,
  slugifyEntityName,
  teamDisplayName,
  useBotTeams,
  WORK_MODE_RANK,
  type BotRecord,
  type BotStyle,
  type BotWorkMode,
} from "@/lib/bot-teams-api";
import { cn } from "@/lib/utils";
import { DEFAULT_TEAM_ID, openOrFocusWorkspaceTab, switchTeam, useActiveTeamId } from "@/lib/workspace";

const STYLE_OPTIONS = [
  { value: "short", label: "Short", description: "Concise replies" },
  { value: "balanced", label: "Balanced", description: "Clear and practical" },
  { value: "detailed", label: "Detailed", description: "Thorough explanations" },
];

type SafeWorkMode = Exclude<BotWorkMode, "full_access">;

export type CreateBotModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialTeamId?: string;
  onCreated?: (bot: BotRecord, teamId: string) => void;
};

/**
 * Dialog untuk membuat Bot baru di dalam sebuah Team (Fase 35.6, mockup-tim-bot.html Layar 3). Langkah pertama: baris templat di atas isian manual (T5).
 * Mode Full access tidak pernah disetel dari modal pembuatan (TB-10).
 */
export function CreateBotModal({ open, onOpenChange, initialTeamId, onCreated }: CreateBotModalProps) {
  const navigate = useNavigate();
  const activeTeamId = useActiveTeamId();
  const { teams, createBot } = useBotTeams();
  const teamSelectId = useId();
  const nameId = useId();
  const roleId = useId();
  const descId = useId();

  const [teamId, setTeamId] = useState(initialTeamId ?? activeTeamId ?? DEFAULT_TEAM_ID);
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [description, setDescription] = useState("");
  const [colorId, setColorId] = useState("violet");
  const [inheritPolicy, setInheritPolicy] = useState(true);
  const [styleOverride, setStyleOverride] = useState<BotStyle>("balanced");
  const [modeOverride, setModeOverride] = useState<SafeWorkMode>("manual");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"manual" | "template">("manual");

  const selectedTeam = useMemo(
    () => teams.find((item) => item.id === teamId) ?? teams[0] ?? null,
    [teamId, teams],
  );

  const safeMaxMode = useMemo<SafeWorkMode>(() => {
    const teamMode = selectedTeam?.default_work_mode ?? "manual";
    if (teamMode === "full_access" || teamMode === "auto") return "auto";
    if (teamMode === "plan") return "plan";
    return "manual";
  }, [selectedTeam]);

  const [avatar, setAvatar] = useState<AvatarFields>(INITIALS_AVATAR);
  const [pickerOpen, setPickerOpen] = useState(false);

  const wasOpenRef = useRef(false);
  const appliedInitialTeamRef = useRef(false);

  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!justOpened) return;
    appliedInitialTeamRef.current = false;
    const preferred = initialTeamId ?? activeTeamId ?? teams[0]?.id ?? DEFAULT_TEAM_ID;
    const resolved = teams.some((item) => item.id === preferred) ? preferred : (teams[0]?.id ?? DEFAULT_TEAM_ID);
    const resolvedTeam = teams.find((item) => item.id === resolved);
    if (initialTeamId && teams.some((item) => item.id === initialTeamId)) {
      appliedInitialTeamRef.current = true;
    }
    setTeamId(resolved);
    setName("");
    setRole("");
    setDescription("");
    setColorId("violet");
    setAvatar(INITIALS_AVATAR);
    setPickerOpen(false);
    setInheritPolicy(true);
    setStyleOverride(resolvedTeam?.default_style === "short" || resolvedTeam?.default_style === "detailed" ? resolvedTeam.default_style : "balanced");
    setModeOverride(resolvedTeam?.default_work_mode === "plan" ? "plan" : resolvedTeam?.default_work_mode === "auto" || resolvedTeam?.default_work_mode === "full_access" ? "auto" : "manual");
    setSubmitting(false);
    setError(null);
    setMode("manual");
  }, [open, initialTeamId, activeTeamId, teams]);

  useEffect(() => {
    if (!open || teams.length === 0) return;
    if (!appliedInitialTeamRef.current && initialTeamId) {
      const target = teams.find((item) => item.id === initialTeamId);
      if (target) {
        appliedInitialTeamRef.current = true;
        setTeamId(target.id);
        setStyleOverride(target.default_style === "short" || target.default_style === "detailed" ? target.default_style : "balanced");
        setModeOverride(target.default_work_mode === "plan" ? "plan" : target.default_work_mode === "auto" || target.default_work_mode === "full_access" ? "auto" : "manual");
        return;
      }
    }
    if (!teams.some((item) => item.id === teamId)) {
      const preferred = initialTeamId && teams.some((item) => item.id === initialTeamId) ? initialTeamId : teams[0]!.id;
      setTeamId(preferred);
    }
  }, [open, initialTeamId, teamId, teams]);

  useEffect(() => {
    if (WORK_MODE_RANK[modeOverride] > WORK_MODE_RANK[safeMaxMode]) {
      setModeOverride(safeMaxMode);
    }
  }, [modeOverride, safeMaxMode]);

  const teamOptions = useMemo(
    () =>
      teams.map((item) => ({
        value: item.id,
        label: teamDisplayName(item),
        description: item.description || undefined,
      })),
    [teams],
  );

  const modeOptions = useMemo(
    () =>
      (["plan", "manual", "auto"] as const)
        .filter((mode) => WORK_MODE_RANK[mode] <= WORK_MODE_RANK[safeMaxMode])
        .map((mode) => ({ value: mode, label: formatWorkModeLabel(mode) })),
    [safeMaxMode],
  );

  const selectedColor = BOT_AVATAR_COLORS.find((item) => item.id === colorId) ?? BOT_AVATAR_COLORS[3]!;
  const previewStyle = avatarStyle(selectedColor.from, selectedColor.to);
  const trimmedName = name.trim();
  const slug = slugifyEntityName(trimmedName, "bot");
  const roleTag = role.trim() ? slugifyEntityName(role, "umum") : "umum";
  const previewInitials = getTeamInitials(trimmedName || "Bot");
  const selectedTeamName = selectedTeam ? teamDisplayName(selectedTeam) : "General";
  const canSubmit = trimmedName.length > 0 && Boolean(selectedTeam) && !submitting;

  const finish = (bot: BotRecord, botTeamId: string) => {
    switchTeam(botTeamId);
    openOrFocusWorkspaceTab({ kind: "bot-chat", botId: bot.id, title: bot.name }, { teamId: botTeamId });
    void navigate({ to: "/chat" });
    onCreated?.(bot, botTeamId);
    onOpenChange(false);
  };

  const teamField = (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={teamSelectId} className="text-callout text-foreground">
        Team
      </label>
      <Select
        id={teamSelectId}
        aria-label="Team"
        value={selectedTeam?.id ?? teamId}
        options={teamOptions}
        onValueChange={(value) => {
          setTeamId(value);
          if (error) setError(null);
        }}
      />
    </div>
  );

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit || !selectedTeam) return;
    setSubmitting(true);
    setError(null);
    try {
      const created = await createBot({
        team_id: selectedTeam.id,
        slug,
        name: trimmedName,
        role_tag: roleTag,
        description: description.trim(),
        color_from: selectedColor.from,
        color_to: selectedColor.to,
        style_override: inheritPolicy ? null : styleOverride,
        work_mode_override: inheritPolicy ? null : modeOverride,
        ...(avatar.avatar_kind === "initials" ? {} : avatar),
      });
      finish(created.bot, selectedTeam.id);
    } catch (err) {
      setError(extractBotApiError(err, "Could not create the bot. Try again."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !submitting && onOpenChange(next)}>
      <DialogContent size={mode === "template" ? "lg" : "md"} data-create-bot-modal="" className={mode === "template" ? "max-h-[85vh] overflow-y-auto" : undefined}>
        {mode === "template" ? (
          <TemplateGallery
            kind="bot"
            teamId={selectedTeam?.id}
            onBack={() => {
              setMode("manual");
              setError(null);
            }}
            onCreatedBot={finish}
            onBusyChange={setSubmitting}
          >
            {teamField}
          </TemplateGallery>
        ) : (
        <form onSubmit={(event) => void handleSubmit(event)} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{`New bot in ${selectedTeamName}`}</DialogTitle>
            <DialogDescription>
              Create a specialist bot with its own name, role, and starting policy.
            </DialogDescription>
          </DialogHeader>

          <PaneCard>
            <Row
              icon={<LayoutTemplate aria-hidden className="icon-sm shrink-0 text-muted-foreground" />}
              label="Use a template"
              description="Start from a ready-made bot"
              onClick={() => {
                setMode("template");
                setError(null);
              }}
            >
              <ChevronRight aria-hidden className="icon-sm shrink-0 text-muted-foreground" />
            </Row>
          </PaneCard>

          <div className="flex items-center gap-3.5">
            <span
              aria-hidden="true"
              style={previewStyle.hasGradient ? { background: previewStyle.background } : undefined}
              className={cn(
                "flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-full text-headline font-semibold select-none",
                previewStyle.isLight ? "text-foreground" : "text-white",
              )}
            >
              <span data-avatar-preview="" className="contents">
                <BotAvatarContent avatar={avatar} fallback={previewInitials} />
              </span>
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <span className="text-footnote text-muted-foreground">Avatar color</span>
              <div role="group" aria-label="Avatar color" className="flex flex-wrap gap-1.5">
                {BOT_AVATAR_COLORS.map((swatch) => {
                  const swatchStyle = avatarStyle(swatch.from, swatch.to);
                  const active = swatch.id === colorId;
                  return (
                    <UnstyledButton
                      key={swatch.id}
                      type="button"
                      aria-label={swatch.label}
                      aria-pressed={active}
                      data-color-swatch={swatch.id}
                      onClick={() => setColorId(swatch.id)}
                      style={swatchStyle.hasGradient ? { background: swatchStyle.background } : undefined}
                      className={cn(
                        "flex size-6 items-center justify-center rounded-full border transition-colors duration-(--duration-fast) ease-(--ease-standard)",
                        active ? "border-foreground" : "border-transparent",
                        swatchStyle.isLight ? "text-foreground" : "text-white",
                      )}
                    >
                      {active ? <Check className="icon-sm" strokeWidth={2} aria-hidden="true" /> : null}
                    </UnstyledButton>
                  );
                })}
              </div>
              <Button type="button" variant="secondary" className="self-start" onClick={() => setPickerOpen(true)} data-choose-photo="">
                Choose photo
              </Button>
            </div>
          </div>

          {teamField}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <label htmlFor={nameId} className="text-callout text-foreground">
                Bot name
              </label>
              <input
                id={nameId}
                autoFocus
                maxLength={80}
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  if (error) setError(null);
                }}
                placeholder="Narrator"
                className="h-8 w-full rounded-control border-[0.5px] border-emphasis bg-background px-2.5 text-body text-foreground placeholder:text-muted-foreground"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor={roleId} className="text-callout text-foreground">
                Role
              </label>
              <input
                id={roleId}
                maxLength={40}
                value={role}
                onChange={(event) => setRole(event.target.value)}
                placeholder="Script writer"
                className="h-8 w-full rounded-control border-[0.5px] border-emphasis bg-background px-2.5 text-body text-foreground placeholder:text-muted-foreground"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={descId} className="text-callout text-foreground">
              Short role description
            </label>
            <textarea
              id={descId}
              rows={2}
              maxLength={500}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="What should this bot focus on?"
              className="min-h-14 w-full resize-y rounded-control border-[0.5px] border-emphasis bg-background px-2.5 py-2 text-body text-foreground placeholder:text-muted-foreground"
            />
          </div>

          <div className="flex flex-col gap-2 rounded-control border-[0.5px] border-border bg-surface px-3 py-2.5">
            <SwitchRow
              label="Inherit team policy"
              description={`Uses ${selectedTeamName} defaults: ${formatWorkModeLabel(selectedTeam?.default_work_mode)} · ${formatStyleLabel(selectedTeam?.default_style)} · ${selectedTeam?.default_engine ?? "works"}.`}
              checked={inheritPolicy}
              onCheckedChange={setInheritPolicy}
            />
            {inheritPolicy ? null : (
              <div className="grid grid-cols-1 gap-2 border-t border-border pt-2 sm:grid-cols-2">
                <div className="flex flex-col gap-1">
                  <span className="text-footnote text-muted-foreground">Answer style</span>
                  <Select
                    aria-label="Answer style"
                    size="sm"
                    value={styleOverride}
                    options={STYLE_OPTIONS}
                    onValueChange={(value) => setStyleOverride(value as BotStyle)}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <span className="text-footnote text-muted-foreground">Permission mode</span>
                  <Select
                    aria-label="Permission mode"
                    size="sm"
                    value={modeOverride}
                    options={modeOptions}
                    onValueChange={(value) => setModeOverride(value as SafeWorkMode)}
                  />
                </div>
              </div>
            )}
          </div>

          {error ? (
            <p
              role="alert"
              data-create-bot-error=""
              className="rounded-control bg-status-danger-bg px-3 py-2 text-footnote text-status-danger-text"
            >
              {error}
            </p>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={!canSubmit} loading={submitting}>
              {submitting ? "Creating…" : "Create bot"}
            </Button>
          </DialogFooter>
        </form>
        )}
        <AvatarPicker
          open={pickerOpen}
          onOpenChange={setPickerOpen}
          botName={trimmedName || "new bot"}
          value={avatar}
          onSelect={setAvatar}
        />
      </DialogContent>
    </Dialog>
  );
}
