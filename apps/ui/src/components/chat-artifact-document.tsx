import { memo, useMemo, useRef, useState, type ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { MathCode } from "@/components/math-code";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ChatBlock } from "@/components/chat-block";
import { artifactTypeLabel } from "@/components/chat-artifact-card";
import { IconButton } from "@/components/icon-button";
import { mathKindOf } from "@/lib/math-render";
import { Ellipsis, Loader2 } from "lucide-react";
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
import { cn } from "@/lib/utils";
import "katex/dist/katex.min.css";

const DOCUMENT_MARKDOWN_PLUGINS = [remarkGfm, remarkMath];

type DocumentArtifactData = { title?: string; content: string };

// Isi prosa di kartu chat (mockup komponen chat tab "doc"); di panel pratinjau prosa tetap seperti semula.
const CARD_PROSE = [
  "leading-normal prose-headings:mt-3 prose-headings:mb-1.5 prose-headings:text-headline prose-headings:font-semibold prose-headings:text-foreground",
  "prose-strong:font-semibold prose-strong:text-foreground",
  "prose-p:my-0 [&_p+p]:mt-2 prose-ul:mt-0 prose-ul:mb-2 prose-ul:pl-5 prose-li:my-0 prose-li:pl-0",
  "[&>:first-child]:mt-0 [&>:last-child]:mb-0",
].join(" ");

function isDocumentArtifact(artifact: Record<string, unknown>): artifact is DocumentArtifactData {
  return typeof artifact.content === "string";
}

export const ChatArtifactDocument = memo(function ChatArtifactDocument({
  artifact,
  onExpand,
}: {
  artifact: Record<string, unknown>;
  /** Diisi di kolom chat: komponen membingkai diri dengan ChatBlock. Tanpa ini (panel pratinjau) tidak ada bingkai. */
  onExpand?: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [exporting, setExporting] = useState<string[]>([]);
  const contentRef = useRef<HTMLDivElement>(null);
  const selectionRef = useRef("");
  const revisingRef = useRef(false);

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

  const frame = (body: ReactNode, actions?: ReactNode) => {
    if (!onExpand) return body;
    const label = artifactTypeLabel("document");
    return (
      <ChatBlock
        type="document"
        title={typeof artifact.title === "string" && artifact.title ? artifact.title : label}
        typeLabel={label}
        actions={actions}
        onExpand={onExpand}
        // Aksi kepala tetap tampil selagi menunya terbuka (fokus pindah ke portal).
        className="has-[[aria-expanded=true]]:[&>header>div]:opacity-100!"
      >
        {body}
      </ChatBlock>
    );
  };

  if (!valid) {
    return frame(<p className="text-footnote text-muted-foreground">{"This artifact's data is incomplete or malformed."}</p>);
  }

  const name =
    artifact.title && typeof artifact.title === "string"
      ? artifact.title
      : "document";

  const markdownBlob = async () => new Blob([artifact.content], { type: "text/markdown;charset=utf-8;" });
  const exportBlob = (format: "pdf" | "docx") => async () => {
    setExporting((list) => [...list, format]);
    try {
      return await fetchDocumentExport({ title: name, content: artifact.content, format });
    } catch (error) {
      // Pesan ramah dari backend (mis. PDF terlalu panjang -> sarankan Word) lebih berguna daripada galat generik.
      notify.error(
        error instanceof ExportRequestError && error.detail ? error.detail : "Failed to export document. Please try again.",
      );
      throw new FileSourceError("cancelled"); // sudah dilaporkan; jalur simpan tidak menampilkan toast lagi
    } finally {
      setExporting((list) => list.filter((item) => item !== format));
    }
  };
  // Menu menutup saat dipilih, jadi status "sedang mengekspor" tampil sebagai item nonaktif saat dibuka lagi.
  const exportItem = (format: "pdf" | "docx", label: string) =>
    exporting.includes(format) ? (
      <DropdownMenuItem disabled>
        <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />
        {label}
      </DropdownMenuItem>
    ) : (
      <SaveMenuItems getBlob={exportBlob(format)} name={`${name}.${format}`} label={label} />
    );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(artifact.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      notify.error("Could not copy the text.");
    }
  };

  // Seleksi dibaca saat menu dibuka, sebelum fokus pindah ke menu.
  const captureSelection = (open: boolean) => {
    if (!open) return;
    const selection = window.getSelection();
    const anchor = selection?.anchorNode;
    const insideDocument = Boolean(
      anchor && contentRef.current && contentRef.current.contains(anchor.nodeType === Node.ELEMENT_NODE ? anchor : anchor.parentElement),
    );
    selectionRef.current = insideDocument ? (selection?.toString().trim() ?? "") : "";
  };

  const handleRequestRevision = () => {
    const selected = selectionRef.current;
    revisingRef.current = true;
    setChatPrefill(selected ? `Revise the following part of "${name}": "${selected}" — ` : `Revise document "${name}": `);
  };

  const actions = (
    <>
      <Button variant="secondary" size={24} onClick={() => void handleCopy()}>
        {copied ? "✓ Copied" : "Copy"}
      </Button>
      <DropdownMenu onOpenChange={captureSelection}>
        <DropdownMenuTrigger asChild>
          <IconButton label="More actions" size={28} variant="secondary">
            <Ellipsis aria-hidden="true" />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          onCloseAutoFocus={(event) => {
            // Setelah "Request revision" fokus ke komposer, bukan kembali ke tombol menu.
            if (!revisingRef.current) return;
            revisingRef.current = false;
            event.preventDefault();
            document.querySelector<HTMLElement>("[data-composer-input]")?.focus();
          }}
        >
          <SaveMenuItems getBlob={markdownBlob} name={`${name}.md`} label="Download as Markdown" />
          {exportItem("pdf", "Download as PDF")}
          {exportItem("docx", "Download as Word")}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={handleRequestRevision}>Request revision</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );

  const prose = (
    <div ref={contentRef} className={cn("prose prose-sm max-w-none text-foreground dark:prose-invert", onExpand && CARD_PROSE)}>
      <ReactMarkdown remarkPlugins={DOCUMENT_MARKDOWN_PLUGINS} components={components}>
        {normalizedContent}
      </ReactMarkdown>
    </div>
  );

  if (onExpand) return frame(prose, actions);
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-end gap-1">{actions}</div>
      {prose}
    </div>
  );
});
