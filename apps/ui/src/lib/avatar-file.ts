/** Foto profil Bot di renderer (35.6f): kenali berkas, potong, buat poster. Backend tetap memvalidasi ulang semuanya. */

export const AVATAR_SIZE = 512;
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
export const AVATAR_MAX_SECONDS = 5;
// Foto diam disandi ulang ke WebP 512, jadi batas ini hanya melindungi dekode di renderer.
export const STILL_MAX_BYTES = 20 * 1024 * 1024;

const UNREADABLE = "This file could not be read. Use PNG, JPG, WebP, GIF, MP4 or WebM.";

export const AVATAR_ERRORS: Record<string, string> = {
  avatar_too_large: "This file is larger than 2 MB.",
  avatar_too_long: "This clip is longer than 5 seconds.",
  avatar_has_audio: "This video has a sound track. Remove the sound and try again.",
  avatar_dimensions: "Moving photos can be at most 512×512 pixels.",
  avatar_duration_unknown: "Could not read the length of this clip. Export it again and try again.",
  avatar_corrupt: UNREADABLE,
  avatar_unsupported: UNREADABLE,
};

export class AvatarFileError extends Error {
  constructor(code: string) {
    super(AVATAR_ERRORS[code] ?? UNREADABLE);
  }
}

export type AvatarFileType = { moving: boolean; video: boolean };

/** Jenis dari isi berkas (bukan ekstensi); `null` = tidak didukung (termasuk SVG). */
export function sniffAvatar(head: Uint8Array): AvatarFileType | null {
  const text = (from: number, to: number) => String.fromCharCode(...head.subarray(from, to));
  const still = { moving: false, video: false };
  if (head[0] === 0x89 && text(1, 4) === "PNG") return still;
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return still;
  if (text(0, 4) === "GIF8") return { moving: true, video: false };
  if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") {
    const animated = text(12, 16) === "VP8X" && ((head[20] ?? 0) & 0x02) !== 0;
    return { moving: animated, video: false };
  }
  if (text(4, 8) === "ftyp") return { moving: true, video: true };
  if (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return { moving: true, video: true };
  return null;
}

/** Persegi sumber yang dipotong; pusat dijepit agar persegi tidak keluar dari gambar. */
export function cropRect(width: number, height: number, zoom: number, cx: number, cy: number) {
  const side = Math.min(width, height) / zoom;
  const clamp = (value: number, max: number) => Math.min(Math.max(value, side / 2), max - side / 2);
  const x = clamp(cx, width);
  const y = clamp(cy, height);
  return { sx: x - side / 2, sy: y - side / 2, side, cx: x, cy: y };
}

/** Ada piksel tembus pandang pada hasil potong. Ambang 250 mengabaikan pembulatan penskalaan. */
export function hasTransparency(canvas: HTMLCanvasElement): boolean {
  const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 3; i < data.length; i += 4) if (data[i]! < 250) return true;
  return false;
}

export function canvasToWebp(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob && blob.type === "image/webp" ? resolve(blob) : reject(new AvatarFileError("avatar_unsupported"))),
      "image/webp",
      0.92,
    );
  });
}

export function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",", 2)[1] ?? "");
    reader.onerror = () => reject(new AvatarFileError("avatar_corrupt"));
    reader.readAsDataURL(blob);
  });
}

export function loadImage(file: Blob): Promise<ImageBitmap> {
  return createImageBitmap(file).catch(() => {
    throw new AvatarFileError("avatar_corrupt");
  });
}

function loadVideo(url: string): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    video.muted = true;
    video.preload = "auto";
    video.onloadeddata = () => resolve(video);
    video.onerror = () => reject(new AvatarFileError("avatar_corrupt"));
    video.src = url;
  });
}

/** Poster bingkai pertama untuk foto bergerak; melempar `AvatarFileError` bila melanggar batas. */
export async function makePoster(file: Blob, type: AvatarFileType): Promise<Blob> {
  if (file.size > AVATAR_MAX_BYTES) throw new AvatarFileError("avatar_too_large");
  const url = type.video ? URL.createObjectURL(file) : null;
  try {
    const source = url ? await loadVideo(url) : await loadImage(file);
    const width = "videoWidth" in source ? source.videoWidth : source.width;
    const height = "videoHeight" in source ? source.videoHeight : source.height;
    if (!width || !height) throw new AvatarFileError("avatar_corrupt");
    if (width > AVATAR_SIZE || height > AVATAR_SIZE) throw new AvatarFileError("avatar_dimensions");
    if ("duration" in source && source.duration > AVATAR_MAX_SECONDS) {
      // Infinity (durasi tak tercatat) ikut tertolak di sini.
      throw new AvatarFileError(Number.isFinite(source.duration) ? "avatar_too_long" : "avatar_duration_unknown");
    }
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d")!.drawImage(source, 0, 0);
    return await canvasToWebp(canvas);
  } finally {
    if (url) URL.revokeObjectURL(url);
  }
}
