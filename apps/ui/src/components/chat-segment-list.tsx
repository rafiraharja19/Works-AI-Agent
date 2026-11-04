import { ChatCalcScope } from "@/components/chat-calc";
import { useI18n } from "@/lib/i18n";
import { Component, Fragment, type ErrorInfo, type ReactNode } from "react";
import { motion } from "framer-motion";
import { ChatBubble, ChatMarkdown } from "@/components/chat-markdown";
import { ChatArtifactBlock } from "@/components/chat-artifact-block";
import type { ActionDecisionInput, ImageResult, WebSource } from "@/lib/chat-sse";
import {
  artifactFallbackText,
  segmentsForMessage,
  type ResponseSegment,
} from "@/lib/chat-segments";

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
      "[chat-segments] visual renderer failed, using fallback text",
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

/** Sisipan di tengah teks (R4b): `offset` = karakter teks jawaban yang sudah terkirim saat sisipan dimulai. */
export type SegmentInsert = { key: string; offset: number; node: ReactNode };

type Entry = { kind: "segment"; segment: ResponseSegment } | { kind: "insert"; insert: SegmentInsert };

/** Titik potong aman: bukan di dalam blok kode terbuka (jumlah ``` ganjil), selain itu persis di posisi. */
function safeSplit(text: string, index: number): number {
  const before = text.slice(0, index);
  return ((before.match(/```/g) ?? []).length % 2 === 1) ? text.length : index;
}

/** Menyelipkan sisipan ke urutan segmen: teks markdown dipotong di posisi sisipan (koordinat teks datar, antar-segmen "

"). */
export function interleaveInserts(segments: ResponseSegment[], inserts: readonly SegmentInsert[] | undefined): Entry[] {
  if (!inserts || inserts.length === 0) return segments.map((segment) => ({ kind: "segment" as const, segment }));
  const pending = [...inserts].sort((a, b) => a.offset - b.offset);
  const out: Entry[] = [];
  let cursor = 0;
  let firstMarkdown = true;
  for (const segment of segments) {
    if (segment.type !== "markdown" || segment.text.length === 0) {
      out.push({ kind: "segment", segment });
      continue;
    }
    if (!firstMarkdown) cursor += 2;
    firstMarkdown = false;
    const start = cursor;
    const end = start + segment.text.length;
    cursor = end;
    let from = 0;
    let piece = 0;
    const emit = (to: number) => {
      const text = segment.text.slice(from, to);
      if (text.trim().length > 0) out.push({ kind: "segment", segment: { ...segment, id: piece === 0 && from === 0 ? segment.id : `${segment.id}~${piece}`, text } });
      if (text.trim().length > 0) piece += 1;
      from = to;
    };
    while (pending.length > 0 && pending[0]!.offset < end) {
      const at = safeSplit(segment.text, Math.min(segment.text.length, Math.max(from, pending[0]!.offset - start)));
      emit(at);
      out.push({ kind: "insert", insert: pending.shift()! });
    }
    if (from === 0) out.push({ kind: "segment", segment });
    else emit(segment.text.length);
  }
  for (const insert of pending) out.push({ kind: "insert", insert });
  return out;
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
  inserts,
}: {
  inserts?: readonly SegmentInsert[];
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
  const segments = segmentsForMessage(message);
  const entries = interleaveInserts(segments, inserts);
  const lastMarkdownIndex = entries.reduce(
    (last, entry, index) => (entry.kind === "segment" && entry.segment.type === "markdown" ? index : last),
    -1,
  );
  if (segments.length === 0) {
    // Bubble kosong selama streaming awal; tidak ada jawaban sama sekali bila sudah selesai.
    const tail = (inserts ?? []).map((insert) => <Fragment key={insert.key}>{insert.node}</Fragment>);
    return streaming ? (
      <>
        <ChatBubble role="bot" error={message.error} source={message.source}>
          {""}
        </ChatBubble>
        {tail}
      </>
    ) : tail.length > 0 ? <>{tail}</> : null;
  }
  const markdownText = segments.flatMap((segment) => (segment.type === "markdown" ? [segment.text] : [])).join("\n\n");
  return (
    <ChatCalcScope text={markdownText} streaming={Boolean(streaming)}>
      {entries.map((entry, position) => {
        if (entry.kind === "insert") return <Fragment key={entry.insert.key}>{entry.insert.node}</Fragment>;
        const segment = entry.segment;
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
              <div className="rounded-lg border border-border p-3 text-body">
                <p className="font-semibold">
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
