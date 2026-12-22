import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Check, Info, Sparkles } from "lucide-react";
import { TeamDraftReview } from "@/components/bots/team-draft-review";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { UnstyledButton } from "@/components/ui/unstyled";
import {
  BOT_AVATAR_COLORS,
  avatarStyle,
  botTeamsApi,
  extractBotApiError,
  getTeamInitials,
  slugifyEntityName,
  useBotTeams,
  type BotRecord,
  type BotTeamSummary,
  type TeamDraftResponse,
} from "@/lib/bot-teams-api";
import { cn } from "@/lib/utils";
import { switchTeam } from "@/lib/workspace";

type TeamStarter = {
  id: string;
  label: string;
  name: string;
  description: string;
  colorId: string;
};

const TEAM_STARTERS: readonly TeamStarter[] = [
  { id: "blank", label: "Blank", name: "", description: "", colorId: "blue" },
  {
    id: "video",
    label: "Video creation",
    name: "Video creation",
    description: "Scripts, editing checklists, and fact checks.",
    colorId: "orange",
  },
  {
    id: "coding",
    label: "Coding",
    name: "Coding",
    description: "UI, backend, and code reviews for one project.",
    colorId: "blue",
  },
  {
    id: "research",
    label: "Research",
    name: "Research",
    description: "Papers, notes, and source-backed summaries.",
    colorId: "green",
  },
];

export type CreateTeamModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: (team: BotTeamSummary, boss: BotRecord | null) => void;
};

/**
 * Dialog untuk membuat Team baru: manual (Fase 35.6, mockup-tim-bot.html Layar 2) atau dari deskripsi (35.6d, Layar 4).
 * Backend otomatis membuat Boss default untuk setiap Team baru (35.3c).
 */
export function CreateTeamModal({ open, onOpenChange, onCreated }: CreateTeamModalProps) {
  const { createTeam, teams } = useBotTeams();
  const nameId = useId();
  const descId = useId();
  const [starterId, setStarterId] = useState("blank");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [colorId, setColorId] = useState("blue");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"manual" | "describe">("manual");
  const [goal, setGoal] = useState("");
  const [drafting, setDrafting] = useState(false);
  const [draft, setDraft] = useState<{ id: number; value: TeamDraftResponse } | null>(null);
  const draftAbort = useRef<AbortController | null>(null);
  const goalId = useId();

  const cancelDraft = () => {
    draftAbort.current?.abort();
    draftAbort.current = null;
    setDrafting(false);
  };

  // Menutup dialog atau melepas komponen membatalkan permintaan draf yang masih jalan.
  useEffect(() => () => draftAbort.current?.abort(), [open]);

  useEffect(() => {
    if (!open) return;
    setStarterId("blank");
    setName("");
    setDescription("");
    setColorId("blue");
    setSubmitting(false);
    setError(null);
    setMode("manual");
    setGoal("");
    setDrafting(false);
    setDraft(null);
  }, [open]);

  const selectedColor = BOT_AVATAR_COLORS.find((item) => item.id === colorId) ?? BOT_AVATAR_COLORS[1]!;
  const previewStyle = avatarStyle(selectedColor.from, selectedColor.to);
  const trimmedName = name.trim();
  const slug = slugifyEntityName(trimmedName, "team");
  const previewInitials = getTeamInitials(trimmedName || "Team");
  const canSubmit = trimmedName.length > 0 && !submitting;

  const applyStarter = (starter: TeamStarter) => {
    setStarterId(starter.id);
    setName(starter.name);
    setDescription(starter.description);
    setColorId(starter.colorId);
    setError(null);
  };

  const requestDraft = async () => {
    const text = goal.trim();
    if (!text) return;
    cancelDraft();
    const controller = new AbortController();
    draftAbort.current = controller;
    setDrafting(true);
    setDraft(null);
    setError(null);
    try {
      const value = await botTeamsApi.draftTeam(text, controller.signal);
      if (!controller.signal.aborted) setDraft({ id: Date.now(), value });
    } catch (err) {
      if (!controller.signal.aborted) setError(extractBotApiError(err, "Could not draft the team. Try again."));
    } finally {
      if (draftAbort.current === controller) setDrafting(false);
    }
  };

  const finish = (team: BotTeamSummary, boss: BotRecord | null) => {
    switchTeam(team.id);
    onCreated?.(team, boss);
    onOpenChange(false);
  };

  const modeSwitch = (
    <SegmentedControl
      label="How to create the team"
      value={mode}
      options={[
        { value: "manual", label: "Fill it in" },
        { value: "describe", label: "From a description" },
      ]}
      onChange={(next) => {
        cancelDraft();
        setMode(next);
        setError(null);
      }}
      className="self-start"
    />
  );

  const errorBlock = error ? (
    <p role="alert" data-create-team-error="" className="rounded-control bg-status-danger-bg px-3 py-2 text-footnote text-status-danger-text">
      {error}
    </p>
  ) : null;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      const nextOrder = teams.reduce((max, team) => Math.max(max, team.sidebar_order), 0) + 1;
      const created = await createTeam({
        slug,
        name: trimmedName,
        description: description.trim(),
        color_from: selectedColor.from,
        color_to: selectedColor.to,
        pinned: true,
        sidebar_order: nextOrder,
      });
      finish(created.team, created.boss);
    } catch (err) {
      setError(extractBotApiError(err, "Could not create the team. Try again."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !submitting && onOpenChange(next)}>
      <DialogContent
        size={draft ? "lg" : "md"}
        data-create-team-modal=""
        className={draft ? "max-h-[85vh] overflow-y-auto" : undefined}
        // Klik di luar tidak boleh membuang draf yang sedang ditinjau.
        onInteractOutside={draft ? (event) => event.preventDefault() : undefined}
      >
        {draft ? (
          <TeamDraftReview
            key={draft.id}
            initial={draft.value}
            onBack={() => setDraft(null)}
            onDraftAgain={() => void requestDraft()}
            onSaved={finish}
            onBusyChange={setSubmitting}
          />
        ) : mode === "describe" ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void requestDraft();
            }}
            className="flex flex-col gap-4"
          >
            <DialogHeader>
              <DialogTitle>New team</DialogTitle>
              <DialogDescription>A low-cost model drafts the team and its bots.</DialogDescription>
            </DialogHeader>
            {modeSwitch}
            <div className="flex flex-col gap-1.5">
              <label htmlFor={goalId} className="text-callout text-foreground">
                What should this team do?
              </label>
              <textarea
                id={goalId}
                autoFocus
                rows={5}
                maxLength={2000}
                value={goal}
                readOnly={drafting}
                onChange={(event) => {
                  setGoal(event.target.value);
                  if (error) setError(null);
                }}
                placeholder="Make science videos for high school students: scripts, editing, and fact checks."
                className="w-full resize-y rounded-control border-[0.5px] border-emphasis bg-background px-2.5 py-2 text-body text-foreground placeholder:text-muted-foreground"
              />
            </div>
            <p role="status" className="text-footnote text-muted-foreground">
              {drafting ? "Drafting your team…" : "Nothing is saved until you review it. A draft never sets Full access."}
            </p>
            {errorBlock}
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={drafting ? cancelDraft : () => onOpenChange(false)}>
                {drafting ? "Stop drafting" : "Cancel"}
              </Button>
              <Button type="submit" variant="primary" disabled={!goal.trim() || drafting} loading={drafting}>
                <Sparkles aria-hidden="true" />
                Draft team
              </Button>
            </DialogFooter>
          </form>
        ) : (
        <form onSubmit={(event) => void handleSubmit(event)} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>New team</DialogTitle>
            <DialogDescription>
              Group bots, shared notes, and default permissions under one team.
            </DialogDescription>
          </DialogHeader>

          {modeSwitch}

          <div role="group" aria-label="Team starter" className="flex flex-wrap gap-1.5">
            {TEAM_STARTERS.map((starter) => {
              const active = starterId === starter.id;
              return (
                <Button
                  key={starter.id}
                  type="button"
                  size={24}
                  variant={active ? "primary" : "secondary"}
                  pressed={active}
                  onClick={() => applyStarter(starter)}
                >
                  {starter.label}
                </Button>
              );
            })}
          </div>

          <div className="flex items-center gap-3.5">
            <span
              aria-hidden="true"
              style={previewStyle.hasGradient ? { background: previewStyle.background } : undefined}
              className={cn(
                "flex size-14 shrink-0 items-center justify-center rounded-2xl text-headline font-semibold select-none",
                previewStyle.isLight ? "text-foreground" : "text-white",
              )}
            >
              {previewInitials}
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
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={nameId} className="text-callout text-foreground">
              Team name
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
              placeholder="Podcast studio"
              className="h-8 w-full rounded-control border-[0.5px] border-emphasis bg-background px-2.5 text-body text-foreground placeholder:text-muted-foreground"
            />
            {trimmedName ? (
              <span className="text-caption text-muted-foreground">{`ID: ${slug}`}</span>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={descId} className="text-callout text-foreground">
              Description
            </label>
            <textarea
              id={descId}
              rows={3}
              maxLength={500}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="What should this team work on?"
              className="min-h-18 w-full resize-y rounded-control border-[0.5px] border-emphasis bg-background px-2.5 py-2 text-body text-foreground placeholder:text-muted-foreground"
            />
          </div>

          <div className="flex items-start gap-2 rounded-control bg-surface px-3 py-2 text-footnote text-muted-foreground">
            <Info className="icon-sm mt-0.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>
              A Boss bot is created automatically. Bots added later inherit this team&apos;s default settings.
            </span>
          </div>

          {errorBlock}

          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={!canSubmit} loading={submitting}>
              {submitting ? "Creating…" : "Create team"}
            </Button>
          </DialogFooter>
        </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
