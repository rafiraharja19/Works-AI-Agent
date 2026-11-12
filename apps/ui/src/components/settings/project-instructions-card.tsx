import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge, Card, QueryState, useAction } from "@/components/kit";
import { SwitchRow } from "@/components/ui/switch";
import { projectInstructionsApi, type InstructionFile } from "@/lib/settings-api";

function FileStatus({ file }: { file: InstructionFile }) {
  if (file.status === "ok") return <Badge tone="good">{file.name}{file.truncated ? " (cut to fit)" : ""}</Badge>;
  if (file.status === "injection") return <Badge tone="bad">{file.name} refused: line {file.line} looks like an instruction aimed at the assistant</Badge>;
  return <Badge tone="warn">{file.name} {file.status === "too_large" ? "is too large" : "cannot be read"}</Badge>;
}

/** AGENTS.md / CLAUDE.md dari folder yang diizinkan (15.4-f): mati bawaan, dipindai injeksi setiap kali dibaca. */
export function ProjectInstructionsCard() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["project-instructions"], queryFn: projectInstructionsApi.get });
  const { busy, run } = useAction();
  const folders = (query.data?.folders ?? []).filter((folder) => folder.files.length > 0);

  return (
    <Card
      title="Project instructions"
      description="If an allowed folder has an AGENTS.md or CLAUDE.md, Works can add it to every chat. It is off until you turn it on per folder, and a file that tries to steer the assistant is refused."
    >
      <QueryState query={query}>
        {folders.length === 0 ? (
          <p className="text-body text-muted-foreground">None of your allowed folders has an AGENTS.md or CLAUDE.md in its top level.</p>
        ) : (
          <ul className="divide-y divide-border">
            {folders.map((folder) => {
              const usable = folder.files.some((file) => file.status === "ok");
              return (
                <li key={folder.path} className="py-3 first:pt-0">
                  <p className="break-all font-mono text-body">{folder.path}</p>
                  <p className="mt-1 flex flex-wrap gap-2">
                    {folder.files.map((file) => (
                      <FileStatus key={file.name} file={file} />
                    ))}
                  </p>
                  <div className="mt-2">
                    <SwitchRow
                      label="Add to the prompt"
                      checked={folder.enabled}
                      disabled={busy || (!usable && !folder.enabled)}
                      onCheckedChange={async (enabled) => (await run(() => projectInstructionsApi.set(folder.path, enabled), enabled ? "Project instructions on" : "Project instructions off")) && (await queryClient.invalidateQueries({ queryKey: ["project-instructions"] }))}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-3 text-footnote text-muted-foreground">Up to {query.data?.max_folders ?? 3} folders. They never override safety rules or approvals.</p>
      </QueryState>
    </Card>
  );
}
