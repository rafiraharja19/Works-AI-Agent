import { isValidSegment, type ResponseSegment } from "../chat-segments";
import type { MessageRow } from "../conversations";
import type { SourceItem, WebSource, ImageResult } from "../chat-sse";
import { parseToolActivityList } from "../activity/model";
import { parseReasoningRow } from "../activity/reasoning";
import { parseSideCard } from "../side-chat/card";
import type { ChatMessage, MessageAttachment } from "./types";

/** `messages.attachments` (jsonb dari backend) -> metadata tile; entri tak valid diabaikan. */
function attachmentsFromRow(value: unknown): MessageAttachment[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const items = value.flatMap((entry): MessageAttachment[] => {
    if (!entry || typeof entry !== "object") return [];
    const item = entry as {
      name?: unknown;
      mime_type?: unknown;
      file_id?: unknown;
      stored?: unknown;
      size?: unknown;
    };
    if (typeof item.name !== "string") return [];
    return [
      {
        name: item.name,
        mimeType: typeof item.mime_type === "string" ? item.mime_type : null,
        size: typeof item.size === "number" ? item.size : undefined,
        fileId: item.stored === true && typeof item.file_id === "string" ? item.file_id : undefined,
      },
    ];
  });
  return items.length > 0 ? items : undefined;
}

function segmentsFromRow(row: MessageRow): {
  segments?: ResponseSegment[];
  protocolVersion: number;
} {
  const extended = row as MessageRow & {
    segments?: unknown;
    response_protocol_version?: number | null;
  };
  const version = extended.response_protocol_version ?? 1;
  // Dilebarkan ke `unknown`: skema kini bertipe Json, dan type guard `isValidSegment` yang mempersempitnya ke ResponseSegment[].
  const stored: unknown = extended.segments;
  // Segmen rusak/tak dikenal tidak pernah merusak pesan: jatuh ke adapter legacy (text + artifacts).
  if (version >= 2 && Array.isArray(stored) && stored.length > 0 && stored.every(isValidSegment)) {
    return { segments: stored, protocolVersion: version };
  }
  return { protocolVersion: 1 };
}

/** `context_log.skills` pada pesan pemilik (38.1b); hanya nama. */
function skillsFromRow(row: MessageRow): string[] | undefined {
  const log = (row as { context_log?: { skills?: unknown } | null }).context_log;
  const names = Array.isArray(log?.skills) ? log.skills.filter((name): name is string => typeof name === "string") : [];
  return names.length > 0 ? names : undefined;
}

export function mapRow(row: MessageRow): ChatMessage {
  const segmented = segmentsFromRow(row);
  const stages: unknown = row.stages;
  const stageLabels = Array.isArray(stages)
    ? stages.flatMap((stage): string[] => {
        if (typeof stage === "string") return [stage];
        if (stage && typeof stage === "object" && typeof stage.name === "string")
          return [stage.name];
        return [];
      })
    : undefined;
  return {
    id: row.id,
    role: row.role === "assistant" ? "bot" : "user",
    text: row.content,
    segments: segmented.segments,
    protocolVersion: segmented.protocolVersion,
    streamStatus: row.role === "assistant" ? "final" : undefined,
    artifacts: (row.artifacts as Record<string, unknown>[] | null) ?? undefined,
    sources: (row.sources as SourceItem[] | null) ?? undefined,
    webSources: (row.web_sources as WebSource[] | null) ?? undefined,
    images: (row.images as ImageResult[] | null) ?? undefined,
    attachments: attachmentsFromRow(row.attachments),
    skills: row.role === "user" ? skillsFromRow(row) : undefined,
    stages: stageLabels,
    toolActivity: parseToolActivityList(row.tool_activity),
    reasoning: parseReasoningRow(row),
    durationMs: typeof row.duration_ms === "number" && row.duration_ms > 0 ? row.duration_ms : undefined,
    inputTokens: row.input_tokens ?? undefined,
    outputTokens: row.output_tokens ?? undefined,
    costUsd: row.cost_usd ?? undefined,
    model: row.model ?? undefined,
    route: row.route ?? undefined,
    sideCard: row.role === "user" ? parseSideCard(row.side_card) : undefined,
    origin: row.origin ?? undefined,
    createdAt: new Date(row.created_at).getTime(),
    createdAtIso: row.created_at,
  };
}
