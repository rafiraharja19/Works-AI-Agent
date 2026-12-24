import { useMemo } from "react";
import { ChatMarkdown } from "@/components/chat-markdown";
import { CodeView } from "@/components/code-view";
import { normalizeCodeLanguage } from "@/lib/code-block-meta";
import { MAX_CELLS, parseNotebook, type NotebookOutput } from "@/lib/notebook";
import { useShowLineNumbers } from "@/lib/use-code-theme";

const ERRORS = {
  too_large: "This notebook is too large to show. Download it to open it elsewhere.",
  invalid: "This notebook could not be read because the file is not valid JSON.",
  unsupported: "This notebook uses an older format that cannot be shown here.",
} as const;

function Output({ output }: { output: NotebookOutput }) {
  const base = "border-t-[0.5px] border-border px-3 py-2";
  if (output.kind === "image") {
    // Hanya PNG/JPEG base64 yang sudah divalidasi parser; data: URL diizinkan CSP untuk img.
    return (
      <div className={base}>
        <img src={`data:${output.mime};base64,${output.data}`} alt="Notebook output" className="max-h-96 max-w-full rounded" />
      </div>
    );
  }
  if (output.kind === "hidden") {
    return <p data-notebook-hidden="" className={`${base} bg-warning-bg text-footnote text-warning-text`}>{output.reason}</p>;
  }
  const tone = output.kind === "error" ? "bg-destructive-bg text-destructive-text" : output.stderr ? "text-warning-text" : "text-foreground";
  return <div className={`${base} m-0 whitespace-pre-wrap break-words text-footnote ${tone}`} style={{ fontFamily: "var(--font-code)" }}>{output.text}</div>;
}

/** Viewer notebook (34.10b): baca-saja, tanpa kernel. Output HTML/JS/SVG/widget tidak pernah dirender (lihat lib/notebook.ts). */
export function ChatNotebookPreview({ text, name }: { text: string | undefined; name: string }) {
  const result = useMemo(() => (text === undefined ? ({ ok: false, error: "too_large" } as const) : parseNotebook(text)), [text]);
  const showLineNumbers = useShowLineNumbers();
  if (!result.ok) return <p role="alert" className="p-6 text-center text-body text-muted-foreground">{ERRORS[result.error]}</p>;
  const { notebook } = result;
  const language = normalizeCodeLanguage(notebook.language);
  return (
    <div data-notebook-preview="" className="mx-auto w-full max-w-(--chat-column-width) space-y-3">
      {notebook.cells.map((cell, index) =>
        cell.type === "markdown" ? (
          <article key={index} className="rounded-lg border-hairline bg-background p-4">
            <ChatMarkdown fileLinks={false} text={cell.source} />
          </article>
        ) : (
          <div key={index} className="overflow-hidden rounded-lg border-hairline bg-background">
            <div className="flex items-start gap-2">
              <span aria-hidden="true" className="w-12 shrink-0 select-none px-2 pt-2 text-right text-footnote tabular-nums text-muted-foreground">
                {cell.type === "code" ? `[${cell.count ?? " "}]` : ""}
              </span>
              <CodeView
                code={cell.source.replace(/\n$/, "")}
                language={cell.type === "code" ? language : "text"}
                lineNumbers={showLineNumbers}
                wrap
                label={`${name} cell ${index + 1}`}
                className="min-w-0 flex-1"
              />
            </div>
            {cell.outputs.map((output, outputIndex) => <Output key={outputIndex} output={output} />)}
          </div>
        ),
      )}
      <p className="text-footnote text-muted-foreground">
        {notebook.totalCells > MAX_CELLS
          ? `Read-only view. Works does not run notebooks. Showing the first ${MAX_CELLS} of ${notebook.totalCells.toLocaleString("en-US")} cells.`
          : "Read-only view. Works does not run notebooks."}
      </p>
    </div>
  );
}
