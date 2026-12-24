import { useId, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge, Checkbox, FormRow, PaneCard, PaneHeading, Row, pageInput, pageTextarea, useAction } from "@/components/kit";
import { PathPicker } from "@/components/ui/path-picker";
import { PaneBlock, PaneNote, PaneQuery } from "@/components/settings/pane-form";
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

/** Isian "tambah folder" (L3.13a): Browse atau ketik lalu Enter/blur menambahkan satu baris ke daftar; persetujuan tetap lewat Review dan Approve. */
function AddFolder({ label, onAdd }: { label: string; onAdd: (path: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <PathPicker
      mode="folder"
      aria-label={label}
      value={value}
      onChange={setValue}
      onCommit={(picked) => {
        if (picked.trim()) onAdd(picked.trim());
        setValue("");
      }}
      placeholder="Add a folder"
    />
  );
}

/**
 * Izin di depan untuk satu jadwal (Fase 18.5b): pemilik menyetujui SEKALI folder, tool, pola perintah, dan batas aksi. Di dalam amplop job berjalan tanpa kartu;
 * di luarnya run berhenti dan menunggu Anda. Mengubah instruksi, jadwal, mode, atau amplop mencabut persetujuan.
 */
export function JobPermissions({ job }: { job: ScheduleJob }) {
  const uid = useId();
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
    <div role="group" aria-label="Permissions" className="pane-group">
      <PaneHeading>
        Permissions{" "}
        {status.data?.approved ? <Badge tone="good">Approved</Badge> : saved ? <Badge tone="warn">Waiting for your approval</Badge> : <Badge tone="neutral">Not set</Badge>}
      </PaneHeading>
      <PaneCard>
        <PaneNote>Approve once, in advance, what this task may do. Inside these limits it runs without asking; anything else stops the run and asks you.</PaneNote>
        <PaneQuery query={status}>
          <FormRow label="Folders it may read" description="One folder per line." htmlFor={`${uid}-read`}>
            <textarea id={`${uid}-read`} className={pageTextarea} value={form.read_folders.join("\n")} onChange={(e) => set("read_folders", lines(e.target.value))} spellCheck={false} placeholder="D:\Downloads" />
            <AddFolder label="Add a folder it may read" onAdd={(path) => set("read_folders", [...form.read_folders, path])} />
          </FormRow>
          <FormRow label="Folders it may change" description="One folder per line. Never a whole drive." htmlFor={`${uid}-write`}>
            <textarea id={`${uid}-write`} className={pageTextarea} value={form.write_folders.join("\n")} onChange={(e) => set("write_folders", lines(e.target.value))} spellCheck={false} placeholder="D:\Downloads&#10;D:\Sorted" />
            <AddFolder label="Add a folder it may change" onAdd={(path) => set("write_folders", [...form.write_folders, path])} />
          </FormRow>
          <PaneBlock>
            <fieldset>
              <legend className="mb-1 text-callout text-foreground">What it may do</legend>
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {ENVELOPE_TOOLS.map((tool) => (
                  <Checkbox key={tool} label={TOOL_LABEL[tool]} checked={form.tools.includes(tool)} onChange={(on) => toggleTool(tool, on)} />
                ))}
              </div>
            </fieldset>
          </PaneBlock>
          {form.tools.includes("run_shell") ? (
            <FormRow label="Commands it may run" description="One pattern per line (regular expression). Every part of a command must match. No network, installers, or redirection." htmlFor={`${uid}-shell`}>
              <textarea id={`${uid}-shell`} className={pageTextarea} value={form.shell_patterns.join("\n")} onChange={(e) => set("shell_patterns", lines(e.target.value))} spellCheck={false} placeholder="^mkdir " />
            </FormRow>
          ) : null}
          <Row label="Most actions per run" htmlFor={`${uid}-max`}>
            <input id={`${uid}-max`} className={`${pageInput} w-24 text-right`} value={String(form.max_actions)} inputMode="numeric" onChange={(e) => set("max_actions", Math.max(1, Number.parseInt(e.target.value, 10) || 1))} />
          </Row>
          <PaneBlock className="flex flex-wrap justify-end gap-2">
            <Button type="button" size={28} variant="secondary" onClick={() => setDraft({ ...SORT_TEMPLATE, read_folders: form.read_folders, write_folders: form.write_folders })}>
              Use “Sort files” template
            </Button>
            {saved ? (
              <Button type="button" size={28} variant="secondary" disabled={busy} onClick={async () => (await run(() => envelopeApi.clear(job.id), "Permissions removed")) && (setDraft(null), await refresh())}>
                Remove permissions
              </Button>
            ) : null}
            <Button type="button" size={28} variant="secondary" disabled={busy || form.tools.length === 0} onClick={async () => (await run(() => envelopeApi.put(job.id, form), "Permissions saved. Review and approve them below.")) && (setDraft(null), await refresh())}>
              Review
            </Button>
          </PaneBlock>
          {saved && status.data?.summary ? (
            <PaneBlock>
              <div data-testid="envelope-summary" className="text-callout">
                <p>{status.data.summary}</p>
                {!status.data.approved ? (
                  <div className="mt-2 flex justify-end">
                    <Button type="button" size={28} variant="secondary" disabled={busy || draft !== null} onClick={async () => (await run(() => envelopeApi.approve(job.id, status.data!.hash as string), "Permissions approved")) && (await refresh())}>
                      Approve permissions
                    </Button>
                  </div>
                ) : null}
              </div>
            </PaneBlock>
          ) : null}
        </PaneQuery>
      </PaneCard>
    </div>
  );
}
