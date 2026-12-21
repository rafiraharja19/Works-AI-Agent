import { lazy, memo, Suspense, useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Copy, Download, ExternalLink, Loader2, Minus, MessageSquarePlus, Plus, X } from "lucide-react";
import { ChatArtifactAudio } from "@/components/chat-artifact-audio";
import { artifactTypeLabel } from "@/components/chat-artifact-card";
import { ChatArtifactCarousel } from "@/components/chat-artifact-carousel";
import { ChatArtifactChart } from "@/components/chat-artifact-chart";
import { ChatArtifactComparisonCard } from "@/components/chat-artifact-comparison-card";
import { ChatArtifactDiagram } from "@/components/chat-artifact-diagram";
import { ChatArtifactDocument } from "@/components/chat-artifact-document";
import { ChatArtifactFeaturedCard } from "@/components/chat-artifact-featured-card";
import { ChatArtifactImage } from "@/components/chat-artifact-image";
import { ChatArtifactKpiCard } from "@/components/chat-artifact-kpi-card";
import { ChatArtifactOptionsCard } from "@/components/chat-artifact-options-card";
import { ChatArtifactParametricChart } from "@/components/chat-artifact-parametric-chart";
import { ChatArtifactProgress } from "@/components/chat-artifact-progress";
import { ChatArtifactQuiz } from "@/components/chat-artifact-quiz";
import { ChatArtifactRecipe } from "@/components/chat-artifact-recipe";
import { ChatArtifactRecommendationCarousel } from "@/components/chat-artifact-recommendation-carousel";
import { ChatArtifactStatus } from "@/components/chat-artifact-status";
import { ChatArtifactTable } from "@/components/chat-artifact-table";
import { ChatArtifactWebApp } from "@/components/chat-artifact-webapp";
import { ChatDiffView } from "@/components/chat-diff-view";
import { ChatMarkdown } from "@/components/chat-markdown";
import { ChatNotebookPreview } from "@/components/chat-notebook-preview";
import { ChatTablePreview } from "@/components/chat-table-preview";
import { CodeSelectionMenu } from "@/components/code-selection-menu";
import { CodeView } from "@/components/code-view";
import { FeatureBoundary } from "@/components/feature-boundary";
import { FileTypeIcon } from "@/components/file-type-icon";
import { SaveMenu } from "@/components/files/save-menu";
import { IconButton } from "@/components/icon-button";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useModalPanelFocus } from "@/hooks/use-modal-panel-focus";
import { addFileToChat, MAX_ADD_FILE } from "@/lib/add-to-chat";
import { artifactFallbackText } from "@/lib/chat-segments";
import { useChatStore } from "@/lib/chat-store";
import { normalizeCodeLanguage } from "@/lib/code-block-meta";
import { downloadChatFile, downloadCheckpointFile, downloadStoredFile, type ChatFileDownloadResult } from "@/lib/conversations";
import {
  fileKindLabel,
  isArtifactPreview,
  isDiffPreview,
  officeAppName,
  previewKind,
  type ArtifactPreviewTarget,
  type DiffPreviewTarget,
  type FilePreviewTarget,
  type PreviewTarget,
} from "@/lib/file-preview";
import { notify } from "@/lib/notify";
import { useDimLayer } from "@/lib/title-bar-dim";
import { formatSize } from "@/lib/upload-limits";
import { useShowLineNumbers } from "@/lib/use-code-theme";

const MAX_TEXT_CHARS = 200_000;
const MAX_TABLE_BYTES = 5 * 1024 * 1024;
const ZOOM_STEPS = [25, 50, 75, 100, 125, 150, 200, 300] as const;
const MARKDOWN_MODES = [
  { value: "preview", label: "Preview" },
  { value: "source", label: "Source" },
] as const;

const ChatOfficePreview = lazy(() =>
  import("@/components/chat-office-preview").then((module) => ({
    default: module.ChatOfficePreview,
  })),
);

type Loaded = { blob: Blob; url: string; text?: string; pdfPages?: number | null };
type LoadError = Extract<ChatFileDownloadResult, { error: string }>["error"];
type State =
  | { status: "loading" }
  | { status: "error"; error: LoadError }
  | ({ status: "ready" } & Loaded);

async function copyText(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback ke textarea sementara
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

async function copyImage(blob: Blob, fallbackName: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.write && typeof ClipboardItem !== "undefined") {
      await navigator.clipboard.write([new ClipboardItem({ [blob.type || "image/png"]: blob })]);
      return true;
    }
  } catch {
    // browser/jsdom tidak mendukung ClipboardItem
  }
  return copyText(fallbackName);
}

async function countPdfPages(blob: Blob): Promise<number | null> {
  try {
    const buffer = await blob.arrayBuffer();
    const raw = new TextDecoder("latin1").decode(buffer);
    const matches = raw.match(/\/Type\s*\/Page\b(?!s)/g);
    return matches && matches.length > 0 ? matches.length : null;
  } catch {
    return null;
  }
}

function safeFilename(title: string, ext: string): string {
  const base = title
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return `${base || "artifact"}.${ext}`;
}

function ArtifactBody({
  artifact,
  onSend,
}: {
  artifact: Record<string, unknown>;
  onSend?: (text: string) => void;
}) {
  const type = typeof artifact.type === "string" ? artifact.type : "";
  switch (type) {
    case "table":
      return <ChatArtifactTable artifact={artifact} />;
    case "diagram":
      return <ChatArtifactDiagram artifact={artifact} />;
    case "document":
      return <ChatArtifactDocument artifact={artifact} />;
    case "carousel":
      return <ChatArtifactCarousel artifact={artifact} />;
    case "chart":
      return <ChatArtifactChart artifact={artifact} />;
    case "parametric-chart":
      return <ChatArtifactParametricChart artifact={artifact} />;
    case "web-app":
      return <ChatArtifactWebApp artifact={artifact} onSend={onSend} />;
    case "image":
      return <ChatArtifactImage artifact={artifact} />;
    case "featured-card":
      return <ChatArtifactFeaturedCard artifact={artifact} />;
    case "comparison-card":
      return <ChatArtifactComparisonCard artifact={artifact} />;
    case "options-card":
      return <ChatArtifactOptionsCard artifact={artifact} />;
    case "recipe":
      return <ChatArtifactRecipe artifact={artifact} />;
    case "recommendation-carousel":
      return <ChatArtifactRecommendationCarousel artifact={artifact} />;
    case "quiz":
      return <ChatArtifactQuiz artifact={artifact} />;
    case "kpi-card":
      return <ChatArtifactKpiCard artifact={artifact} />;
    case "progress":
      return <ChatArtifactProgress artifact={artifact} />;
    case "status":
      return <ChatArtifactStatus artifact={artifact} />;
    case "audio":
      return <ChatArtifactAudio artifact={artifact} />;
    default:
      return <ChatMarkdown text={artifactFallbackText(artifact)} />;
  }
}

function useCopiedFlag() {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const trigger = useCallback((ok: boolean) => {
    if (!ok) return;
    setCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1500);
  }, []);
  return { copied, trigger };
}

function ModalFrame({
  headingId,
  panelRef,
  title,
  subtitle,
  icon,
  actions,
  onClose,
  children,
}: {
  headingId: string;
  panelRef: React.RefObject<HTMLElement | null>;
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  actions?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useDimLayer(true);
  useModalPanelFocus({
    active: true,
    modal: true,
    containerRef: panelRef,
    initialFocusRef: panelRef,
    onClose,
  });

  const modal = (
    <div
      className="fixed inset-0 z-(--z-modal) flex items-center justify-center bg-(--overlay) px-3 pb-3 pt-[calc(var(--window-controls-h)+8px)] backdrop-blur-[2px] sm:px-4"
      onClick={onClose}
    >
      <section
        ref={panelRef}
        data-file-preview-dialog=""
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        className="flex h-full max-h-[calc(100vh-var(--window-controls-h)-16px)] w-[min(96vw,72rem)] max-w-none flex-col overflow-hidden rounded-2xl border-hairline-strong bg-background shadow-popover"
      >
        <header className="flex min-h-9 shrink-0 flex-wrap items-center gap-1.5 border-b border-border bg-background py-1 pl-3 pr-1.5 text-footnote">
          <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
            {icon}
            <h2 id={headingId} className="truncate text-callout font-semibold text-foreground">
              {title}
            </h2>
            {subtitle && (
              <span className="shrink-0 truncate text-footnote text-muted-foreground">{subtitle}</span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {actions}
            <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />
            <IconButton label="Close" size={28} variant="plain" onClick={onClose}>
              <X aria-hidden="true" />
            </IconButton>
          </div>
        </header>
        <div className="min-h-0 flex-1 overflow-auto bg-surface p-4">{children}</div>
      </section>
    </div>
  );

  if (typeof document === "undefined") return modal;
  return createPortal(modal, document.body);
}

const ArtifactPreviewModal = memo(function ArtifactPreviewModal({
  target,
  onClose,
  onSend,
}: {
  target: ArtifactPreviewTarget;
  onClose: () => void;
  onSend?: (text: string) => void;
}) {
  const panelRef = useRef<HTMLElement>(null);
  const headingId = useId();
  const { copied, trigger } = useCopiedFlag();
  const artifact = target.artifact;
  const type = typeof artifact.type === "string" ? artifact.type : "";
  const typeLabel = artifactTypeLabel(type);
  const title =
    typeof artifact.title === "string" && artifact.title ? artifact.title : typeLabel;
  const subtitle = `Artifact · ${typeLabel}`;

  const handleCopy = () => {
    void copyText(artifactFallbackText(artifact)).then(trigger);
  };
  const exportBlob = async () =>
    new Blob([artifactFallbackText(artifact)], { type: "text/markdown;charset=utf-8" });

  return (
    <ModalFrame
      headingId={headingId}
      panelRef={panelRef}
      title={title}
      subtitle={subtitle}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" size={24} onClick={handleCopy}>
            {copied ? <Check className="icon-sm" aria-hidden="true" /> : <Copy className="icon-sm" aria-hidden="true" />}
            {copied ? "Copied" : "Copy"}
          </Button>
          <SaveMenu getBlob={exportBlob} name={safeFilename(title, "md")}>
            {() => (
              <Button variant="secondary" size={24}>
                <Download className="icon-sm" aria-hidden="true" />
                Export
              </Button>
            )}
          </SaveMenu>
        </>
      }
    >
      <div className="mx-auto w-full max-w-(--chat-column-width)">
        <FeatureBoundary label={type || "artifact"} resetKey={artifact}>
          <ArtifactBody artifact={artifact} onSend={onSend} />
        </FeatureBoundary>
      </div>
    </ModalFrame>
  );
});

const DiffPreviewModal = memo(function DiffPreviewModal({
  target,
  onClose,
}: {
  target: DiffPreviewTarget;
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLElement>(null);
  const headingId = useId();
  const { conversationId } = useChatStore();
  const { copied, trigger } = useCopiedFlag();
  const effectiveConversationId = target.conversationId ?? conversationId;
  const bridge = typeof window === "undefined" ? undefined : window.works?.desktop;
  const canOpen = Boolean(bridge?.openFile && target.filePath);

  const handleCopy = () => {
    if (!target.diff) return;
    void copyText(target.diff).then(trigger);
  };

  const handleOpenExternal = () => {
    if (!bridge?.openFile || !target.filePath) return;
    void bridge.openFile(target.filePath, effectiveConversationId).then(
      (error) => error && notify.error("Could not open the file."),
      () => notify.error("Could not open the file."),
    );
  };

  const actions = (
    <>
      {target.diff && (
        <Button variant="secondary" size={24} onClick={handleCopy}>
          {copied ? <Check className="icon-sm" aria-hidden="true" /> : <Copy className="icon-sm" aria-hidden="true" />}
          {copied ? "Copied" : "Copy"}
        </Button>
      )}
      {canOpen && (
        <Button variant="secondary" size={24} onClick={handleOpenExternal}>
          <ExternalLink className="icon-sm" aria-hidden="true" />
          Open
        </Button>
      )}
    </>
  );

  return (
    <ModalFrame
      headingId={headingId}
      panelRef={panelRef}
      title={target.title}
      subtitle="Changes"
      icon={<FileTypeIcon name={target.title} className="h-5 w-auto shrink-0" />}
      actions={actions}
      onClose={onClose}
    >
      <div className="mx-auto w-full max-w-(--chat-column-width) space-y-3">
        <p className="truncate font-mono text-footnote text-muted-foreground" title={target.filePath}>
          {target.filePath}
        </p>
        {target.diff ? (
          <ChatDiffView diff={target.diff} maxHeight="none" />
        ) : (
          <div className="rounded-lg border-hairline bg-background p-4 text-body text-muted-foreground">
            {target.message ?? "No preview available."}
          </div>
        )}
      </div>
    </ModalFrame>
  );
});

function FilePreviewModal({
  file,
  runtimeKey,
  onClose,
  onReupload,
  loader = downloadChatFile,
}: {
  file: FilePreviewTarget;
  runtimeKey?: string;
  onClose: () => void;
  onReupload?: () => void;
  loader?: (fileId: string) => Promise<ChatFileDownloadResult>;
}) {
  const panelRef = useRef<HTMLElement>(null);
  const headingId = useId();
  const { conversationId } = useChatStore();
  const effectiveConversationId = file.conversationId ?? conversationId;
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [pdfPage, setPdfPage] = useState(1);
  const [mdMode, setMdMode] = useState<"preview" | "source">("preview");
  const [zoomIndex, setZoomIndex] = useState(() => ZOOM_STEPS.indexOf(100));
  const [imageDims, setImageDims] = useState<{ w: number; h: number } | null>(null);
  const [officeText, setOfficeText] = useState("");
  const { copied, trigger } = useCopiedFlag();
  const showLineNumbers = useShowLineNumbers();
  const kind = previewKind(file.name, file.mimeType);

  useEffect(() => {
    setPdfPage(1);
    setMdMode("preview");
    setZoomIndex(ZOOM_STEPS.indexOf(100));
    setImageDims(null);
    setOfficeText("");
  }, [file.checkpointId, file.fileId, file.storagePath]);

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;
    setState({ status: "loading" });
    void (async () => {
      try {
        const downloaded = await (file.storagePath
          ? downloadStoredFile(file.storagePath)
          : file.checkpointId != null
            ? effectiveConversationId
              ? downloadCheckpointFile(file.checkpointId, effectiveConversationId)
              : Promise.resolve<ChatFileDownloadResult>({ error: "expired" })
            : loader(file.fileId));
        if (cancelled) return;
        if ("error" in downloaded) {
          setState({ status: "error", error: downloaded.error });
          return;
        }
        const typed =
          kind === "pdf"
            ? new Blob([downloaded.blob], { type: "application/pdf" })
            : downloaded.blob;
        const text =
          kind === "text" || kind === "markdown"
            ? (await typed.text()).slice(0, MAX_TEXT_CHARS)
            : (kind === "csv" || kind === "notebook") && typed.size <= MAX_TABLE_BYTES
              ? await typed.text()
              : undefined;
        const pdfPages = kind === "pdf" ? await countPdfPages(typed) : undefined;
        if (cancelled) return;
        objectUrl = URL.createObjectURL(typed);
        setState({ status: "ready", blob: typed, url: objectUrl, text, pdfPages });
      } catch {
        if (!cancelled) setState({ status: "error", error: "unknown" });
      }
    })();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attempt, effectiveConversationId, file.checkpointId, file.fileId, file.storagePath, kind, loader]);

  const ready = state.status === "ready" ? state : null;
  const handleOpenExternal = useCallback(() => {
    const bridge = typeof window === "undefined" ? undefined : window.works?.desktop;
    const openTarget = file.storagePath ?? file.filePath;
    if (openTarget && bridge?.openFile) {
      void bridge.openFile(openTarget, effectiveConversationId).then(
        (error) => error && notify.error("Could not open the file."),
        () => notify.error("Could not open the file."),
      );
      return;
    }
    if (ready?.url) {
      window.open(ready.url, "_blank", "noopener,noreferrer");
    }
  }, [effectiveConversationId, file.filePath, file.storagePath, ready]);

  const sizeValue = file.sizeBytes ?? ready?.blob.size ?? null;
  const subtitleParts: string[] = [fileKindLabel(kind, file.name)];
  if (kind === "pdf" && ready?.pdfPages) {
    subtitleParts.push(`${ready.pdfPages} ${ready.pdfPages === 1 ? "page" : "pages"}`);
  }
  if (kind === "image" && imageDims) {
    subtitleParts.push(`${imageDims.w}×${imageDims.h}`);
  } else if (typeof sizeValue === "number" && sizeValue > 0) {
    subtitleParts.push(formatSize(sizeValue));
  }
  const subtitle = subtitleParts.join(" · ");

  const zoom = ZOOM_STEPS[zoomIndex] ?? 100;
  const isOffice = kind === "docx" || kind === "xlsx" || kind === "pptx";

  const downloadButton = (
    <SaveMenu getBlob={async () => (ready as { blob: Blob }).blob} name={file.name} disabled={!ready}>
      {() => (
        <Button variant="secondary" size={24} disabled={!ready}>
          <Download className="icon-sm" aria-hidden="true" />
          Download
        </Button>
      )}
    </SaveMenu>
  );

  let actions: React.ReactNode = downloadButton;
  if (kind === "pdf") {
    const total = ready?.pdfPages ?? null;
    actions = (
      <>
        <span className="px-1 text-footnote tabular-nums text-muted-foreground">
          {total ? `Page ${pdfPage} / ${total}` : `Page ${pdfPage}`}
        </span>
        <IconButton
          label="Previous page"
          size={28}
          variant="plain"
          disabled={!ready || pdfPage <= 1}
          onClick={() => setPdfPage((p) => Math.max(1, p - 1))}
        >
          <Minus aria-hidden="true" />
        </IconButton>
        <IconButton
          label="Next page"
          size={28}
          variant="plain"
          disabled={!ready || (total !== null && pdfPage >= total)}
          onClick={() => setPdfPage((p) => (total ? Math.min(total, p + 1) : p + 1))}
        >
          <Plus aria-hidden="true" />
        </IconButton>
        <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />
        {downloadButton}
        <Button variant="secondary" size={24} disabled={!ready} onClick={handleOpenExternal}>
          <ExternalLink className="icon-sm" aria-hidden="true" />
          Open
        </Button>
      </>
    );
  } else if (isOffice) {
    const appLabel = `Open in ${officeAppName(kind)}`;
    actions = (
      <>
        <Button
          variant="secondary"
          size={24}
          disabled={!ready || !officeText}
          onClick={() => void copyText(officeText).then(trigger)}
        >
          {copied ? <Check className="icon-sm" aria-hidden="true" /> : <Copy className="icon-sm" aria-hidden="true" />}
          {copied ? "Copied" : "Copy text"}
        </Button>
        {downloadButton}
        <Button variant="secondary" size={24} disabled={!ready} onClick={handleOpenExternal}>
          <ExternalLink className="icon-sm" aria-hidden="true" />
          {appLabel}
        </Button>
      </>
    );
  } else if (kind === "csv") {
    actions = (
      <>
        {downloadButton}
        <Button variant="secondary" size={24} disabled={!ready} onClick={handleOpenExternal}>
          <ExternalLink className="icon-sm" aria-hidden="true" />
          {`Open in ${officeAppName(kind)}`}
        </Button>
      </>
    );
  } else if (kind === "markdown") {
    actions = (
      <>
        <SegmentedControl
          label="Markdown view"
          value={mdMode}
          options={MARKDOWN_MODES}
          onChange={setMdMode}
        />
        <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />
        <Button
          variant="secondary"
          size={24}
          disabled={!ready}
          onClick={() => void copyText(ready?.text ?? "").then(trigger)}
        >
          {copied ? <Check className="icon-sm" aria-hidden="true" /> : <Copy className="icon-sm" aria-hidden="true" />}
          {copied ? "Copied" : "Copy"}
        </Button>
        {downloadButton}
      </>
    );
  } else if (kind === "text") {
    actions = (
      <>
        <Button
          variant="secondary"
          size={24}
          disabled={!ready}
          onClick={() => void copyText(ready?.text ?? "").then(trigger)}
        >
          {copied ? <Check className="icon-sm" aria-hidden="true" /> : <Copy className="icon-sm" aria-hidden="true" />}
          {copied ? "Copied" : "Copy"}
        </Button>
        {downloadButton}
      </>
    );
  } else if (kind === "image") {
    actions = (
      <>
        <IconButton
          label="Zoom out"
          size={28}
          variant="secondary"
          className="border-emphasis bg-surface text-foreground hover:bg-surface-2"
          disabled={!ready || zoomIndex <= 0}
          onClick={() => setZoomIndex((i) => Math.max(0, i - 1))}
        >
          <Minus aria-hidden="true" />
        </IconButton>
        <span className="min-w-10 px-1 text-center text-footnote tabular-nums text-foreground">{zoom}%</span>
        <IconButton
          label="Zoom in"
          size={28}
          variant="secondary"
          className="border-emphasis bg-surface text-foreground hover:bg-surface-2"
          disabled={!ready || zoomIndex >= ZOOM_STEPS.length - 1}
          onClick={() => setZoomIndex((i) => Math.min(ZOOM_STEPS.length - 1, i + 1))}
        >
          <Plus aria-hidden="true" />
        </IconButton>
        <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />
        <Button
          variant="secondary"
          size={24}
          disabled={!ready}
          onClick={() => ready && void copyImage(ready.blob, file.name).then(trigger)}
        >
          {copied ? <Check className="icon-sm" aria-hidden="true" /> : <Copy className="icon-sm" aria-hidden="true" />}
          {copied ? "Copied" : "Copy"}
        </Button>
        {downloadButton}
      </>
    );
  }

  if (kind !== "unsupported") {
    // Selalu dirender (disabled sebelum siap) agar struktur tombol tidak berubah saat berkas selesai dimuat.
    const tooLarge = (ready?.blob.size ?? 0) > MAX_ADD_FILE;
    actions = (
      <>
        <Button
          variant="secondary"
          size={24}
          disabled={!ready || tooLarge}
          title={tooLarge ? "Too large to attach (over 1 MB). Use Download." : undefined}
          onClick={() => ready && addFileToChat(ready.blob, file.name, runtimeKey)}
        >
          <MessageSquarePlus className="icon-sm" aria-hidden="true" />
          Add to chat
        </Button>
        {actions}
      </>
    );
  }

  const errorMessage =
    state.status !== "error"
      ? null
      : {
          expired: file.checkpointId != null
            ? "This file is no longer available on disk."
            : "This file has expired or was deleted. Upload it again to continue.",
          forbidden: "You do not have permission to open this file.",
          network: "The connection failed while loading this file. Check it and try again.",
          too_large: "This file is too large to preview.",
          unsupported: "This file type cannot be shown here yet.",
          unknown: "This file could not be loaded because of an unknown error.",
        }[state.error];

  return (
    <ModalFrame
      headingId={headingId}
      panelRef={panelRef}
      title={file.name}
      subtitle={subtitle}
      icon={<FileTypeIcon name={file.name} mimeType={file.mimeType} className="h-5 w-auto shrink-0" />}
      actions={actions}
      onClose={onClose}
    >
      {state.status === "loading" && (
        <div
          role="status"
          className="flex h-full items-center justify-center gap-2 text-body text-muted-foreground"
        >
          <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          Loading file…
        </div>
      )}

      {state.status === "error" && (
        <div
          role="alert"
          className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center"
        >
          <p className="text-body text-muted-foreground">{errorMessage}</p>
          {(state.error === "network" || state.error === "unknown") && (
            <Button variant="secondary" size={24} onClick={() => setAttempt((count) => count + 1)}>
              Try again
            </Button>
          )}
          {state.error === "expired" && file.checkpointId == null && onReupload && (
            <Button variant="secondary" size={24} onClick={onReupload}>
              Upload again
            </Button>
          )}
          {(state.error === "forbidden" ||
            state.error === "too_large" ||
            state.error === "unsupported" ||
            (state.error === "expired" && file.checkpointId != null)) && (
            <Button variant="secondary" size={24} onClick={onClose}>
              Close
            </Button>
          )}
        </div>
      )}

      {ready && kind === "image" && (
        <div className="flex min-h-full items-center justify-center rounded-lg border-hairline bg-background p-4">
          <img
            src={ready.url}
            alt={file.name}
            onLoad={(event) => {
              const img = event.currentTarget;
              if (img.naturalWidth && img.naturalHeight) {
                setImageDims({ w: img.naturalWidth, h: img.naturalHeight });
              }
            }}
            style={zoom === 100 ? undefined : { width: `${zoom}%`, maxWidth: "none" }}
            className={zoom === 100 ? "max-h-full max-w-full rounded object-contain" : "h-auto rounded object-contain"}
          />
        </div>
      )}

      {ready && kind === "pdf" && (
        <iframe
          key={`${ready.url}#page=${pdfPage}`}
          src={`${ready.url}#page=${pdfPage}`}
          title={file.name}
          className="h-full min-h-[24rem] w-full rounded-lg border-hairline bg-paper"
        />
      )}

      {ready && kind === "markdown" &&
        (mdMode === "preview" ? (
          <article className="mx-auto w-full max-w-(--chat-column-width) rounded-lg border-hairline bg-background p-5">
            <ChatMarkdown text={ready.text ?? ""} />
          </article>
        ) : (
          <CodeView
            code={(ready.text ?? "").replace(/\n$/, "")}
            language="markdown"
            lineNumbers={showLineNumbers}
            wrap
            label={file.name}
            className="mx-auto w-full max-w-(--chat-column-width) rounded-lg border-hairline"
          />
        ))}

      {ready && kind === "csv" && <ChatTablePreview text={ready.text} name={file.name} />}

      {ready && kind === "notebook" && <ChatNotebookPreview text={ready.text} name={file.name} />}

      {ready && kind === "text" && (
        <CodeSelectionMenu name={file.name}>
        <CodeView
          code={(ready.text ?? "").replace(/\n$/, "")}
          language={normalizeCodeLanguage(file.name.includes(".") ? file.name.split(".").pop() : undefined)}
          lineNumbers={showLineNumbers}
          wrap
          label={file.name}
          className="mx-auto w-full max-w-(--chat-column-width) rounded-lg border-hairline"
        />
        </CodeSelectionMenu>
      )}

      {ready && isOffice && (
        <Suspense
          fallback={
            <div className="flex h-full items-center justify-center gap-2 text-body text-muted-foreground">
              <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              Preparing Office preview…
            </div>
          }
        >
          <ChatOfficePreview
            blob={ready.blob}
            kind={kind}
            name={file.name}
            downloadAction={downloadButton}
            onTextReady={setOfficeText}
          />
        </Suspense>
      )}

      {ready && kind === "audio" && (
        <div className="flex h-full items-center justify-center rounded-lg border-hairline bg-background p-4">
          <audio src={ready.url} controls className="w-full" />
        </div>
      )}

      {ready && kind === "video" && (
        <div className="flex h-full items-center justify-center rounded-lg border-hairline bg-background p-3">
          <video src={ready.url} controls className="max-h-full max-w-full rounded" />
        </div>
      )}

      {ready && kind === "unsupported" && (
        <div className="flex h-full flex-col items-center justify-center gap-3 rounded-lg border-hairline bg-background p-6 text-center">
          <FileTypeIcon name={file.name} mimeType={file.mimeType} className="h-16 w-auto" />
          <p className="max-w-xs text-body text-muted-foreground">
            This file type cannot be shown here yet. Download it to open it on your device.
          </p>
          {downloadButton}
        </div>
      )}
    </ModalFrame>
  );
}

/**
 * Modal pratinjau berkas dan artefak di tengah layar (25c.4, tab T5; bingkai T4).
 * Menggantikan panel geser kanan warisan: semua pembuka (rail Files, artefak non-inline, kartu berkas) memakai modal ini.
 */
export function ChatFilePreviewPanel({
  file,
  runtimeKey,
  onClose,
  onReupload,
  onSend,
  loader = downloadChatFile,
}: {
  file: PreviewTarget;
  runtimeKey?: string;
  onClose: () => void;
  onReupload?: () => void;
  onSend?: (text: string) => void;
  /** Injeksi loader untuk fixture dev/test; produksi tetap memakai unduhan Storage. */
  loader?: (fileId: string) => Promise<ChatFileDownloadResult>;
}) {
  if (isArtifactPreview(file)) {
    return <ArtifactPreviewModal target={file} onClose={onClose} onSend={onSend} />;
  }
  if (isDiffPreview(file)) {
    return <DiffPreviewModal target={file} onClose={onClose} />;
  }
  return <FilePreviewModal file={file} runtimeKey={runtimeKey} onClose={onClose} onReupload={onReupload} loader={loader} />;
}
