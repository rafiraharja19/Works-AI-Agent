import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { backupsApi, retentionApi, type RetentionSettings } from "@/lib/settings-api";
import { formatSize } from "@/lib/upload-limits";
import { PaneCard, Row, useAction } from "@/components/kit";
import { PaneBlock, PaneNote, PaneQuery, paneNumber } from "@/components/settings/pane-form";
import { Archive, DatabaseBackup } from "lucide-react";
import { ChatArchiveDialog } from "@/components/chat-archive-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { restoreApi, type RestoreSummary } from "@/lib/knowledge-api";
import { MemoryUpkeepCard } from "@/components/settings/memory-upkeep-card";
import { confirmAction } from "@/lib/confirm";
import { formatWhen } from "@/lib/format-when";

const RETENTION_FIELDS: { key: keyof RetentionSettings; label: string; hint: string; min: number; max: number; advanced?: boolean }[] = [
  { key: "log_days", label: "Keep history for (days)", hint: "Notifications, job runs, subagent runs and usage records older than this are deleted.", min: 31, max: 3650 },
  { key: "audit_days", label: "Keep audit log for (days)", hint: "The audit log is append-only; only entries older than this are removed.", min: 30, max: 3650, advanced: true },
  { key: "backups_keep", label: "Backups to keep", hint: "Older backups (including automatic ones made before updates) are deleted.", min: 1, max: 100 },
  { key: "tool_versions_keep", label: "Old tool versions to keep", hint: "Per tool, besides the active version.", min: 0, max: 20, advanced: true },
];

function RetentionCard() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["retention"], queryFn: retentionApi.get });
  const { busy, run } = useAction();
  const [draft, setDraft] = useState<Partial<Record<keyof RetentionSettings, string>>>({});
  const [report, setReport] = useState<string | null>(null);
  const [advanced, setAdvanced] = useState(false);
  const values = RETENTION_FIELDS.map((field) => {
    const text = draft[field.key] ?? String(query.data?.[field.key] ?? "");
    const number = Number(text);
    return { field, text, number, invalid: !Number.isInteger(number) || number < field.min || number > field.max };
  });
  const changed = RETENTION_FIELDS.some((field) => draft[field.key] !== undefined);
  const invalid = values.some((item) => item.invalid);

  const renderRow = (item: (typeof values)[number]) => (
    <Row key={item.field.key} label={item.field.label} htmlFor={`retention-${item.field.key}`} description={item.invalid ? `Enter a whole number from ${item.field.min} to ${item.field.max}.` : item.field.hint}>
      <input id={`retention-${item.field.key}`} className={paneNumber} value={item.text} inputMode="numeric" onChange={(event) => setDraft((current) => ({ ...current, [item.field.key]: event.target.value }))} />
    </Row>
  );

  return (
    <PaneCard title="Data cleanup">
      <PaneNote>Works removes old history automatically when it starts and once a day. Your conversations, memories and skills are never removed by this.</PaneNote>
      <PaneQuery query={query}>
        <form
          
          onSubmit={async (event) => {
            event.preventDefault();
            const changes = Object.fromEntries(values.filter((item) => draft[item.field.key] !== undefined).map((item) => [item.field.key, item.number]));
            if (await run(() => retentionApi.save(changes), "Cleanup settings saved")) {
              setDraft({});
              await queryClient.invalidateQueries({ queryKey: ["retention"] });
            }
          }}
        >
          {values.filter((item) => !item.field.advanced).map(renderRow)}
          <PaneBlock>
            <Button size={24} type="button" variant="secondary" aria-expanded={advanced} aria-controls="retention-advanced" onClick={() => setAdvanced((open) => !open)}>
              Advanced
            </Button>
          </PaneBlock>
          {advanced ? <div id="retention-advanced">{values.filter((item) => item.field.advanced).map(renderRow)}</div> : null}
          <PaneBlock className="flex flex-wrap items-center gap-2">
            <Button size={24} type="submit" variant="secondary" disabled={busy || invalid || !changed}>
              Save
            </Button>
            <Button size={24}
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={async () => {
                let result: Awaited<ReturnType<typeof retentionApi.pruneNow>> | null = null;
                if (await run(async () => { result = await retentionApi.pruneNow(); })) {
                  const done = result as Awaited<ReturnType<typeof retentionApi.pruneNow>> | null;
                  const rows = Object.values(done?.tables ?? {}).reduce((sum, count) => sum + count, 0);
                  setReport(`Removed ${rows} old records, ${done?.backups ?? 0} old backups and ${(done?.tool_versions?.tools ?? 0) + (done?.tool_versions?.deps ?? 0)} old tool folders.`);
                }
              }}
            >
              Clean up now
            </Button>
          </PaneBlock>
          {report ? <PaneNote role="status">{report}</PaneNote> : null}
        </form>
      </PaneQuery>
    </PaneCard>
  );
}

function BackupCard() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["backups"], queryFn: backupsApi.list });
  const { busy, run } = useAction();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["backups"] });
  const [restored, setRestored] = useState<RestoreSummary | null>(null);

  async function restore(name: string) {
    const ok = (await confirmAction(
      `This REPLACES your current conversations, memories, schedules and settings with the ones in ${name}. ` +
        "A safety copy of what you have now is saved first, so you can undo it. API keys on this computer are kept.\n\nFinish or stop running tasks before continuing.",
      { title: "Restore backup?", confirmLabel: "Restore", destructive: true },
    ));
    if (!ok) return;
    let summary: RestoreSummary | null = null;
    if (await run(async () => { summary = await restoreApi.restore(name); })) {
      setRestored(summary);
      await refresh();
      await queryClient.invalidateQueries();
    }
  }

  return (
    <PaneCard
      title="Backups"
      actions={
        <Button variant="primary" size={24} disabled={busy} onClick={async () => (await run(() => backupsApi.create(), "Backup created")) && (await refresh())}>
          {busy ? "Working…" : "Back up now"}
        </Button>
      }
    >
      <PaneNote>A consistent copy of your conversations, memories, schedules, and settings. API keys are never included, so enter them again after restoring.</PaneNote>
      <PaneQuery query={query}>
        {query.data && query.data.backups.length > 0 ? (
          <>
            {query.data.backups.map((backup) => (
              <Row key={backup.name} label={<span className="break-all font-mono">{backup.name}</span>} description={`${formatWhen(backup.created_at, { time: true })} · ${formatSize(backup.size)}`}>
                <Button size={24} variant="secondary" disabled={busy} onClick={() => void restore(backup.name)}>
                  Restore
                </Button>
                <Button
                  size={24}
                  variant="secondary"
                  disabled={busy}
                  onClick={async () => {
                    if ((await confirmAction(`${backup.name} is deleted permanently.`, { title: "Delete backup?", confirmLabel: "Delete", destructive: true })) && (await run(() => backupsApi.remove(backup.name), "Backup deleted"))) await refresh();
                  }}
                >
                  Delete
                </Button>
              </Row>
            ))}
          </>
        ) : (
          <EmptyState icon={DatabaseBackup}>No backups yet.</EmptyState>
        )}
        {restored ? (
          <PaneNote role="status" className="text-success-text">
            Restored {restored.conversations} conversations and {restored.messages} messages. Your previous data was saved as {restored.safety_copy}. Please restart Works so every part of the app picks up the restored data.
            {restored.skipped_folders?.length ? (
              <span className="mt-1 block break-all">
                These folders were not allowed before the restore, so they were not turned back on: {restored.skipped_folders.join(", ")}. Add them again if you still need them.
              </span>
            ) : null}
          </PaneNote>
        ) : null}
        {query.data ? <PaneNote className="break-all">Saved in: {query.data.folder}</PaneNote> : null}
      </PaneQuery>
    </PaneCard>
  );
}

/** "Archived chats" (pindah dari menu New chat di sidebar, G1): daftar, pulihkan, dan hapus percakapan terarsip. */
function ArchivedChatsCard() {
  const [open, setOpen] = useState(false);
  return (
    <PaneCard title="Archived chats">
      <Row label="Archived chats" description="Restore or permanently delete conversations you archived.">
        <Button size={24} type="button" variant="secondary" onClick={() => setOpen(true)}>
          <Archive className="icon-md" aria-hidden="true" />
          Open archived chats
        </Button>
      </Row>
      <ChatArchiveDialog open={open} onOpenChange={setOpen} />
    </PaneCard>
  );
}

export function DataSection() {
  return (
    <div className="flex flex-col gap-4">
      <RetentionCard />
      <MemoryUpkeepCard />
      <ArchivedChatsCard />
      <BackupCard />
    </div>
  );
}
