/**
 * Helper bersama (25c.5) untuk kartu Files ("Created by AI") dan kartu Changes di Session rail:
 * menghitung baris +/− dari diff checkpoint, mencocokkan artifact berkas `ai-generated/`,
 * dan membuka berkas checkpoint di modal tengah 25c.4 lewat `openFilePreview`.
 */
import { checkpointsApi, type CheckpointDiff, type CheckpointFile } from "@/lib/checkpoints-api";
import { openFilePreview, type ArtifactEntry } from "@/lib/file-preview";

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

/** Balik tanda diff `current -> restored` menjadi `before -> after` agar `+` = ditambah agent, `-` = dihapus agent. */
export function invertRestoreDiff(diff: string): string {
  return diff
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => {
      if (line.startsWith("--- ") || line.startsWith("+++ ") || line.startsWith("@@")) return line;
      if (line.startsWith("-")) return `+${line.slice(1)}`;
      if (line.startsWith("+")) return `-${line.slice(1)}`;
      return line;
    })
    .join("\n");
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
 * - Jika tidak, tampilkan diff perubahannya di modal pratinjau sebagai dokumen agar tidak membuka dialog/halaman terpisah.
 */
export async function openCheckpointInPreview(
  file: CheckpointFile,
  options?: { entries?: ArtifactEntry[]; diffData?: CheckpointDiff | null },
): Promise<void> {
  const match = findMatchingFileArtifact(options?.entries, file.path);
  if (match) {
    openFilePreview({
      fileId: match.storagePath,
      name: match.name,
      mimeType: match.mimeType,
      storagePath: match.storagePath,
      sizeBytes: match.sizeBytes,
    });
    return;
  }

  const name = checkpointBaseName(file.path);
  let diffData = options?.diffData ?? null;
  if (!diffData) {
    try {
      diffData = await checkpointsApi.diff(file.id);
    } catch {
      openFilePreview({
        kind: "artifact",
        artifact: {
          type: "document",
          title: name,
          content: `\`${file.path}\`\n\nCouldn't load the diff preview for this file.`,
        },
      });
      return;
    }
  }

  let body: string;
  if (diffData.binary) {
    body = `\`${file.path}\`\n\nNo preview for binary files.`;
  } else if (!diffData.diff) {
    body = `\`${file.path}\`\n\n${diffData.truncated ? "This file is too large to preview." : "No preview available."}`;
  } else {
    body = `\`${file.path}\`\n\n\`\`\`diff\n${invertRestoreDiff(diffData.diff).trimEnd()}\n\`\`\``;
  }

  openFilePreview({
    kind: "artifact",
    artifact: {
      type: "document",
      title: name,
      content: body,
    },
  });
}
