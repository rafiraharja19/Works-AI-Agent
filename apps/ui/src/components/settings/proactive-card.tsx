import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Radar } from "lucide-react";
import { Badge, FormRow, PaneCard, Row, useAction } from "@/components/kit";
import { Switch } from "@/components/ui/switch";
import { useAutomationPause } from "@/lib/automation-paused";
import { PaneBlock, PaneNote, PaneQuery, paneInput } from "@/components/settings/pane-form";
import { proactiveApi } from "@/lib/settings-api";
import { formatWhen } from "@/lib/format-when";

const RESULT_TEXT: Record<string, string> = {
  notified: "sent you a notification",
  nothing_to_report: "found nothing to report",
  unchanged: "found nothing new since last time",
  not_worth_it: "decided it was not worth interrupting you",
  no_quota: "skipped it because today's background calls are used up",
  model_unavailable: "could not reach the model",
  error: "hit an error",
};

const hh = (hour: number) => `${String(hour).padStart(2, "0")}:00`;

/** Proactive check (15.5-d): mati bawaan; hanya di jam aktif dan saat idle; hasilnya hanya satu notifikasi. */
export function ProactiveCard() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["proactive"], queryFn: proactiveApi.get });
  const { busy, run } = useAction();
  const { paused } = useAutomationPause();
  const [customizing, setCustomizing] = useState(false);
  const data = query.data;
  const [interval, setInterval] = useState("60");
  const [start, setStart] = useState("8");
  const [end, setEnd] = useState("21");
  useEffect(() => {
    if (!data) return;
    setInterval(String(data.interval_minutes));
    setStart(String(data.start_hour));
    setEnd(String(data.end_hour));
  }, [data]);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["proactive"] });
  const changed = data !== undefined && (Number(interval) !== data.interval_minutes || Number(start) !== data.start_hour || Number(end) !== data.end_hour);
  const valid = Number.isInteger(Number(interval)) && Number(interval) >= 15 && Number(interval) <= 480 && Number(start) >= 0 && Number(end) <= 24 && Number(start) < Number(end);

  return (
    <PaneCard
      title="Proactive checks"
      actions={
        <Button size={24} variant="secondary" aria-expanded={customizing} onClick={() => setCustomizing((open) => !open)}>
          Customize
        </Button>
      }
    >
      <PaneQuery query={query}>
        <Row
          label="Check in the background"
          description={data ? `every ${data.interval_minutes} min · ${hh(data.start_hour)}–${hh(data.end_hour)}` : undefined}
          icon={<Radar aria-hidden="true" className="icon-md text-muted-foreground" />}
        >
          {paused ? <Badge tone="warn">Paused</Badge> : null}
          <Switch
            aria-label="Check in the background"
            checked={data?.enabled ?? false}
            disabled={busy}
            onCheckedChange={async (enabled) => (await run(() => proactiveApi.save({ enabled }), enabled ? "Proactive check on" : "Proactive check off")) && (await refresh())}
          />
        </Row>
        <PaneNote>While you are away, Works glances at your reminders and schedules and notifies you only if something needs attention; it never acts by itself.</PaneNote>
        {customizing ? (
          <>
          <FormRow label="Check every (minutes)" description="15 to 480" htmlFor="proactive-interval">
            <input id="proactive-interval" className={paneInput} inputMode="numeric" value={interval} onChange={(event) => setInterval(event.target.value)} />
          </FormRow>
          <FormRow label="From hour" description="0 to 23, local time" htmlFor="proactive-start">
            <input id="proactive-start" className={paneInput} inputMode="numeric" value={start} onChange={(event) => setStart(event.target.value)} />
          </FormRow>
          <FormRow label="Until hour" description="1 to 24, local time" htmlFor="proactive-end">
            <input id="proactive-end" className={paneInput} inputMode="numeric" value={end} onChange={(event) => setEnd(event.target.value)} />
          </FormRow>
          <PaneBlock className="flex flex-wrap items-center gap-2">
            <Button size={24}
              variant="secondary"
              disabled={busy || !changed || !valid}
              onClick={async () => (await run(() => proactiveApi.save({ interval_minutes: Number(interval), start_hour: Number(start), end_hour: Number(end) }), "Proactive check saved")) && (await refresh())}
            >
              Save
            </Button>
          </PaneBlock>
          </>
        ) : null}
        <PaneBlock className="flex flex-wrap items-center gap-2">
          <Button size={24} variant="secondary" disabled={busy} onClick={async () => (await run(() => proactiveApi.run(), "Check finished")) && (await refresh())}>
            Check now
          </Button>
        </PaneBlock>
        <PaneNote>
          {data?.last_check ? `Last check ${formatWhen(data.last_check, { time: true })}: ${RESULT_TEXT[data.last_result ?? ""] ?? "done"}.` : "It has not checked yet."}
        </PaneNote>
      </PaneQuery>
    </PaneCard>
  );
}
