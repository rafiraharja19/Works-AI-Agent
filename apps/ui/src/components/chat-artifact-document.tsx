import { useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { MathCode } from "@/components/math-code";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { mathKindOf } from "@/lib/math-render";
import { Check, ChevronDown, Copy, Download, Loader2 } from "lucide-react";
import { notify } from "@/lib/notify";
import { useI18n } from "@/lib/i18n";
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

type DocumentArtifactData = { title?: string; content: string };

function isDocumentArtifact(artifact: Record<string, unknown>): artifact is DocumentArtifactData {
  return typeof artifact.content === "string";
}

export function ChatArtifactDocument({ artifact }: { artifact: Record<string, unknown> }) {
  const { t } = useI18n();
  const [exportingFormat, setExportingFormat] = useState<"pdf" | "docx" | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);

  if (!isDocumentArtifact(artifact)) {
    return <p className="text-footnote text-muted-foreground">{t("bot.artifactInvalid")}</p>;
  }

  // Phase 202: file bertitle dalam dokumen untuk navigasi antarfile di dialog code block.
  const files = collectTitledFiles(artifact.content);
  const name =
    artifact.title && typeof artifact.title === "string"
      ? artifact.title
      : t("bot.artifactDocumentFallbackName");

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
        error instanceof ExportRequestError && error.detail ? error.detail : t("bot.artifactExportFailed"),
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
      notify.error(t("bot.copyFailed"));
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
        ? t("bot.artifactDocumentRevisionSelection", { title: name, quote: selected })
        : t("bot.artifactDocumentRevision", { title: name });
    setChatPrefill(prefill);
    window.requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>("textarea")?.focus());
  };

  return (
    <div className="space-y-2">
      <div role="toolbar" aria-label={t("bot.artifactExportOptions")} className="border-b border-border pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <DropdownMenu open={exportOpen} onOpenChange={setExportOpen}>
            <DropdownMenuTrigger asChild>
              <Button variant="secondary" size="sm" className="gap-1.5 text-muted-foreground">
                <Download aria-hidden="true" />
                {t("bot.artifactDownload")}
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
            {copied ? t("bot.copiedText") : t("bot.artifactCopy")}
          </Button>
          <Button variant="secondary" size="sm" className="text-muted-foreground" onClick={handleRequestRevision}>
            {t("bot.artifactRequestRevision")}
          </Button>
        </div>
      </div>
      <div ref={contentRef} className="prose prose-sm max-w-none text-foreground dark:prose-invert">
        <ReactMarkdown
          remarkPlugins={[remarkGfm, remarkMath]}
          components={{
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
                return (
                  <CodeBlock language={language ?? "text"} code={raw} info={info} files={files} />
                );
              }
              return <code {...props}>{children}</code>;
            },
            pre({ children }) {
              return <>{children}</>;
            },
          }}
        >
          {normalizeMathDelimiters(artifact.content)}
        </ReactMarkdown>
      </div>
    </div>
  );
}
