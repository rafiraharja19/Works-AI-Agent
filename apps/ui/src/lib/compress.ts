/**
 * 100% client-side file compression helpers.
 * Nothing here touches the network except loading the ffmpeg.wasm core from a CDN.
 * All heavy libraries are dynamically imported so they never enter the SSR bundle.
 */

import {
  CompressError,
  type CompressErrorCode,
  type CompressErrorParams,
  toCompressError,
} from "./compress-errors";

export type CompressProgress = (percent: number | null, note?: string) => void;

export type CompressResult = {
  blob: Blob;
  fileName: string;
  originalSize: number;
  reachedTarget: boolean;
  /** True when encoding produced a file at least as large as its source. */
  grew?: boolean;
  note?: string;
};

export type FileKind = "image" | "pdf" | "video" | "audio" | "unsupported";

/**
 * Input cap. Confirmed by the product owner in Phase 128 (100 MB).
 */
export const MAX_INPUT_MB = 100;
export const MIN_TARGET_MB = 0.02;

export type CompressWarningCode = "TEXT_PDF_LIMITED" | "MEDIA_MAY_TAKE_LONG";
export type CompressWarning = { code: CompressWarningCode; params?: CompressErrorParams };
export type FileInspection = {
  kind: FileKind;
  blockers: CompressError[];
  warnings: CompressWarning[];
};
export type CompressOptions = {
  pdfContentKind?: PdfContentKind;
  imageFormat?: "original" | "jpeg" | "webp" | "png";
  maxDimension?: number;
  signal?: AbortSignal;
};

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new CompressError("ABORTED");
}

export function detectKind(file: File): FileKind {
  const type = file.type.toLowerCase();
  const name = file.name.toLowerCase();
  if (type.startsWith("image/") && !type.includes("gif")) return "image";
  if (type === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  if (type.startsWith("video/")) return "video";
  if (type.startsWith("audio/")) return "audio";
  return "unsupported";
}

function isGif(file: File): boolean {
  return file.type.toLowerCase() === "image/gif" || file.name.toLowerCase().endsWith(".gif");
}

/**
 * Report all known blockers before work starts. Expected user-input problems are
 * returned rather than thrown so callers can show each precise explanation.
 */
export async function inspectFile(file: File): Promise<FileInspection> {
  const kind = detectKind(file);
  const blockers: CompressError[] = [];
  const warnings: CompressWarning[] = [];

  if (file.size === 0) blockers.push(new CompressError("EMPTY_FILE"));
  if (file.size > MAX_INPUT_MB * 1024 * 1024) {
    blockers.push(new CompressError("TOO_LARGE", { maxMB: MAX_INPUT_MB }));
  }
  if (isGif(file)) {
    blockers.push(new CompressError("UNSUPPORTED_GIF"));
  } else if (kind === "unsupported") {
    blockers.push(new CompressError("UNSUPPORTED_TYPE"));
  }

  // Do not parse a file that has already failed a cheap, definitive check.
  if (kind === "pdf" && blockers.length === 0) {
    try {
      if (await pdfHasEncryption(file)) {
        blockers.push(new CompressError("ENCRYPTED_PDF"));
      } else if ((await detectPdfContentKind(file)) === "text") {
        warnings.push({ code: "TEXT_PDF_LIMITED" });
      }
    } catch (error) {
      blockers.push(toCompressError(error));
    }
  }

  if ((kind === "video" || kind === "audio") && file.size >= 25 * 1024 * 1024) {
    warnings.push({
      code: "MEDIA_MAY_TAKE_LONG",
      params: { sizeMB: Math.ceil(file.size / 1024 / 1024) },
    });
  }
  return { kind, blockers, warnings };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function replaceExt(name: string, ext: string) {
  return `${name.replace(/\.[^.]+$/, "")}.${ext}`;
}

/* ------------------------------- images -------------------------------- */

/** Accept anything within 85%–100% of the target as "good enough". */
const TOLERANCE = 0.85;

async function compressImage(
  file: File,
  targetMB: number,
  onProgress: CompressProgress,
  signal?: AbortSignal,
  imageOptions?: Pick<CompressOptions, "imageFormat" | "maxDimension">,
): Promise<CompressResult> {
  throwIfAborted(signal);
  const targetBytes = targetMB * 1024 * 1024;
  const imageFormat = imageOptions?.imageFormat ?? "original";
  const maxDimension = imageOptions?.maxDimension;
  const outputMimeType =
    imageFormat === "original"
      ? undefined
      : imageFormat === "jpeg"
        ? "image/jpeg"
        : `image/${imageFormat}`;
  const hasRequestedOutput = Boolean(outputMimeType || maxDimension);
  const outputFileName = outputMimeType
    ? `compressed-${file.name.replace(/\.[^.]+$/, "")}.${imageFormat === "jpeg" ? "jpg" : imageFormat}`
    : `compressed-${file.name}`;

  if (file.size <= targetBytes && !hasRequestedOutput) {
    onProgress(100, "File sudah lebih kecil dari target.");
    return {
      blob: file,
      fileName: outputFileName,
      originalSize: file.size,
      reachedTarget: true,
      grew: true,
      note: "File sudah lebih kecil dari target.",
    };
  }

  const imageCompression = (await import("browser-image-compression")).default;
  const encode = (quality: number) =>
    imageCompression(file, {
      // Disable the library's own shrink loop; we drive quality ourselves.
      maxSizeMB: Number.MAX_SAFE_INTEGER,
      initialQuality: quality,
      alwaysKeepResolution: !maxDimension,
      useWebWorker: true,
      ...(outputMimeType ? { fileType: outputMimeType } : {}),
      ...(maxDimension ? { maxWidthOrHeight: maxDimension } : {}),
    });

  // Binary search for the HIGHEST quality that still fits under the target.
  let lo = 0.05;
  let hi = 1;
  let best: Blob | null = null;
  let smallest: Blob | null = null;

  const fullQuality = await encode(1);
  throwIfAborted(signal);
  smallest = fullQuality;
  if (fullQuality.size <= targetBytes) best = fullQuality;

  for (let i = 0; i < 7 && (!best || best.size < targetBytes * TOLERANCE); i++) {
    throwIfAborted(signal);
    const q = (lo + hi) / 2;
    onProgress(Math.round(((i + 1) / 7) * 95), "Mencari kualitas terbaik…");
    const blob = await encode(q);
    throwIfAborted(signal);
    if (!smallest || blob.size < smallest.size) smallest = blob;
    if (blob.size <= targetBytes) {
      best = blob;
      lo = q;
      if (blob.size >= targetBytes * TOLERANCE) break; // close enough to the target
    } else {
      hi = q;
    }
  }

  // Nothing fit at any quality → fall back to a resolution-reducing pass.
  if (!best) {
    throwIfAborted(signal);
    onProgress(97, "Menurunkan resolusi…");
    const shrunk = await imageCompression(file, {
      maxSizeMB: targetMB,
      // Fallback mempertahankan penurunan resolusi lama bila kualitas saja tidak
      // mencapai target (terutama untuk keluaran PNG lossless).
      alwaysKeepResolution: false,
      useWebWorker: true,
      ...(outputMimeType ? { fileType: outputMimeType } : {}),
      ...(maxDimension ? { maxWidthOrHeight: maxDimension } : {}),
      onProgress: (p: number) => onProgress(Math.min(99, Math.round(p))),
    });
    throwIfAborted(signal);
    best = smallest && smallest.size < shrunk.size ? smallest : shrunk;
  }

  const reachedTarget = best.size <= targetBytes;
  return {
    blob: best,
    fileName: outputFileName,
    originalSize: file.size,
    reachedTarget,
    grew: best.size >= file.size,
    note: reachedTarget
      ? undefined
      : "Target tidak dapat dicapai tanpa menurunkan resolusi gambar lebih jauh.",
  };
}

/* --------------------------------- pdf ---------------------------------- */

/** pdfjs-dist (v5+) expects the brand-new Map.getOrInsert* APIs; polyfill for
 *  browsers that don't ship them yet. */
function ensureMapGetOrInsertPolyfill() {
  const patch = (proto: object) => {
    const p = proto as Record<string, unknown>;
    if (typeof p.getOrInsert !== "function") {
      p.getOrInsert = function (this: Map<unknown, unknown>, key: unknown, value: unknown) {
        if (!this.has(key)) this.set(key, value);
        return this.get(key);
      };
    }
    if (typeof p.getOrInsertComputed !== "function") {
      p.getOrInsertComputed = function (
        this: Map<unknown, unknown>,
        key: unknown,
        compute: (k: unknown) => unknown,
      ) {
        if (!this.has(key)) this.set(key, compute(key));
        return this.get(key);
      };
    }
  };
  patch(Map.prototype);
  patch(WeakMap.prototype);
}

export type PdfContentKind = "text" | "image";

export async function loadPdfjsDocument(file: File) {
  ensureMapGetOrInsertPolyfill();
  const pdfjs = await import("pdfjs-dist");
  const workerUrl = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  return { pdfjs, loadingTask, doc: await loadingTask.promise };
}

export async function classifyPdfDocument(
  pdfjs: typeof import("pdfjs-dist"),
  doc: import("pdfjs-dist").PDFDocumentProxy,
): Promise<PdfContentKind> {
  let textItems = 0;
  let imagePaints = 0;
  for (let i = 1; i <= Math.min(5, doc.numPages); i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    textItems += content.items.filter((item) => "str" in item && item.str.trim().length > 0).length;
    const ops = await page.getOperatorList();
    imagePaints += ops.fnArray.filter(
      (op) => op === pdfjs.OPS.paintImageXObject || op === pdfjs.OPS.paintInlineImageXObject,
    ).length;
    page.cleanup();
  }
  // "text" only when the sampled pages carry real glyphs and are not dominated by
  // raster content: at least 8 text items overall (filters out pages whose only text
  // is a page number / running header), and at least 4× more text items than image
  // paints (a mostly-scanned page with a caption stays "image").
  return textItems >= Math.max(8, imagePaints * 4) ? "text" : "image";
}

export async function detectPdfContentKind(file: File): Promise<PdfContentKind> {
  const { pdfjs, loadingTask, doc } = await loadPdfjsDocument(file);
  try {
    return await classifyPdfDocument(pdfjs, doc);
  } finally {
    await loadingTask.destroy();
  }
}

/** True bila PDF membawa kamus /Encrypt (termasuk owner-password yang tetap bisa dibuka tanpa sandi). */
export async function pdfHasEncryption(file: File): Promise<boolean> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const needle = [0x2f, 0x45, 0x6e, 0x63, 0x72, 0x79, 0x70, 0x74]; // "/Encrypt"
  outer: for (let i = 0; i <= bytes.length - needle.length; i++) {
    for (let j = 0; j < needle.length; j++) if (bytes[i + j] !== needle[j]) continue outer;
    return true;
  }
  return false;
}

/** Rasterisasi setiap halaman ke JPEG pada skala/kualitas tertentu lalu susun ulang menjadi PDF baru. */
export async function renderPdfPass(
  doc: import("pdfjs-dist").PDFDocumentProxy,
  scale: number,
  quality: number,
  onPage?: (page: number, total: number) => void,
  signal?: AbortSignal,
): Promise<Blob> {
  const { PDFDocument } = await import("pdf-lib");
  const out = await PDFDocument.create();
  for (let i = 1; i <= doc.numPages; i++) {
    throwIfAborted(signal);
    const page = await doc.getPage(i);
    const sourceViewport = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas tidak didukung di browser ini.");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const renderTask = page.render({ canvas, canvasContext: ctx, viewport });
    const cancelRender = () => renderTask.cancel();
    signal?.addEventListener("abort", cancelRender, { once: true });
    try {
      await renderTask.promise;
    } finally {
      signal?.removeEventListener("abort", cancelRender);
    }
    throwIfAborted(signal);

    const jpegBlob: Blob = await new Promise((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("Gagal membuat gambar halaman."))),
        "image/jpeg",
        quality,
      ),
    );
    const img = await out.embedJpg(new Uint8Array(await jpegBlob.arrayBuffer()));
    const p = out.addPage([sourceViewport.width, sourceViewport.height]);
    p.drawImage(img, { x: 0, y: 0, width: sourceViewport.width, height: sourceViewport.height });

    canvas.width = 1;
    canvas.height = 1;
    page.cleanup();
    onPage?.(i, doc.numPages);
  }
  const bytes = await out.save({ useObjectStreams: true });
  return new Blob([bytes as unknown as BlobPart], { type: "application/pdf" });
}

async function compressPdf(
  file: File,
  targetMB: number,
  onProgress: CompressProgress,
  contentKindHint?: PdfContentKind,
  signal?: AbortSignal,
): Promise<CompressResult> {
  throwIfAborted(signal);
  const { PDFDocument } = await import("pdf-lib");

  const targetBytes = targetMB * 1024 * 1024;
  if (file.size <= targetBytes) {
    onProgress(100, "File sudah lebih kecil dari target.");
    return {
      blob: file,
      fileName: `compressed-${file.name}`,
      originalSize: file.size,
      reachedTarget: true,
      grew: true,
      note: "File sudah lebih kecil dari target.",
    };
  }

  const data = new Uint8Array(await file.arrayBuffer());
  throwIfAborted(signal);
  const { pdfjs, loadingTask, doc } = await loadPdfjsDocument(file);
  // Reuse the classification already computed by the UI when available.
  const contentKind = contentKindHint ?? (await classifyPdfDocument(pdfjs, doc));
  throwIfAborted(signal);

  if (contentKind === "text") {
    try {
      const keepOriginal = (note: string): CompressResult => ({
        blob: file,
        fileName: `compressed-${file.name}`,
        originalSize: file.size,
        reachedTarget: file.size <= targetBytes,
        grew: true,
        note,
      });
      // PDF terenkripsi (termasuk owner-password) rusak bila disimpan ulang tanpa dekripsi.
      if (await pdfHasEncryption(file)) {
        return keepOriginal("PDF terenkripsi/terproteksi tidak dikompres agar tidak rusak.");
      }
      throwIfAborted(signal);
      onProgress(60, "Mengoptimalkan struktur PDF berbasis teks…");
      const textPdf = await PDFDocument.load(data);
      throwIfAborted(signal);
      const pageCount = textPdf.getPageCount();
      textPdf.setTitle("");
      textPdf.setAuthor("");
      textPdf.setSubject("");
      textPdf.setKeywords([]);
      textPdf.setProducer("");
      textPdf.setCreator("");
      const bytes = await textPdf.save({ useObjectStreams: true });
      throwIfAborted(signal);
      const blob = new Blob([bytes as unknown as BlobPart], { type: "application/pdf" });
      // Validasi: hasil harus bisa dibuka ulang dengan jumlah halaman sama dan tidak lebih besar.
      const reopened = await PDFDocument.load(bytes).catch(() => null);
      if (!reopened || reopened.getPageCount() !== pageCount || blob.size >= file.size) {
        return keepOriginal("PDF berbasis teks sudah optimal; file asli dipertahankan.");
      }
      const reachedTarget = blob.size <= targetBytes;
      return {
        blob,
        fileName: `compressed-${file.name}`,
        originalSize: file.size,
        reachedTarget,
        grew: blob.size >= file.size,
        note: reachedTarget
          ? "PDF berbasis teks dioptimalkan tanpa merasterisasi halaman."
          : "PDF berbasis teks — tidak bisa dikecilkan ke target tanpa menurunkan kualitas teks",
      };
    } finally {
      await loadingTask.destroy();
    }
  }

  let completedPasses = 0;
  const expectedPasses = 16;
  const renderPass = async (scale: number, quality: number): Promise<Blob> => {
    throwIfAborted(signal);
    const blob = await renderPdfPass(
      doc,
      scale,
      quality,
      (page, total) => {
        const overall = ((completedPasses + page / total) / expectedPasses) * 100;
        onProgress(
          Math.min(99, Math.round(overall)),
          `DPI ${Math.round(scale * 72)} · kualitas ${Math.round(quality * 100)}% · halaman ${page}/${total}`,
        );
      },
      signal,
    );
    throwIfAborted(signal);
    completedPasses++;
    return blob;
  };

  // Highest DPI first so we keep as much resolution as the target allows.
  // Batas bawah 1.5 (108 DPI): di bawahnya berkas terlalu buram untuk dibaca manusia.
  const scales = [2, 1.5];
  const lowerBound = targetBytes * 0.9;
  const done = (blob: Blob, reachedTarget: boolean, note?: string): CompressResult => ({
    blob,
    fileName: `compressed-${file.name}`,
    originalSize: file.size,
    reachedTarget,
    grew: blob.size >= file.size,
    note,
  });

  let smallest: Blob | null = null;
  let bestUnder: Blob | null = null;
  const consider = (blob: Blob) => {
    if (!smallest || blob.size < smallest.size) smallest = blob;
    if (blob.size <= targetBytes && (!bestUnder || blob.size > bestUnder.size)) bestUnder = blob;
  };

  try {
    for (const scale of scales) {
      const maxQuality = await renderPass(scale, 0.92);
      consider(maxQuality);
      // Top quality at this DPI already sits in the acceptance band → best we can do.
      if (maxQuality.size <= targetBytes && maxQuality.size >= lowerBound) {
        return done(maxQuality, true);
      }
      // Undershoot: anggaran ukuran masih longgar, naikkan DPI selama tetap di bawah target.
      if (maxQuality.size < lowerBound) {
        for (const higher of [3, 4]) {
          const bigger = await renderPass(higher, 0.92);
          if (bigger.size > targetBytes) break;
          consider(bigger);
          if (bigger.size >= lowerBound) return done(bigger, true);
        }
        break;
      }

      // Top quality overshoots the target → walk quality down at this DPI.
      let low = 0.6;
      let high = 0.92;
      for (let pass = 0; pass < 6; pass++) {
        const quality = (low + high) / 2;
        const blob = await renderPass(scale, quality);
        consider(blob);
        if (blob.size > targetBytes) {
          high = quality;
        } else {
          low = quality;
          if (blob.size >= lowerBound) return done(blob, true);
        }
      }
      // Nothing at this DPI landed in the band; a lower DPI may fit more tightly.
    }
  } finally {
    await loadingTask.destroy();
  }

  if (bestUnder) return done(bestUnder, true);
  if (!smallest) throw new Error("Gagal mengompres PDF.");
  return done(
    smallest,
    false,
    "Target tidak dapat dicapai meski kualitas gambar dan DPI sudah diturunkan.",
  );
}

/* ----------------------------- ffmpeg.wasm ------------------------------ */

// Single-threaded core: works without COOP/COEP headers (Lovable hosting does
// not let us set those), just slower on large videos.
// Must be the ESM build: @ffmpeg/ffmpeg spawns a *module* worker, which `import()`s the core and
// needs its default export. The UMD build has none -> "failed to import ffmpeg-core.js".
const FFMPEG_BASE = "https://unpkg.com/@ffmpeg/core@0.12.10/dist/esm";

type FFmpegInstance = Awaited<ReturnType<typeof loadFfmpeg>>;
let ffmpegPromise: Promise<unknown> | null = null;

async function loadFfmpeg(onProgress: CompressProgress) {
  const { FFmpeg } = await import("@ffmpeg/ffmpeg");
  const { toBlobURL } = await import("@ffmpeg/util");
  const ffmpeg = new FFmpeg();
  onProgress(null, "Memuat mesin FFmpeg (sekali saja)…");
  await ffmpeg.load({
    coreURL: await toBlobURL(`${FFMPEG_BASE}/ffmpeg-core.js`, "text/javascript"),
    wasmURL: await toBlobURL(`${FFMPEG_BASE}/ffmpeg-core.wasm`, "application/wasm"),
  });
  return ffmpeg;
}

async function getFfmpeg(onProgress: CompressProgress) {
  if (!ffmpegPromise) ffmpegPromise = loadFfmpeg(onProgress);
  try {
    return (await ffmpegPromise) as FFmpegInstance;
  } catch (e) {
    ffmpegPromise = null;
    throw e;
  }
}

async function terminateFfmpeg(ffmpeg: FFmpegInstance): Promise<void> {
  // A terminated worker cannot be reused; the next call must load a fresh one.
  ffmpegPromise = null;
  try {
    await ffmpeg.terminate();
  } catch {
    // A partly-initialised or already-terminated worker has no reusable state.
  }
}

async function probeDuration(ffmpeg: FFmpegInstance, name: string): Promise<number> {
  let seconds = 0;
  const onLog = ({ message }: { message: string }) => {
    const m = message.match(/Duration:\s*(\d+):(\d+):(\d+\.\d+)/);
    if (m) seconds = +m[1] * 3600 + +m[2] * 60 + parseFloat(m[3]);
  };
  ffmpeg.on("log", onLog);
  try {
    await ffmpeg.exec(["-i", name]);
  } catch {
    /* ffmpeg exits non-zero when only probing */
  }
  ffmpeg.off("log", onLog);
  return seconds;
}

async function compressMedia(
  file: File,
  targetMB: number,
  kind: "video" | "audio",
  onProgress: CompressProgress,
  signal?: AbortSignal,
): Promise<CompressResult> {
  throwIfAborted(signal);
  if (file.size <= targetMB * 1024 * 1024) {
    onProgress(100, "File sudah lebih kecil dari target.");
    return {
      blob: file,
      fileName: `compressed-${file.name}`,
      originalSize: file.size,
      reachedTarget: true,
      grew: true,
      note: "File sudah lebih kecil dari target.",
    };
  }

  const { fetchFile } = await import("@ffmpeg/util");
  const ffmpeg = await getFfmpeg(onProgress);
  if (signal?.aborted) {
    await terminateFfmpeg(ffmpeg);
    throwIfAborted(signal);
  }
  const abortFfmpeg = () => void terminateFfmpeg(ffmpeg);
  signal?.addEventListener("abort", abortFfmpeg, { once: true });

  try {
    const inputName = `input.${(file.name.split(".").pop() || "bin").toLowerCase()}`;
    await ffmpeg.writeFile(inputName, await fetchFile(file));
    throwIfAborted(signal);

    onProgress(null, "Membaca durasi media…");
    const duration = await probeDuration(ffmpeg, inputName);
    throwIfAborted(signal);
    if (!duration) throw new Error("Durasi media tidak terbaca, file mungkin rusak.");

    // target_bitrate_kbps = (target_MB * 8192) / detik, sisakan 3% buffer container.
    const targetBytes = targetMB * 1024 * 1024;
    const initialKbps = Math.max(64, Math.floor(((targetMB * 8192) / duration) * 0.97));
    const onProg = ({ progress }: { progress: number }) =>
      onProgress(Math.min(99, Math.round(progress * 100)), "Encoding…");
    ffmpeg.on("progress", onProg);

    const encode = async (totalKbps: number, pass: number) => {
      throwIfAborted(signal);
      const outputName = `output-${pass}.${kind === "video" ? "mp4" : "mp3"}`;
      onProgress(0, pass === 1 ? "Encoding…" : "Mengoreksi bitrate…");
      if (kind === "video") {
        const audioKbps = Math.min(128, Math.max(48, Math.round(totalKbps * 0.15)));
        const videoKbps = Math.max(64, totalKbps - audioKbps);
        await ffmpeg.exec([
          "-i",
          inputName,
          "-c:v",
          "libx264",
          "-b:v",
          `${videoKbps}k`,
          "-maxrate",
          `${videoKbps}k`,
          "-bufsize",
          `${videoKbps * 2}k`,
          "-preset",
          "ultrafast",
          "-c:a",
          "aac",
          "-b:a",
          `${audioKbps}k`,
          outputName,
        ]);
      } else {
        const audioKbps = Math.min(320, Math.max(32, totalKbps));
        await ffmpeg.exec([
          "-i",
          inputName,
          "-c:a",
          "libmp3lame",
          "-b:a",
          `${audioKbps}k`,
          outputName,
        ]);
      }
      throwIfAborted(signal);
      const bytes = (await ffmpeg.readFile(outputName)) as Uint8Array;
      await ffmpeg.deleteFile(outputName).catch(() => {});
      return new Blob([bytes as unknown as BlobPart], {
        type: kind === "video" ? "video/mp4" : "audio/mpeg",
      });
    };

    let blob: Blob;
    try {
      blob = await encode(initialKbps, 1);
      if (Math.abs(blob.size - targetBytes) / targetBytes > 0.2) {
        const correctedKbps = Math.max(
          32,
          Math.round(initialKbps * (targetBytes / blob.size) * 0.98),
        );
        blob = await encode(correctedKbps, 2);
      }
    } finally {
      ffmpeg.off("progress", onProg);
      await ffmpeg.deleteFile(inputName).catch(() => {});
    }

    const reachedTarget = blob.size <= targetBytes;
    return {
      blob,
      fileName: `compressed-${replaceExt(file.name, kind === "video" ? "mp4" : "mp3")}`,
      originalSize: file.size,
      reachedTarget,
      grew: blob.size >= file.size,
      note: reachedTarget
        ? undefined
        : "Bitrate minimum media masih menghasilkan file di atas target.",
    };
  } finally {
    signal?.removeEventListener("abort", abortFfmpeg);
  }
}

/* -------------------------------- entry --------------------------------- */

export async function compressFile(
  file: File,
  targetMB: number,
  onProgress: CompressProgress,
  opts: CompressOptions = {},
): Promise<CompressResult> {
  try {
    throwIfAborted(opts.signal);
    const inspection = await inspectFile(file);
    if (inspection.blockers[0]) throw inspection.blockers[0];
    throwIfAborted(opts.signal);

    switch (inspection.kind) {
      // `return await` (bukan `return`) agar rejection dari proses tertangkap catch di bawah dan
      // dinormalisasi menjadi CompressError (mis. ABORTED saat ffmpeg di-terminate).
      case "image":
        return await compressImage(file, targetMB, onProgress, opts.signal, opts);
      case "pdf":
        return await compressPdf(file, targetMB, onProgress, opts.pdfContentKind, opts.signal);
      case "video":
      case "audio":
        return await compressMedia(file, targetMB, inspection.kind, onProgress, opts.signal);
      default:
        throw new CompressError("UNSUPPORTED_TYPE");
    }
  } catch (error) {
    if (opts.signal?.aborted) throw new CompressError("ABORTED", undefined, error);
    throw toCompressError(error);
  }
}

/* ------------------------- level-based helper --------------------------- */

/**
 * Map a 1–100% "aggressiveness" slider to a concrete target size in MB.
 * 1% keeps almost the original size, 100% aims for ~5% of it.
 */
export function targetMBForLevel(originalSize: number, percent: number): number {
  const clamped = Math.min(100, Math.max(1, percent));
  const keep = 1 - (clamped / 100) * 0.95;
  return (originalSize * keep) / (1024 * 1024);
}

/**
 * Inverse of {@link targetMBForLevel}: which slider % produces this target size,
 * always measured against the original file size as the baseline.
 */
export function levelForTargetMB(originalSize: number, targetMB: number): number {
  if (originalSize <= 0) return 60;
  const keep = (targetMB * 1024 * 1024) / originalSize;
  const percent = ((1 - keep) / 0.95) * 100;
  return Math.min(100, Math.max(1, Math.round(percent)));
}

/** Validate the requested target instead of silently changing it in the lib. */
export function validateTarget(
  originalSize: number,
  targetMB: number,
): {
  ok: boolean;
  code?: CompressErrorCode;
  /** `below_min`: di bawah batas algoritme; `not_smaller`: target >= ukuran asli (UI harus beda pesan). */
  reason?: "below_min" | "not_smaller";
  minMB: number;
} {
  if (!Number.isFinite(targetMB) || targetMB < MIN_TARGET_MB) {
    return { ok: false, code: "TARGET_TOO_SMALL", reason: "below_min", minMB: MIN_TARGET_MB };
  }
  if (originalSize > 0 && targetMB * 1024 * 1024 >= originalSize) {
    return { ok: false, code: "TARGET_TOO_SMALL", reason: "not_smaller", minMB: MIN_TARGET_MB };
  }
  return { ok: true, minMB: MIN_TARGET_MB };
}

/** A transparent slider estimate; it does not claim an encoded result is guaranteed. */
export function estimateOutputMB(file: File, level: number): number {
  return targetMBForLevel(file.size, level);
}

export function compressAtLevel(file: File, percent: number, onProgress: CompressProgress) {
  return compressFile(file, targetMBForLevel(file.size, percent), onProgress);
}

/* ----------------------------- input preview ---------------------------- */

/** Object URL preview of the source file (image, PDF page 1, or video frame 1). */
export async function previewThumbnail(file: File): Promise<string | null> {
  const kind = detectKind(file);
  if (kind === "image") return URL.createObjectURL(file);

  if (kind === "pdf") {
    ensureMapGetOrInsertPolyfill();
    const pdfjs = await import("pdfjs-dist");
    const workerUrl = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const page = await doc.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: 260 / base.width });
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.7));
    return blob ? URL.createObjectURL(blob) : null;
  }

  if (kind === "video") {
    return new Promise<string | null>((resolve) => {
      const url = URL.createObjectURL(file);
      const video = document.createElement("video");
      video.muted = true;
      video.playsInline = true;
      video.preload = "metadata";
      const done = (out: string | null) => {
        URL.revokeObjectURL(url);
        resolve(out);
      };
      video.onloadeddata = () => {
        try {
          const canvas = document.createElement("canvas");
          const scale = 260 / (video.videoWidth || 260);
          canvas.width = Math.max(1, Math.floor((video.videoWidth || 260) * scale));
          canvas.height = Math.max(1, Math.floor((video.videoHeight || 146) * scale));
          const ctx = canvas.getContext("2d");
          if (!ctx) return done(null);
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          canvas.toBlob((b) => done(b ? URL.createObjectURL(b) : null), "image/jpeg", 0.7);
        } catch {
          done(null);
        }
      };
      video.onerror = () => done(null);
      video.src = url;
      video.currentTime = 0.1;
    });
  }

  return null;
}
