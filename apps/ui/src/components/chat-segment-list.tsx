import { ChatCalcScope } from "@/components/chat-calc";
import { useI18n } from "@/lib/i18n";
import { Component, type ErrorInfo, type ReactNode } from "react";
import { motion } from "framer-motion";
import { ChatBubble, ChatMarkdown } from "@/components/chat-markdown";
import { ChatArtifactBlock } from "@/components/chat-artifact-block";
import type { ActionDecisionInput, ImageResult, WebSource } from "@/lib/chat-sse";
import {
  artifactFallbackText,
  segmentsForMessage,
  type ResponseSegment,
} from "@/lib/chat-segments";
import { useVisualEvents } from "@/lib/visual-events";

type ActionResult = {
  ok: boolean;
  results?: Array<{ id: string; status: string; detail?: string }>;
};

type SegmentMessage = {
  id?: string;
  text: string;
  error?: boolean;
  artifacts?: Record<string, unknown>[] | null;
  segments?: unknown;
  protocolVersion?: number;
  webSources?: WebSource[];
  images?: ImageResult[];
  source?: "local";
};

/**
 * Renderer yang melempar exception tidak boleh menghilangkan jawaban: batas error per visual mengganti visual itu
 * dengan teks Markdown yang membawa informasi inti; teks di sekitarnya tetap tampil.
 */
export class VisualBoundary extends Component<
  { fallback: ReactNode; children: ReactNode; onError?: () => void },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(
      "[chat-segments] renderer visual gagal, memakai teks pengganti",
      error,
      info.componentStack,
    );
    this.props.onError?.();
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function artifactOf(
  segment: ResponseSegment,
  artifacts: Record<string, unknown>[] | null | undefined,
) {
  if (segment.type === "markdown" || segment.type === "citation_group") return undefined;
  const indexed =
    typeof segment.artifact_index === "number" ? artifacts?.[segment.artifact_index] : undefined;
  if (indexed) return indexed;
  return segment.type === "artifact_ref" ? undefined : segment.payload;
}

/**
 * Merender pesan bot sebagai urutan segmen (protokol v2, atau pesan lama lewat adapter): teks -> visual -> teks pada
 * posisi semantiknya, tanpa mengelompokkan artifact di akhir. `suggestions` dirender oleh chip saran, bukan di sini;
 * `citation_group` hanya metadata audit (sumber tampil di panel sumber dan chip sitasi).
 */
export function ChatSegmentList({
  message,
  pending,
  streaming,
  reduceMotion,
  readOnly,
  onSend,
  onRepairDiagram,
  onOpenPanel,
  onRespondToAction,
}: {
  message: SegmentMessage;
  pending: boolean;
  streaming?: boolean;
  reduceMotion?: boolean | null;
  readOnly?: boolean;
  onSend: (text: string) => void;
  onRepairDiagram?: (failedCode: string, error?: string) => void;
  onOpenPanel: (artifact: Record<string, unknown>) => void;
  onRespondToAction: (decisions: ActionDecisionInput[]) => Promise<ActionResult>;
}) {
  const { t } = useI18n();
  const track = useVisualEvents(message.id);
  const segments = segmentsForMessage(message);
  const lastMarkdownIndex = segments.reduce(
    (last, segment, index) => (segment.type === "markdown" ? index : last),
    -1,
  );
  if (segments.length === 0) {
    // Bubble kosong selama streaming awal; tidak ada jawaban sama sekali bila sudah selesai.
    return streaming ? (
      <ChatBubble role="bot" error={message.error} source={message.source}>
        {""}
      </ChatBubble>
    ) : null;
  }
  const markdownText = segments.flatMap((segment) => (segment.type === "markdown" ? [segment.text] : [])).join("\n\n");
  return (
    <ChatCalcScope text={markdownText} streaming={Boolean(streaming)}>
      {segments.map((segment, position) => {
        if (segment.type === "citation_group") return null;
        if (segment.type === "markdown") {
          return (
            <ChatBubble
              key={segment.id}
              role="bot"
              error={message.error}
              hideLabel={position > 0}
              source={message.source}
            >
              <ChatMarkdown
                text={segment.text}
                sectionScope={segment.id}
                webSources={message.webSources}
                images={message.images}
                streaming={Boolean(streaming && position === lastMarkdownIndex)}
              />
            </ChatBubble>
          );
        }
        if (segment.type === "artifact_ref" && segment.artifact_type === "suggestions") return null;
        const artifact = artifactOf(segment, message.artifacts);
        if (!artifact) {
          return (
            <ChatBubble key={segment.id} role="bot" error={message.error} source={message.source}>
              <ChatMarkdown text={segment.type === "artifact_ref" ? (segment.title ?? "") : ""} />
            </ChatBubble>
          );
        }
        if (readOnly && (artifact.type === "web-app" || artifact.type === "action"))
          return (
            <ChatBubble key={segment.id} role="bot" hideLabel>
              <div className="rounded-lg border border-border p-3 text-sm">
                <p className="font-medium">
                  {typeof artifact.title === "string"
                    ? artifact.title
                    : t("bot.reading.interactive")}
                </p>
                <p className="text-muted-foreground">{t("bot.reading.interactiveNote")}</p>
              </div>
            </ChatBubble>
          );
        const fallback = (
          <ChatBubble role="bot" error={message.error} source={message.source}>
            <ChatMarkdown text={artifactFallbackText(artifact)} />
          </ChatBubble>
        );
        return (
          <motion.div
            key={segment.id}
            data-segment-type={segment.type}
            inert={readOnly ? true : undefined}
            className={readOnly ? "[&_button]:hidden" : undefined}
            initial={reduceMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={
              reduceMotion
                ? { duration: 0 }
                : {
                    duration: 0.35,
                    delay: Math.min(position * 0.04, 0.3),
                    ease: [0.22, 1, 0.36, 1],
                  }
            }
          >
            <VisualBoundary
              fallback={fallback}
              onError={() =>
                track(
                  typeof artifact.type === "string" && artifact.type ? artifact.type : "other",
                  "render_error",
                  {
                    detail: "boundary",
                    key: segment.id,
                  },
                )
              }
            >
              <ChatArtifactBlock
                artifact={artifact}
                messageId={message.id}
                artifactKey={segment.id}
                pending={pending}
                onSend={onSend}
                onRepairDiagram={onRepairDiagram}
                onOpenPanel={onOpenPanel}
                onRespondToAction={onRespondToAction}
              />
            </VisualBoundary>
          </motion.div>
        );
      })}
    </ChatCalcScope>
  );
}
