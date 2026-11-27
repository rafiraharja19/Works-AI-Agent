import { InspectorCard } from "@/components/inspector/session-rail";
import { useEffect, useState } from "react";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileClock, FileDiff as FileDiffIcon, GitCompare } from "lucide-react";
import { notify } from "@/lib/notify";
import { ChatDiffView } from "@/components/chat-diff-view";
import { FileTypeIcon } from "@/components/file-type-icon";
import { IconButton } from "@/components/icon-button";
import { Badge } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { UnstyledButton } from "@/components/ui/unstyled";
import { checkpointBaseName, checkpointDisplayName, countDiffLines, openCheckpointInPreview } from "@/lib/checkpoint-preview";
import { CHECKPOINT_REASON_LABEL, checkpointsApi, type CheckpointDiff, type CheckpointFile, type CheckpointTurn } from "@/lib/checkpoints-api";
import { confirmAction } from "@/lib/confirm";
import type { ArtifactEntry } from "@/lib/file-preview";
import { formatWhen } from "@/lib/format-when";

const MAX_INLINE_DIFF_QUERIES = 20;
const baseName = checkpointBaseName;
const folderOf = (path: string) => path.slice(0, Math.max(0, path.length - baseName(path).length)).replace(/[\\/]$/, "");

function FileDiff({ id }: { id: number }) {
  const query = useQuery({ queryKey: ["checkpoint-diff", id], queryFn: () => checkpointsApi.diff(id) });
  if (query.isPending) return <Spinner className="py-2" />;
  if (query.isError) return <p role="alert" className="py-2 text-body text-destructive-text">Couldn't load the diff.</p>;
  const { diff, binary, truncated } = query.data;
  if (binary) return <p className="py-2 text-body text-muted-foreground">No preview for binary files.</p>;
  if (!diff) return <p className="py-2 text-body text-muted-foreground">{truncated ? "This file is too large to preview." : "No preview available."}</p>;
  return <ChatDiffView diff={diff} className="mt-2" />;
}

function FileRow({ file, onRestore, busy }: { file: CheckpointFile; onRestore: (file: CheckpointFile) => void; busy: boolean }) {
  const [showDiff, setShowDiff] = useState(false);
  const name = baseName(file.path);
  return (
    <li className="py-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <span className="font-semibold text-foreground">{name}</span>
          <span className="ml-2 break-all text-footnote text-muted-foreground">{folderOf(file.path)}</span>
        </div>
        {!file.existed ? <Badge>New file</Badge> : null}
        {file.status === "unchanged" ? <Badge tone="good">Same as before</Badge> : null}
        {file.status === "unavailable" ? <Badge tone="warn">{CHECKPOINT_REASON_LABEL[file.reason ?? ""] ?? "Unavailable"}</Badge> : null}
        {file.status === "changed" ? (
          <>
            <Button size="sm" variant="secondary" aria-expanded={showDiff} aria-label={`${showDiff ? "Hide" : "Show"} diff for ${name}`} onClick={() => setShowDiff((value) => !value)}>
              {showDiff ? "Hide diff" : "Diff"}
            </Button>
            <Button size="sm" variant="secondary" aria-label={`Restore ${name}`} disabled={busy} onClick={() => onRestore(file)}>
              Restore
            </Button>
          </>
        ) : null}
      </div>
      {showDiff && file.status === "changed" ? <FileDiff id={file.id} /> : null}
    </li>
  );
}

function TurnSection({ turn, onRestore, busy }: { turn: CheckpointTurn; onRestore: (ids: number[], scope: "file" | "turn", files: CheckpointFile[]) => void; busy: boolean }) {
  const restorable = turn.files.filter((file) => file.status === "changed");
  const when = formatWhen(turn.created_at, { time: true });
  const isRollback = turn.tools.length > 0 && turn.tools.every((tool) => tool === "rollback");
  return (
    <section role="group" aria-label={`Turn ${when}`} className="rounded-lg border-hairline p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="min-w-0 flex-1 text-body font-semibold text-foreground">
          {isRollback ? "Rollback" : "Turn"} · {when}
        </h3>
        <span className="text-footnote text-muted-foreground">{turn.tools.join(", ")}</span>
        <Button size="sm" variant="secondary" disabled={busy || restorable.length === 0} onClick={() => onRestore(restorable.map((file) => file.id), "turn", restorable)}>
          Roll back turn
        </Button>
      </div>
      <ul className="mt-1 divide-y divide-border">
        {turn.files.map((file) => (
          <FileRow key={file.id} file={file} busy={busy} onRestore={(selected) => onRestore([selected.id], "file", [selected])} />
        ))}
      </ul>
    </section>
  );
}

/** Tombol "File changes" di toolbar chat dan kartu Changes inline di Session rail (15.1-e, 25c.5). Tersembunyi bila tidak ada perubahan. */
export function ChatFileChanges({
  conversationId,
  pending,
  variant = "icon",
  turnStartedAt,
  entries,
}: {
  conversationId: string | null;
  pending: boolean;
  variant?: "icon" | "card" | "footer";
  turnStartedAt?: number;
  entries?: ArtifactEntry[];
}) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["checkpoints", conversationId], queryFn: () => checkpointsApi.list(conversationId as string), enabled: Boolean(conversationId), refetchInterval: pending ? 5000 : false }); // ikut hidup selama giliran berjalan (14b.9d)
  const { refetch } = query;
  useEffect(() => {
    if (!pending && conversationId) void refetch(); // giliran baru selesai: daftar perubahan bisa bertambah
  }, [pending, conversationId, refetch]);

  const restore = useMutation({
    mutationFn: (ids: number[]) => checkpointsApi.restore(ids),
    onSuccess: async (report) => {
      if (report.skipped.length) notify.error(report.skipped.map((item) => `${item.path ? baseName(item.path) : "A file"}: ${CHECKPOINT_REASON_LABEL[item.reason] ?? item.reason}`).join("\n"));
      await queryClient.invalidateQueries({ queryKey: ["checkpoints"] });
      await queryClient.invalidateQueries({ queryKey: ["checkpoint-diff"] });
    },
    onError: () => notify.error("Couldn't restore the files. Try again."),
  });

  const turns = query.data ?? [];
  // 25c.5 (no. 17, mockup T6): daftar berkas unik terbaru per path untuk tampilan inline kartu rail.
  const uniqueFiles: CheckpointFile[] = [];
  const seenPaths = new Set<string>();
  for (const turn of turns) {
    for (const file of turn.files) {
      if (seenPaths.has(file.path)) continue;
      seenPaths.add(file.path);
      uniqueFiles.push(file);
    }
  }
  const diffTargets = variant === "card" ? uniqueFiles.slice(0, MAX_INLINE_DIFF_QUERIES) : [];
  const diffQueries = useQueries({
    queries: diffTargets.map((file) => ({
      queryKey: ["checkpoint-diff", file.id],
      queryFn: () => checkpointsApi.diff(file.id),
      enabled: Boolean(conversationId) && file.status === "changed",
      staleTime: 30_000,
      retry: false,
    })),
  });

  if (!conversationId || turns.length === 0) return null;

  const fileCount = uniqueFiles.length;
  const nameCounts = new Map<string, number>();
  for (const file of uniqueFiles) {
    const key = baseName(file.path).toLowerCase();
    nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1);
  }
  const duplicateNames = new Set(
    Array.from(nameCounts.entries())
      .filter(([, count]) => count > 1)
      .map(([name]) => name),
  );
  const diffById = new Map<number, CheckpointDiff>();
  const statsById = new Map<number, { added: number; removed: number }>();
  let totalAdded = 0;
  let totalRemoved = 0;
  diffTargets.forEach((file, index) => {
    const data = diffQueries[index]?.data;
    if (!data) return;
    diffById.set(file.id, data);
    const stats = countDiffLines(data.diff);
    statsById.set(file.id, stats);
    totalAdded += stats.added;
    totalRemoved += stats.removed;
  });
  const restorableFiles = uniqueFiles.filter((file) => file.status === "changed");

  // Footer di bawah jawaban terakhir (14b.9e): hanya giliran terbaru, dan hanya bila checkpoint-nya dibuat sesudah pesan pengguna memulai giliran ini.
  const latest = turns[0];
  const latestChanged = latest ? latest.files.filter((file) => file.status === "changed") : [];
  const footerTurn = variant === "footer" && latest && turnStartedAt !== undefined && Date.parse(latest.created_at) >= turnStartedAt - 2000 && latestChanged.length > 0 ? latest : null;
  if (variant === "footer" && !footerTurn) return null;

  const onRestore = async (ids: number[], scope: "file" | "turn", files: CheckpointFile[]) => {
    const deleted = files.filter((file) => !file.existed).length;
    const details =
      scope === "file"
        ? `${baseName(files[0]!.path)} ${files[0]!.existed ? "goes back to how it was before this turn" : "was created in this turn and is deleted"}.`
        : `${files.length} ${files.length === 1 ? "file goes" : "files go"} back to how ${files.length === 1 ? "it was" : "they were"} before this turn${deleted ? ` (${deleted} created in it will be deleted)` : ""}.`;
    const confirmed =
      scope === "file"
        ? await confirmAction(`${details} The current version is saved first, so you can undo this.`, { title: "Restore this file?", confirmLabel: "Restore", destructive: true })
        : await confirmAction(`${details} The current versions are saved first, so you can undo this.`, { title: "Roll back this turn?", confirmLabel: "Roll back", destructive: true });
    if (confirmed) await restore.mutateAsync(ids).catch(() => undefined);
  };

  const cardSummary = (
    <span className="inline-flex items-center gap-1">
      <span>{`${fileCount} ${fileCount === 1 ? "file" : "files"}`}</span>
      {(totalAdded > 0 || totalRemoved > 0) && (
        <>
          <span aria-hidden="true">·</span>
          {totalAdded > 0 && <span className="font-mono text-status-success-text">{`+${totalAdded}`}</span>}
          {totalRemoved > 0 && <span className="font-mono text-destructive-text">{`\u2212${totalRemoved}`}</span>}
        </>
      )}
    </span>
  );

  return (
    <>
      {variant === "footer" && footerTurn ? (
        <p data-turn-changes="" className="flex flex-wrap items-center gap-x-2.5 px-1 text-footnote text-muted-foreground">
          <FileDiffIcon className="icon-sm shrink-0" aria-hidden="true" />
          <span>{latestChanged.length === 1 ? "Changed 1 file" : `Changed ${latestChanged.length} files`}</span>
          <UnstyledButton type="button" onClick={() => setOpen(true)} className="cursor-pointer rounded-md px-0.5 text-accent-link hover:underline">
            View changes
          </UnstyledButton>
          <UnstyledButton
            type="button"
            disabled={restore.isPending}
            onClick={() => void onRestore(latestChanged.map((file) => file.id), "turn", latestChanged)}
            className="cursor-pointer rounded-md px-0.5 text-accent-link hover:underline disabled:opacity-50"
          >
            Roll back
          </UnstyledButton>
        </p>
      ) : variant === "card" ? (
        <InspectorCard title="Changes" icon={GitCompare} summary={cardSummary}>
          <ul className="space-y-0.5">
            {uniqueFiles.map((file) => {
              const name = baseName(file.path);
              const displayName = checkpointDisplayName(file.path, duplicateNames);
              const stats = statsById.get(file.id);
              return (
                <li key={file.id}>
                  <UnstyledButton
                    type="button"
                    title={file.path}
                    onClick={() => void openCheckpointInPreview(file, { entries, diffData: diffById.get(file.id), conversationId })}
                    className="-mx-1 flex h-6 w-[calc(100%+0.5rem)] items-center gap-2 rounded-md px-1 text-left transition-colors hover:bg-surface"
                  >
                    <FileTypeIcon name={name} className="size-4 shrink-0" />
                    <span className="min-w-0 flex-1 truncate text-footnote text-foreground">{displayName}</span>
                    {!file.existed && <Badge tone="good">New</Badge>}
                    {stats && stats.added > 0 && (
                      <span className="shrink-0 font-mono text-caption tabular-nums text-status-success-text">{`+${stats.added}`}</span>
                    )}
                    {stats && stats.removed > 0 && (
                      <span className="shrink-0 font-mono text-caption tabular-nums text-destructive-text">{`\u2212${stats.removed}`}</span>
                    )}
                  </UnstyledButton>
                </li>
              );
            })}
          </ul>
          <div className="mt-1.5 flex justify-end">
            <Button
              variant="secondary"
              size="sm"
              disabled={restore.isPending || restorableFiles.length === 0}
              onClick={() => void onRestore(restorableFiles.map((file) => file.id), "turn", restorableFiles)}
            >
              Undo all
            </Button>
          </div>
        </InspectorCard>
      ) : (
        <IconButton label="File changes" size="sm" showTooltip onClick={() => setOpen(true)}>
          <FileClock aria-hidden="true" />
        </IconButton>
      )}
      {variant !== "card" && (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
            <DialogHeader>
              <DialogTitle>File changes</DialogTitle>
              <DialogDescription>
                Files the agent changed in this conversation, newest first. Restoring puts a file back as it was before that turn; the current version is saved first, so a restore can be undone.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-3">
              {turns.map((turn) => (
                <TurnSection key={turn.id} turn={turn} busy={restore.isPending} onRestore={onRestore} />
              ))}
            </div>
            <p className="text-footnote text-muted-foreground">
              Changes made by shell commands outside your allowed folders can't be undone, and a shell command only backs up the files it names.
            </p>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
