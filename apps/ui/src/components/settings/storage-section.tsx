/** Settings › Storage (36.12d, mockup-storage.html). Pembersihan otomatis di mockup adalah 36.12e, jadi tidak ada di sini. */
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { PaneCard, QueryState } from "@/components/kit";
import { PANE_SELECT } from "@/components/settings/pane-form";
import { CleanDialog, CleanResult, type Plan } from "@/components/settings/storage-dialogs";
import { StorageTree } from "@/components/settings/storage-tree";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { leavesOf, sectionsOf, sizeText, STATUS_LABEL, storageApi, toggleNode, totalSize, visibleRows, type Filter, type SortBy, type StorageNode, type StorageStatus, type StorageView } from "@/lib/storage";

const KEY = ["storage"];
const EMPTY: ReadonlySet<string> = new Set();
const working = (view: StorageView | undefined) => !!view && [view.state, view.clean.state, view.compact?.state].includes("running");
const BAR: Record<StorageStatus, string> = { safe: "bg-primary", check: "bg-warning", keep: "bg-muted-foreground" };
const FILTERS = [{ value: "all", label: "All" }, { value: "safe", label: STATUS_LABEL.safe }, { value: "check", label: STATUS_LABEL.check }];

export function StorageSection() {
  const client = useQueryClient();
  const query = useQuery({ queryKey: KEY, queryFn: storageApi.get, refetchInterval: (state) => (working(state.state.data) ? 700 : false) });
  const view = query.data;
  const [error, setError] = useState<string | null>(null);
  const [compacting, setCompacting] = useState(false);
  const run = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
    } catch (cause) {
      // Penolakan backend (409/400) sudah berupa kalimat yang bisa langsung ditampilkan.
      setError(cause instanceof Error ? cause.message : "Something went wrong.");
    }
    await client.invalidateQueries({ queryKey: KEY });
  };
  const scan = () => void run(storageApi.scan);

  // Hasil pindaian hanya hidup di memori backend: kunjungan pertama langsung mengukur.
  const asked = useRef(false);
  const unmeasured = !!view && view.state === "idle" && !view.result && !working(view);
  useEffect(() => {
    if (!unmeasured || asked.current) return;
    asked.current = true;
    scan();
  }, [unmeasured]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex flex-col gap-4">
      <QueryState query={query}>{view ? <Page view={view} error={error} run={run} scan={scan} compacting={compacting} setCompacting={setCompacting} /> : null}</QueryState>
    </div>
  );
}

type PageProps = { view: StorageView; error: string | null; run: (action: () => Promise<unknown>) => Promise<void>; scan: () => void; compacting: boolean; setCompacting: (value: boolean) => void };

function Page({ view, error, run, scan, compacting, setCompacting }: PageProps) {
  const { result, clean, compact } = view;
  const scanning = view.state === "running";
  const cleaning = clean.state === "running";
  const tree = useMemo(() => result?.tree ?? [], [result]);
  // Id berlaku untuk satu pindaian saja: pilihan dan lipatan ikut kuncinya.
  const measured = result?.finished_at ?? "";
  const [picked, setPicked] = useState<{ key: string; ids: ReadonlySet<string> }>({ key: "", ids: EMPTY });
  const [folds, setFolds] = useState<{ key: string; ids: ReadonlySet<string> }>({ key: "", ids: EMPTY });
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<SortBy>("size");
  const [plan, setPlan] = useState<Plan | null>(null);
  const [asking, setAsking] = useState(false);
  // Selama memadatkan server menahan semua permintaan lain; hanya GET /api/storage yang dijawab.
  const pausing = compacting || compact?.state === "running";
  const stale = !!clean.result && !!result && clean.result.finished_at > result.finished_at;
  const locked = stale || cleaning || scanning || pausing;
  const selected = picked.key === measured && !stale ? picked.ids : EMPTY;
  const toggled = folds.key === measured ? folds.ids : EMPTY;
  const select = (ids: ReadonlySet<string>) => setPicked({ key: measured, ids });

  const leaves = useMemo(() => tree.flatMap(leavesOf), [tree]);
  const sums = useMemo(() => {
    const sum: Record<StorageStatus, number> = { safe: 0, check: 0, keep: 0 };
    for (const leaf of leaves) sum[leaf.status ?? "keep"] += leaf.size;
    return sum;
  }, [leaves]);
  const total = totalSize(tree);
  const rows = useMemo(() => visibleRows(tree, { toggled, filter, sort }), [tree, toggled, filter, sort]);
  const chosen = useMemo(() => sectionsOf(tree, selected), [tree, selected]);
  const toCheck = chosen.items.filter((item) => item.node.status === "check").length;

  const open = (node: StorageNode) => {
    const ids = new Set(toggled);
    if (!ids.delete(node.id)) ids.add(node.id);
    setFolds({ key: measured, ids });
  };
  const runCompact = async () => {
    setCompacting(true);
    await run(storageApi.compact);
    setCompacting(false);
  };
  const drive = tree[0]?.location?.match(/^[A-Za-z]:/)?.[0];

  return (
    <>
      <PaneCard>
        <div className="flex flex-col gap-2 px-5 py-3">
          {scanning ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <p className="text-headline font-semibold">Measuring…</p>
              <p className="min-w-0 flex-1 truncate text-footnote text-muted-foreground" role="status">
                You can keep working · {view.progress.entries.toLocaleString("en-US")} items read{view.progress.current ? ` · ${view.progress.current}` : ""}
              </p>
              <Button variant="secondary" size={24} onClick={() => void run(storageApi.cancelScan)}>
                Cancel
              </Button>
            </div>
          ) : result ? (
            <>
              <div className="flex flex-wrap items-baseline gap-2">
                <p className="text-headline font-semibold tabular-nums">{sizeText(total)}</p>
                <p className="text-footnote text-muted-foreground">
                  used by Works{result.disk_free !== null ? ` · ${sizeText(result.disk_free)} free${drive ? ` on ${drive}` : ""}` : ""}
                </p>
              </div>
              <div aria-hidden="true" className="flex h-2 overflow-hidden rounded-full bg-surface-2">
                {(Object.keys(BAR) as StorageStatus[]).map((status) => (
                  <span key={status} className={BAR[status]} style={{ width: `${total ? (sums[status] / total) * 100 : 0}%` }} />
                ))}
              </div>
              <p className="flex flex-wrap gap-x-4 gap-y-1 text-footnote text-muted-foreground">
                {(Object.keys(BAR) as StorageStatus[]).map((status) => (
                  <span key={status} className="inline-flex items-center gap-1.5">
                    <span aria-hidden="true" className={`size-2 rounded-full ${BAR[status]}`} />
                    {STATUS_LABEL[status]} <b className="font-semibold text-foreground">{sizeText(sums[status])}</b>
                  </span>
                ))}
              </p>
              {result.notes.map((note) => (
                <p key={note} className="text-footnote text-muted-foreground">{note}</p>
              ))}
            </>
          ) : (
            <p className="text-muted-foreground">Nothing measured yet.</p>
          )}
        </div>
      </PaneCard>

      {view.state === "error" || view.state === "cancelled" ? (
        <div role={view.state === "error" ? "alert" : "status"} className="flex flex-wrap items-center gap-3 text-callout">
          <span className={view.state === "error" ? "text-destructive-text" : "text-muted-foreground"}>
            {view.state === "error" ? "Could not measure storage." : "Scan stopped."}
            {result ? " The list shows the last full scan." : ""}
          </span>
          <Button variant="secondary" size={24} onClick={scan}>
            Scan again
          </Button>
        </div>
      ) : null}
      {error ? <p role="alert" className="text-callout text-destructive-text">{error}</p> : null}
      {pausing ? <p role="status" className="text-callout font-semibold">Compacting the database. Works is paused until this finishes.</p> : null}
      {!pausing && compact?.state === "done" && compact.freed_bytes !== null ? <p role="status" className="text-callout">Compacted works.db. {sizeText(compact.freed_bytes)} freed.</p> : null}
      {!pausing && compact?.state === "error" && compact.message ? <p role="alert" className="text-callout text-destructive-text">{compact.message}</p> : null}

      {cleaning ? (
        <div className="flex flex-wrap items-center gap-3 rounded-card border border-border bg-grouped-card px-5 py-3 text-callout">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <p role="status" className="truncate">
              Cleaning {clean.progress.done} of {clean.progress.total}
              {clean.progress.current ? ` · ${clean.progress.current}` : ""}
            </p>
            <div role="progressbar" aria-label="Cleanup progress" aria-valuemin={0} aria-valuemax={clean.progress.total} aria-valuenow={clean.progress.done} className="h-1.5 overflow-hidden rounded-full bg-surface-2">
              <span className="block h-full bg-primary" style={{ width: `${clean.progress.total ? (clean.progress.done / clean.progress.total) * 100 : 0}%` }} />
            </div>
          </div>
          <Button variant="secondary" size={24} onClick={() => void run(storageApi.cancelClean)}>
            Cancel
          </Button>
        </div>
      ) : (
        <CleanResult key={clean.result?.finished_at} clean={clean} before={total} stale={stale} onScan={scan} />
      )}

      <div className="flex flex-wrap items-center gap-2">
        <h2 className="min-w-0 flex-1 text-headline font-semibold">Files and folders</h2>
        <Select value={filter} onValueChange={(value) => setFilter(value as Filter)} options={FILTERS} aria-label="Show" className={`${PANE_SELECT} w-auto`} />
        <Button variant="secondary" size={24} disabled={locked || !leaves.some((leaf) => leaf.status === "safe")} onClick={() => select(new Set([...selected, ...leaves.filter((leaf) => leaf.status === "safe").map((leaf) => leaf.id)]))}>
          Select safe items
        </Button>
        <Button variant="secondary" size={24} aria-label="Measure again" title="Measure again" disabled={scanning || cleaning || pausing} onClick={scan}>
          <RefreshCw aria-hidden="true" />
        </Button>
      </div>

      {scanning ? (
        <p className="rounded-card border border-border bg-grouped-card py-5 text-center text-callout text-muted-foreground">Reading folder sizes…</p>
      ) : (
        <StorageTree
          rows={rows}
          selected={selected}
          locked={locked}
          sort={sort}
          onSort={setSort}
          onCheck={(node) => select(toggleNode(node, selected))}
          onOpen={open}
          compact={compact ? { view: compact, busy: compacting, onCompact: () => setAsking(true) } : undefined}
          empty={filter === "safe" ? "Nothing to clean. Works is tidy." : "Nothing here."}
        />
      )}

      {chosen.items.length ? (
        <div className="sticky bottom-0 flex flex-wrap items-center gap-2 rounded-card border border-border-strong bg-grouped-card px-4 py-2.5 text-callout shadow-popover">
          <div role="status" className="min-w-0 flex-1">
            <p className="font-semibold">
              {chosen.items.length} selected · {sizeText(totalSize(chosen.items.map((item) => item.node)))}
            </p>
            <p className="text-footnote text-muted-foreground">{toCheck ? `${toCheck} to check first` : "All safe to clean"}</p>
          </div>
          <Button variant="secondary" size={24} onClick={() => select(EMPTY)}>
            Clear
          </Button>
          <Button variant="primary" size={24} disabled={locked} onClick={() => setPlan(chosen)}>
            Clean…
          </Button>
        </div>
      ) : null}

      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title="Compact the database?"
        description="Works makes a backup first. You can't use Works until it finishes, which can take several minutes for a large database."
        confirmLabel="Compact"
        cancelLabel="Cancel"
        onConfirm={() => void runCompact()}
      />

      <CleanDialog
        plan={plan}
        onClose={() => setPlan(null)}
        onConfirm={(ids, acceptLoss) => {
          setPlan(null);
          void run(() => storageApi.clean(ids, acceptLoss));
        }}
      />
    </>
  );
}
