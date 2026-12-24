import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge, PaneCard, QueryState, Row, useAction } from "@/components/kit";
import { Switch } from "@/components/ui/switch";
import { projectInstructionsApi, type InstructionFile } from "@/lib/settings-api";

function FileStatus({ file }: { file: InstructionFile }) {
  if (file.status === "ok") return <Badge tone="good">{file.name}{file.truncated ? " (cut to fit)" : ""}</Badge>;
  if (file.status === "injection") return <Badge tone="bad">{file.name} refused: line {file.line} looks like an instruction aimed at Works</Badge>;
  return <Badge tone="warn">{file.name} {file.status === "too_large" ? "is too large" : "cannot be read"}</Badge>;
}

/** AGENTS.md / CLAUDE.md dari folder yang diizinkan (15.4-f): mati bawaan, dipindai injeksi setiap kali dibaca. */
export function ProjectInstructionsCard() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["project-instructions"], queryFn: projectInstructionsApi.get });
  const { busy, run } = useAction();
  const folders = (query.data?.folders ?? []).filter((folder) => folder.files.length > 0);
  const limit = query.data?.max_folders ?? 3;
  const on = (query.data?.folders ?? []).filter((folder) => folder.enabled).length;

  return (
    <PaneCard title="Project instructions">
      <QueryState query={query}>
        <p className="border-t-[0.5px] border-border px-3.5 py-[9px] text-footnote leading-[1.45] text-muted-foreground">
          If an allowed folder has an AGENTS.md or CLAUDE.md, Works can add it to every chat. It is off until you turn it on per folder, and a file that tries to steer Works is refused.
        </p>
        {folders.length === 0 ? (
          <p className="border-t-[0.5px] border-border px-3.5 py-[9px] text-callout text-muted-foreground">None of your allowed folders has an AGENTS.md or CLAUDE.md in its top level.</p>
        ) : (
          <ul>
            {folders.map((folder) => {
              const usable = folder.files.some((file) => file.status === "ok");
              return (
                <li key={folder.path}>
                  <div className="border-t-[0.5px] border-border px-3.5 py-[9px]">
                    <p className="break-all font-mono text-footnote text-foreground">{folder.path}</p>
                    <p className="mt-1 flex flex-wrap gap-2">
                      {folder.files.map((file) => (
                        <FileStatus key={file.name} file={file} />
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
          {on} of {limit} folders on. They never override safety rules or approvals.
        </p>
      </QueryState>
    </PaneCard>
  );
}
