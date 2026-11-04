import { collectResponseSections, isLongReadingAnswer } from "@/lib/chat/sections";
import { SectionActionsContext } from "@/lib/chat/section-context";
import { useI18n } from "@/lib/i18n";
import type { ReadingMessage } from "@/components/chat-reading-mode";
import { segmentsForMessage } from "@/lib/chat-segments";
import { pairBeforeAfter } from "@/lib/code-block-meta";
import type { ResponseOutline } from "@/lib/chat/outline";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChatSegmentList, type SegmentInsert } from "@/components/chat-segment-list";
import { ChatResponseToc } from "@/components/chat-response-toc";
import { ChatBubble, ChatMarkdown, prepareMarkdownText } from "@/components/chat-markdown";
import { ChatStreamStatus, ChatVersionNavigator } from "@/components/chat-stream-status";
import type { ActionDecisionInput, ImageResult, WebSource } from "@/lib/chat-sse";
import { isFinalMessage, type ResponseVersion, type StreamStatus } from "@/lib/stream-status";

type BotMessage = {
  id: string;
  text: string;
  error?: boolean;
  streaming?: boolean;
  responseOutline?: ResponseOutline;
  artifacts?: Record<string, unknown>[] | null;
  segments?: unknown;
  protocolVersion?: number;
  webSources?: WebSource[];
  images?: ImageResult[];
  streamStatus?: StreamStatus;
  errorMessage?: string;
  versionNumber?: number;
  versions?: ResponseVersion[];
  source?: "local";
  createdAt?: number;
};

/**
 * Satu jawaban bot: outline streaming dan TOC final, segmen berurutan, status stream yang jujur (putus/batal/gagal tidak
 * pernah tampil selesai), dan versi sebelumnya yang dipertahankan saat retry.
 */
export function ChatBotResponse({
  message,
  pending,
  canRetry,
  reduceMotion,
  onRetry,
  onSend,
  onRepairDiagram,
  onOpenPanel,
  onRespondToAction,
  onDisplayedVersionChange,
  onReadingMessageChange,
  activityInserts,
  allowSectionActions = false,
  canSendSectionFollowup = false,
}: {
  /** Melaporkan pesan yang layak dibuka di Mode baca (jawaban panjang final), atau null. */
  onReadingMessageChange?: (message: ReadingMessage | null) => void;
  message: BotMessage;
  allowSectionActions?: boolean;
  canSendSectionFollowup?: boolean;
  pending: boolean;
  canRetry: boolean;
  reduceMotion?: boolean | null;
  onRetry: () => void;
  onSend: (text: string) => void;
  /** Ada hanya bila jawaban ini boleh diregenerasi di tempat (jawaban terakhir, final). */
  onRepairDiagram?: (failedCode: string, error?: string) => void;
  onOpenPanel: (artifact: Record<string, unknown>) => void;
  onRespondToAction: (
    decisions: ActionDecisionInput[],
  ) => Promise<{ ok: boolean; results?: Array<{ id: string; status: string; detail?: string }> }>;
  onDisplayedVersionChange?: (version: ResponseVersion) => void;
  /** Grup aktivitas yang menyela narasi (R4b); hanya untuk versi terbaru. */
  activityInserts?: readonly SegmentInsert[];
}) {
  const contentRef = useRef<HTMLDivElement>(null);
  const { lang } = useI18n();
  const final = isFinalMessage(message);
  const allVersions = useMemo<ResponseVersion[]>(
    () => [
      ...(message.versions ?? []),
      {
        version: message.versionNumber ?? (message.versions?.length ?? 0) + 1,
        status: message.streamStatus ?? "final",
        text: message.text,
        artifacts: message.artifacts,
        errorMessage: message.errorMessage,
        createdAt: Date.now(),
      },
    ],
    [
      message.artifacts,
      message.errorMessage,
      message.streamStatus,
      message.text,
      message.versionNumber,
      message.versions,
    ],
  );
  const [position, setPosition] = useState(allVersions.length - 1);
  const latestPosition = allVersions.length - 1;
  const safePosition = Math.min(position, latestPosition);
  const selected = allVersions[safePosition];
  const showingLatest = safePosition === latestPosition;

  const displayedMessage = useMemo<ReadingMessage>(
    () => ({
      id: message.id,
      text: selected.text,
      createdAt: showingLatest ? (message.createdAt ?? selected.createdAt) : selected.createdAt,
      artifacts: selected.artifacts,
      segments: showingLatest ? message.segments : selected.segments,
      protocolVersion: showingLatest ? message.protocolVersion : selected.segments ? 2 : undefined,
      webSources: showingLatest ? message.webSources : undefined,
      images: showingLatest ? message.images : undefined,
    }),
    [
      message.id,
      message.createdAt,
      message.segments,
      message.protocolVersion,
      message.webSources,
      message.images,
      selected,
      showingLatest,
    ],
  );
  const sectionData = useMemo(
    () =>
      allowSectionActions &&
      selected.status === "final" &&
      !message.streaming &&
      !message.error &&
      !message.source
        ? collectResponseSections(
            (showingLatest
              ? segmentsForMessage(displayedMessage)
              : [{ id: "s1", type: "markdown" as const, text: displayedMessage.text }]
            )
              .filter((segment) => segment.type === "markdown")
              .map((segment) => ({
                key: segment.id,
                text: pairBeforeAfter(
                  prepareMarkdownText(
                    segment.text,
                    displayedMessage.webSources,
                    displayedMessage.images,
                  ),
                ),
              })),
          )
        : null,
    [
      allowSectionActions,
      selected.status,
      message.streaming,
      message.error,
      message.source,
      displayedMessage,
      showingLatest,
    ],
  );
  const sectionContext = useMemo(
    () =>
      sectionData
        ? { byPosition: sectionData.byPosition, canSend: canSendSectionFollowup, onSend }
        : null,
    [sectionData, canSendSectionFollowup, onSend],
  );

  useEffect(() => {
    setPosition(latestPosition);
  }, [latestPosition, message.id]);

  useEffect(() => {
    onDisplayedVersionChange?.(selected);
  }, [onDisplayedVersionChange, selected]);

  // Mode baca tidak lagi tombol teks di atas jawaban: pemanggil menampilkannya sebagai ikon di baris aksi jawaban.
  const longReading = Boolean(
    sectionData && isLongReadingAnswer(sectionData.markdown, sectionData.sections.length),
  );
  useEffect(() => {
    onReadingMessageChange?.(longReading ? displayedMessage : null);
  }, [onReadingMessageChange, longReading, displayedMessage]);

  return (
    <div className="space-y-2">
      <ChatResponseToc
        containerRef={contentRef}
        messageId={message.id}
        active={final && showingLatest}
        contentKey={`${lang}:${selected.text}`}
        segmentsKey={message.segments}
        outline={message.streaming && showingLatest ? message.responseOutline : undefined}
        reduceMotion={reduceMotion}
      />
      {/* aria-busy menahan pembaca layar sampai selesai; konten TIDAK berupa live region agar token tidak dibacakan satu per satu. */}
      <SectionActionsContext.Provider value={sectionContext}>
        <div ref={contentRef} aria-busy={Boolean(message.streaming)} className="space-y-2">
          {showingLatest ? (
            <ChatSegmentList
              message={message}
              pending={pending}
              streaming={Boolean(message.streaming)}
              reduceMotion={reduceMotion}
              onSend={onSend}
              onRepairDiagram={onRepairDiagram}
              onOpenPanel={onOpenPanel}
              onRespondToAction={onRespondToAction}
              inserts={activityInserts}
            />
          ) : (
            <ChatBubble role="bot" error={selected.status === "failed"}>
              <ChatMarkdown text={selected.text || selected.errorMessage || ""} sectionScope="s1" />
            </ChatBubble>
          )}
        </div>
      </SectionActionsContext.Provider>
      {showingLatest && (
        <ChatStreamStatus
          status={message.streamStatus}
          errorMessage={message.errorMessage}
          canRetry={canRetry}
          onRetry={onRetry}
          versionNumber={message.versionNumber}
        />
      )}
      {message.versions && message.versions.length > 0 && (
        <ChatVersionNavigator
          versions={allVersions}
          position={safePosition}
          onChange={setPosition}
        />
      )}
    </div>
  );
}
