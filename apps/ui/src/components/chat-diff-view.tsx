import { cn } from "@/lib/utils";

type DiffKind = "file" | "hunk" | "add" | "remove" | "context";

const KIND_CLASS: Record<DiffKind, string> = {
  file: "font-semibold text-foreground",
  hunk: "text-muted-foreground",
  add: "bg-success/10 text-success-text",
  remove: "bg-destructive/10 text-destructive-text",
  context: "text-foreground",
};

/** Klasifikasi baris unified diff. Header file = `--- ` + `+++ ` + `@@` berurutan; `---`/`+++` di badan hunk tetap baris hapus/tambah. */
export function classifyDiffLines(diff: string): Array<{ kind: DiffKind; text: string }> {
  const lines = diff.replace(/\r\n/g, "\n").split("\n");
  if (lines.at(-1) === "") lines.pop();
  return lines.map((text, index) => {
    if (text.startsWith("--- ") && lines[index + 1]?.startsWith("+++ ") && lines[index + 2]?.startsWith("@@")) return { kind: "file", text };
    if (text.startsWith("+++ ") && lines[index - 1]?.startsWith("--- ") && lines[index + 1]?.startsWith("@@")) return { kind: "file", text };
    if (text.startsWith("@@")) return { kind: "hunk", text };
    if (text.startsWith("+")) return { kind: "add", text };
    if (text.startsWith("-")) return { kind: "remove", text };
    return { kind: "context", text };
  });
}

/** Kartu diff pada persetujuan edit: baris tambah/hapus berwarna, tetapi tanda + dan - tetap tampil (warna bukan satu-satunya petunjuk). */
export function ChatDiffView({ diff, className }: { diff: string; className?: string }) {
  return (
    <div role="group" aria-label="Proposed changes" className={cn("max-h-64 overflow-auto rounded-lg border border-border bg-surface-2/30 py-1 font-mono text-footnote leading-5", className)}>
      {classifyDiffLines(diff).map((line, index) => (
        <div key={index} data-diff={line.kind} className={cn("whitespace-pre px-3", KIND_CLASS[line.kind])}>
          {line.text || " "}
        </div>
      ))}
    </div>
  );
}
