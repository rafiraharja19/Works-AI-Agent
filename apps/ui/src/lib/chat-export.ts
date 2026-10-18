import { downloadTextFile } from "@/lib/files/save-file";
import { flattenMarkdown, segmentsForMessage, type ResponseSegment } from "@/lib/chat-segments";
import { plainCalcText } from "@/lib/calc/plain";
import type { Lang } from "@/lib/i18n";

export type ConversationExportFormat = "markdown" | "text";

/** Bentuk minimum baris `messages` yang dibutuhkan ekspor; kompatibel dengan hasil `listMessages`. */
export type ConversationExportRow = {
  role: string;
  content: string;
  created_at: string;
  attachments?: unknown;
  sources?: unknown;
  web_sources?: unknown;
  artifacts?: unknown;
  segments?: unknown;
  response_protocol_version?: number | null;
};

export type ConversationExport = {
  filename: string;
  mime: string;
  content: string;
};

type ExportLabels = {
  user: string;
  assistant: string;
  exportedAt: string;
  attachments: string;
  sources: string;
  artifact: string;
};

const labelsByLang: Record<Lang, ExportLabels> = {
  id: {
    user: "Anda",
    assistant: "TasKU Buddy",
    exportedAt: "Diekspor",
    attachments: "Lampiran",
    sources: "Sumber",
    artifact: "Artefak",
  },
  en: {
    user: "You",
    assistant: "TasKU Buddy",
    exportedAt: "Exported",
    attachments: "Attachments",
    sources: "Sources",
    artifact: "Artifact",
  },
};

const monthNames: Record<Lang, string[]> = {
  id: ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"],
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
};

function asRecordArray(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is Record<string, unknown> => Boolean(item) && typeof item === "object",
  );
}

function stringValue(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function formatLocalDate(value: Date, lang: Lang): string {
  const date = String(value.getDate()).padStart(2, "0");
  const month = monthNames[lang][value.getMonth()];
  const year = value.getFullYear();
  const time = `${String(value.getHours()).padStart(2, "0")}:${String(value.getMinutes()).padStart(2, "0")}`;
  return `${date} ${month} ${year} ${time}`;
}

function formatLocalDateOrFallback(value: string, lang: Lang): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : formatLocalDate(date, lang);
}

function localDateStamp(value: Date): string {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
}

function slugifyTitle(title: string): string {
  const slug = title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
    .replace(/-+$/g, "");
  return slug || "percakapan";
}

function displayText(row: ConversationExportRow): string {
  const segments = segmentsForMessage({
    text: row.content,
    artifacts: asRecordArray(row.artifacts),
    segments: row.segments,
    protocolVersion: row.response_protocol_version ?? 1,
  });
  // Rumus interaktif: buang blok ```calc dan ubah token jadi angka/rumus polos agar ekspor terbaca.
  return plainCalcText(flattenMarkdown(segments).trim(), { equations: "latex" });
}

function attachmentsForRow(row: ConversationExportRow): string[] {
  return asRecordArray(row.attachments)
    .map((attachment) => stringValue(attachment.name) ?? stringValue(attachment.file_name))
    .filter((name): name is string => Boolean(name));
}

type SourceEntry = { title: string; url: string | null };

function sourceEntries(value: unknown): SourceEntry[] {
  return asRecordArray(value).flatMap((source) => {
    const title =
      stringValue(source.title) ?? stringValue(source.name) ?? stringValue(source.label);
    const url = stringValue(source.url);
    return title ? [{ title, url }] : [];
  });
}

function sourceEntriesFromSegments(segments: ResponseSegment[]): SourceEntry[] {
  return segments.flatMap((segment) =>
    segment.type === "citation_group"
      ? segment.sources.flatMap((source) => {
          const title = stringValue(source.title);
          return title ? [{ title, url: stringValue(source.url) }] : [];
        })
      : [],
  );
}

function sourceEntriesForRow(row: ConversationExportRow): SourceEntry[] {
  const segments = segmentsForMessage({
    text: row.content,
    artifacts: asRecordArray(row.artifacts),
    segments: row.segments,
    protocolVersion: row.response_protocol_version ?? 1,
  });
  const entries = [
    ...sourceEntries(row.sources),
    ...sourceEntries(row.web_sources),
    ...sourceEntriesFromSegments(segments),
  ];
  return entries.filter(
    (entry, index) =>
      entries.findIndex(
        (candidate) => candidate.title === entry.title && candidate.url === entry.url,
      ) === index,
  );
}

function artifactsForRow(row: ConversationExportRow, labels: ExportLabels): string[] {
  const stored = asRecordArray(row.artifacts);
  const segments = segmentsForMessage({
    text: row.content,
    artifacts: stored,
    segments: row.segments,
    protocolVersion: row.response_protocol_version ?? 1,
  });
  const inline = segments.flatMap((segment) => {
    if (segment.type === "table" || segment.type === "diagram" || segment.type === "chart")
      return [segment.payload];
    if (segment.type === "artifact_ref")
      return [
        stored[segment.artifact_index] ?? { title: segment.title, type: segment.artifact_type },
      ];
    return [];
  });
  const entries = [...stored, ...inline].map((artifact) => {
    const title = stringValue(artifact.title) ?? stringValue(artifact.type) ?? labels.artifact;
    const type = stringValue(artifact.type) ?? "";
    return { title, type };
  });
  return entries
    .filter(
      (entry, index) =>
        entries.findIndex(
          (candidate) => candidate.title === entry.title && candidate.type === entry.type,
        ) === index,
    )
    .map((entry) => entry.title);
}

function markdownSource(entry: SourceEntry): string {
  return entry.url ? `- [${entry.title}](${entry.url})` : `- ${entry.title}`;
}

function textSource(entry: SourceEntry): string {
  return entry.url ? `${entry.title} — ${entry.url}` : entry.title;
}

/** Bangun isi ekspor tanpa akses DOM agar dapat diuji sebagai fungsi murni. */
export function buildConversationExport(
  title: string | null | undefined,
  rows: readonly ConversationExportRow[],
  lang: Lang,
  format: ConversationExportFormat,
): ConversationExport {
  const labels = labelsByLang[lang];
  const conversationTitle = title?.trim() || "percakapan";
  const now = new Date();
  const exportedAt = formatLocalDate(now, lang);
  const blocks = rows.map((row) => {
    const sender = row.role === "assistant" || row.role === "bot" ? labels.assistant : labels.user;
    const timestamp = formatLocalDateOrFallback(row.created_at, lang);
    const text = displayText(row);
    const attachments = attachmentsForRow(row);
    const sources = sourceEntriesForRow(row);
    const artifacts = artifactsForRow(row, labels);
    const details: string[] = [];

    if (format === "markdown") {
      if (text) details.push(text);
      if (attachments.length)
        details.push(
          `### ${labels.attachments}\n${attachments.map((name) => `- ${name}`).join("\n")}`,
        );
      if (sources.length)
        details.push(`### ${labels.sources}\n${sources.map(markdownSource).join("\n")}`);
      if (artifacts.length)
        details.push(artifacts.map((artifact) => `[Artifact: ${artifact}]`).join("\n"));
      return `## ${sender} — ${timestamp}\n\n${details.join("\n\n")}`;
    }

    if (text) details.push(text);
    if (attachments.length) details.push(`${labels.attachments}:\n${attachments.join("\n")}`);
    if (sources.length) details.push(`${labels.sources}:\n${sources.map(textSource).join("\n")}`);
    if (artifacts.length)
      details.push(artifacts.map((artifact) => `[Artifact: ${artifact}]`).join("\n"));
    return `${sender} — ${timestamp}\n\n${details.join("\n\n")}`;
  });

  const content =
    format === "markdown"
      ? `# ${conversationTitle}\n\n${labels.exportedAt}: ${exportedAt}\n\n${blocks.join("\n\n")}`
      : `${conversationTitle}\n${labels.exportedAt}: ${exportedAt}\n\n${blocks.join("\n\n")}`;

  return {
    filename: `tasku-${slugifyTitle(conversationTitle)}-${localDateStamp(now)}.${format === "markdown" ? "md" : "txt"}`,
    mime: format === "markdown" ? "text/markdown;charset=utf-8" : "text/plain;charset=utf-8",
    content,
  };
}

/** Memicu unduhan berkas yang sudah dibangun di browser tanpa mengirim data ke backend. */
export function downloadExport(exported: ConversationExport): void {
  downloadTextFile(exported.filename, exported.content, exported.mime);
}
