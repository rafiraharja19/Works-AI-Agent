import { memo, useMemo, useRef, useState } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { MathCode } from "@/components/math-code";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { mathKindOf } from "@/lib/math-render";
import { Check, ChevronDown, Copy, Download, Loader2 } from "lucide-react";
import { notify } from "@/lib/notify";
import { downloadBlob, downloadTextFile } from "@/lib/download-file";
import { ExportRequestError, fetchDocumentExport } from "@/lib/chat-sse";
import { collectTitledFiles } from "@/lib/code-block-meta";
import {
  isBlockCode,
  normalizeMathDelimiters,
  parseFenceLanguage,
} from "@/components/chat-markdown";
import { CodeBlock } from "@/components/chat-code-block";
import { setChatPrefill } from "@/lib/chat-store";
import "katex/dist/katex.min.css";

const DOCUMENT_MARKDOWN_PLUGINS = [remarkGfm, remarkMath];

type DocumentArtifactData = { title?: string; content: string };

function isDocumentArtifact(artifact: Record<string, unknown>): artifact is DocumentArtifactData {
  return typeof artifact.content === "string";
}

export const ChatArtifactDocument = memo(function ChatArtifactDocument({
  artifact,
}: {
  artifact: Record<string, unknown>;
}) {
  const [exportingFormat, setExportingFormat] = useState<"pdf" | "docx" | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);

  const valid = isDocumentArtifact(artifact);
  const content = valid ? artifact.content : "";

  // Phase 202: file bertitle dalam dokumen untuk navigasi antarfile di dialog code block.
  const files = useMemo(() => (valid ? collectTitledFiles(content) : []), [valid, content]);
  const normalizedContent = useMemo(() => (valid ? normalizeMathDelimiters(content) : ""), [valid, content]);
  const components = useMemo<Components>(
    () => ({
      h1({ children }) {
        return <h2>{children}</h2>;
      },
      code({ node, className, children, ...props }) {
        const mathKind = mathKindOf(className);
        if (mathKind) return <MathCode source={String(children ?? "")} display={mathKind === "display"} />;
        const language = parseFenceLanguage(className);
        const info = (node?.data as { meta?: string | null } | undefined)?.meta ?? undefined;
        const original = String(children ?? "");
        const raw = original.replace(/\n$/, "");
        if (isBlockCode(language, original)) {
          return <CodeBlock language={language ?? "text"} code={raw} info={info} files={files} />;
        }
        return <code {...props}>{children}</code>;
      },
      pre({ children }) {
        return <>{children}</>;
      },
    }),
    [files],
  );

  if (!valid) {
    return <p className="text-footnote text-muted-foreground">{"This artifact's data is incomplete or malformed."}</p>;
  }

  const name =
    artifact.title && typeof artifact.title === "string"
      ? artifact.title
      : "document";

  const handleDownloadMarkdown = () => {
    downloadTextFile(`${name}.md`, artifact.content, "text/markdown;charset=utf-8;");
    setExportOpen(false);
  };

  const handleExport = async (format: "pdf" | "docx") => {
    if (exportingFormat) return;
    setExportingFormat(format);
    try {
      const blob = await fetchDocumentExport({ title: name, content: artifact.content, format });
      downloadBlob(`${name}.${format}`, blob);
    } catch (error) {
      // Pesan ramah dari backend (mis. PDF terlalu panjang -> sarankan Word) lebih berguna daripada galat generik.
      notify.error(
        error instanceof ExportRequestError && error.detail ? error.detail : "Failed to export document. Please try again.",
      );
    } finally {
      setExportingFormat(null);
      setExportOpen(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(artifact.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      notify.error("Could not copy the text.");
    }
  };

  const handleRequestRevision = () => {
    const selection = window.getSelection();
    const selected = selection?.toString().trim() ?? "";
    const anchor = selection?.anchorNode;
    const insideDocument = Boolean(
      anchor && contentRef.current && contentRef.current.contains(anchor.nodeType === Node.ELEMENT_NODE ? anchor : anchor.parentElement),
    );
    const prefill =
      selected && insideDocument
        ? `Revise the following part of "${name}": "${selected}" — `
        : `Revise document "${name}": `;
    setChatPrefill(prefill);
    window.requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>("textarea")?.focus());
  };

  return (
    <div className="space-y-2">
      <div role="toolbar" aria-label="Export document" className="border-b border-border pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <DropdownMenu open={exportOpen} onOpenChange={setExportOpen}>
            <DropdownMenuTrigger asChild>
              <Button variant="secondary" size="sm" className="gap-1.5 text-muted-foreground">
                <Download aria-hidden="true" />
                Download
                <ChevronDown aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="min-w-40">
              <DropdownMenuItem onSelect={handleDownloadMarkdown}>Markdown</DropdownMenuItem>
              {/* Menu tetap terbuka selama ekspor berjalan (spinner di barisnya); handleExport menutupnya setelah selesai. */}
              <DropdownMenuItem
                disabled={exportingFormat !== null}
                onSelect={(event) => {
                  event.preventDefault();
                  void handleExport("pdf");
                }}
              >
                {exportingFormat === "pdf" && <Loader2 className="animate-spin" aria-hidden="true" />}PDF
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={exportingFormat !== null}
                onSelect={(event) => {
                  event.preventDefault();
                  void handleExport("docx");
                }}
              >
                {exportingFormat === "docx" && <Loader2 className="animate-spin" aria-hidden="true" />}Word
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button variant="secondary" size="sm" className="gap-1.5 text-muted-foreground" onClick={() => void handleCopy()}>
            {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
            {copied ? "✓ Copied" : "Copy"}
          </Button>
          <Button variant="secondary" size="sm" className="text-muted-foreground" onClick={handleRequestRevision}>
            Request revision
          </Button>
        </div>
      </div>
      <div ref={contentRef} className="prose prose-sm max-w-none text-foreground dark:prose-invert">
        <ReactMarkdown remarkPlugins={DOCUMENT_MARKDOWN_PLUGINS} components={components}>
          {normalizedContent}
        </ReactMarkdown>
      </div>
    </div>
  );
});
