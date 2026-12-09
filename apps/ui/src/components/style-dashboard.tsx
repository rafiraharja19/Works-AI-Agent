import { useEffect, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAction } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Spinner } from "@/components/ui/spinner";
import { UnstyledButton } from "@/components/ui/unstyled";
import { listPreferences, updatePreference } from "@/lib/account-memory";
import { apiJson } from "@/lib/api";
import { describeError } from "@/lib/describe-error";
import { usageApi, type AnswerLength, type CodingRulesLevel, type StyleLevelStat, type StyleUsageStats } from "@/lib/settings-api";
import { cn } from "@/lib/utils";
import { BrandLogo } from "@/components/provider-logo";

export const STYLE_DASHBOARD_STORAGE_KEY = "works.styleDashboard";
const STYLE_DASHBOARD_EVENT = "works:style-dashboard-change";

/** Setelan "Show style dashboard" (KD-4, bawaan nyala). Disimpan di localStorage agar tanpa perubahan backend. */
export function getShowStyleDashboard(): boolean {
  try {
    return window.localStorage.getItem(STYLE_DASHBOARD_STORAGE_KEY) !== "0";
  } catch {
    return true;
  }
}

export function setShowStyleDashboard(show: boolean): void {
  try {
    if (show) window.localStorage.removeItem(STYLE_DASHBOARD_STORAGE_KEY);
    else window.localStorage.setItem(STYLE_DASHBOARD_STORAGE_KEY, "0");
  } catch {
    // penyimpanan diblokir: tetap umumkan agar sesi aktif sinkron
  }
  window.dispatchEvent(new Event(STYLE_DASHBOARD_EVENT));
}

export function useShowStyleDashboard(): [boolean, (show: boolean) => void] {
  const [shown, setShown] = useState(getShowStyleDashboard);
  useEffect(() => {
    const sync = () => setShown(getShowStyleDashboard());
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === STYLE_DASHBOARD_STORAGE_KEY) sync();
    };
    window.addEventListener(STYLE_DASHBOARD_EVENT, sync);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(STYLE_DASHBOARD_EVENT, sync);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return [shown, setShowStyleDashboard];
}

const ANSWER_OPTIONS = [
  { value: "terse", label: "Terse" },
  { value: "brief", label: "Brief" },
  { value: "standard", label: "Standard" },
  { value: "detailed", label: "Detailed" },
] as const satisfies readonly { value: AnswerLength; label: string }[];

const CODING_OPTIONS = [
  { value: "off", label: "Off" },
  { value: "lite", label: "Lite" },
  { value: "full", label: "Full" },
  { value: "ultra", label: "Ultra" },
] as const satisfies readonly { value: CodingRulesLevel; label: string }[];

const ANSWER_LABEL: Record<AnswerLength, string> = { terse: "Terse", brief: "Brief", standard: "Standard", detailed: "Detailed" };
const CODING_LABEL: Record<CodingRulesLevel, string> = { off: "Off", lite: "Lite", full: "Full", ultra: "Ultra" };

function formatTokens(avg: number | null): string | null {
  if (avg === null || !Number.isFinite(avg)) return null;
  return Math.round(avg).toLocaleString("en-US");
}

function formatUsd(usd: number): string {
  const abs = Math.abs(usd);
  if (abs > 0 && abs < 0.01) return "<$0.01";
  return `$${abs.toFixed(2)}`;
}

function EstimatedBadge() {
  return (
    <span className="ml-1 inline-flex items-center rounded-full bg-status-info-bg px-2 py-0.5 text-caption font-semibold text-status-info-text whitespace-nowrap">
      Estimated
    </span>
  );
}

function NamedWithLogo({ prefix, name }: { prefix: string; name: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {prefix} <BrandLogo name={name} size="sm" />
      {name}
    </span>
  );
}

function StatRow({ label, value, muted = false, strong = false, estimated = false }: { label: string; value: ReactNode; muted?: boolean; strong?: boolean; estimated?: boolean }) {
  return (
    <div className="flex items-baseline gap-2 py-1 text-callout">
      <span className="flex-1 text-muted-foreground">{label}</span>
      <span className={cn("text-right", muted ? "text-muted-foreground" : "text-foreground", strong && "font-semibold")}>
        {value}
        {estimated ? <EstimatedBadge /> : null}
      </span>
    </div>
  );
}

function findLevel(rows: StyleLevelStat[] | undefined, level: string): StyleLevelStat | undefined {
  return rows?.find((item) => item.level === level);
}

function AnswerStats({ level, stats, engine }: { level: AnswerLength; stats: StyleUsageStats; engine?: string | null }) {
  const chatRow = findLevel(stats.conversation?.answer, level);
  const weekRow = findLevel(stats.week.answer, level);
  const chatAvg = formatTokens(chatRow?.avg_output_tokens_per_turn ?? null);
  const weekAvg = formatTokens(weekRow?.avg_output_tokens_per_turn ?? null);

  if (!chatAvg && !weekAvg) {
    return (
      <>
        <StatRow label="This chat" value="No data yet" muted />
        <StatRow label="Last 7 days" value="No data yet" muted />
        <p className="mt-1 text-footnote text-muted-foreground">Numbers appear after the first answers in this chat.</p>
      </>
    );
  }

  const ratio = stats.terse_vs_brief_ratio;
  const pct = ratio !== null ? Math.round(ratio * 100) : null;
  const savedUsd = weekRow?.estimated_saved_usd ?? chatRow?.estimated_saved_usd ?? null;
  const isCli = engine === "claude_code" || engine === "codex";
  const cliName = engine === "codex" ? "Codex" : "Claude Code";

  return (
    <>
      <StatRow label="This chat" value={chatAvg ? `${chatAvg} tokens per turn` : "No data yet"} muted={!chatAvg} />
      <StatRow label="Last 7 days" value={weekAvg ? `${weekAvg} tokens per turn` : "No data yet"} muted={!weekAvg} />
      {level !== "terse" ? (
        <p className="mt-1 text-footnote text-muted-foreground">Savings are estimated only for Terse.</p>
      ) : pct === null ? (
        <>
          <StatRow label="Saving" value="No estimate yet" muted />
          <p className="mt-1 text-footnote text-muted-foreground">Terse has not been measured yet, so Works shows no estimate. Token counts above are real.</p>
        </>
      ) : (
        <>
          <StatRow label="Saving" value={`${pct}% fewer output tokens`} strong estimated />
          {isCli ? (
            <StatRow label="Cost saved" value={<NamedWithLogo prefix="Not shown for" name={cliName} />} muted />
          ) : savedUsd !== null ? (
            <StatRow label="Cost saved" value={`${formatUsd(savedUsd)} in 7 days`} estimated />
          ) : (
            <StatRow label="Cost saved" value="No price for this model" muted />
          )}
        </>
      )}
    </>
  );
}

function CodingStats({ level, stats, engine }: { level: CodingRulesLevel; stats: StyleUsageStats; engine?: string | null }) {
  const chatRow = findLevel(stats.conversation?.coding_rules, level);
  const weekRow = findLevel(stats.week.coding_rules, level);
  const chatAvg = formatTokens(chatRow?.avg_output_tokens_per_turn ?? null);
  const weekAvg = formatTokens(weekRow?.avg_output_tokens_per_turn ?? null);

  if (!chatAvg && !weekAvg) {
    return (
      <>
        <StatRow label="This chat" value="No data yet" muted />
        <StatRow label="Last 7 days" value="No data yet" muted />
        <p className="mt-1 text-footnote text-muted-foreground">Numbers appear after the first coding turns in this chat.</p>
      </>
    );
  }

  const weekOff = findLevel(stats.week.coding_rules, "off");
  const chatOff = findLevel(stats.conversation?.coding_rules, "off");
  const refRow = weekRow?.estimated ? weekRow : chatRow?.estimated ? chatRow : null;
  const refOff = weekRow?.estimated ? weekOff : chatRow?.estimated ? chatOff : null;
  const pct =
    refRow && refOff && refOff.avg_output_tokens_per_turn && refRow.avg_output_tokens_per_turn !== null
      ? Math.round(((refOff.avg_output_tokens_per_turn - refRow.avg_output_tokens_per_turn) / refOff.avg_output_tokens_per_turn) * 100)
      : null;
  const savedUsd = weekRow?.estimated_saved_usd ?? chatRow?.estimated_saved_usd ?? null;
  const isCli = engine === "claude_code" || engine === "codex";
  const cliName = engine === "codex" ? "Codex" : "Claude Code";

  return (
    <>
      <StatRow label="This chat" value={chatAvg ? `${chatAvg} tokens per coding turn` : "No data yet"} muted={!chatAvg} />
      <StatRow label="Last 7 days" value={weekAvg ? `${weekAvg} tokens per coding turn` : "No data yet"} muted={!weekAvg} />
      {level === "off" ? (
        <p className="mt-1 text-footnote text-muted-foreground">Turn on Coding rules to see an estimated saving.</p>
      ) : pct === null ? (
        <>
          <StatRow label="Saving" value="No baseline yet" muted />
          <p className="mt-1 text-footnote text-muted-foreground">Need coding turns with Coding rules off to estimate savings.</p>
        </>
      ) : pct <= 0 ? (
        <StatRow label="Saving" value="No reduction yet" muted />
      ) : (
        <>
          <StatRow label="Saving" value={`${pct}% fewer output tokens`} strong estimated />
          {isCli ? (
            <StatRow label="Cost saved" value={<NamedWithLogo prefix="Not shown for" name={cliName} />} muted />
          ) : savedUsd !== null ? (
            <StatRow label="Cost saved" value={`${formatUsd(savedUsd)} in 7 days`} estimated />
          ) : (
            <StatRow label="Cost saved" value="No price for this model" muted />
          )}
        </>
      )}
    </>
  );
}

/**
 * Dashboard gaya di baris atas composer (25.10, asal 22.3-e; mockup `mockup-fase-22.html` 22.3-d0).
 * Satu chip ringkas membuka kartu melayang 380 px berisi kontrol global Answer style (Caveman) dan Coding rules (Ponytail)
 * beserta statistik token keluaran dari `GET /api/usage/style`. Bukan strip K1, sehingga muat bersama banner 22.6-d.
 */
export function StyleDashboard({
  conversationId,
  onOpenSettings,
  engine,
}: {
  conversationId?: string | null;
  onOpenSettings?: () => void;
  engine?: string | null;
}) {
  const [shown] = useShowStyleDashboard();
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const { busy, run } = useAction({ quiet: true });

  const prefs = useQuery({
    queryKey: ["account-preferences"],
    queryFn: listPreferences,
    enabled: shown,
    staleTime: 60_000,
  });
  const uiSettings = useQuery({
    queryKey: ["ui-settings"],
    queryFn: () => apiJson<{ coding_rules?: CodingRulesLevel }>("/api/ui-settings"),
    enabled: shown,
    staleTime: 60_000,
  });
  const stats = useQuery({
    queryKey: ["usage", "style", conversationId ?? null],
    queryFn: () => usageApi.style(conversationId),
    enabled: shown && open,
    staleTime: 15_000,
  });

  if (!shown) return null;

  const prefEntry = prefs.data?.preferences.find((item) => item.key === "response_length");
  const answerLevel = (ANSWER_OPTIONS.some((item) => item.value === prefEntry?.value) ? prefEntry?.value : "standard") as AnswerLength;
  const codingLevel = (CODING_OPTIONS.some((item) => item.value === uiSettings.data?.coding_rules) ? uiSettings.data?.coding_rules : "off") as CodingRulesLevel;
  const prefsDisabled = prefs.data?.enabled === false;

  const answerText = ANSWER_LABEL[answerLevel];
  const rulesText = codingLevel === "off" ? "Rules off" : `Rules ${CODING_LABEL[codingLevel].toLowerCase()}`;
  const active = answerLevel === "terse" || codingLevel !== "off";

  const saveAnswer = async (next: AnswerLength) => {
    if (busy || prefsDisabled || next === answerLevel) return;
    if (await run(() => updatePreference("response_length", next))) {
      await queryClient.invalidateQueries({ queryKey: ["account-preferences"] });
      await queryClient.invalidateQueries({ queryKey: ["usage", "style"] });
    }
  };

  const saveCoding = async (next: CodingRulesLevel) => {
    if (busy || next === codingLevel) return;
    if (await run(() => apiJson("/api/ui-settings", { method: "PUT", json: { coding_rules: next } }))) {
      await queryClient.invalidateQueries({ queryKey: ["ui-settings"] });
      await queryClient.invalidateQueries({ queryKey: ["usage", "style"] });
    }
  };

  return (
    <div data-style-bar="" className="mx-auto flex w-full max-w-(--chat-column-width) items-center gap-2 px-4 pb-2">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <UnstyledButton
            type="button"
            data-hit
            data-style-chip=""
            aria-expanded={open}
            aria-haspopup="dialog"
            aria-label={`Style: answers ${answerText}, ${rulesText.toLowerCase()}`}
            className={cn(
              "inline-flex min-h-6 items-center gap-1.5 rounded-full px-2.5 py-1 text-footnote whitespace-nowrap transition-colors duration-(--duration-fast) ease-(--ease-standard) motion-reduce:transition-none",
              active
                ? "border-hairline border-transparent bg-status-info-bg text-status-info-text hover:bg-status-info-bg"
                : "border-hairline-strong bg-background text-foreground hover:bg-surface",
              open && "border-accent",
            )}
          >
            <span className="font-mono text-caption font-semibold opacity-80" aria-hidden="true">
              Aa
            </span>
            <span>{answerText}</span>
            <span className="opacity-50" aria-hidden="true">
              ·
            </span>
            <span className="font-mono text-caption font-semibold opacity-80" aria-hidden="true">
              &lt;/&gt;
            </span>
            <span>{rulesText}</span>
          </UnstyledButton>
        </PopoverTrigger>
        <PopoverContent
          role="dialog"
          aria-label="Style dashboard"
          side="top"
          align="start"
          sideOffset={8}
          tone="panel"
          className="w-[min(380px,calc(100vw-2rem))] max-h-[460px] overflow-auto bg-background"
        >
          <header className="flex items-center gap-2 px-3.5 pb-1.5 pt-2.5">
            <h3 className="text-headline font-semibold text-foreground">Style</h3>
            <span className="flex-1" />
            {onOpenSettings ? (
              <Button
                variant="plain"
                size={24}
                className="text-accent-link"
                onClick={() => {
                  setOpen(false);
                  onOpenSettings();
                }}
              >
                Settings
              </Button>
            ) : null}
          </header>

          <section className="border-t-[0.5px] border-border px-3.5 pb-2.5 pt-2">
            <h4 className="mb-1.5 flex items-center gap-2 text-callout font-semibold text-foreground">
              <span>Answer style</span>
              <small className="text-caption font-normal text-muted-foreground">Caveman</small>
            </h4>
            <SegmentedControl
              label="Answer style"
              variant="pane"
              value={answerLevel}
              options={ANSWER_OPTIONS}
              onChange={(next) => void saveAnswer(next)}
              className={cn("flex w-full [&>button]:flex-1", prefsDisabled && "opacity-50")}
            />
            {prefsDisabled ? (
              <p className="mt-1.5 text-footnote text-muted-foreground">Turned off: Works is not saving preferences.</p>
            ) : null}
            <div className="mt-1.5">
              {stats.isPending ? (
                <Spinner label="Loading style statistics…" className="py-1 text-footnote" />
              ) : stats.isError ? (
                <div role="alert" className="flex items-center justify-between gap-2 py-1 text-footnote text-destructive-text">
                  <span>{describeError(stats.error).title}</span>
                  <Button variant="secondary" size={24} onClick={() => void stats.refetch()}>
                    Retry
                  </Button>
                </div>
              ) : (
                <AnswerStats level={answerLevel} stats={stats.data} engine={engine} />
              )}
            </div>
          </section>

          <section className="border-t-[0.5px] border-border px-3.5 pb-2.5 pt-2">
            <h4 className="mb-1.5 flex items-center gap-2 text-callout font-semibold text-foreground">
              <span>Coding rules</span>
              <small className="text-caption font-normal text-muted-foreground">Ponytail</small>
            </h4>
            <SegmentedControl
              label="Coding rules"
              variant="pane"
              value={codingLevel}
              options={CODING_OPTIONS}
              onChange={(next) => void saveCoding(next)}
              className="flex w-full [&>button]:flex-1"
            />
            <div className="mt-1.5">
              {stats.isPending ? (
                <Spinner label="Loading coding statistics…" className="py-1 text-footnote" />
              ) : stats.isError ? (
                <p className="py-1 text-footnote text-muted-foreground">Could not load coding statistics.</p>
              ) : (
                <CodingStats level={codingLevel} stats={stats.data} engine={engine} />
              )}
            </div>
          </section>
        </PopoverContent>
      </Popover>
    </div>
  );
}
