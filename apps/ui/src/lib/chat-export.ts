import { downloadTextFile } from "@/lib/files/save-file";
import { flattenMarkdown, segmentsForMessage, type ResponseSegment } from "@/lib/chat-segments";
import { plainCalcText } from "@/lib/calc/plain";
import type { Lang } from "@/lib/i18n";

export type ConversationExportFormat = "markdown" | "html" | "text";

/** Bentuk minimum baris `messages` yang dibutuhkan ekspor; kompatibel dengan hasil `listMessages`. */
export type ConversationExportRow = {
  id?: string;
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
    user: "You",
    assistant: "Works",
    exportedAt: "Diekspor",
    attachments: "Lampiran",
    sources: "Sumber",
    artifact: "Artefak",
  },
  en: {
    user: "You",
    assistant: "Works",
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

export type ConversationExportOptions = {
  /** Chapter (urut jalur aktif) yang dijadikan heading; kosong/tanpa = tanpa heading chapter. */
  chapters?: readonly { message_id: string; title: string }[];
  /** Rentang pesan 1-based, inklusif; tanpa = semua pesan. */
  range?: { from: number; to: number };
};

const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Bangun isi ekspor tanpa akses DOM agar dapat diuji sebagai fungsi murni. */
export function buildConversationExport(
  title: string | null | undefined,
  allRows: readonly ConversationExportRow[],
  lang: Lang,
  format: ConversationExportFormat,
  options: ConversationExportOptions = {},
): ConversationExport {
  const labels = labelsByLang[lang];
  const conversationTitle = title?.trim() || "percakapan";
  const now = new Date();
  const exportedAt = formatLocalDate(now, lang);
  const from = Math.max(1, options.range?.from ?? 1);
  const to = Math.min(allRows.length, options.range?.to ?? allRows.length);
  const rows = allRows.slice(from - 1, Math.max(from - 1, to));
  const chapterTitle = new Map((options.chapters ?? []).map((c) => [c.message_id, c.title]));
  const hasChapters = chapterTitle.size > 0 && rows.some((row) => row.id && chapterTitle.has(row.id));
  // Pembatas chapter ada di atas giliran (pesan user tepat sebelum jawaban yang di-pin), seperti ChapterDivider.
  const headingBefore = (index: number): string | null => {
    const row = rows[index]!;
    const own = row.id ? chapterTitle.get(row.id) : undefined;
    const next = rows[index + 1];
    const nextIsPinnedReply =
      row.role === "user" && next && (next.role === "assistant" || next.role === "bot") && next.id;
    if (nextIsPinnedReply && chapterTitle.has(next.id!)) return chapterTitle.get(next.id!)!;
    if (own && !(index > 0 && rows[index - 1]!.role === "user")) return own;
    return null;
  };

  type Part = { heading: string | null; sender: string; timestamp: string; body: string[]; sections: [string, { plain: string; md: string }[]][] };
  const parts: Part[] = rows.map((row, index) => {
    const text = displayText(row);
    const attachments = attachmentsForRow(row);
    const sources = sourceEntriesForRow(row);
    const artifacts = artifactsForRow(row, labels);
    const sections: Part["sections"] = [];
    if (attachments.length) sections.push([labels.attachments, attachments.map((name) => ({ plain: name, md: `- ${name}` }))]);
    if (sources.length) sections.push([labels.sources, sources.map((entry) => ({ plain: textSource(entry), md: markdownSource(entry) }))]);
    return {
      heading: hasChapters ? headingBefore(index) : null,
      sender: row.role === "assistant" || row.role === "bot" ? labels.assistant : labels.user,
      timestamp: formatLocalDateOrFallback(row.created_at, lang),
      body: [...(text ? [text] : []), ...(artifacts.length ? [artifacts.map((a) => `[Artifact: ${a}]`).join("\n")] : [])],
      sections,
    };
  });

  let content: string;
  if (format === "markdown") {
    // Dengan chapter, heading chapter = ##, pesan = ###, bagian lampiran/sumber = ####.
    const [msg, sub] = hasChapters ? ["###", "####"] : ["##", "###"];
    const blocks = parts.map((part) => {
      const details = [...part.body];
      for (const [name, items] of part.sections) details.push(`${sub} ${name}\n${items.map((item) => item.md).join("\n")}`);
      const block = `${msg} ${part.sender} — ${part.timestamp}\n\n${details.join("\n\n")}`;
      return part.heading ? `## ${part.heading}\n\n${block}` : block;
    });
    content = `# ${conversationTitle}\n\n${labels.exportedAt}: ${exportedAt}\n\n${blocks.join("\n\n")}`;
  } else if (format === "html") {
    // shortcut: teks pesan dirender apa adanya (white-space: pre-wrap), bukan Markdown; ganti bila perlu render penuh.
    const blocks = parts.map((part) => {
      const details = part.body.map((text) => `<p>${escapeHtml(text)}</p>`);
      for (const [name, items] of part.sections)
        details.push(`<h4>${escapeHtml(name)}</h4><ul>${items.map((item) => `<li>${escapeHtml(item.plain)}</li>`).join("")}</ul>`);
      const head = part.heading ? `<h2>${escapeHtml(part.heading)}</h2>` : "";
      return `${head}<section><h3>${escapeHtml(part.sender)} — ${escapeHtml(part.timestamp)}</h3>${details.join("")}</section>`;
    });
    content = `<!doctype html>\n<html lang="${lang}"><head><meta charset="utf-8"><title>${escapeHtml(conversationTitle)}</title><style>body{font:15px/1.6 system-ui,sans-serif;max-width:720px;margin:2rem auto;padding:0 1rem}p{white-space:pre-wrap}section{margin:1rem 0}</style></head><body><h1>${escapeHtml(conversationTitle)}</h1><p>${labels.exportedAt}: ${exportedAt}</p>${blocks.join("\n")}</body></html>\n`;
  } else {
    const blocks = parts.map((part) => {
      const details = [...part.body];
      for (const [name, items] of part.sections) details.push(`${name}:\n${items.map((item) => item.plain).join("\n")}`);
      return `${part.heading ? `${part.heading}\n\n` : ""}${part.sender} — ${part.timestamp}\n\n${details.join("\n\n")}`;
    });
    content = `${conversationTitle}\n${labels.exportedAt}: ${exportedAt}\n\n${blocks.join("\n\n")}`;
  }

  const ext = { markdown: "md", html: "html", text: "txt" }[format];
  const mime = { markdown: "text/markdown", html: "text/html", text: "text/plain" }[format];
  return {
    filename: `works-${slugifyTitle(conversationTitle)}-${localDateStamp(now)}.${ext}`,
    mime: `${mime};charset=utf-8`,
    content,
  };
}

/** Memicu unduhan berkas yang sudah dibangun di browser tanpa mengirim data ke backend. */
export function downloadExport(exported: ConversationExport): void {
  downloadTextFile(exported.filename, exported.content, exported.mime);
}
