import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3 } from "lucide-react";
import { useSearch } from "@tanstack/react-router";
import { ProviderLogo } from "@/components/provider-logo";
import { ActivityInsightsPage, ActivityInsightsRow } from "@/components/settings/activity-insights";
import { Badge, PaneCard, PaneRow, QueryState, inputClass, useAction } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PANE_SELECT } from "@/components/settings/pane-form";
import { Select } from "@/components/ui/select";
import { useDeveloperMode } from "@/components/settings/diagnostics-section";
import { budgetApi, providersApi, usageApi, type CompressionSnapshot, type UsageRow, type UsageToolRow } from "@/lib/settings-api";
import { toolLabel } from "@/lib/tool-descriptions";

const PERIODS = [
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
] as const;

const number = new Intl.NumberFormat("en-US");
const percent = (ratio: number) => `${Math.round(ratio * 100)}%`;
/** 2 desimal; 4 hanya untuk nilai positif di bawah $0.01 (S-09). */
const dollars = (value: number) => `$${value.toFixed(value > 0 && value < 0.01 ? 4 : 2)}`;

/** Nama tampilan provider; jatuh ke id bila daftar belum ada atau id tak dikenal. */
function useProviderName() {
  const providers = useQuery({ queryKey: ["providers"], queryFn: providersApi.list });
  return (id: string) => providers.data?.find((provider) => provider.id === id)?.name ?? id;
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-footnote text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-title font-semibold text-foreground">{value}</dd>
      {note ? <p className="text-footnote text-muted-foreground">{note}</p> : null}
    </div>
  );
}

function Cost({ row }: { row: UsageRow }) {
  return row.priced && row.cost_usd !== null ? <>{dollars(row.cost_usd)}</> : <Badge tone="warn">No price</Badge>;
}

const VIEWS = [
  { value: "model", label: "By model" },
  { value: "tool", label: "By tool" },
] as const;

/** 14c-3: biaya per tool; urut menurut biaya (dari backend). Panggilan tanpa harga ditandai, bukan dihitung nol. */
function ToolTable({ rows }: { rows: UsageToolRow[] }) {
  return (
    <div className="border-t-[0.5px] border-border px-3.5 py-3 overflow-x-auto">
      <table className="w-full min-w-[28rem] text-left text-body">
        <caption className="sr-only">Usage by tool</caption>
        <thead>
          <tr className="border-b border-border text-footnote text-muted-foreground">
            <th scope="col" className="py-2 pr-3 font-semibold">Tool</th>
            <th scope="col" className="py-2 pr-3 text-right font-semibold">Calls</th>
            <th scope="col" className="py-2 pr-3 text-right font-semibold">Tokens</th>
            <th scope="col" className="py-2 text-right font-semibold">Cost</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((row) => (
            <tr key={row.tool ?? ""}>
              <td className="py-2 pr-3">{toolLabel(row.tool, "(no tool)")}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{number.format(row.calls)}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{number.format(row.input_tokens + row.output_tokens)}</td>
              <td className="py-2 text-right tabular-nums">
                {dollars(row.cost_usd)}
                {row.unpriced > 0 ? <span className="ml-1.5 align-middle"><Badge tone="warn">No price</Badge></span> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const VERDICTS: Record<CompressionSnapshot["verdict"], string> = {
  not_enough_data: "Not enough data yet. Use Works with tools for a few days, then come back.",
  small: "The saving looks small (under 10% of tool results, or under 3% of input tokens), so turning compression on would probably not be worth it.",
  worth_reviewing: "The saving looks meaningful. Turning compression on is a separate decision and is not available yet.",
};

/** Mode bayangan (15.10-b): mengukur berapa token yang akan dihemat; teks yang dilihat model tidak pernah diubah. */
function CompressionCard({ snapshot, days }: { snapshot: CompressionSnapshot; days: string }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
  const mode = snapshot.mode === "shadow" ? "shadow" : "off";

  return (
    <PaneCard
      title="Tool result compression (preview)"
      actions={
        <Select
          aria-label="Compression preview"
          className={`${PANE_SELECT} w-auto`}
          value={mode}
          onValueChange={async (next) => {
            if (next !== mode && !busy && (await run(() => usageApi.setCompression(next as typeof mode), next === "shadow" ? "Measuring" : "Measuring turned off"))) await queryClient.invalidateQueries({ queryKey: ["usage", days] });
          }}
          options={[
            { value: "off", label: "Off" },
            { value: "shadow", label: "Measure only" },
          ]}
        />
      }
    >
      <p className="border-t-[0.5px] border-border px-3.5 py-[9px] text-footnote leading-[1.45] text-muted-foreground">Measures how many tokens shrinking large tool results (logs, file lists, search output) would save. It only measures: what Works sees never changes.</p>
      {mode === "off" ? (
        <p className="border-t-[0.5px] border-border px-3.5 py-3 text-callout text-muted-foreground">Turn on “Measure only” to collect numbers from real use.</p>
      ) : (
        <div className="border-t-[0.5px] border-border px-3.5 py-3">
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat
              label="Would save"
              value={`${number.format(snapshot.totals.saved_tokens)} tokens`}
              note={snapshot.totals.capped_tokens ? `estimate; ${number.format(snapshot.totals.capped_tokens)} of it from cutting long lists` : "estimate"}
            />
            <Stat label="Of tool results" value={`${snapshot.totals.saved_pct_of_tool_results}%`} note={`${number.format(snapshot.totals.observed_tokens)} tokens seen`} />
            <Stat label="Of input tokens" value={`${snapshot.totals.saved_pct_of_input}%`} note={`${number.format(snapshot.totals.input_tokens)} tokens sent`} />
            <Stat label="Tool calls measured" value={number.format(snapshot.totals.calls)} />
          </dl>
          <p className="mt-3 text-body">{VERDICTS[snapshot.verdict]}</p>
          {snapshot.totals.capped_tokens ? (
            <p className="mt-1 text-footnote text-muted-foreground">
              Cutting long lists drops lines (Works would be told how many); only {number.format(snapshot.totals.lossless_saved_tokens ?? 0)} tokens come from changes that lose nothing.
            </p>
          ) : null}
          {snapshot.tools.length > 0 ? (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[28rem] text-left text-body">
                <caption className="sr-only">Estimated saving by tool</caption>
                <thead>
                  <tr className="border-b border-border text-footnote text-muted-foreground">
                    <th scope="col" className="py-2 pr-3 font-semibold">Tool</th>
                    <th scope="col" className="py-2 pr-3 text-right font-semibold">Calls</th>
                    <th scope="col" className="py-2 pr-3 text-right font-semibold">Seen</th>
                    <th scope="col" className="py-2 pr-3 text-right font-semibold">Would save</th>
                    <th scope="col" className="py-2 text-right font-semibold">Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {snapshot.tools.map((tool) => (
                    <tr key={tool.tool}>
                      <td className="py-2 pr-3 font-mono text-footnote">{tool.tool}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{number.format(tool.calls)}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{number.format(tool.observed_tokens)}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{number.format(tool.saved_tokens)}</td>
                      <td className="py-2 text-right tabular-nums">{tool.saved_pct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      )}
    </PaneCard>
  );
}

const monthLabel = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" });

/** PaneCard/PaneRow dipindah ke kit.tsx (11.2d); re-ekspor untuk pemakai lama (access, learning, remembers, proactive, tool-hooks). */
export { PaneCard, PaneRow };

type BudgetValueProps = {
  label: string;
  hint?: string;
  unit: string;
  current: string;
  /** undefined = tidak valid. */
  parse: (text: string) => number | null | undefined;
  save: (value: number | null) => Promise<unknown>;
  saved: string;
};

function BudgetValue({ label, hint, unit, current, parse, save, saved }: BudgetValueProps) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? current;
  const parsed = parse(shown);
  return (
    <PaneRow label={label} hint={hint}>
      <form
        className="flex items-center gap-1.5"
        onSubmit={async (event) => {
          event.preventDefault();
          if (parsed !== undefined && (await run(() => save(parsed), saved))) {
            setDraft(null);
            await queryClient.invalidateQueries({ queryKey: ["budget"] });
          }
        }}
      >
        <input aria-label={label} className={`${inputClass} h-8 w-24 text-right text-footnote tabular-nums`} value={shown} onChange={(e) => setDraft(e.target.value)} inputMode="decimal" />
        <span className="whitespace-nowrap text-footnote text-muted-foreground">{unit}</span>
        <Button type="submit" variant="secondary" size={24} disabled={busy || parsed === undefined || draft === null}>
          Save
        </Button>
      </form>
    </PaneRow>
  );
}

/** Tiga kartu mockup 8.2c. Spent bulan ini dari `/api/settings/budget/status` (tabel biaya per panggilan, bulan UTC); batas bulanan ditegakkan di backend (22.6-d). */
function MonthCards() {
  const now = new Date();
  const providerName = useProviderName();
  const month = useQuery({ queryKey: ["usage", "month", now.getUTCFullYear(), now.getUTCMonth()], queryFn: () => usageApi.get(now.getUTCDate()) });
  const budget = useQuery({ queryKey: ["budget"], queryFn: budgetApi.get });
  const status = useQuery({ queryKey: ["budget", "status"], queryFn: budgetApi.status });
  const spent = status.data?.spent_usd ?? 0;
  const limit = status.data?.limit_usd ?? null;
  const state = status.data?.state ?? "none";
  const over = state === "over";
  const pct = Math.min(100, status.data?.pct ?? 0);
  const byModel = new Map<string, { model: string; provider: string; requests: number; cost: number; priced: boolean }>();
  for (const row of month.data?.rows ?? []) {
    const key = `${row.provider_id}/${row.model_id}`;
    const entry = byModel.get(key) ?? { model: row.model_id, provider: row.provider_id, requests: 0, cost: 0, priced: true };
    entry.requests += row.requests;
    entry.cost += row.cost_usd ?? 0;
    entry.priced &&= row.priced;
    byModel.set(key, entry);
  }

  return (
    <>
      <PaneCard title="This month" note={monthLabel.format(now)}>
        <QueryState query={status}>
          <PaneRow label="Spent">
            <span className="tabular-nums">{limit === null ? dollars(spent) : `${dollars(spent)} of ${dollars(limit)}`}</span>
          </PaneRow>
          {limit !== null ? (
            <div className="border-t border-border px-3.5 py-2">
              <div role="progressbar" aria-label="Spent this month" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                <span className={`block h-full ${over ? "bg-warning" : "bg-success"}`} style={{ width: `${pct}%` }} />
              </div>
            </div>
          ) : null}
          {state === "near" ? <p role="status" className="mx-3.5 mb-3 rounded-control bg-warning-bg px-2.5 py-2 text-footnote text-warning">{`${status.data?.pct}% of the monthly budget is used.`}</p> : null}
          {over ? <p role="status" className="mx-3.5 mb-3 rounded-control bg-warning-bg px-2.5 py-2 text-footnote text-warning">Monthly budget reached. Schedules, proactive checks, starts from other apps, and background tasks wait until you raise the limit or the month ends. Chat still works.</p> : null}
          <p className="px-3.5 pb-3 text-footnote text-muted-foreground">Some models have no price, so the total may be higher.</p>
        </QueryState>
      </PaneCard>
      <PaneCard title="Budget">
        <QueryState query={budget}>
          <BudgetValue
            label="Per task"
            hint="Stop and ask when reached"
            unit="tokens"
            current={String(budget.data?.max_tokens_per_task ?? 0)}
            parse={(text) => {
              const n = Number(text.trim());
              return text.trim() !== "" && Number.isInteger(n) && n >= 0 && n <= 50_000_000 ? n : undefined;
            }}
            save={(value) => budgetApi.save({ max_tokens_per_task: value ?? 0 })}
            saved="Token budget saved"
          />
          <BudgetValue
            label="Per month"
            hint="At the limit, automatic tasks wait and chat keeps working. You are told at 80% and at 100%."
            unit="USD"
            current={limit === null ? "" : String(limit)}
            parse={(text) => {
              if (text.trim() === "") return null;
              const n = Number(text.trim());
              return Number.isFinite(n) && n >= 0 && n <= 1_000_000 ? n : undefined;
            }}
            save={(value) => budgetApi.save({ max_usd_per_month: value })}
            saved="Monthly budget saved"
          />
          <p className="px-3.5 pb-3 pt-1 text-footnote text-muted-foreground">Per task: 0 means no limit; providers that do not report token usage are not counted. Per month: empty or 0 means no limit.</p>
        </QueryState>
      </PaneCard>
      <PaneCard title="By model">
        {byModel.size === 0 ? (
          <p className="border-t border-border px-3.5 py-2 text-footnote text-muted-foreground">No model calls this month yet.</p>
        ) : (
          [...byModel.values()].map((entry) => (
            <PaneRow key={`${entry.provider}/${entry.model}`} label={entry.model} hint={providerName(entry.provider)} icon={<ProviderLogo providerId={entry.provider} />}>
              <span className="tabular-nums text-foreground">
                {number.format(entry.requests)} requests · {entry.priced ? dollars(entry.cost) : "No price"}
              </span>
            </PaneRow>
          ))
        )}
      </PaneCard>
    </>
  );
}

export function UsageSection() {
  const { page } = useSearch({ strict: false }) as { page?: string };
  return page === "activity" ? <ActivityInsightsPage /> : <UsagePane />;
}

function UsagePane() {
  const [days, setDays] = useState<"7" | "30" | "90">("7");
  const query = useQuery({ queryKey: ["usage", days], queryFn: () => usageApi.get(Number(days)) });
  const data = query.data;
  const providerName = useProviderName();
  const [view, setView] = useState<"model" | "tool">("model");
  const developer = useDeveloperMode(); // kartu kompresi hanya di Developer mode (S-08)
  const tools = useQuery({ queryKey: ["usage", "tools", days], queryFn: () => usageApi.tools(Number(days)), enabled: view === "tool" });

  return (
    <div className="flex flex-col gap-3">
      <MonthCards />
      <PaneCard title="Usage" actions={<Select aria-label="Period" className={`${PANE_SELECT} w-auto`} value={days} onValueChange={(next) => setDays(next as typeof days)} options={[...PERIODS]} />}>
        <p className="border-t-[0.5px] border-border px-3.5 py-[9px] text-footnote leading-[1.45] text-muted-foreground">Model calls, tokens, cache hits and estimated cost, by day (UTC). Cost uses the list prices you set on each model; it ignores cache discounts.</p>
        <QueryState query={query}>
          {data && data.rows.length > 0 ? (
            <dl className="border-t-[0.5px] border-border px-3.5 py-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
              <Stat label="Requests" value={number.format(data.totals.requests)} />
              <Stat label="Input tokens" value={number.format(data.totals.input_tokens)} />
              <Stat label="Output tokens" value={number.format(data.totals.output_tokens)} />
              <Stat label="Cache hits" value={percent(data.totals.cache_hit_ratio)} note={`${number.format(data.totals.cached_tokens)} tokens`} />
              <Stat label="Estimated cost" value={dollars(data.totals.cost_usd)} note={data.totals.cost_complete ? undefined : "Some models have no price"} />
            </dl>
          ) : (
            <div className="border-t-[0.5px] border-border px-3.5 py-3">
              <EmptyState icon={BarChart3}>No model calls in this period yet.</EmptyState>
            </div>
          )}
        </QueryState>
      </PaneCard>

      {data && data.rows.length > 0 ? (
        <PaneCard title={view === "model" ? "By day and model" : "By tool"} actions={<Select aria-label="Group by" className={`${PANE_SELECT} w-auto`} value={view} onValueChange={(next) => setView(next as typeof view)} options={[...VIEWS]} />}>
          {view === "tool" ? (
            <QueryState query={tools}>
              {tools.data && tools.data.rows.length > 0 ? (
                <ToolTable rows={tools.data.rows} />
              ) : (
                <div className="border-t-[0.5px] border-border px-3.5 py-3">
                  <EmptyState icon={BarChart3}>No tool calls in this period yet. Detail starts from the day this version was installed.</EmptyState>
                </div>
              )}
            </QueryState>
          ) : null}
          <div hidden={view !== "model"} className="border-t-[0.5px] border-border px-3.5 py-3 overflow-x-auto">
            <table className="w-full min-w-[40rem] text-left text-body">
              <caption className="sr-only">Usage by day and model</caption>
              <thead>
                <tr className="border-b border-border text-footnote text-muted-foreground">
                  <th scope="col" className="py-2 pr-3 font-semibold">Day</th>
                  <th scope="col" className="py-2 pr-3 font-semibold">Model</th>
                  <th scope="col" className="py-2 pr-3 text-right font-semibold">Requests</th>
                  <th scope="col" className="py-2 pr-3 text-right font-semibold">Input</th>
                  <th scope="col" className="py-2 pr-3 text-right font-semibold">Output</th>
                  <th scope="col" className="py-2 pr-3 text-right font-semibold">Cached</th>
                  <th scope="col" className="py-2 text-right font-semibold">Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.rows.map((row) => (
                  <tr key={`${row.day}/${row.provider_id}/${row.model_id}`}>
                    <td className="whitespace-nowrap py-2 pr-3">{row.day}</td>
                    <td className="py-2 pr-3">
                      <span className="font-mono text-footnote">{row.model_id}</span>
                      <span className="ml-2 inline-flex items-center gap-1 align-middle text-footnote text-muted-foreground" title={row.provider_id}>
                        <ProviderLogo providerId={row.provider_id} />
                        {providerName(row.provider_id)}
                      </span>
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">{number.format(row.requests)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{number.format(row.input_tokens)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{number.format(row.output_tokens)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">
                      {number.format(row.cached_tokens)}
                      {row.input_tokens > 0 ? <span className="ml-1 text-footnote text-muted-foreground">({percent(row.cache_hit_ratio)})</span> : null}
                    </td>
                    <td className="py-2 text-right tabular-nums">
                      <Cost row={row} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </PaneCard>
      ) : null}

      {developer && data?.compression ? <CompressionCard snapshot={data.compression} days={days} /> : null}

      <ActivityInsightsRow />

      {data ? (
        <PaneCard title="Background learning">
          <p className="border-t-[0.5px] border-border px-3.5 py-[9px] text-footnote leading-[1.45] text-muted-foreground">Calls Works may make on its own to learn from your chats. They never use your chat quota.</p>
          <p className="border-t-[0.5px] border-border px-3.5 py-3 text-callout">
            <span className="font-semibold">{number.format(data.learning.used)}</span>
            {data.learning.limit === -1 ? " calls today, no daily limit" : ` of ${number.format(data.learning.limit)} calls used today`}
            {data.learning.limit === 0 ? " (turned off)" : ""}.
          </p>
        </PaneCard>
      ) : null}
    </div>
  );
}
