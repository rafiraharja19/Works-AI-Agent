import { ApiError, apiFetch, apiJson } from "@/lib/api";
import { FileSourceError } from "../types";

/** Klien proxy Drive di backend: renderer tidak memegang token Google (ADR §10 D-2). */
export interface DriveFileMeta {
  id: string;
  name: string;
  mimeType: string;
  /** Tidak ada untuk berkas Google-native. */
  size?: number;
  native: boolean;
  /** Target ekspor berkas Google-native; `null` bila jenisnya tidak bisa dilampirkan (form, peta, ...). */
  export: { mime: string; ext: string } | null;
}

export interface UploadedFile {
  id: string;
  name: string;
  webViewLink?: string;
}

/** Ubah galat backend/proxy menjadi kode galat berkas yang sudah dikenal UI. */
export function toFileError(error: unknown): FileSourceError {
  if (error instanceof FileSourceError) return error;
  if (error instanceof ApiError) {
    switch (error.code) {
      case "drive_auth":
      case "drive_not_connected":
      case "not_connected":
        return new FileSourceError("auth");
      case "drive_denied":
        return new FileSourceError("denied");
      case "drive_too_large":
        return new FileSourceError("too_large");
      case "drive_network":
        return new FileSourceError("network");
      default:
    }
    if (error.kind === "unauthorized") return new FileSourceError("auth");
    if (error.kind === "offline") return new FileSourceError("network");
    if (error.status === 413) return new FileSourceError("too_large");
  }
  return new FileSourceError("unavailable");
}

async function guarded<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    throw toFileError(error);
  }
}

export function getFileMeta(fileId: string): Promise<DriveFileMeta> {
  return guarded(async () => {
    const raw = await apiJson<{
      id: string;
      name: string;
      mime_type: string;
      size: number | null;
      native: boolean;
      export: { mime: string; ext: string } | null;
    }>(`/api/google/drive/files/${encodeURIComponent(fileId)}`);
    return {
      id: raw.id,
      name: raw.name,
      mimeType: raw.mime_type,
      size: raw.size ?? undefined,
      native: raw.native,
      export: raw.export,
    };
  });
}

/** Isi berkas; berkas Google-native sudah diekspor server ke OOXML/PNG. */
export function downloadFile(fileId: string): Promise<Blob> {
  return guarded(async () => (await apiFetch(`/api/google/drive/files/${encodeURIComponent(fileId)}/content`)).blob());
}

/** Unggah Blob ke My Drive (atau `folderId`). */
export function uploadFile(blob: Blob, name: string, folderId?: string): Promise<UploadedFile> {
  return guarded(async () => {
    const query = new URLSearchParams({ name });
    if (folderId) query.set("folder_id", folderId);
    const raw = await apiJson<{ id: string; name: string; web_view_link: string | null }>(`/api/google/drive/files?${query}`, {
      method: "POST",
      headers: { "Content-Type": blob.type || "application/octet-stream" },
      body: blob,
    });
    return { id: raw.id, name: raw.name, webViewLink: raw.web_view_link ?? undefined };
  });
}

export function createFolder(name: string, parentId?: string): Promise<{ id: string; name: string }> {
  return guarded(() => apiJson("/api/google/drive/folders", { method: "POST", json: { name, parent_id: parentId ?? null } }));
}
