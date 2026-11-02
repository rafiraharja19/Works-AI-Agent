import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3 } from "lucide-react";
import { Badge, Card, QueryState, useAction } from "@/components/kit";
import { EmptyState } from "@/components/ui/empty-state";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { usageApi, type CompressionSnapshot, type UsageRow } from "@/lib/settings-api";

const PERIODS = [
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
] as const;

const number = new Intl.NumberFormat("en-US");
const percent = (ratio: number) => `${Math.round(ratio * 100)}%`;
const dollars = (value: number) => `$${value.toFixed(value >= 1 ? 2 : 4)}`;

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-md bg-surface px-3 py-2">
      <dt className="text-footnote text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-title font-semibold text-foreground">{value}</dd>
      {note ? <p className="text-footnote text-muted-foreground">{note}</p> : null}
    </div>
  );
}

function Cost({ row }: { row: UsageRow }) {
  return row.priced && row.cost_usd !== null ? <>{dollars(row.cost_usd)}</> : <Badge tone="warn">No price</Badge>;
}

const VERDICTS: Record<CompressionSnapshot["verdict"], string> = {
  not_enough_data: "Not enough data yet. Use the assistant with tools for a few days, then come back.",
  small: "The saving looks small (under 10% of tool results, or under 3% of input tokens), so turning compression on would probably not be worth it.",
  worth_reviewing: "The saving looks meaningful. Turning compression on is a separate decision and is not available yet.",
};

/** Mode bayangan (15.10-b): mengukur berapa token yang akan dihemat; teks yang dilihat model tidak pernah diubah. */
function CompressionCard({ snapshot, days }: { snapshot: CompressionSnapshot; days: string }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
  const mode = snapshot.mode === "shadow" ? "shadow" : "off";

  return (
    <Card
      title="Tool result compression (preview)"
      description="Measures how many tokens shrinking large tool results (logs, file lists, search output) would save. It only measures: what the assistant sees never changes."
      actions={
        <SegmentedControl
          label="Compression preview"
          value={mode}
          onChange={async (next) => {
            if (!busy && (await run(() => usageApi.setCompression(next), next === "shadow" ? "Measuring" : "Measuring turned off"))) await queryClient.invalidateQueries({ queryKey: ["usage", days] });
          }}
          options={[
            { value: "off", label: "Off" },
            { value: "shadow", label: "Measure only" },
          ]}
        />
      }
    >
      {mode === "off" ? (
        <p className="text-body text-muted-foreground">Turn on “Measure only” to collect numbers from real use.</p>
      ) : (
        <>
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
              Cutting long lists drops lines (the assistant would be told how many); only {number.format(snapshot.totals.lossless_saved_tokens ?? 0)} tokens come from changes that lose nothing.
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
        </>
      )}
    </Card>
  );
}

export function UsageSection() {
  const [days, setDays] = useState<"7" | "30" | "90">("7");
  const query = useQuery({ queryKey: ["usage", days], queryFn: () => usageApi.get(Number(days)) });
  const data = query.data;

  return (
    <div className="flex flex-col gap-4">
      <Card
        title="Usage"
        description="Model calls, tokens, cache hits and estimated cost, by day (UTC). Cost uses the list prices you set on each model; it ignores cache discounts."
        actions={<SegmentedControl label="Period" value={days} onChange={setDays} options={PERIODS} />}
      >
        <QueryState query={query}>
          {data && data.rows.length > 0 ? (
            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              <Stat label="Requests" value={number.format(data.totals.requests)} />
              <Stat label="Input tokens" value={number.format(data.totals.input_tokens)} />
              <Stat label="Output tokens" value={number.format(data.totals.output_tokens)} />
              <Stat label="Cache hits" value={percent(data.totals.cache_hit_ratio)} note={`${number.format(data.totals.cached_tokens)} tokens`} />
              <Stat label="Estimated cost" value={dollars(data.totals.cost_usd)} note={data.totals.cost_complete ? undefined : "Some models have no price"} />
            </dl>
          ) : (
            <EmptyState icon={BarChart3}>No model calls in this period yet.</EmptyState>
          )}
        </QueryState>
      </Card>

      {data && data.rows.length > 0 ? (
        <Card title="By day and model">
          <div className="overflow-x-auto">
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
                      <span className="ml-2 text-footnote text-muted-foreground">{row.provider_id}</span>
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
        </Card>
      ) : null}

      {data?.compression ? <CompressionCard snapshot={data.compression} days={days} /> : null}

      {data ? (
        <Card title="Background learning" description="Calls the assistant may make on its own to learn from your chats. They never use your chat quota.">
          <p className="text-body">
            <span className="font-semibold">{number.format(data.learning.used)}</span>
            {data.learning.limit === -1 ? " calls today, no daily limit" : ` of ${number.format(data.learning.limit)} calls used today`}
            {data.learning.limit === 0 ? " (turned off)" : ""}.
          </p>
        </Card>
      ) : null}
    </div>
  );
}
