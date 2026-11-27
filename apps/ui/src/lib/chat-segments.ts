/**
 * Segmen respons berurutan (protokol v2, Phase 10). Satu-satunya jalur render: pesan v2 memakai `segments`
 * kanonik dari backend; pesan lama (v1) dan pesan tanpa segments diadaptasi menjadi "teks lalu artifact".
 * Teks -> visual -> teks dipertahankan selama streaming, reload, dan retry.
 */

export const RESPONSE_PROTOCOL_VERSION = 2;

export type SegmentStatus = "streaming" | "complete" | "fallback";

type SegmentBase = { id: string; status: SegmentStatus; warnings?: string[] };

export type MarkdownSegment = SegmentBase & { type: "markdown"; text: string };
export type TableSegment = SegmentBase & {
  type: "table";
  artifact_index?: number | null;
  payload: Record<string, unknown>;
};
export type DiagramSegment = SegmentBase & {
  type: "diagram";
  artifact_index?: number | null;
  payload: Record<string, unknown>;
};
export type ChartSegment = SegmentBase & {
  type: "chart";
  artifact_index?: number | null;
  payload: Record<string, unknown>;
};
export type ArtifactRefSegment = SegmentBase & {
  type: "artifact_ref";
  artifact_type: string;
  artifact_index: number;
  title?: string | null;
};
export type CitationGroupSegment = SegmentBase & {
  type: "citation_group";
  sources: Array<{ n: number; url: string; domain?: string; title?: string }>;
};

export type ResponseSegment =
  | MarkdownSegment
  | TableSegment
  | DiagramSegment
  | ChartSegment
  | ArtifactRefSegment
  | CitationGroupSegment;

export type SegmentEvent =
  | { type: "segment_start"; segment: { id: string; type: ResponseSegment["type"]; status: "streaming" } }
  | { type: "segment_delta"; id: string; text: string }
  | { type: "segment_complete"; segment: ResponseSegment; artifact?: Record<string, unknown> };

const SEGMENT_TYPES = new Set(["markdown", "table", "diagram", "chart", "artifact_ref", "citation_group"]);

/** Validasi ringan bentuk segmen (backend adalah otoritas skema). Segmen tak dikenal/rusak ditolak agar jatuh ke adapter. */
export function isValidSegment(value: unknown): value is ResponseSegment {
  if (!value || typeof value !== "object") return false;
  const seg = value as Record<string, unknown>;
  if (typeof seg.id !== "string" || typeof seg.type !== "string" || !SEGMENT_TYPES.has(seg.type)) return false;
  if (seg.status !== "streaming" && seg.status !== "complete" && seg.status !== "fallback") return false;
  switch (seg.type) {
    case "markdown":
      return typeof seg.text === "string";
    case "table":
    case "diagram":
    case "chart":
      return typeof seg.payload === "object" && seg.payload !== null;
    case "artifact_ref":
      return typeof seg.artifact_type === "string" && typeof seg.artifact_index === "number";
    case "citation_group":
      return Array.isArray(seg.sources) && seg.sources.length > 0;
    default:
      return false;
  }
}

/** Markdown gabungan (yang disimpan di `content` untuk klien lama, salin, dan pembacaan layar). */
export function flattenMarkdown(segments: ResponseSegment[]): string {
  return segments
    .filter((s): s is MarkdownSegment => s.type === "markdown" && s.text.length > 0)
    .map((s) => s.text)
    .join("\n\n");
}

/** Adapter pesan lama: teks lalu artifact di akhir (perilaku legacy). */
export function legacyToSegments(
  text: string,
  artifacts: Record<string, unknown>[] | null | undefined,
): ResponseSegment[] {
  const segments: ResponseSegment[] = [];
  if (text && text.trim().length > 0) {
    segments.push({ id: "s1", type: "markdown", status: "complete", warnings: [], text: text.trim() });
  }
  (artifacts ?? []).forEach((artifact, index) => {
    const type = typeof artifact?.type === "string" ? artifact.type : "";
    if (!type) return;
    const base = { id: `s${segments.length + 1}`, status: "complete" as const, warnings: [], artifact_index: index };
    if (type === "table" || type === "diagram" || type === "chart") {
      segments.push({ ...base, type, payload: artifact });
    } else if (type === "parametric-chart") {
      segments.push({ ...base, type: "chart", payload: artifact });
    } else {
      segments.push({
        ...base,
        type: "artifact_ref",
        artifact_type: type,
        title: typeof artifact.title === "string" ? artifact.title : null,
      });
    }
  });
  return segments;
}

/**
 * Segmen yang dirender untuk sebuah pesan bot. Urutan kanonik: (1) `segments` v2 yang valid seluruhnya;
 * (2) adapter legacy dari `text` + `artifacts`. Tidak pernah melempar; pesan selalu punya jalur render.
 */
export function segmentsForMessage(message: {
  text: string;
  artifacts?: Record<string, unknown>[] | null;
  segments?: unknown;
  protocolVersion?: number;
}): ResponseSegment[] {
  const stored = message.segments;
  if (
    (message.protocolVersion ?? 1) >= RESPONSE_PROTOCOL_VERSION &&
    Array.isArray(stored) &&
    stored.length > 0 &&
    stored.every(isValidSegment)
  ) {
    return stored;
  }
  return legacyToSegments(message.text, message.artifacts);
}

export type SegmentAccumulator = {
  segments: ResponseSegment[];
  /** Payload artifact per `artifact_index` (dari segmen inline atau dari event referensi). */
  artifacts: Record<string, unknown>[];
};

export function emptyAccumulator(): SegmentAccumulator {
  return { segments: [], artifacts: [] };
}

/**
 * Terapkan satu event SSE v2. Murni (tidak mengubah input). Segmen `streaming` markdown tampil progresif lewat delta;
 * elemen terstruktur hanya muncul saat `segment_complete` (sudah divalidasi penuh di backend).
 */
export function applySegmentEvent(acc: SegmentAccumulator, event: SegmentEvent): SegmentAccumulator {
  if (event.type === "segment_start") {
    if (acc.segments.some((s) => s.id === event.segment.id)) return acc;
    if (event.segment.type !== "markdown") return acc;
    const placeholder: MarkdownSegment = {
      id: event.segment.id,
      type: "markdown",
      status: "streaming",
      warnings: [],
      text: "",
    };
    return { ...acc, segments: [...acc.segments, placeholder] };
  }
  if (event.type === "segment_delta") {
    return {
      ...acc,
      segments: acc.segments.map((s) =>
        s.id === event.id && s.type === "markdown" ? { ...s, text: s.text + event.text } : s,
      ),
    };
  }
  const segment = event.segment;
  if (!isValidSegment(segment)) return acc;
  const exists = acc.segments.some((s) => s.id === segment.id);
  const segments = exists
    ? acc.segments.map((s) => (s.id === segment.id ? segment : s))
    : [...acc.segments, segment];
  const artifacts = [...acc.artifacts];
  if (segment.type !== "markdown" && segment.type !== "citation_group" && typeof segment.artifact_index === "number") {
    const payload = segment.type === "artifact_ref" ? event.artifact : segment.payload;
    if (payload) artifacts[segment.artifact_index] = payload;
  }
  return { segments, artifacts };
}

function mdTable(columns: unknown[], rows: unknown[][]): string {
  const width = Math.max(columns.length, ...rows.map((r) => r.length), 1);
  const pad = (cells: unknown[]) => [...cells.map(String), ...Array(width - cells.length).fill("")];
  const head = `| ${pad(columns).join(" | ")} |`;
  const sep = `|${"---|".repeat(width)}`;
  return [head, sep, ...rows.map((r) => `| ${pad(r).join(" | ")} |`)].join("\n");
}

/**
 * Teks Markdown yang membawa informasi inti sebuah artifact bila renderer visualnya gagal (exception/skema tak cocok)
 * atau saat disalin/diekspor dari modal pratinjau. Tidak pernah melempar.
 */
export function artifactFallbackText(artifact: Record<string, unknown>): string {
  try {
    const title = typeof artifact.title === "string" && artifact.title ? `**${artifact.title}**\n\n` : "";
    const columns = artifact.columns;
    const rows = artifact.rows;
    if (Array.isArray(columns) && Array.isArray(rows)) {
      return title + mdTable(columns, rows.filter(Array.isArray) as unknown[][]);
    }
    const categories = artifact.categories;
    const series = artifact.series;
    if (Array.isArray(categories) && Array.isArray(series)) {
      const lines = series.flatMap((entry) => {
        const values = (entry as { values?: unknown }).values;
        if (!Array.isArray(values)) return [];
        const label = (entry as { name?: unknown }).name ?? "Value";
        return [`- **${String(label)}** — ${categories.map((c, i) => `${String(c)}: ${String(values[i])}`).join(", ")}`];
      });
      if (lines.length > 0) return title + lines.join("\n");
    }
    const options = artifact.options;
    if (Array.isArray(options) && options.length > 0) {
      const lines = options.flatMap((entry, index) => {
        if (!entry || typeof entry !== "object") return [];
        const opt = entry as Record<string, unknown>;
        const heading = typeof opt.title === "string" ? `${index + 1}. **${opt.title}**` : `${index + 1}.`;
        const desc = typeof opt.description === "string" && opt.description ? `\n   ${opt.description}` : "";
        const bullets = Array.isArray(opt.bullets)
          ? opt.bullets.filter((b): b is string => typeof b === "string").map((b) => `\n   - ${b}`).join("")
          : "";
        return [`${heading}${desc}${bullets}`];
      });
      if (lines.length > 0) return title + lines.join("\n\n");
    }
    if (typeof artifact.content === "string" && artifact.content.trim()) {
      return title + (artifact.type === "document" ? artifact.content : "```text\n" + artifact.content + "\n```");
    }
    if (typeof artifact.summary === "string" && artifact.summary.trim()) {
      return title + artifact.summary;
    }
    if (typeof artifact.description === "string" && artifact.description.trim()) {
      return title + artifact.description;
    }
    return title ? title.trim() : "Preview unavailable.";
  } catch {
    return "Preview unavailable.";
  }
}
