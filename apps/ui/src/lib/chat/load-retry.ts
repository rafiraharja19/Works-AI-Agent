/** Galat pemuatan percakapan yang layak diulang sekali (sementara), bukan yang deterministik. */
export function isTransientLoadError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const { name, message, code, status } = error as {
    name?: unknown;
    message?: unknown;
    code?: unknown;
    status?: unknown;
  };
  if (name === "TreeUnavailableError") return false;
  const text = typeof message === "string" ? message : "";
  if (/Missing tree metadata|Incomplete tree schema|Tree unavailable/i.test(text)) return false;
  if (typeof status === "number" && status >= 500) return true;
  if (typeof code === "string" && /^(PGRST30[0-9]|5\d\d)$/.test(code)) return true;
  return /Failed to fetch|NetworkError|network|timeout|timed out|JWT|Load failed|50\d\b/i.test(
    text,
  );
}

type RetryOptions = {
  delayMs?: number;
  isRetryable?: (error: unknown) => boolean;
  sleep?: (ms: number) => Promise<void>;
};

/** Jalankan `run`; bila gagal dengan galat sementara, ulangi tepat satu kali setelah jeda singkat. */
export async function withLoadRetry<T>(run: () => Promise<T>, options: RetryOptions = {}): Promise<T> {
  const { delayMs = 500, isRetryable = isTransientLoadError } = options;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  try {
    return await run();
  } catch (error) {
    if (!isRetryable(error)) throw error;
    await sleep(delayMs);
    return run();
  }
}
