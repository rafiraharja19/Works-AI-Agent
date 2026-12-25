/** Kartu Automation di halaman Bot: Look around, Memory upkeep, Items (35.6c, mockup suplemen `scrUpkeep`; K3, K7 sampai K9). */

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { format, formatDistanceToNow, isToday } from "date-fns";
import { Lightbulb, Sparkles } from "lucide-react";
import { Badge, PaneCard, Row } from "@/components/kit";
import { PANE_SELECT, PaneBlock, PaneNote, PaneSwitch } from "@/components/settings/pane-form";
import { DraftText, SaveError } from "@/components/settings/team-form";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Select } from "@/components/ui/select";
import { apiJson, isRemoteBrowser } from "@/lib/api";
import { botTeamsApi, extractBotApiError, type BotRecord, type BotUpdateInput, type LookFrequency, type LookSuggestion, type UpkeepSchedule } from "@/lib/bot-teams-api";
import { draftRuntimeKey, loadConversation, refreshConversationList, setChatPrefill } from "@/lib/chat-store";
import { getActiveTab } from "@/lib/workspace/model";
import { openOrFocusWorkspaceTab, switchTeam } from "@/lib/workspace/store";

const FREQUENCIES: { value: LookFrequency; label: string }[] = [
  { value: "daily_8", label: "Each morning at 8 AM" },
  { value: "twice_daily", label: "Twice a day, 8 AM and 1 PM" },
  { value: "every_4h", label: "Every 4 hours, 8 AM to 8 PM" },
  { value: "every_2h", label: "Every 2 hours, 8 AM to 8 PM" },
];
const SCHEDULES: { value: UpkeepSchedule; label: string }[] = [
  { value: "weekly", label: "Every 7 days, after 09:00" },
  { value: "daily", label: "Every day, after 09:00" },
];
const STALE_PRESETS = [
  { value: "72", label: "3 days" },
  { value: "24", label: "1 day" },
  { value: "168", label: "7 days" },
];
const STALE_OPTIONS = [...STALE_PRESETS, { value: "custom", label: "Custom…" }];
const STALE_RANGE_ERROR = "Enter a whole number of hours from 1 to 720.";
/** Batas backend: sesudah sebanyak ini gagal beruntun, saklar dimatikan server. */
const FAILURE_LIMIT = 10;

/** Pekerjaan latar tidak memakai model Bot; sebut model yang benar-benar dipakai. */
const withModel = (text: string, model?: string) => (model ? `${text} Runs on the light model, ${model}.` : text);
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

function when(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  if (isToday(date)) return `Today, ${format(date, "HH:mm")}`;
  return format(date, Date.now() - date.getTime() < 6 * 86_400_000 ? "EEEE, HH:mm" : "d MMM, HH:mm");
}

const suggested = (iso: string) => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Suggested";
  return isToday(date) ? "Suggested today" : `Suggested ${formatDistanceToNow(date, { addSuffix: true })}`;
};

/** Satu aksi per kartu pada satu waktu; sesudahnya (berhasil atau gagal) Bot dan History dimuat ulang. */
function useBotAction(botId: string) {
  const client = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  async function run(key: string, action: () => Promise<unknown>) {
    setBusy(key);
    setError("");
    try {
      await action();
    } catch (failure) {
      setError(extractBotApiError(failure, "Something went wrong. Try again."));
    } finally {
      await Promise.all([["bot-detail", botId], ["bot-history", botId]].map((queryKey) => client.invalidateQueries({ queryKey })));
      setBusy(null);
    }
  }
  const patch = (changes: BotUpdateInput) => run("patch", () => botTeamsApi.updateBot(botId, changes));
  return { busy, error, run, patch };
}

type CardProps = { bot: BotRecord; remote: boolean; locked: boolean };

function LookAroundCard({ bot, remote, locked }: CardProps) {
  const cfg = bot.look_around_cfg ?? {};
  const enabled = Boolean(cfg.enabled);
  const suggestions = cfg.suggestions ?? [];
  const failed = cfg.last_result === "failed";
  const { busy, error, run, patch } = useBotAction(bot.id);
  const navigate = useNavigate();
  const disabled = locked || busy !== null;

  /** Buka chat Bot ini dan isi composer; pemilik sendiri yang mengirim. */
  const startChat = (item: LookSuggestion) =>
    run("start", async () => {
      // Bot yang belum pernah mengobrol berpindah ke percakapan setup saat dibuka (35.6e): isi yang itu, bukan draft yang akan dibuang.
      const setup = await apiJson<{ conversation_id: string | null }>(`/api/bots/${encodeURIComponent(bot.id)}/kickoff/start`, { method: "POST" }).catch(() => null);
      const conversationId = setup?.conversation_id;
      switchTeam(bot.team_id);
      const target = conversationId
        ? ({ kind: "chat", conversationId, botId: bot.id, title: `${bot.name} setup` } as const)
        : ({ kind: "bot-chat", botId: bot.id, title: bot.name } as const);
      const tab = getActiveTab(openOrFocusWorkspaceTab(target, { teamId: bot.team_id }));
      if (conversationId) {
        void loadConversation(conversationId);
        void refreshConversationList();
      }
      if (tab) setChatPrefill([item.title, item.detail].filter(Boolean).join("\n\n"), { runtimeKey: conversationId ?? draftRuntimeKey(tab.id), append: true });
      await navigate({ to: "/chat" });
    });

  const outcome = !cfg.last_run_at
    ? "Not yet"
    : [
        when(cfg.last_run_at),
        failed ? `failed${cfg.last_error ? `: ${cfg.last_error}` : ""}` : cfg.last_result === "suggested" ? plural(cfg.last_count ?? 0, "suggestion") : "nothing new",
      ].join(" · ");

  return (
    <PaneCard title="Look around">
      {locked ? <PaneNote>This bot is archived. Look around and Memory upkeep are paused.</PaneNote> : null}
      {remote ? (
        <Row label="Suggest next steps" description="Change these settings in the desktop app.">
          <Badge>{enabled ? "On" : "Off"}</Badge>
        </Row>
      ) : (
        <PaneSwitch label="Suggest next steps" description={withModel("Read-only. Each look uses your model budget.", bot.background_model)} checked={enabled} disabled={disabled} onCheckedChange={(value) => void patch({ look_around_cfg: { enabled: value } })} />
      )}

      {!enabled ? (
        <PaneBlock>
          <EmptyState icon={Lightbulb} title="Look-around is off" className="py-4">
            {`Turn it on and ${bot.name} suggests next steps on a schedule. It never changes anything by itself.`}
          </EmptyState>
        </PaneBlock>
      ) : (
        <>
          {remote ? null : (
            <>
              <Row label="How often">
                <Select
                  aria-label="How often"
                  className={PANE_SELECT}
                  disabled={disabled}
                  value={cfg.frequency ?? "daily_8"}
                  options={FREQUENCIES}
                  onValueChange={(value) => value !== (cfg.frequency ?? "daily_8") && void patch({ look_around_cfg: { frequency: value as LookFrequency } })}
                />
              </Row>
              <PaneSwitch label="Weekdays only" checked={cfg.weekdays_only !== false} disabled={disabled} onCheckedChange={(value) => void patch({ look_around_cfg: { weekdays_only: value } })} />
              <PaneBlock>
                <label htmlFor={`look-for-${bot.id}`} className="mb-1.5 block text-callout font-medium text-foreground">
                  Look for
                </label>
                <DraftText
                  id={`look-for-${bot.id}`}
                  disabled={locked}
                  maxLength={500}
                  placeholder="Leave empty to look for anything waiting on you"
                  value={cfg.look_for ?? ""}
                  onCommit={async (next) => {
                    await patch({ look_around_cfg: { look_for: next } });
                    return true;
                  }}
                />
              </PaneBlock>
            </>
          )}
          <Row label="Last looked" description={outcome}>
            {remote ? null : (
              <Button size={24} variant="secondary" disabled={disabled} onClick={() => void run("look", () => botTeamsApi.lookNow(bot.id))}>
                {busy === "look" ? "Looking…" : failed ? "Retry" : "Look now"}
              </Button>
            )}
          </Row>
          {failed ? (
            <PaneBlock className="flex flex-wrap items-center justify-between gap-2 text-footnote text-destructive-text">
              <span>The last look did not finish. It tries again at the next scheduled time.</span>
              {remote ? null : (
                <Button size={24} variant="secondary" onClick={() => void navigate({ to: "/settings", search: { section: "usage" } })}>
                  Open usage
                </Button>
              )}
            </PaneBlock>
          ) : null}
          {suggestions.length === 0 ? <PaneNote>No open suggestions.</PaneNote> : null}
        </>
      )}

      {/* Saran yang masih terbuka tetap tampil walau saklar mati: hanya pemilik yang membuangnya. */}
      {suggestions.map((item) => (
        <Row
          key={item.id}
          label={<span className="break-words">{item.title}</span>}
          description={
            <>
              {item.detail ? <span className="block break-words">{item.detail}</span> : null}
              {suggested(item.created_at)}
            </>
          }
        >
          {remote ? null : (
            <>
              <Button size={24} variant="secondary" disabled={disabled} aria-label={`Start chat: ${item.title}`} onClick={() => void startChat(item)}>
                Start chat
              </Button>
              <Button size={24} variant="plain" disabled={disabled} aria-label={`Dismiss: ${item.title}`} onClick={() => void run("dismiss", () => botTeamsApi.dismissSuggestion(bot.id, item.id))}>
                Dismiss
              </Button>
            </>
          )}
        </Row>
      ))}
      <SaveError message={error} />
    </PaneCard>
  );
}

function UpkeepCard({ bot, remote, locked }: CardProps) {
  const cfg = bot.upkeep_cfg ?? {};
  const enabled = Boolean(cfg.enabled);
  const failures = cfg.consecutive_failures ?? 0;
  const failed = cfg.last_result === "failed";
  const turnedOff = !enabled && failures >= FAILURE_LIMIT;
  const merged = cfg.last_changes?.merged ?? 0;
  const archived = cfg.last_changes?.archived ?? 0;
  const { busy, error, run, patch } = useBotAction(bot.id);
  const disabled = locked || busy !== null;
  const tidy = () => void run("tidy", () => botTeamsApi.tidyNow(bot.id));

  const outcome = () => {
    if (failed) return `failed (${failures} in a row)`;
    if (cfg.last_result === "tidied") return plural(merged + archived, "change");
    if (cfg.last_result === "changed") return "skipped, memory changed while tidying";
    return "nothing to tidy";
  };
  const tidyButton = remote ? null : (
    <Button size={24} variant="secondary" disabled={disabled} onClick={tidy}>
      {busy === "tidy" ? "Tidying…" : "Tidy now"}
    </Button>
  );

  return (
    <PaneCard title="Memory upkeep">
      {turnedOff ? (
        <PaneBlock role="alert" className="flex flex-wrap items-center justify-between gap-2 text-footnote text-destructive-text">
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{`Turned off after ${FAILURE_LIMIT} tidy-ups in a row failed.`}</span>
            {cfg.last_error ? `Last error: ${cfg.last_error.replace(/\.$/, "")}. ` : ""}Your memory was not changed.
          </span>
          {remote ? null : (
            <Button size={24} variant="secondary" disabled={disabled} onClick={() => void patch({ upkeep_cfg: { enabled: true } })}>
              Turn back on
            </Button>
          )}
        </PaneBlock>
      ) : null}
      {remote ? (
        <Row label="Tidy memory" description="Change these settings in the desktop app.">
          <Badge>{enabled ? "On" : "Off"}</Badge>
        </Row>
      ) : (
        <>
          <PaneSwitch label="Tidy memory" description={withModel("Merges repeats and archives old lines.", bot.background_model)} checked={enabled} disabled={disabled} onCheckedChange={(value) => void patch({ upkeep_cfg: { enabled: value } })} />
          <Row label="Schedule" description="Uses this computer’s clock.">
            <Select
              aria-label="Upkeep schedule"
              className={PANE_SELECT}
              disabled={disabled}
              value={cfg.schedule ?? "weekly"}
              options={SCHEDULES}
              onValueChange={(value) => value !== (cfg.schedule ?? "weekly") && void patch({ upkeep_cfg: { schedule: value as UpkeepSchedule } })}
            />
          </Row>
        </>
      )}

      {!cfg.last_run_at ? (
        <PaneBlock>
          <EmptyState icon={Sparkles} title="Not tidied yet" className="py-4" action={tidyButton}>
            Turn it on, or run it once now.
          </EmptyState>
        </PaneBlock>
      ) : (
        <Row label="Last tidied" description={`${when(cfg.last_run_at)} · ${outcome()}`}>
          {tidyButton}
        </Row>
      )}
      {failed && !turnedOff ? (
        <PaneBlock className="flex flex-wrap items-center justify-between gap-2 text-footnote text-destructive-text">
          <span className="min-w-0 flex-1">{`Tidy-up failed. Memory was left as it was. It turns off after ${FAILURE_LIMIT} failures in a row.`}</span>
          {remote ? null : (
            <Button size={24} variant="secondary" disabled={disabled} onClick={tidy}>
              Try again
            </Button>
          )}
        </PaneBlock>
      ) : null}
      {cfg.last_version != null ? (
        <PaneBlock className="flex flex-col gap-0.5 text-callout">
          <span className="font-medium text-foreground">Last tidy-up</span>
          {merged ? <span>{`Merged ${plural(merged, "repeated line")}`}</span> : null}
          {archived ? <span>{`Moved ${plural(archived, "old line")} to the archive`}</span> : null}
          {remote ? null : (
            <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
              <span className="text-footnote text-muted-foreground">Puts memory back as it was before this tidy-up.</span>
              <Button size={24} variant="secondary" disabled={disabled} onClick={() => void run("undo", () => botTeamsApi.undoTidy(bot.id))}>
                Undo this tidy-up
              </Button>
            </div>
          )}
        </PaneBlock>
      ) : null}
      <SaveError message={error} />
    </PaneCard>
  );
}

function ItemsCard({ bot, remote, locked }: CardProps) {
  const hours = String(bot.stale_after_hours ?? 72);
  const preset = STALE_PRESETS.find((option) => option.value === hours);
  const [customPicked, setCustomPicked] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const { busy, error, patch } = useBotAction(bot.id);
  const disabled = locked || busy !== null;
  const custom = customPicked || !preset;

  return (
    <PaneCard title="Items">
      <Row label="Mark items stale after" description="Applies to this bot’s Working items.">
        {remote ? (
          <Badge>{preset?.label ?? `${hours} hours`}</Badge>
        ) : (
          <Select
            aria-label="Stale after"
            className={PANE_SELECT}
            disabled={disabled}
            value={custom ? "custom" : hours}
            options={STALE_OPTIONS}
            onValueChange={(value) => {
              setInvalid(false);
              setCustomPicked(value === "custom");
              if (value !== "custom" && value !== hours) void patch({ stale_after_hours: Number(value) });
            }}
          />
        )}
      </Row>
      {custom && !remote ? (
        <Row label="Hours" description="From 1 to 720.">
          <DraftText
            aria-label="Hours"
            inputMode="decimal"
            className="w-24"
            disabled={locked}
            value={hours}
            onCommit={async (next) => {
              const value = Number(next.trim());
              const valid = Number.isInteger(value) && value >= 1 && value <= 720;
              setInvalid(!valid);
              if (valid) await patch({ stale_after_hours: value });
              return valid;
            }}
          />
        </Row>
      ) : null}
      <SaveError message={invalid ? STALE_RANGE_ERROR : error} />
    </PaneCard>
  );
}

export function BotAutomation({ bot, teamArchived = false }: { bot: BotRecord; teamArchived?: boolean }) {
  // Endpoint tulis hanya untuk desktop; di web remote kartu hanya dibaca.
  const props = { bot, remote: isRemoteBrowser(), locked: bot.archived || teamArchived };
  return (
    <>
      <LookAroundCard {...props} />
      <UpkeepCard {...props} />
      <ItemsCard {...props} />
    </>
  );
}
