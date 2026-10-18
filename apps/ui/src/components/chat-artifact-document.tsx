import { GoogleDriveIcon } from "@/components/files/google-drive-icon";
import { useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { MathCode } from "@/components/math-code";
import { mathKindOf } from "@/lib/math-render";
import { Check, ChevronDown, ChevronRight, Copy, FolderOpen, Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";
import { downloadBlob, downloadTextFile } from "@/lib/download-file";
import { ExportRequestError, fetchDocumentExport } from "@/lib/chat-sse";
import { isDriveConfigured } from "@/lib/files/google/config";
import { useDriveFolder, useSaveFile } from "@/lib/files/use-save-file";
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
  const driveSave = useSaveFile();
  const driveFolder = useDriveFolder();
  const driveAvailable = isDriveConfigured();
  const [copied, setCopied] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);

  if (!isDocumentArtifact(artifact)) {
    return <p className="text-xs text-muted-foreground">{t("bot.artifactInvalid")}</p>;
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

  // Blob dokumen per format (dipakai "Simpan ke Drive"; unduhan lokal di bawah tetap alur lamanya).
  const documentBlob = (format: "md" | "pdf" | "docx") => async () =>
    format === "md"
      ? new Blob([artifact.content], { type: "text/markdown;charset=utf-8;" })
      : fetchDocumentExport({ title: name, content: artifact.content, format });

  const saveToDrive = (format: "md" | "pdf" | "docx") => {
    setExportOpen(false);
    void driveSave.save(documentBlob(format), `${name}.${format}`, "drive");
  };

  const handleExport = async (format: "pdf" | "docx") => {
    if (exportingFormat) return;
    setExportingFormat(format);
    try {
      const blob = await fetchDocumentExport({ title: name, content: artifact.content, format });
      downloadBlob(`${name}.${format}`, blob);
    } catch (error) {
      // Pesan ramah dari backend (mis. PDF terlalu panjang -> sarankan Word) lebih berguna daripada galat generik.
      toast.error(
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
      toast.error(t("bot.copyFailed"));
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

  const toolbarButtonClass =
    "flex min-h-8 items-center justify-center gap-1.5 rounded-lg border border-border bg-background/60 px-2 py-1 text-xs text-muted-foreground transition-colors hover:border-accent hover:bg-accent/10 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:cursor-default disabled:opacity-50";

  return (
    <div className="space-y-2">
      <div
        role="toolbar"
        aria-label={t("bot.artifactExportOptions")}
        className="rounded-lg border border-border bg-card/60 p-3"
      >
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <button
              type="button"
              aria-expanded={exportOpen}
              aria-haspopup="menu"
              onClick={() => setExportOpen((open) => !open)}
              className={toolbarButtonClass}
            >
              <Download className="size-3.5" aria-hidden="true" />
              {t("bot.artifactDownload")}
              <ChevronDown className="size-3.5" aria-hidden="true" />
            </button>
            {exportOpen && (
              <div role="menu" className="absolute left-0 z-10 mt-1 min-w-40 rounded-lg border border-border bg-card p-1 shadow-lg">
                <button type="button" role="menuitem" onClick={handleDownloadMarkdown} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs hover:bg-accent/10 disabled:opacity-50">
                  Markdown
                  <ChevronRight className="ml-auto size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                </button>
                <button type="button" role="menuitem" disabled={exportingFormat !== null} onClick={() => handleExport("pdf")} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs hover:bg-accent/10 disabled:opacity-50">
                  {exportingFormat === "pdf" && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}PDF
                  <ChevronRight className="ml-auto size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                </button>
                <button type="button" role="menuitem" disabled={exportingFormat !== null} onClick={() => handleExport("docx")} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs hover:bg-accent/10 disabled:opacity-50">
                  {exportingFormat === "docx" && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}Word
                  <ChevronRight className="ml-auto size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                </button>
                {driveAvailable && (
                  <>
                    <p className="mt-1 flex items-center gap-2 px-2 pb-0.5 pt-2 text-[10px] font-semibold text-muted-foreground">
                      <GoogleDriveIcon className="size-4 shrink-0" aria-hidden />
                      <span className="min-w-0 truncate">
                        Google Drive · {driveFolder ? driveFolder.name : t("files.save.folderAsk")}
                      </span>
                    </p>
                    {(["md", "pdf", "docx"] as const).map((format) => (
                      <button
                        key={format}
                        type="button"
                        role="menuitem"
                        disabled={driveSave.busy}
                        onClick={() => saveToDrive(format)}
                        className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs hover:bg-accent/10 disabled:opacity-50"
                      >
                        {format === "md" ? "Markdown" : format === "pdf" ? "PDF" : "Word"}
                        <ChevronRight className="ml-auto size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                      </button>
                    ))}
                    {driveFolder && (
                      <button
                        type="button"
                        role="menuitem"
                        disabled={driveSave.busy}
                        onClick={() => {
                          setExportOpen(false);
                          void driveSave.changeFolder();
                        }}
                        className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs text-muted-foreground hover:bg-accent/10 disabled:opacity-50"
                      >
                        <FolderOpen className="size-4 shrink-0" aria-hidden="true" />
                        {t("files.save.changeFolder")}
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
          <button type="button" onClick={() => void handleCopy()} className={toolbarButtonClass}>
            {copied ? <Check className="size-3.5" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
            {copied ? t("bot.copiedText") : t("bot.artifactCopy")}
          </button>
          <button type="button" onClick={handleRequestRevision} className={toolbarButtonClass}>
            {t("bot.artifactRequestRevision")}
          </button>
        </div>
      </div>
      <div ref={contentRef} className="prose prose-sm max-w-none rounded-lg border border-border bg-card/60 p-4 text-foreground dark:prose-invert sm:p-6">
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
