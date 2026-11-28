import { memo, useMemo, useRef, useState } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { MathCode } from "@/components/math-code";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { mathKindOf } from "@/lib/math-render";
import { Check, ChevronDown, Copy, Download } from "lucide-react";
import { notify } from "@/lib/notify";
import { SaveMenuItems } from "@/components/files/save-menu";
import { FileSourceError } from "@/lib/files/types";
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

  const markdownBlob = async () => new Blob([artifact.content], { type: "text/markdown;charset=utf-8;" });
  const exportBlob = (format: "pdf" | "docx") => async () => {
    try {
      return await fetchDocumentExport({ title: name, content: artifact.content, format });
    } catch (error) {
      // Pesan ramah dari backend (mis. PDF terlalu panjang -> sarankan Word) lebih berguna daripada galat generik.
      notify.error(
        error instanceof ExportRequestError && error.detail ? error.detail : "Failed to export document. Please try again.",
      );
      throw new FileSourceError("cancelled"); // sudah dilaporkan; jalur simpan tidak menampilkan toast lagi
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
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="secondary" size="sm" className="gap-1.5 text-muted-foreground">
                <Download aria-hidden="true" />
                Download
                <ChevronDown aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <SaveMenuItems getBlob={markdownBlob} name={`${name}.md`} label="Markdown" />
              <SaveMenuItems getBlob={exportBlob("pdf")} name={`${name}.pdf`} label="PDF" />
              <SaveMenuItems getBlob={exportBlob("docx")} name={`${name}.docx`} label="Word" />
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
