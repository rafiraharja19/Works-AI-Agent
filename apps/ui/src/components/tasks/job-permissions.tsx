import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge, Checkbox, Field, QueryState, inputClass, textareaClass, useAction } from "@/components/kit";
import { envelopeApi, ENVELOPE_TOOLS, type EnvelopeInput, type EnvelopeTool, type ScheduleJob } from "@/lib/tasks-api";

const TOOL_LABEL: Record<EnvelopeTool, string> = {
  list_dir: "List folders",
  read_file: "Read files",
  search_files: "Search files",
  write_file: "Write files",
  edit: "Edit files",
  apply_patch: "Patch files",
  move_files: "Move files",
  run_shell: "Run commands",
};

/** Templat "Sort files": membaca, memindah, dan menulis ringkasan; perintah hanya `mkdir`. */
const SORT_TEMPLATE: EnvelopeInput = {
  read_folders: [],
  write_folders: [],
  tools: ["list_dir", "read_file", "move_files", "write_file", "run_shell"],
  shell_patterns: ["^mkdir "],
  max_actions: 200,
};

const lines = (text: string) => text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);

/**
 * Izin di depan untuk satu jadwal (Fase 18.5b): pemilik menyetujui SEKALI folder, tool, pola perintah, dan batas aksi. Di dalam amplop job berjalan tanpa kartu;
 * di luarnya run berhenti dan menunggu Anda. Mengubah instruksi, jadwal, mode, atau amplop mencabut persetujuan.
 */
export function JobPermissions({ job }: { job: ScheduleJob }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction({ quiet: true });
  const status = useQuery({ queryKey: ["job-envelope", job.id], queryFn: () => envelopeApi.get(job.id) });
  const [draft, setDraft] = useState<EnvelopeInput | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["job-envelope", job.id] });
  const saved = status.data?.envelope ?? null;
  const form: EnvelopeInput = draft ?? saved ?? { ...SORT_TEMPLATE, tools: [], shell_patterns: [] };
  const set = <K extends keyof EnvelopeInput>(key: K, value: EnvelopeInput[K]) => setDraft({ ...form, [key]: value });
  const toggleTool = (tool: EnvelopeTool, on: boolean) => set("tools", on ? [...form.tools, tool] : form.tools.filter((item) => item !== tool));

  return (
    <section aria-label="Permissions" className="mt-3 space-y-3 border-t border-border pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="text-body font-semibold">Permissions</h4>
        {status.data?.approved ? <Badge tone="good">Approved</Badge> : saved ? <Badge tone="warn">Waiting for your approval</Badge> : <Badge tone="neutral">Not set</Badge>}
      </div>
      <p className="text-footnote text-muted-foreground">Approve once, in advance, what this task may do. Inside these limits it runs without asking; anything else stops the run and asks you.</p>
      <QueryState query={status}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Folders it may read" hint="One folder per line.">
            <textarea className={textareaClass} value={form.read_folders.join("\n")} onChange={(e) => set("read_folders", lines(e.target.value))} spellCheck={false} placeholder="D:\Downloads" />
          </Field>
          <Field label="Folders it may change" hint="One folder per line. Never a whole drive.">
            <textarea className={textareaClass} value={form.write_folders.join("\n")} onChange={(e) => set("write_folders", lines(e.target.value))} spellCheck={false} placeholder="D:\Downloads&#10;D:\Sorted" />
          </Field>
          <fieldset className="sm:col-span-2">
            <legend className="text-body font-semibold">What it may do</legend>
            <div className="flex flex-wrap gap-x-4">
              {ENVELOPE_TOOLS.map((tool) => (
                <Checkbox key={tool} label={TOOL_LABEL[tool]} checked={form.tools.includes(tool)} onChange={(on) => toggleTool(tool, on)} />
              ))}
            </div>
          </fieldset>
          {form.tools.includes("run_shell") ? (
            <Field className="sm:col-span-2" label="Commands it may run" hint="One pattern per line (regular expression). Every part of a command must match. No network, installers, or redirection.">
              <textarea className={textareaClass} value={form.shell_patterns.join("\n")} onChange={(e) => set("shell_patterns", lines(e.target.value))} spellCheck={false} placeholder="^mkdir " />
            </Field>
          ) : null}
          <Field label="Most actions per run">
            <input className={inputClass} value={String(form.max_actions)} inputMode="numeric" onChange={(e) => set("max_actions", Math.max(1, Number.parseInt(e.target.value, 10) || 1))} />
          </Field>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => setDraft({ ...SORT_TEMPLATE, read_folders: form.read_folders, write_folders: form.write_folders })}>
            Use “Sort files” template
          </Button>
          {saved ? (
            <Button type="button" variant="secondary" disabled={busy} onClick={async () => (await run(() => envelopeApi.clear(job.id), "Permissions removed")) && (setDraft(null), await refresh())}>
              Remove permissions
            </Button>
          ) : null}
          <Button type="button" variant="secondary" disabled={busy || form.tools.length === 0} onClick={async () => (await run(() => envelopeApi.put(job.id, form), "Permissions saved. Review and approve them below.")) && (setDraft(null), await refresh())}>
            Review
          </Button>
        </div>
        {saved && status.data?.summary ? (
          <div className="rounded-lg bg-surface-2/40 p-3 text-body" data-testid="envelope-summary">
            <p>{status.data.summary}</p>
            {!status.data.approved ? (
              <div className="mt-2 flex justify-end">
                <Button type="button" variant="secondary" disabled={busy || draft !== null} onClick={async () => (await run(() => envelopeApi.approve(job.id, status.data!.hash as string), "Permissions approved")) && (await refresh())}>
                  Approve permissions
                </Button>
              </div>
            ) : null}
          </div>
        ) : null}
      </QueryState>
    </section>
  );
}
