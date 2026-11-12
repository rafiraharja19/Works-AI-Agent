import { FeatureBoundary } from "@/components/feature-boundary";
import { useId, useRef, type KeyboardEvent } from "react";
import { ChevronLeft, ChevronRight, MapPin } from "lucide-react";
import { ChatArtifactDiagram } from "@/components/chat-artifact-diagram";
import { ChatArtifactDocument } from "@/components/chat-artifact-document";
import { ChatArtifactTable } from "@/components/chat-artifact-table";
import { ChatArtifactCarousel } from "@/components/chat-artifact-carousel";
import { ChatArtifactWebApp } from "@/components/chat-artifact-webapp";
import { ChatArtifactImage } from "@/components/chat-artifact-image";
import { ChatArtifactChart } from "@/components/chat-artifact-chart";
import { ChatArtifactParametricChart } from "@/components/chat-artifact-parametric-chart";
import { ChatMarkdown } from "@/components/chat-markdown";
import { PanelHeader } from "@/components/panel-header";
import { IconButton } from "@/components/icon-button";
import { useI18n } from "@/lib/i18n";
import { artifactTypeLabel } from "@/components/chat-artifact-card";
import { useModalPanelFocus } from "@/hooks/use-modal-panel-focus";
import { artifactFallbackText } from "@/lib/chat-segments";

/** Satu artifact yang sudah "diratakan" dari message.artifacts[]. `id`
 * adalah kunci stabil `${messageId}:${indeks artifact dalam pesan}` --
 * dipakai untuk navigasi prev/next di panel ini. */
export type ArtifactEntry = {
  id: string;
  messageId: string;
  artifact: Record<string, unknown>;
};

export function ChatArtifactPanel({
  entries,
  activeId,
  modal,
  onClose,
  onNavigate,
  onSend,
  onJumpToMessage,
}: {
  /** Hanya entri artifact non-terminal (bukan action) -- filter
   * dilakukan pemanggil (bot.tsx). */
  entries: ArtifactEntry[];
  activeId: string;
  modal: boolean;
  onClose: () => void;
  onNavigate: (id: string) => void;
  onSend?: (text: string) => void;
  onJumpToMessage?: (messageId: string) => void;
}) {
  const { t } = useI18n();
  const panelRef = useRef<HTMLElement>(null);
  const headingId = useId();
  useModalPanelFocus({
    active: true,
    modal,
    containerRef: panelRef,
    initialFocusRef: panelRef,
    onClose,
  });

  const index = entries.findIndex((entry) => entry.id === activeId);
  const active = entries[index];

  if (!active) return null;

  const artifact = active.artifact;
  const type = typeof artifact.type === "string" ? artifact.type : "";
  const title =
    typeof artifact.title === "string" && artifact.title
      ? artifact.title
      : artifactTypeLabel(type, t);

  const goPrev = () => {
    if (index > 0) onNavigate(entries[index - 1].id);
  };
  const goNext = () => {
    if (index < entries.length - 1) onNavigate(entries[index + 1].id);
  };
  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    if (target.matches("input, textarea, select, [contenteditable='true']")) return;
    if (event.key === "ArrowLeft" && index > 0) {
      event.preventDefault();
      goPrev();
    }
    if (event.key === "ArrowRight" && index < entries.length - 1) {
      event.preventDefault();
      goNext();
    }
  };

  return (
    <aside
      ref={panelRef}
      role={modal ? "dialog" : undefined}
      aria-modal={modal ? "true" : undefined}
      aria-labelledby={headingId}
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      className="flex h-full w-full flex-col overflow-hidden rounded-xl border border-border bg-surface"
    >
      <PanelHeader
        title={title}
        subtitle={artifactTypeLabel(type, t)}
        headingId={headingId}
        onClose={onClose}
        closeLabel={t("bot.artifactClose")}
        closeVariant="close"
        actions={
          <>
          {entries.length > 1 && (
            <div className="flex items-center gap-1">
              <IconButton label={t("bot.artifactPrev")} onClick={goPrev} disabled={index <= 0} size="sm" variant="secondary">
                <ChevronLeft aria-hidden="true" />
              </IconButton>
              <span className="font-mono text-footnote tabular-nums text-muted-foreground">
                {index + 1}/{entries.length}
              </span>
              <IconButton label={t("bot.artifactNext")} onClick={goNext} disabled={index >= entries.length - 1} size="sm" variant="secondary">
                <ChevronRight aria-hidden="true" />
              </IconButton>
            </div>
          )}
          {onJumpToMessage && (
            <IconButton label={t("bot.artifactJumpToMessage")} onClick={() => onJumpToMessage(active.messageId)} size="sm" variant="secondary" showTooltip>
              <MapPin aria-hidden="true" />
            </IconButton>
          )}
          </>
        }
      />
      <div className="flex-1 overflow-y-auto p-4">
        <FeatureBoundary label={type} resetKey={artifact}>
        {type === "table" && <ChatArtifactTable artifact={artifact} />}
        {type === "diagram" && <ChatArtifactDiagram artifact={artifact} />}
        {type === "document" && <ChatArtifactDocument artifact={artifact} />}
        {type === "carousel" && <ChatArtifactCarousel artifact={artifact} />}
        {type === "chart" && <ChatArtifactChart artifact={artifact} />}
        {type === "parametric-chart" && <ChatArtifactParametricChart artifact={artifact} />}
        {type === "web-app" && <ChatArtifactWebApp artifact={artifact} onSend={onSend} />}
        {type === "image" && <ChatArtifactImage artifact={artifact} />}
        {type !== "table" &&
          type !== "diagram" &&
          type !== "document" &&
          type !== "carousel" &&
          type !== "chart" &&
          type !== "parametric-chart" &&
          type !== "web-app" &&
          type !== "image" && (
            <ChatMarkdown text={artifactFallbackText(artifact)} />
          )}
        </FeatureBoundary>
      </div>
    </aside>
  );
}
