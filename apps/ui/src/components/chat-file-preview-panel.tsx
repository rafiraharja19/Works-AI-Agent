import { lazy, Suspense, useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Download, Loader2, Maximize2, Minimize2 } from "lucide-react";
import { ChatMarkdown } from "@/components/chat-markdown";
import { FileTypeIcon } from "@/components/file-type-icon";
import { IconButton } from "@/components/icon-button";
import { PanelHeader } from "@/components/panel-header";
import { downloadChatFile, downloadStoredFile, type ChatFileDownloadResult } from "@/lib/conversations";
import { previewKind, type PreviewTarget } from "@/lib/file-preview";
import { SaveMenu } from "@/components/files/save-menu";
import { downloadBlob } from "@/lib/files/save-file";
import { useDimLayer } from "@/lib/title-bar-dim";
import { CodeView } from "@/components/code-view";
import { normalizeCodeLanguage } from "@/lib/code-block-meta";
import { useShowLineNumbers } from "@/lib/use-code-theme";
import { useModalPanelFocus } from "@/hooks/use-modal-panel-focus";
import { UnstyledButton } from "@/components/ui/unstyled";

const MAX_TEXT_CHARS = 200_000;
const ChatOfficePreview = lazy(() =>
  import("@/components/chat-office-preview").then((module) => ({
    default: module.ChatOfficePreview,
  })),
);

type Loaded = { blob: Blob; url: string; text?: string };
type LoadError = Extract<ChatFileDownloadResult, { error: string }>["error"];
type State =
  { status: "loading" } | { status: "error"; error: LoadError } | ({ status: "ready" } & Loaded);

const CARD =
  "flex h-full w-full flex-col overflow-hidden rounded-xl border-hairline bg-surface";
const EXPANDED_CARD =
  "flex h-full w-full flex-col overflow-hidden rounded-xl border-hairline-strong bg-surface shadow-popover";

function extensionLabel(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0
    ? name
        .slice(dot + 1)
        .toUpperCase()
        .slice(0, 5)
    : "FILE";
}

/**
 * File disalin ke Blob URL lokal untuk preview; URL Storage tidak pernah dirender atau dibuka.
 * Kegagalan unduhan diteruskan sebagai alasan yang bisa ditindaklanjuti oleh pengguna.
 */
export function ChatFilePreviewPanel({
  file,
  modal,
  onClose,
  onReupload,
  loader = downloadChatFile,
}: {
  file: PreviewTarget;
  modal: boolean;
  onClose: () => void;
  onReupload?: () => void;
  /** Injeksi loader untuk fixture dev; produksi tetap memakai unduhan Storage. */
  loader?: (fileId: string) => Promise<ChatFileDownloadResult>;
}) {
  const panelRef = useRef<HTMLElement>(null);
  const headingId = useId();
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [expanded, setExpanded] = useState(false);
  useDimLayer(expanded);
  const showLineNumbers = useShowLineNumbers();
  const kind = previewKind(file.name, file.mimeType);

  useModalPanelFocus({
    active: true,
    modal: modal || expanded,
    containerRef: panelRef,
    initialFocusRef: panelRef,
    onClose: expanded ? () => setExpanded(false) : onClose,
  });

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;
    setState({ status: "loading" });
    void (async () => {
      try {
        const downloaded = await (file.storagePath ? downloadStoredFile(file.storagePath) : loader(file.fileId));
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
            : undefined;
        if (cancelled) return;
        objectUrl = URL.createObjectURL(typed);
        setState({ status: "ready", blob: typed, url: objectUrl, text });
      } catch {
        if (!cancelled) setState({ status: "error", error: "unknown" });
      }
    })();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attempt, file.fileId, file.storagePath, kind, loader]);

  useEffect(() => setExpanded(false), [file.fileId]);

  const handleDownload = useCallback(() => {
    if (state.status !== "ready") return;
    downloadBlob(file.name, state.blob);
  }, [file.name, state]);

  const ready = state.status === "ready" ? state : null;
  const errorMessage =
    state.status !== "error"
      ? null
      : {
          expired: "This file has expired or was deleted. Upload it again to continue.",
          forbidden: "You do not have permission to open this file.",
          network: "The connection failed while loading this file. Check it and try again.",
          unknown: "This file could not be loaded because of an unknown error.",
        }[state.error];

  const card = (
    <aside
      ref={panelRef}
      role={modal || expanded ? "dialog" : undefined}
      aria-modal={modal || expanded ? "true" : undefined}
      aria-labelledby={headingId}
      tabIndex={-1}
      className={expanded ? EXPANDED_CARD : CARD}
    >
      <PanelHeader
        title={file.name}
        subtitle={extensionLabel(file.name)}
        headingId={headingId}
        onClose={onClose}
        closeLabel="Close file preview"
        closeVariant="close"
        actions={
          <>
            <SaveMenu getBlob={async () => (ready as { blob: Blob }).blob} name={file.name} disabled={!ready}>
              {() => (
                <IconButton label="Download file" size="sm" variant="secondary" showTooltip>
                  <Download aria-hidden="true" />
                </IconButton>
              )}
            </SaveMenu>
            <IconButton
              label={expanded ? "Collapse preview" : "Expand preview"}
              size="sm"
              variant="secondary"
              showTooltip
              onClick={() => setExpanded((value) => !value)}
              aria-pressed={expanded}
            >
              {expanded ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}
            </IconButton>
          </>
        }
      />

      <div className="min-h-0 flex-1 overflow-auto bg-surface-2/40 p-3">
        {state.status === "loading" && (
          <div
            role="status"
            className="flex h-full items-center justify-center gap-2 text-body text-muted-foreground"
          >
            <Loader2 className="size-4 animate-spin" aria-hidden />
            Loading file…
          </div>
        )}

        {state.status === "error" && (
          <div
            role="alert"
            className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center"
          >
            <p className="text-body text-muted-foreground">{errorMessage}</p>
            {state.error === "network" && (
              <UnstyledButton
                type="button"
                onClick={() => setAttempt((count) => count + 1)}
                className="rounded-lg border border-border bg-surface px-3 py-1.5 text-footnote font-semibold text-foreground transition-colors hover:border-accent hover:bg-accent/10"
              >
                Try again
              </UnstyledButton>
            )}
            {state.error === "expired" && (
              <UnstyledButton
                type="button"
                onClick={onReupload}
                className="rounded-lg border border-border bg-surface px-3 py-1.5 text-footnote font-semibold text-foreground transition-colors hover:border-accent hover:bg-accent/10"
              >
                Upload again
              </UnstyledButton>
            )}
            {state.error === "forbidden" && (
              <UnstyledButton
                type="button"
                onClick={onClose}
                className="rounded-lg border border-border bg-surface px-3 py-1.5 text-footnote font-semibold text-foreground transition-colors hover:border-accent hover:bg-accent/10"
              >
                Close
              </UnstyledButton>
            )}
            {state.error === "unknown" && (
              <UnstyledButton
                type="button"
                onClick={() => setAttempt((count) => count + 1)}
                className="rounded-lg border border-border bg-surface px-3 py-1.5 text-footnote font-semibold text-foreground transition-colors hover:border-accent hover:bg-accent/10"
              >
                Try again
              </UnstyledButton>
            )}
          </div>
        )}

        {ready && kind === "image" && (
          <div className="flex min-h-full items-center justify-center rounded-lg border-hairline bg-background p-3">
            <img
              src={ready.url}
              alt={file.name}
              className="max-h-full max-w-full rounded object-contain"
            />
          </div>
        )}
        {ready && kind === "pdf" && (
          <iframe
            src={ready.url}
            title={file.name}
            className="h-full min-h-[24rem] w-full rounded-lg border-hairline bg-paper"
          />
        )}
        {ready && kind === "markdown" && (
          <article className="mx-auto w-full max-w-3xl rounded-lg border-hairline bg-background p-5">
            <ChatMarkdown text={ready.text ?? ""} />
          </article>
        )}
        {ready && kind === "text" && (
          <CodeView
            code={(ready.text ?? "").replace(/\n$/, "")}
            language={normalizeCodeLanguage(file.name.includes(".") ? file.name.split(".").pop() : undefined)}
            lineNumbers={showLineNumbers}
            wrap
            label={file.name}
            className="mx-auto w-full max-w-3xl rounded-lg border-hairline"
          />
        )}
        {ready && (kind === "docx" || kind === "xlsx" || kind === "csv" || kind === "pptx") && (
          <Suspense
            fallback={
              <div className="flex h-full items-center justify-center gap-2 text-body text-muted-foreground">
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
                Preparing Office preview…
              </div>
            }
          >
            <ChatOfficePreview
              blob={ready.blob}
              kind={kind}
              name={file.name}
              onDownload={handleDownload}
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
            <p className="max-w-xs text-body text-muted-foreground">This file type cannot be shown here yet. Download it to open it on your device.</p>
            <UnstyledButton
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-1.5 text-footnote font-semibold text-foreground transition-colors hover:border-accent hover:bg-accent/10"
            >
              <Download className="icon-sm" aria-hidden />
              Download file
            </UnstyledButton>
          </div>
        )}
      </div>
    </aside>
  );

  if (!expanded || typeof document === "undefined") return card;
  return createPortal(
    <div
      className="fixed inset-0 z-(--z-modal) flex items-center justify-center bg-[var(--overlay)] px-3 pb-2 pt-[calc(var(--window-controls-h)+8px)] backdrop-blur-[2px] sm:px-4"
      onClick={() => setExpanded(false)}
    >
      <div
        data-file-preview-dialog=""
        className="h-full max-h-[calc(100vh-var(--window-controls-h)-16px)] w-[min(96vw,72rem)] max-w-none"
        onClick={(event) => event.stopPropagation()}
      >
        {card}
      </div>
    </div>,
    document.body,
  );
}
