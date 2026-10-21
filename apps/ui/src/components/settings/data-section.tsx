import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { backupsApi, budgetApi } from "@/lib/settings-api";
import { formatSize } from "@/lib/upload-limits";
import { Card, Empty, Field, QueryState, inputClass, useAction } from "@/components/kit";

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
          <Button type="submit" disabled={busy || invalid || value === null}>
            Save
          </Button>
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
                  <p className="break-all font-mono text-sm">{backup.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {new Date(backup.created_at).toLocaleString()} · {formatSize(backup.size)}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={async () => {
                    if (window.confirm(`Delete ${backup.name}?`) && (await run(() => backupsApi.remove(backup.name), "Backup deleted"))) await refresh();
                  }}
                >
                  Delete
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No backups yet.</Empty>
        )}
        {query.data ? <p className="mt-3 break-all text-xs text-muted-foreground">Saved in: {query.data.folder}</p> : null}
      </QueryState>
    </Card>
  );
}

export function DataSection() {
  return (
    <div className="flex flex-col gap-4">
      <BudgetCard />
      <BackupCard />
    </div>
  );
}
