import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge, PaneCard, QueryState, Row, inputClass, useAction } from "@/components/kit";
import { Switch } from "@/components/ui/switch";
import { apiJson } from "@/lib/api";
import { projectInstructionsApi, type InstructionFile } from "@/lib/settings-api";
import { cn } from "@/lib/utils";

const count = (value: number) => value.toLocaleString("en-US");

function FileStatus({ file, limit, total }: { file: InstructionFile; limit: number; total: number }) {
  if (file.status === "ok" && file.total_cut) return <Badge tone="warn">{`${file.name}: Cut to ${count(file.kept)} characters to fit the ${count(total)} total`}</Badge>;
  if (file.status === "ok" && file.truncated) return <Badge tone="warn">{`${file.name}: Cut at ${count(limit)} characters`}</Badge>;
  if (file.status === "ok") return <Badge tone="good">{file.name}</Badge>;
  if (file.status === "injection") return <Badge tone="bad">{file.name} refused: line {file.line} looks like an instruction aimed at Works</Badge>;
  return <Badge tone="warn">{file.name} {file.status === "too_large" ? "is too large" : "cannot be read"}</Badge>;
}

/** Isian angka yang tersimpan saat ditinggalkan atau Enter; nilai di luar batas dijepit, kosong kembali ke nilai lama. */
function LimitRow({ id, label, min, max, value, disabled, onSave }: { id: string; label: string; min: number; max: number; value: number; disabled: boolean; onSave: (next: number) => void }) {
  return (
    <Row label={label} htmlFor={id} description={`${count(min)} to ${count(max)}.`}>
      <input
        key={value}
        id={id}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        defaultValue={value}
        disabled={disabled}
        className={cn(inputClass, "w-24 tabular-nums")}
        onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
        onBlur={(event) => {
          const typed = Number(event.currentTarget.value);
          const next = event.currentTarget.value.trim() === "" || !Number.isFinite(typed) ? value : Math.min(Math.max(Math.round(typed), min), max);
          event.currentTarget.value = String(next);
          if (next !== value) onSave(next);
        }}
      />
    </Row>
  );
}

/** AGENTS.md / CLAUDE.md dari folder yang diizinkan (15.4-f): mati bawaan, dipindai injeksi setiap kali dibaca. */
export function ProjectInstructionsCard() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["project-instructions"], queryFn: projectInstructionsApi.get });
  const { busy, run } = useAction();
  const folders = (query.data?.folders ?? []).filter((folder) => folder.files.length > 0);
  const limit = query.data?.max_folders ?? 3;
  const chars = query.data?.max_chars ?? 4000;
  const total = query.data?.total_chars ?? 32000;
  const save = async (change: { instruction_chars?: number; instruction_folders?: number }) =>
    (await run(() => apiJson("/api/ui-settings", { method: "PUT", json: change }), "Saved")) &&
    (await Promise.all([queryClient.invalidateQueries({ queryKey: ["project-instructions"] }), queryClient.invalidateQueries({ queryKey: ["ui-settings"] })]));
  const on = (query.data?.folders ?? []).filter((folder) => folder.enabled).length;

  return (
    <PaneCard title="Project instructions">
      <QueryState query={query}>
        <p className="mx-5 py-[9px] text-footnote leading-[1.45] text-muted-foreground">
          If an allowed folder has an AGENTS.md or CLAUDE.md, Works can add it to every chat. It is off until you turn it on per folder, and a file that tries to steer Works is refused.
        </p>
        <LimitRow id="instruction-chars" label="Characters per file" min={500} max={16000} value={chars} disabled={busy} onSave={(next) => void save({ instruction_chars: next })} />
        <LimitRow id="instruction-folders" label="Folders" min={1} max={8} value={limit} disabled={busy} onSave={(next) => void save({ instruction_folders: next })} />
        {folders.length === 0 ? (
          <p className="mx-5 border-t border-border py-[9px] text-callout text-muted-foreground">None of your allowed folders has an AGENTS.md or CLAUDE.md in its top level.</p>
        ) : (
          <ul>
            {folders.map((folder) => {
              const usable = folder.files.some((file) => file.status === "ok");
              return (
                <li key={folder.path}>
                  <div className="mx-5 border-t border-border py-[9px]">
                    <p className="break-all font-mono text-footnote text-foreground">{folder.path}</p>
                    <p className="mt-1 flex flex-wrap gap-2">
                      {folder.files.map((file) => (
                        <FileStatus key={file.name} file={file} limit={chars} total={total} />
                      ))}
                    </p>
                  </div>
                  <Row label="Add to the prompt">
                    <Switch
                      aria-label="Add to the prompt"
                      checked={folder.enabled}
                      disabled={busy || (!folder.enabled && (!usable || on >= limit))}
                      onCheckedChange={async (enabled) => (await run(() => projectInstructionsApi.set(folder.path, enabled), enabled ? "Project instructions on" : "Project instructions off")) && (await queryClient.invalidateQueries({ queryKey: ["project-instructions"] }))}
                    />
                  </Row>
                </li>
              );
            })}
          </ul>
        )}
        {on > limit ? (
          <p role="status" className="mx-5 border-t border-border py-[9px] text-footnote text-warning">
            {on} folders are on, more than the limit of {limit}. They stay on; turn some off before adding another.
          </p>
        ) : null}
        <p className="mx-5 border-t border-border py-[9px] text-footnote text-muted-foreground">
          {on <= limit ? `Folders on: ${on} of ${limit}. ` : ""}They never override safety rules or approvals.
        </p>
      </QueryState>
    </PaneCard>
  );
}
