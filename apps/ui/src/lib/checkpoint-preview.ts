/**
 * Helper bersama (25c.5) untuk kartu Files ("Created by AI") dan kartu Changes di Session rail:
 * menghitung baris +/− dari diff checkpoint, mencocokkan artifact berkas `ai-generated/`,
 * dan membuka berkas checkpoint di modal tengah 25c.4 lewat `openFilePreview`.
 */
import { checkpointsApi, type CheckpointDiff, type CheckpointFile } from "@/lib/checkpoints-api";
import { canOpenInTab, openFileInTab, openFilePreview, previewKind, type ArtifactEntry, type PreviewKind } from "@/lib/file-preview";

const VISUAL_PREVIEW_KINDS = new Set<PreviewKind>([
  "pdf",
  "image",
  "docx",
  "xlsx",
  "csv",
  "pptx",
  "audio",
  "video",
]);

const HUNK_HEADER_RE = /^@@ -(\d+(?:,\d+)?) \+(\d+(?:,\d+)?) @@(.*)$/;

export function checkpointBaseName(path: string): string {
  return path.split(/[\\/]/).at(-1) || path;
}

export function checkpointDisplayName(path: string, duplicateNames: Set<string>): string {
  const name = checkpointBaseName(path);
  if (!duplicateNames.has(name.toLowerCase())) return name;
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts.length >= 2 ? `${parts.at(-2)}/${parts.at(-1)}` : name;
}

/**
 * Hitung baris ditambah (`added`) dan dihapus (`removed`) oleh agent dari unified diff checkpoint.
 * Backend `rollback.diff_for` menghasilkan diff dari isi SEKARANG (`a/`, baris `-`) ke isi LAMA (`b/`, baris `+`),
 * sehingga baris `-` adalah penambahan agent dan baris `+` adalah penghapusan agent.
 */
export function countDiffLines(diff: string | null | undefined): { added: number; removed: number } {
  if (!diff) return { added: 0, removed: 0 };
  let added = 0;
  let removed = 0;
  for (const line of diff.replace(/\r\n/g, "\n").split("\n")) {
    if (line.startsWith("--- ") || line.startsWith("+++ ") || line.startsWith("@@")) continue;
    if (line.startsWith("-")) added += 1;
    else if (line.startsWith("+")) removed += 1;
  }
  return { added, removed };
}

/** Balik tanda diff `current -> restored` menjadi `before -> after` agar `+` = ditambah agent, `-` = dihapus agent, selaras dengan header hunk `@@ -old +new @@`. */
export function invertRestoreDiff(diff: string): string {
  const out: string[] = [];
  // Menukar tanda membuat baris baru berada di depan; tiap blok ubahan ditahan agar `-` keluar sebelum `+`.
  let removed: string[] = [];
  let added: string[] = [];
  let block: string[] | null = null;
  const flush = () => {
    out.push(...removed, ...added);
    removed = [];
    added = [];
    block = null;
  };
  const inverted = diff
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => {
      if (line.startsWith("--- ") || line.startsWith("+++ ")) return line;
      if (line.startsWith("@@")) {
        const match = HUNK_HEADER_RE.exec(line);
        if (!match) return line;
        return `@@ -${match[2]} +${match[1]} @@${match[3]}`;
      }
      if (line.startsWith("-")) return `+${line.slice(1)}`;
      if (line.startsWith("+")) return `-${line.slice(1)}`;
      return line;
    });
  for (const line of inverted) {
    // `\ No newline at end of file` mengikuti baris di atasnya.
    if (line.startsWith("\\") && block) block.push(line);
    else if (line.startsWith("-") && !line.startsWith("--- ")) (block = removed).push(line);
    else if (line.startsWith("+") && !line.startsWith("+++ ")) (block = added).push(line);
    else {
      flush();
      out.push(line);
    }
  }
  flush();
  return out.join("\n");
}

export type MatchedFileArtifact = {
  storagePath: string;
  name: string;
  mimeType?: string | null;
  sizeBytes?: number | null;
};

/** Cari artifact `type="file"` terbaru dengan `storage_path` yang namanya cocok dengan path checkpoint. */
export function findMatchingFileArtifact(
  entries: ArtifactEntry[] | undefined,
  filePath: string,
): MatchedFileArtifact | null {
  if (!entries?.length) return null;
  const targetName = checkpointBaseName(filePath).toLowerCase();
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const artifact = entries[i]!.artifact;
    if (artifact.type !== "file") continue;
    const storagePath = typeof artifact.storage_path === "string" ? artifact.storage_path : "";
    const name = typeof artifact.name === "string" ? artifact.name : "";
    if (!storagePath || !name) continue;
    if (name.toLowerCase() === targetName) {
      return {
        storagePath,
        name,
        mimeType: typeof artifact.mime_type === "string" ? artifact.mime_type : null,
        sizeBytes: typeof artifact.size === "number" ? artifact.size : null,
      };
    }
  }
  return null;
}

/**
 * Buka berkas checkpoint di modal tengah 25c.4 lewat `openFilePreview`:
 * - Jika berkas punya salinan `ai-generated/` di artifact pesan (mis. `write_file`/`run_shell`), buka pratinjau berkas penuh.
 * - Jika tidak punya salinan tetapi berjenis pratinjau visual (PDF/gambar/Office/audio/video), buka `FilePreviewModal` memakai `GET /api/checkpoints/{id}/content` (A1).
 * - Berkas biner non-visual tidak masuk jalur diff; berkas teks dibuka di modal diff khusus `ChatDiffView` (B1) tanpa toolbar dokumen AI.
 */
export async function openCheckpointInPreview(
  file: CheckpointFile,
  options?: { entries?: ArtifactEntry[]; diffData?: CheckpointDiff | null; conversationId?: string | null },
): Promise<void> {
  const match = findMatchingFileArtifact(options?.entries, file.path);
  if (match) {
    openFilePreview({
      fileId: match.storagePath,
      name: match.name,
      mimeType: match.mimeType,
      storagePath: match.storagePath,
      filePath: file.path,
      conversationId: options?.conversationId ?? null,
      sizeBytes: match.sizeBytes,
    });
    return;
  }

  const name = checkpointBaseName(file.path);
  const kind = previewKind(name);
  if (VISUAL_PREVIEW_KINDS.has(kind)) {
    openFilePreview({
      kind: "file",
      fileId: `checkpoint:${file.id}`,
      name,
      checkpointId: file.id,
      conversationId: options?.conversationId ?? null,
      filePath: file.path,
      sizeBytes: file.size > 0 ? file.size : null,
    });
    return;
  }

  if (kind === "unsupported") {
    openFilePreview({
      kind: "diff",
      title: name,
      filePath: file.path,
      checkpointId: file.id,
      conversationId: options?.conversationId ?? null,
      message: "No preview for binary files.",
    });
    return;
  }

  let diffData = options?.diffData ?? null;
  if (!diffData) {
    try {
      diffData = await checkpointsApi.diff(file.id);
    } catch {
      openFilePreview({
        kind: "diff",
        title: name,
        filePath: file.path,
        checkpointId: file.id,
        conversationId: options?.conversationId ?? null,
        message: "Couldn't load the diff preview for this file.",
      });
      return;
    }
  }

  if (diffData.binary) {
    openFilePreview({
      kind: "diff",
      title: name,
      filePath: file.path,
      checkpointId: file.id,
      conversationId: options?.conversationId ?? null,
      message: "No preview for binary files.",
    });
    return;
  }

  if (!diffData.diff) {
    openFilePreview({
      kind: "diff",
      title: name,
      filePath: file.path,
      checkpointId: file.id,
      conversationId: options?.conversationId ?? null,
      message: diffData.truncated ? "This file is too large to preview." : "No preview available.",
    });
    return;
  }

  openFilePreview({
    kind: "diff",
    title: name,
    filePath: file.path,
    checkpointId: file.id,
    conversationId: options?.conversationId ?? null,
    diff: invertRestoreDiff(diffData.diff).trimEnd(),
  });
}

/** Klik di kartu Files atau Changes: tab sementara di tampilan Changes; tanpa tab (web, audio, video, notebook) tetap modal. */
export function openCheckpointFile(file: CheckpointFile, options?: Parameters<typeof openCheckpointInPreview>[1]): void {
  if (canOpenInTab(file.path)) openFileInTab(file.path, { preview: true, changes: true, conversationId: options?.conversationId });
  else void openCheckpointInPreview(file, options);
}
