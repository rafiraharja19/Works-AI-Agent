/**
 * Preview file di dalam aplikasi (tanpa membuka tab/URL Storage).
 *
 * State kecil bergaya store modul (useSyncExternalStore), sama seperti chat-store. `previewKind` memutuskan
 * cara menampilkan file. Dokumen Office modern diproses lokal secara lazy saat panel dibuka.
 */
import { useSyncExternalStore } from "react";
import { getActiveTab, openOrFocusWorkspaceTab } from "@/lib/workspace";

export type PreviewKind =
  | "image"
  | "pdf"
  | "markdown"
  | "text"
  | "audio"
  | "video"
  | "docx"
  | "xlsx"
  | "csv"
  | "notebook"
  | "pptx"
  | "unsupported";

/** Satu artifact yang sudah "diratakan" dari message.artifacts[]. */
export type ArtifactEntry = {
  id: string;
  messageId: string;
  artifact: Record<string, unknown>;
};

/** `storagePath`: berkas buatan agen di `ai-generated/` (diambil lewat `/api/files/`), bukan baris `chat_files`. */
export type FilePreviewTarget = {
  kind?: "file";
  fileId: string;
  name: string;
  mimeType?: string | null;
  storagePath?: string;
  /** Berkas checkpoint di disk, dibaca baca-saja lewat `GET /api/checkpoints/{id}/content?conversation_id=`. */
  checkpointId?: number;
  conversationId?: string | null;
  /** Jalur berkas di disk (untuk tombol Open di desktop saat pratinjau dari checkpoint). */
  filePath?: string;
  sizeBytes?: number | null;
};

export type ArtifactPreviewTarget = {
  kind: "artifact";
  artifact: Record<string, unknown>;
  id?: string;
  messageId?: string;
};

export type DiffPreviewTarget = {
  kind: "diff";
  title: string;
  filePath: string;
  checkpointId?: number;
  conversationId?: string | null;
  diff?: string | null;
  message?: string;
};

export type PreviewTarget = FilePreviewTarget | ArtifactPreviewTarget | DiffPreviewTarget;

export function isArtifactPreview(
  target: PreviewTarget | null | undefined,
): target is ArtifactPreviewTarget {
  return Boolean(target && target.kind === "artifact");
}

export function isDiffPreview(
  target: PreviewTarget | null | undefined,
): target is DiffPreviewTarget {
  return Boolean(target && target.kind === "diff");
}

export function officeAppName(kind: Extract<PreviewKind, "docx" | "xlsx" | "csv" | "pptx">): string {
  if (kind === "docx") return "Word";
  if (kind === "pptx") return "PowerPoint";
  return "Excel";
}

export function fileKindLabel(kind: PreviewKind, name: string): string {
  switch (kind) {
    case "pdf":
      return "PDF";
    case "docx":
      return "Word";
    case "xlsx":
      return "Excel";
    case "csv":
      return name.toLowerCase().endsWith(".tsv") ? "TSV" : "CSV";
    case "notebook":
      return "Notebook";
    case "pptx":
      return "PowerPoint";
    case "markdown":
      return "Markdown";
    default: {
      const dot = name.lastIndexOf(".");
      return dot > 0 ? name.slice(dot + 1).toUpperCase().slice(0, 5) : "FILE";
    }
  }
}

const TEXT_EXTENSIONS = new Set([
  "txt",
  "csv",
  "tsv",
  "json",
  "log",
  "xml",
  "yml",
  "yaml",
  "ini",
  "toml",
  "js",
  "ts",
  "tsx",
  "jsx",
  "py",
  "java",
  "c",
  "cpp",
  "cs",
  "go",
  "rs",
  "php",
  "rb",
  "sql",
  "sh",
  "css",
]);

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

/** HTML sengaja TIDAK ditampilkan sebagai HTML (jalur XSS): ia jatuh ke teks biasa. */
export function previewKind(name: string, mimeType?: string | null): PreviewKind {
  const ext = extensionOf(name);
  const mime = (mimeType ?? "").toLowerCase();
  if (
    mime.startsWith("image/") ||
    ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp"].includes(ext)
  ) {
    return "image";
  }
  if (mime === "application/pdf" || ext === "pdf") return "pdf";
  if (
    ext === "docx" ||
    mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    return "docx";
  }
  if (
    ext === "xlsx" ||
    mime === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  ) {
    return "xlsx";
  }
  if (ext === "csv" || ext === "tsv" || mime === "text/csv" || mime === "text/tab-separated-values") return "csv";
  if (ext === "ipynb" || mime === "application/x-ipynb+json") return "notebook";
  if (
    ext === "pptx" ||
    mime === "application/vnd.openxmlformats-officedocument.presentationml.presentation"
  ) {
    return "pptx";
  }
  if (ext === "md" || ext === "markdown" || mime === "text/markdown") return "markdown";
  if (mime.startsWith("audio/") || ["mp3", "wav", "m4a", "ogg"].includes(ext)) return "audio";
  if (mime.startsWith("video/") || ["mp4", "webm", "mov"].includes(ext)) return "video";
  if (
    mime.startsWith("text/") ||
    mime === "application/json" ||
    ext === "html" ||
    TEXT_EXTENSIONS.has(ext)
  ) {
    return "text";
  }
  return "unsupported";
}

let current: PreviewTarget | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

export function openFilePreview(target: PreviewTarget) {
  current = target;
  emit();
}

export function closeFilePreview() {
  if (!current) return;
  current = null;
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useFilePreview(): PreviewTarget | null {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
}

export type LineRequest = { line?: number; changes?: boolean; seq: number };
/** Baris atau tampilan Changes yang diminta per tab; tidak disimpan, jadi restart membuka berkas apa adanya. */
/** Jalur yang sama di Windows: tanpa beda huruf besar dan arah garis miring. */
export const samePath = (a: string, b: string) => a.replace(/\//g, "\\").toLowerCase() === b.replace(/\//g, "\\").toLowerCase();

/** Tab berkas yang berkasnya sudah hilang dari disk; pil tab mencoret namanya. */
const goneTabs = new Set<string>();

export function setTabGone(tabKey: string, gone: boolean) {
  if (gone === goneTabs.has(tabKey)) return;
  if (gone) goneTabs.add(tabKey);
  else goneTabs.delete(tabKey);
  emit();
}

export function useTabGone(tabKey: string): boolean {
  return useSyncExternalStore(
    subscribe,
    () => goneTabs.has(tabKey),
    () => false,
  );
}

const lineRequests = new Map<string, LineRequest>();
let lineSeq = 0;

export function useLineRequest(tabKey: string): LineRequest | null {
  return useSyncExternalStore(
    subscribe,
    () => lineRequests.get(tabKey) ?? null,
    () => null,
  );
}

/** Audio, video, dan notebook tetap di modal: tab tidak bisa menampilkannya. Di luar desktop tab tidak bisa membaca berkas. */
export function canOpenInTab(filePath: string): boolean {
  return Boolean(window.works?.desktop?.files) && !["audio", "video", "notebook"].includes(previewKind(filePath));
}

export type OpenFileOptions = {
  /** Mulai dari 1. Tab membuka Source, menggulir ke baris itu, dan menyorotnya. */
  line?: number;
  /** Tab langsung membuka tampilan Changes bila agen mengubah berkas itu. */
  changes?: boolean;
  /** Tab sementara (tautan, kartu Files). Bawaan tab tetap (Browse, jalur yang diketik). */
  preview?: boolean;
  conversationId?: string | null;
  groupId?: string;
};

/** Satu-satunya pembuka tab berkas. Jalurnya tidak memberi izin apa pun: proses utama yang memutuskan saat membaca. */
export function openFileInTab(filePath: string, { line, changes, preview = false, conversationId, groupId }: OpenFileOptions = {}) {
  const model = openOrFocusWorkspaceTab(
    { kind: "file-preview", filePath, isPreview: preview, conversationId: conversationId ?? undefined },
    { groupId },
  );
  const tab = getActiveTab(model);
  if (!tab) return;
  const key = `${tab.id}\n${tab.filePath}`;
  if ((line && line > 0) || changes) lineRequests.set(key, { line: line && line > 0 ? line : undefined, changes, seq: ++lineSeq });
  else lineRequests.delete(key);
  emit();
}
