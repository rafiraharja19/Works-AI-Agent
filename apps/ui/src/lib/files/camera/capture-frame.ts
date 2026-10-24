export const PHOTO_MAX_SIDE = 2000;
export const PHOTO_QUALITY = 0.85;

/** Skala proporsional agar sisi terpanjang <= maxSide; tidak pernah memperbesar. */
export function scaleToFit(
  width: number,
  height: number,
  maxSide: number = PHOTO_MAX_SIDE,
): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= maxSide) return { width, height };
  const ratio = maxSide / longest;
  return { width: Math.round(width * ratio), height: Math.round(height * ratio) };
}

const two = (value: number) => String(value).padStart(2, "0");

/** `foto-YYYYMMDD-HHmmss.jpg` (zona lokal); urutan > 1 menambah `-n` agar nama tidak bentrok. */
export function photoFileName(date: Date, sequence = 1): string {
  const day = `${date.getFullYear()}${two(date.getMonth() + 1)}${two(date.getDate())}`;
  const time = `${two(date.getHours())}${two(date.getMinutes())}${two(date.getSeconds())}`;
  return `foto-${day}-${time}${sequence > 1 ? `-${sequence}` : ""}.jpg`;
}

/** Ambil satu frame dari <video> sebagai File JPEG (tidak dimirror, diperkecil ke 2000 px). */
export async function captureFrame(
  video: HTMLVideoElement,
  { sequence = 1, now = new Date() }: { sequence?: number; now?: Date } = {},
): Promise<File> {
  if (!video.videoWidth || !video.videoHeight) throw new Error("The video isn't ready yet.");
  const { width, height } = scaleToFit(video.videoWidth, video.videoHeight);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas isn't available.");
  context.drawImage(video, 0, 0, width, height);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", PHOTO_QUALITY),
  );
  if (!blob) throw new Error("Couldn't save the photo.");
  return new File([blob], photoFileName(now, sequence), { type: "image/jpeg" });
}
