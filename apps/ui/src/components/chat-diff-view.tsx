import { CodeView } from "@/components/code-view";
import { normalizeCodeLanguage } from "@/lib/code-block-meta";

type DiffKind = "file" | "hunk" | "add" | "remove" | "context";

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

/** Bahasa sorotan dari ekstensi berkas di header diff (`+++ b/src/x.ts`); tanpa header atau ekstensi tak dikenal = polos. */
export function diffLanguage(diff: string): string | undefined {
  const path = /^\+\+\+ (?:b\/)?(\S+)/m.exec(diff)?.[1];
  const ext = path && /\.([A-Za-z0-9]+)$/.exec(path)?.[1];
  return ext ? normalizeCodeLanguage(ext) : undefined;
}

/** Diff berkas bertema kode (14b 9.9a): dua kolom nomor, kolom tanda +/−, baris tambah/hapus berlatar; tanda tetap tampil (warna bukan satu-satunya petunjuk). */
export function ChatDiffView({ diff, className, maxHeight = "16rem", label = "Proposed changes", wrap }: { wrap?: boolean; diff: string; className?: string; maxHeight?: string | number; label?: string }) {
  return (
    <div role="group" aria-label={label}>
      <CodeView unifiedDiff variant="card" wrap={wrap} code={diff} language={diffLanguage(diff)} maxHeight={maxHeight} className={className} />
    </div>
  );
}
