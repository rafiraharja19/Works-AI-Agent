import { driveSink } from "./sinks/drive";
import { localSink } from "./sinks/local";
import { FileSourceError, type FileSink, type SaveResult, type SinkId } from "./types";

const sinks: Record<SinkId, FileSink> = { local: localSink, drive: driveSink };

/** Tujuan yang tersedia saat ini (unduhan lokal; Drive bila Google dikonfigurasi). */
export function availableSinks(): FileSink[] {
  return Object.values(sinks).filter((sink) => sink.available?.() ?? true);
}

/** Pintu keluar tunggal untuk file hasil: pilih tujuan, jangan menyusun anchor sendiri. */
export async function saveFile(
  blob: Blob,
  name: string,
  sink: SinkId = "local",
): Promise<SaveResult> {
  const target = sinks[sink];
  if (!target || !(target.available?.() ?? true)) return { ok: false, code: "unavailable" };
  return target.save(blob, name);
}

/**
 * Seperti `saveFile`, tetapi Blob dibuat malas (`getBlob`, mis. export dokumen ke server).
 * `prepare` tujuan dipanggil SINKRON di awal supaya izin popup (gestur klik) belum kedaluwarsa
 * saat `getBlob` selesai. Galat `FileSourceError` menjadi hasil `{ok:false}`; galat lain
 * (mis. export gagal) dilempar ulang agar pemanggil bisa menampilkan pesannya sendiri.
 */
export async function saveLazy(
  getBlob: () => Promise<Blob>,
  name: string,
  sink: SinkId = "local",
): Promise<SaveResult> {
  const target = sinks[sink];
  if (!target || !(target.available?.() ?? true)) return { ok: false, code: "unavailable" };
  const ready: Promise<unknown> = target.prepare?.() ?? Promise.resolve();
  try {
    // Paralel: consent dibatalkan => gagal seketika, tanpa menunggu export selesai.
    const [blob, context] = await Promise.all([getBlob(), ready]);
    return await target.save(blob, name, context);
  } catch (error) {
    if (error instanceof FileSourceError) return { ok: false, code: error.code };
    throw error;
  }
}

/** Panggil saat menu "simpan" dibuka. */
export function preloadSinks(): void {
  availableSinks().forEach((sink) => sink.preload?.());
}

/** Unduh lokal (fire-and-forget); urutan argumen (nama, blob). */
export function downloadBlob(name: string, blob: Blob): void {
  void localSink.save(blob, name);
}

export function downloadTextFile(name: string, content: string, mimeType: string): void {
  downloadBlob(name, new Blob([content], { type: mimeType }));
}
