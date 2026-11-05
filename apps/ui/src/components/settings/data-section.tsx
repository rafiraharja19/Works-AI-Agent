import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { backupsApi, budgetApi, retentionApi, type RetentionSettings } from "@/lib/settings-api";
import { formatSize } from "@/lib/upload-limits";
import { Card, Field, QueryState, inputClass, useAction } from "@/components/kit";
import { Archive, DatabaseBackup } from "lucide-react";
import { ChatArchiveDialog } from "@/components/chat-archive-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { restoreApi, type RestoreSummary } from "@/lib/knowledge-api";
import { MemoryUpkeepCard } from "@/components/settings/memory-upkeep-card";
import { confirmAction } from "@/lib/confirm";

function BudgetCard() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["budget"], queryFn: budgetApi.get });
  const { busy, run } = useAction();
  const [value, setValue] = useState<string | null>(null);
  const shown = value ?? String(query.data?.max_tokens_per_task ?? 0);
  const parsed = Number(shown);
  const invalid = !Number.isInteger(parsed) || parsed < 0 || parsed > 50_000_000;

  return (
    <Card title="Token budget" description="Stops a task between tool steps once the tokens reported by the provider reach this number. It protects you from a task that loops and burns paid quota.">
      <QueryState query={query}>
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={async (event) => {
            event.preventDefault();
            if (await run(() => budgetApi.save(parsed), parsed === 0 ? "Token budget removed" : "Token budget saved")) {
              setValue(null);
              await queryClient.invalidateQueries({ queryKey: ["budget"] });
            }
          }}
        >
          <Field label="Tokens per task" hint="0 = no limit. Providers that do not report token usage are not counted." className="flex-1 basis-56">
            <input className={inputClass} value={shown} onChange={(e) => setValue(e.target.value)} inputMode="numeric" />
          </Field>
          <Button type="submit" variant="secondary" disabled={busy || invalid || value === null}>
            Save
          </Button>
        </form>
      </QueryState>
    </Card>
  );
}

const RETENTION_FIELDS: { key: keyof RetentionSettings; label: string; hint: string; min: number; max: number }[] = [
  { key: "log_days", label: "Keep history for (days)", hint: "Notifications, job runs, subagent runs and usage records older than this are deleted.", min: 7, max: 3650 },
  { key: "audit_days", label: "Keep audit log for (days)", hint: "The audit log is append-only; only entries older than this are removed.", min: 30, max: 3650 },
  { key: "backups_keep", label: "Backups to keep", hint: "Older backups (including automatic ones made before updates) are deleted.", min: 1, max: 100 },
  { key: "tool_versions_keep", label: "Old tool versions to keep", hint: "Per tool, besides the active version.", min: 0, max: 20 },
];

function RetentionCard() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["retention"], queryFn: retentionApi.get });
  const { busy, run } = useAction();
  const [draft, setDraft] = useState<Partial<Record<keyof RetentionSettings, string>>>({});
  const [report, setReport] = useState<string | null>(null);
  const values = RETENTION_FIELDS.map((field) => {
    const text = draft[field.key] ?? String(query.data?.[field.key] ?? "");
    const number = Number(text);
    return { field, text, number, invalid: !Number.isInteger(number) || number < field.min || number > field.max };
  });
  const changed = RETENTION_FIELDS.some((field) => draft[field.key] !== undefined);
  const invalid = values.some((item) => item.invalid);

  return (
    <Card title="Data cleanup" description="Works removes old history automatically when it starts and once a day. Your conversations, memories and skills are never removed by this.">
      <QueryState query={query}>
        <form
          className="grid gap-3 sm:grid-cols-2"
          onSubmit={async (event) => {
            event.preventDefault();
            const changes = Object.fromEntries(values.filter((item) => draft[item.field.key] !== undefined).map((item) => [item.field.key, item.number]));
            if (await run(() => retentionApi.save(changes), "Cleanup settings saved")) {
              setDraft({});
              await queryClient.invalidateQueries({ queryKey: ["retention"] });
            }
          }}
        >
          {values.map((item) => (
            <Field key={item.field.key} label={item.field.label} hint={item.invalid ? `Enter a whole number from ${item.field.min} to ${item.field.max}.` : item.field.hint}>
              <input className={inputClass} value={item.text} inputMode="numeric" onChange={(event) => setDraft((current) => ({ ...current, [item.field.key]: event.target.value }))} />
            </Field>
          ))}
          <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
            <Button type="submit" variant="secondary" disabled={busy || invalid || !changed}>
              Save
            </Button>
            <Button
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
          </div>
          {report ? <p role="status" className="text-body text-muted-foreground sm:col-span-2">{report}</p> : null}
        </form>
      </QueryState>
    </Card>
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
    <Card
      title="Backups"
      description="A consistent copy of your conversations, memories, schedules, and settings. API keys are never included, so enter them again after restoring."
      actions={
        <Button size="sm" disabled={busy} onClick={async () => (await run(() => backupsApi.create(), "Backup created")) && (await refresh())}>
          {busy ? "Working…" : "Back up now"}
        </Button>
      }
    >
      <QueryState query={query}>
        {query.data && query.data.backups.length > 0 ? (
          <ul className="divide-y divide-border">
            {query.data.backups.map((backup) => (
              <li key={backup.name} className="flex flex-wrap items-center gap-2 py-3 first:pt-0">
                <div className="min-w-0 flex-1 basis-48">
                  <p className="break-all font-mono text-body">{backup.name}</p>
                  <p className="text-footnote text-muted-foreground">
                    {new Date(backup.created_at).toLocaleString()} · {formatSize(backup.size)}
                  </p>
                </div>
                <Button size="sm" variant="secondary" disabled={busy} onClick={() => void restore(backup.name)}>
                  Restore
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={async () => {
                    if ((await confirmAction(`${backup.name} is deleted permanently.`, { title: "Delete backup?", confirmLabel: "Delete", destructive: true })) && (await run(() => backupsApi.remove(backup.name), "Backup deleted"))) await refresh();
                  }}
                >
                  Delete
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={DatabaseBackup}>No backups yet.</EmptyState>
        )}
        {restored ? (
          <p role="status" className="mt-3 rounded-md border border-success/40 bg-success-bg p-2 text-body">
            Restored {restored.conversations} conversations and {restored.messages} messages. Your previous data was saved as {restored.safety_copy}. Please restart Works so every part of the app picks up the restored data.
          </p>
        ) : null}
        {query.data ? <p className="mt-3 break-all text-footnote text-muted-foreground">Saved in: {query.data.folder}</p> : null}
      </QueryState>
    </Card>
  );
}

/** "Archived chats" (pindah dari menu New chat di sidebar, G1): daftar, pulihkan, dan hapus percakapan terarsip. */
function ArchivedChatsCard() {
  const [open, setOpen] = useState(false);
  return (
    <Card title="Archived chats" description="Restore or permanently delete conversations you archived.">
      <Button type="button" variant="secondary" onClick={() => setOpen(true)}>
        <Archive className="icon-md" aria-hidden="true" />
        Open archived chats
      </Button>
      <ChatArchiveDialog open={open} onOpenChange={setOpen} />
    </Card>
  );
}

export function DataSection() {
  return (
    <div className="flex flex-col gap-4">
      <BudgetCard />
      <RetentionCard />
      <MemoryUpkeepCard />
      <ArchivedChatsCard />
      <BackupCard />
    </div>
  );
}
