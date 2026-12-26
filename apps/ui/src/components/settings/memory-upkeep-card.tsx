import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { PaneCard, QueryState, Row, useAction } from "@/components/kit";
import { Switch } from "@/components/ui/switch";
import { curatorApi } from "@/lib/settings-api";
import { formatWhen } from "@/lib/format-when";

/** Curator memori mingguan (15.4-c): merapikan memori yang lama tidak dipakai; tidak ada yang dihapus tanpa persetujuan. */
export function MemoryUpkeepCard() {
  const queryClient = useQueryClient();
  const overview = useQuery({ queryKey: ["curator"], queryFn: curatorApi.get });
  const merges = useQuery({ queryKey: ["curator-merges"], queryFn: curatorApi.merges });
  const { busy, run } = useAction();
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["curator"] });
    await queryClient.invalidateQueries({ queryKey: ["curator-merges"] });
    await queryClient.invalidateQueries({ queryKey: ["memories"] });
  };
  const data = overview.data;
  const last = data?.last_run ?? null;

  return (
    <>
      <PaneCard title="Memory upkeep">
        <p className="border-t-[0.5px] border-border px-3.5 py-[9px] text-footnote leading-[1.45] text-muted-foreground">
          Once a week, while Works is idle, memories Works made itself and has not used for 14 days are marked as stale. Only event notes (episodes) are archived after 30 days (hidden from Works, never deleted). Facts, preferences, and procedures are never archived because of age. Memories you added yourself are never aged. Memories used often (5 times or more, and recently) move up one importance level.
        </p>
        <QueryState query={overview}>
          <Row label="Tidy memories weekly" description={`${data?.counts.active ?? 0} active · ${data?.counts.stale ?? 0} stale · ${data?.counts.archived ?? 0} archived`}>
            <Switch
              aria-label="Tidy memories weekly"
              checked={data?.enabled ?? false}
              disabled={busy}
              onCheckedChange={async (enabled) => (await run(() => curatorApi.save(enabled), enabled ? "Weekly upkeep on" : "Weekly upkeep off")) && (await refresh())}
            />
          </Row>
          <Row
            label="Last run"
            description={last ? `${formatWhen(last.started_at, { time: true })}: ${last.stale_count} marked stale, ${last.archived_count} archived, ${last.promoted_count} promoted${last.restored_at ? " (undone)" : ""}.` : "It has not run yet."}
          >
            <Button size={24} variant="secondary" disabled={busy} onClick={async () => (await run(() => curatorApi.run(), "Upkeep finished")) && (await refresh())}>
              Run now
            </Button>
            <Button
              size={24}
              variant="secondary"
              disabled={busy || !last || Boolean(last.restored_at)}
              onClick={async () => last && (await run(() => curatorApi.restore(last.id), "Last run undone")) && (await refresh())}
            >
              Undo last run
            </Button>
          </Row>
        </QueryState>
      </PaneCard>
      {merges.data && merges.data.length > 0 ? (
        <PaneCard title="Possible duplicates">
          <p className="border-t-[0.5px] border-border px-3.5 py-[9px] text-footnote leading-[1.45] text-muted-foreground">Approving keeps the first memory and removes the second. A copy of what was removed stays in the suggestion history.</p>
          <ul>
            {merges.data.map((merge) => (
              <li key={merge.id} className="flex flex-wrap items-start gap-2 border-t-[0.5px] border-border px-3.5 py-[9px]">
                <div className="min-w-0 flex-1 basis-56 text-callout">
                  <p>
                    <span className="text-footnote text-muted-foreground">Keep: </span>
                    {merge.keep_text}
                  </p>
                  <p className="mt-1 text-muted-foreground">
                    <span className="text-footnote">Remove: </span>
                    {merge.drop_text}
                  </p>
                </div>
                <Button size={24} variant="secondary" disabled={busy} onClick={async () => (await run(() => curatorApi.approveMerge(merge.id), "Memories merged")) && (await refresh())}>
                  Merge
                </Button>
                <Button size={24} variant="secondary" disabled={busy} onClick={async () => (await run(() => curatorApi.rejectMerge(merge.id), "Kept both")) && (await refresh())}>
                  Keep both
                </Button>
              </li>
            ))}
          </ul>
        </PaneCard>
      ) : null}
    </>
  );
}
