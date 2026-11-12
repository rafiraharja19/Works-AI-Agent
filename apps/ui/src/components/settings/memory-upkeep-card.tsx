import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, QueryState, useAction } from "@/components/kit";
import { SwitchRow } from "@/components/ui/switch";
import { curatorApi } from "@/lib/settings-api";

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
    <Card
      title="Memory upkeep"
      description="Once a week, while Works is idle, memories the agent made itself and has not used for 14 days are marked as stale, and after 30 days they are archived (hidden from the agent, never deleted). Memories you added yourself are never aged. Memories used often (5 times or more, and recently) move up one importance level."
    >
      <QueryState query={overview}>
        <SwitchRow
          label="Tidy memories weekly"
          checked={data?.enabled ?? false}
          disabled={busy}
          onCheckedChange={async (enabled) => (await run(() => curatorApi.save(enabled), enabled ? "Weekly upkeep on" : "Weekly upkeep off")) && (await refresh())}
        />
        <p className="mt-2 text-body text-muted-foreground">
          {data?.counts.active ?? 0} active · {data?.counts.stale ?? 0} stale · {data?.counts.archived ?? 0} archived
        </p>
        <p className="mt-1 text-footnote text-muted-foreground">
          {last ? `Last run ${new Date(last.started_at).toLocaleString()}: ${last.stale_count} marked stale, ${last.archived_count} archived, ${last.promoted_count} promoted${last.restored_at ? " (undone)" : ""}.` : "It has not run yet."}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button variant="secondary" disabled={busy} onClick={async () => (await run(() => curatorApi.run(), "Upkeep finished")) && (await refresh())}>
            Run now
          </Button>
          <Button
            variant="secondary"
            disabled={busy || !last || Boolean(last.restored_at)}
            onClick={async () => last && (await run(() => curatorApi.restore(last.id), "Last run undone")) && (await refresh())}
          >
            Undo last run
          </Button>
        </div>
      </QueryState>
      {merges.data && merges.data.length > 0 ? (
        <div className="mt-4 border-t border-border pt-4">
          <h3 className="text-body font-semibold">Possible duplicates</h3>
          <p className="mt-1 text-footnote text-muted-foreground">Approving keeps the first memory and removes the second. A copy of what was removed stays in the suggestion history.</p>
          <ul className="mt-2 divide-y divide-border">
            {merges.data.map((merge) => (
              <li key={merge.id} className="flex flex-wrap items-start gap-2 py-3 first:pt-0">
                <div className="min-w-0 flex-1 basis-56 text-body">
                  <p>
                    <span className="text-footnote text-muted-foreground">Keep: </span>
                    {merge.keep_text}
                  </p>
                  <p className="mt-1 text-muted-foreground">
                    <span className="text-footnote">Remove: </span>
                    {merge.drop_text}
                  </p>
                </div>
                <Button size="sm" variant="secondary" disabled={busy} onClick={async () => (await run(() => curatorApi.approveMerge(merge.id), "Memories merged")) && (await refresh())}>
                  Merge
                </Button>
                <Button size="sm" variant="secondary" disabled={busy} onClick={async () => (await run(() => curatorApi.rejectMerge(merge.id), "Kept both")) && (await refresh())}>
                  Keep both
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Card>
  );
}
