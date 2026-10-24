export const COMPRESS_ERROR_CODES = [
  "UNSUPPORTED_TYPE",
  "UNSUPPORTED_GIF",
  "EMPTY_FILE",
  "TOO_LARGE",
  "ENCRYPTED_PDF",
  "CORRUPT",
  "OUT_OF_MEMORY",
  "WASM_UNSUPPORTED",
  "ABORTED",
  "TARGET_TOO_SMALL",
  "UNKNOWN",
] as const;

export type CompressErrorCode = (typeof COMPRESS_ERROR_CODES)[number];
export type CompressErrorParams = Record<string, string | number>;

/**
 * Pesan cadangan (Indonesia) HANYA untuk pemanggil lama yang menampilkan `error.message`.
 * UI baru wajib memakai `error.code` + kunci i18n `tools.compress.err.<code>`.
 */
const FALLBACK_MESSAGES: Record<CompressErrorCode, string> = {
  UNSUPPORTED_TYPE: "This file type isn't supported yet (images, PDFs, video, or audio only).",
  UNSUPPORTED_GIF: "Animated GIFs aren't supported yet. Use a still image, video, or audio.",
  EMPTY_FILE: "The file is empty (0 bytes). Choose another file.",
  TOO_LARGE: "This file is too large to process in the browser.",
  ENCRYPTED_PDF: "This PDF is password protected. Unlock it and try again.",
  CORRUPT: "The file is damaged or can't be read. Try another file.",
  OUT_OF_MEMORY: "The browser is out of memory for this file. Close other tabs or choose a smaller file.",
  WASM_UNSUPPORTED: "Your browser doesn't support WebAssembly. Try a newer browser.",
  ABORTED: "Proses dibatalkan.",
  TARGET_TOO_SMALL: "The target size is too small for this file.",
  UNKNOWN: "Compression failed. Try another file.",
};

/** Error domain for compression. Copy and presentation text live in i18n, not here. */
export class CompressError extends Error {
  readonly code: CompressErrorCode;
  readonly params?: CompressErrorParams;

  constructor(
    code: CompressErrorCode,
    params?: CompressErrorParams,
    cause?: unknown,
    message?: string,
  ) {
    super(message || FALLBACK_MESSAGES[code], cause === undefined ? undefined : { cause });
    this.name = "CompressError";
    this.code = code;
    this.params = params;
  }
}

/** Normalise third-party/pdfjs/wasm failures before they reach a caller. */
export function toCompressError(error: unknown): CompressError {
  if (error instanceof CompressError) return error;

  const name = error instanceof Error ? error.name : "";
  const message = error instanceof Error ? error.message : String(error ?? "");
  const detail = `${name} ${message}`.toLowerCase();

  if (
    name === "AbortError" ||
    /\babort(?:ed|ing)?\b|renderingcancelledexception|terminated/.test(detail)
  ) {
    return new CompressError("ABORTED", undefined, error);
  }
  if (/passwordexception|password required|encrypted|\/encrypt/.test(detail)) {
    return new CompressError("ENCRYPTED_PDF", undefined, error);
  }
  if (
    error instanceof RangeError ||
    /out of memory|allocation|array buffer allocation|maximum call stack|invalid array length/.test(
      detail,
    )
  ) {
    return new CompressError("OUT_OF_MEMORY", undefined, error);
  }
  if (
    /webassembly|wasm|sharedarraybuffer|cross-origin isolation|not supported.*worker/.test(detail)
  ) {
    return new CompressError("WASM_UNSUPPORTED", undefined, error);
  }
  if (
    /invalid pdf|formaterror|xref|malformed|corrupt|unexpected eof|unable to parse/.test(detail)
  ) {
    return new CompressError("CORRUPT", undefined, error);
  }
  // Pertahankan pesan asli untuk pemanggil lama (mis. "Durasi media tidak terbaca...").
  return new CompressError("UNKNOWN", undefined, error, message.trim() || undefined);
}
