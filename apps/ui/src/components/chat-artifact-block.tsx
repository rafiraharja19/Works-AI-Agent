import type { ReactNode } from "react";
import { useI18n } from "@/lib/i18n";
import type { ActionDecisionInput } from "@/lib/chat-sse";
import {
  useTrackVisualView,
  useVisualEvents,
  type VisualDetail,
  type VisualEvent,
} from "@/lib/visual-events";
import { ChatArtifactCard, artifactTypeLabel } from "@/components/chat-artifact-card";
import { ChatArtifactFrame } from "@/components/chat-artifact-frame";
import { ChatArtifactTable } from "@/components/chat-artifact-table";
import { ChatArtifactCarousel } from "@/components/chat-artifact-carousel";
import { ChatArtifactDocument } from "@/components/chat-artifact-document";
import { ChatArtifactDiagram } from "@/components/chat-artifact-diagram";
import { ChatArtifactFeaturedCard } from "@/components/chat-artifact-featured-card";
import { ChatArtifactComparisonCard } from "@/components/chat-artifact-comparison-card";
import { ChatArtifactOptionsCard } from "@/components/chat-artifact-options-card";
import { ChatArtifactRecipe } from "@/components/chat-artifact-recipe";
import { ChatArtifactChart } from "@/components/chat-artifact-chart";
import { ChatArtifactRecommendationCarousel } from "@/components/chat-artifact-recommendation-carousel";
import { ChatArtifactQuiz } from "@/components/chat-artifact-quiz";
import { ChatArtifactAction } from "@/components/chat-artifact-action";
import { ChatArtifactWebApp } from "@/components/chat-artifact-webapp";
import { ChatArtifactKpiCard } from "@/components/chat-artifact-kpi-card";
import { ChatArtifactProgress } from "@/components/chat-artifact-progress";
import { ChatArtifactStatus } from "@/components/chat-artifact-status";
import { ChatArtifactParametricChart } from "@/components/chat-artifact-parametric-chart";

/**
 * Tipe artifact yang SELALU dirender penuh inline di kolom chat, apapun isi
 * artifact-nya. Diekspor supaya bot.tsx bisa dipakai bareng isInlineArtifact
 * tanpa menduplikasi daftar ini secara terpisah.
 */
export const INLINE_ARTIFACT_TYPES = new Set([
  "table",
  "carousel",
  "document",
  "diagram",
  "featured-card",
  "comparison-card",
  "options-card",
  "recipe",
  "chart",
  "recommendation-carousel",
  "quiz",
  "action",
  "kpi-card",
  "progress",
  "status",
  "parametric-chart",
]);

/**
 * Sama seperti INLINE_ARTIFACT_TYPES, tapi juga menangani web-app yang
 * inline-nya bergantung pada display_hint per-artifact (diisi backend dari
 * attribute display="inline"/"panel" pada tag <artifact>, default "inline"
 * kalau field-nya hilang -- lihat RawArtifact di schemas.py backend).
 * Dipakai baik oleh dispatcher di bawah maupun oleh bot.tsx untuk logic
 * auto-buka panel, supaya keduanya selalu sinkron.
 */
export function isInlineArtifact(artifact: Record<string, unknown>): boolean {
  const type = typeof artifact.type === "string" ? artifact.type : "";
  if (INLINE_ARTIFACT_TYPES.has(type)) return true;
  if (type === "web-app") return artifact.display_hint !== "panel";
  return false;
}

/**
 * Dispatcher terpusat: satu artifact -> representasi inline yang tepat di
 * kolom chat. Tipe yang isInlineArtifact()-nya true dirender penuh inline;
 * sisanya (image/dll -- termasuk tipe baru yang belum dikenal, atau web-app
 * dengan display_hint "panel") jatuh ke ChatArtifactCard yang membuka panel
 * lewat onOpenPanel. Dipakai per-item dari message.artifacts (array) di
 * bot.tsx, supaya satu pesan bisa merender lebih dari satu artifact.
 */
export function ChatArtifactBlock({
  artifact,
  messageId,
  artifactKey,
  pending,
  onSend,
  onRepairDiagram: onRepairDiagramProp,
  onOpenPanel: openPanelProp,
  onRespondToAction,
}: {
  artifact: Record<string, unknown>;
  /** Untuk pencatatan penggunaan visual (P2-2); tanpa isi pesan. */
  messageId?: string;
  artifactKey?: string;
  pending: boolean;
  onSend: (text: string) => void;
  onRepairDiagram?: (failedCode: string, error?: string) => void;
  onOpenPanel: (artifact: Record<string, unknown>) => void;
  onRespondToAction: (
    decisions: ActionDecisionInput[],
  ) => Promise<{ ok: boolean; results?: Array<{ id: string; status: string; detail?: string }> }>;
}) {
  const { t } = useI18n();
  const type = typeof artifact.type === "string" ? artifact.type : "";
  const visualType = type || "other";
  const track = useVisualEvents(messageId);
  useTrackVisualView(track, visualType, artifactKey, type !== "" && type !== "action");
  const onOpenPanel = (target: Record<string, unknown>) => {
    track(visualType, "expand");
    openPanelProp(target);
  };
  const onRepairDiagram = onRepairDiagramProp
    ? (failedCode: string, error?: string) => {
        track("diagram", "repair");
        onRepairDiagramProp(failedCode, error);
      }
    : undefined;
  const onDiagramEvent = (event: VisualEvent, detail?: VisualDetail) => track("diagram", event, { detail });
  const title =
    typeof artifact.title === "string" && artifact.title
      ? artifact.title
      : artifactTypeLabel(type, t);
  const frame = (content: ReactNode, expandable = false) => (
    <ChatArtifactFrame
      title={title}
      typeLabel={artifactTypeLabel(type, t)}
      onExpand={expandable ? () => onOpenPanel(artifact) : undefined}
    >
      {content}
    </ChatArtifactFrame>
  );

  if (type === "table") {
    return frame(<ChatArtifactTable artifact={artifact} />, true);
  }

  if (type === "carousel") {
    return frame(<ChatArtifactCarousel artifact={artifact} />, true);
  }

  if (type === "document") {
    return frame(<ChatArtifactDocument artifact={artifact} />, true);
  }

  if (type === "diagram") {
    // Tanpa kartu: diagram menyatu dengan alur chat; Expand/Unduh/Salin ada di pojok kanan atas diagramnya sendiri.
    return (
      <ChatArtifactDiagram
        artifact={artifact}
        onRepair={onRepairDiagram}
        variant="inline"
        onExpand={() => onOpenPanel(artifact)}
        onEvent={onDiagramEvent}
      />
    );
  }

  if (type === "featured-card") {
    return frame(<ChatArtifactFeaturedCard artifact={artifact} />);
  }

  if (type === "comparison-card") {
    return frame(<ChatArtifactComparisonCard artifact={artifact} />);
  }

  if (type === "options-card") {
    return frame(<ChatArtifactOptionsCard artifact={artifact} />);
  }

  if (type === "recipe") {
    return frame(<ChatArtifactRecipe artifact={artifact} />);
  }

  if (type === "chart") {
    return frame(<ChatArtifactChart artifact={artifact} />, true);
  }

  if (type === "recommendation-carousel") {
    return frame(<ChatArtifactRecommendationCarousel artifact={artifact} />);
  }

  if (type === "quiz") {
    return frame(<ChatArtifactQuiz artifact={artifact} />);
  }

  if (type === "kpi-card") {
    return frame(<ChatArtifactKpiCard artifact={artifact} />);
  }

  if (type === "progress") {
    return frame(<ChatArtifactProgress artifact={artifact} />);
  }

  if (type === "status") {
    return frame(<ChatArtifactStatus artifact={artifact} />);
  }

  if (type === "parametric-chart") {
    return frame(<ChatArtifactParametricChart artifact={artifact} />, true);
  }

  if (type === "action") {
    return (
      <ChatArtifactAction
        artifact={artifact}
        messageId={messageId}
        disabled={pending}
        onSubmit={onRespondToAction}
      />
    );
  }

  if (type === "web-app" && isInlineArtifact(artifact)) {
    return frame(<ChatArtifactWebApp artifact={artifact} onSend={onSend} variant="inline" />, true);
  }

  return <ChatArtifactCard artifact={artifact} onOpen={() => onOpenPanel(artifact)} />;
}
