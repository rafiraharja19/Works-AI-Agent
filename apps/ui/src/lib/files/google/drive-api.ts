import { FileSourceError } from "../types";
import { clearToken } from "./auth";
import { googleConfig } from "./config";

const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3";

/** Di atas ini unggahan memakai sesi resumable; di bawahnya satu permintaan multipart. */
export const MULTIPART_MAX_BYTES = 5 * 1024 * 1024;

export interface DriveFileMeta {
  id: string;
  name: string;
  mimeType: string;
  /** Tidak ada untuk berkas Google-native. */
  size?: number;
}

export interface UploadedFile {
  id: string;
  name: string;
  webViewLink?: string;
}

/** Pasang kunci API Drive pada endpoint Drive; URL sesi resumable (Location) sudah membawa kredensialnya. */
function withApiKey(url: string): string {
  const { driveApiKey } = googleConfig();
  if (!driveApiKey || !(url.startsWith(API) || url.startsWith(UPLOAD))) return url;
  return `${url}${url.includes("?") ? "&" : "?"}key=${encodeURIComponent(driveApiKey)}`;
}

/** Catat status + alasan dari Google ke konsol (tanpa token/kunci) agar galat yang diratakan tetap bisa didiagnosis. */
async function logFailure(response: Response, url: string): Promise<void> {
  let reason = "";
  try {
    const body = (await response.clone().json()) as {
      error?: { message?: string; errors?: { reason?: string }[]; status?: string };
    };
    reason = `${body.error?.errors?.[0]?.reason ?? body.error?.status ?? ""} ${body.error?.message ?? ""}`.trim();
  } catch {
    // Badan bukan JSON atau tidak tersedia: cukup status.
  }
  const safeUrl = url.replace(/([?&])key=[^&]*/, "$1key=…").replace(/\/files\/[^/?]+/, "/files/{id}");
  console.warn(`[drive-api] ${response.status} ${safeUrl} — ${reason || "tanpa detail"}`);
}

async function call(token: string, url: string, init: RequestInit = {}): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(withApiKey(url), {
      ...init,
      headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` },
    });
  } catch {
    throw new FileSourceError("network");
  }
  if (response.ok) return response;
  await logFailure(response, url);
  if (response.status === 401) {
    clearToken(); // token sudah tidak sah; permintaan berikutnya meminta ulang
    throw new FileSourceError("auth");
  }
  if (response.status === 403 || response.status === 404) throw new FileSourceError("denied");
  if (response.status === 429 || response.status >= 500) throw new FileSourceError("network");
  throw new FileSourceError("unavailable");
}

export async function getFileMeta(token: string, fileId: string): Promise<DriveFileMeta> {
  const fields = "id,name,mimeType,size";
  const response = await call(
    token,
    `${API}/files/${encodeURIComponent(fileId)}?fields=${fields}&supportsAllDrives=true`,
  );
  const raw = (await response.json()) as {
    id: string;
    name: string;
    mimeType: string;
    size?: string;
  };
  return {
    id: raw.id,
    name: raw.name,
    mimeType: raw.mimeType,
    size: raw.size === undefined ? undefined : Number(raw.size),
  };
}

export async function downloadFile(token: string, fileId: string): Promise<Blob> {
  const response = await call(
    token,
    `${API}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
  );
  return response.blob();
}

/** Ekspor berkas Google-native (Docs/Sheets/Slides/Drawings) ke `mimeType` tujuan. */
export async function exportFile(token: string, fileId: string, mimeType: string): Promise<Blob> {
  const response = await call(
    token,
    `${API}/files/${encodeURIComponent(fileId)}/export?mimeType=${encodeURIComponent(mimeType)}`,
  );
  return response.blob();
}

/** Unggah Blob ke My Drive (atau `folderId`); multipart bila kecil, resumable bila besar. */
export async function uploadFile(
  token: string,
  blob: Blob,
  name: string,
  folderId?: string,
): Promise<UploadedFile> {
  const metadata = { name, ...(folderId ? { parents: [folderId] } : {}) };
  const fields = "id,name,webViewLink";
  const type = blob.type || "application/octet-stream";

  if (blob.size <= MULTIPART_MAX_BYTES) {
    const boundary = `works-${Math.random().toString(36).slice(2)}`;
    const body = new Blob([
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`,
      JSON.stringify(metadata),
      `\r\n--${boundary}\r\nContent-Type: ${type}\r\n\r\n`,
      blob,
      `\r\n--${boundary}--`,
    ]);
    const response = await call(
      token,
      `${UPLOAD}/files?uploadType=multipart&fields=${fields}&supportsAllDrives=true`,
      {
        method: "POST",
        headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
        body,
      },
    );
    return (await response.json()) as UploadedFile;
  }

  const session = await call(
    token,
    `${UPLOAD}/files?uploadType=resumable&fields=${fields}&supportsAllDrives=true`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Type": type,
        "X-Upload-Content-Length": String(blob.size),
      },
      body: JSON.stringify(metadata),
    },
  );
  const location = session.headers.get("Location");
  if (!location) throw new FileSourceError("unavailable");
  const done = await call(token, location, {
    method: "PUT",
    headers: { "Content-Type": type },
    body: blob,
  });
  return (await done.json()) as UploadedFile;
}
