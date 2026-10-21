/**
 * Phase 207: menjalankan Python di browser pengguna dengan Pyodide (v314.0.7, Python 3.14.2).
 *
 * Keamanan: kode berjalan di Web Worker di dalam iframe `sandbox="allow-scripts"` TANPA `allow-same-origin`
 * (origin opak), sehingga tidak bisa membaca localStorage/sesi Works atau DOM induk. Loop tak berujung tidak
 * membekukan halaman, dan `stop()` membuang iframe (worker ikut mati). Modul ini dimuat malas oleh tombol Jalankan.
 */

export const PYODIDE_VERSION = "314.0.7";
/** CDN resmi Pyodide: dipakai di mode browser/dev dan untuk wheel paket (numpy, matplotlib, ...). */
export const PYODIDE_PACKAGE_CDN = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;

/**
 * Lokasi runtime Pyodide. Di aplikasi desktop (Electron menyediakan `window.works`) inti Pyodide dilayani dari aplikasi
 * sendiri (`public/pyodide`, disiapkan `scripts/prepare-pyodide.mjs`) sehingga CSP tidak perlu membuka CDN untuk skrip.
 * Di browser biasa (pengembangan) dipakai CDN: iframe sandbox beroigin opak diblokir Chrome saat mengambil berkas dari
 * loopback (Local Network Access), jadi inti lokal hanya bisa dipakai lewat protokol aplikasi Electron.
 */
export function pyodideIndexUrl(
  base: string = typeof document !== "undefined" ? document.baseURI : "http://localhost/",
  desktop: boolean = typeof window !== "undefined" && Boolean(window.works),
): string {
  return desktop ? new URL("pyodide/", base).href : PYODIDE_PACKAGE_CDN;
}
export const RUN_TIMEOUT_MS = 30_000;
export const BOOT_TIMEOUT_MS = 120_000;

export type RunStage = "loading" | "packages" | "running";

export type RunEvent =
  | { type: "status"; stage: RunStage; detail?: string }
  | { type: "stdout"; text: string }
  | { type: "stderr"; text: string }
  | { type: "image"; dataUrl: string };

export interface RunResult {
  ok: boolean;
  durationMs: number;
  timedOut?: boolean;
  stopped?: boolean;
  /** Gagal memuat Pyodide (jaringan/CDN), bukan galat kode pengguna. */
  bootFailed?: boolean;
}

export interface RunHandle {
  result: Promise<RunResult>;
  stop: () => void;
}

// ---------------------------------------------------------------------------------------------------------------
// Kode yang berjalan DI DALAM iframe dan worker. Fungsi ini diserialisasi lewat toString(), jadi tidak boleh
// merujuk variabel di luar dirinya sendiri.
// ---------------------------------------------------------------------------------------------------------------

/* eslint-disable @typescript-eslint/no-explicit-any */
function iframeMain() {
  let channel = "";
  let worker: Worker | null = null;
  const toParent = (message: Record<string, unknown>) =>
    parent.postMessage({ ...message, channel }, "*");
  window.addEventListener("message", (event: MessageEvent) => {
    const data = event.data as Record<string, any> | null;
    if (!data || event.source !== parent) return;
    if (data.type === "init" && !worker) {
      channel = String(data.channel);
      const source = String(data.workerSource);
      // Pyodide >= 314 hanya mendukung module worker. Di origin opak (iframe sandbox), module worker dari blob URL
      // gagal dimuat, sedangkan data URL berhasil (diuji 2026-10-04), jadi data URL dipakai langsung.
      worker = new Worker("data:text/javascript;charset=utf-8," + encodeURIComponent(source), {
        type: "module",
      });
      worker.onmessage = (inner: MessageEvent) => toParent(inner.data as Record<string, unknown>);
      worker.onerror = (inner: ErrorEvent) =>
        toParent({ type: "fatal", message: String(inner.message || "worker error") });
      worker.postMessage({ type: "boot", indexURL: data.indexURL });
      return;
    }
    if (data.channel === channel && worker) worker.postMessage(data);
  });
  parent.postMessage({ type: "iframe-ready" }, "*");
}

function workerMain() {
  const scope = self as any;
  let pyodide: any = null;
  const post = (message: Record<string, unknown>) => scope.postMessage(message);
  // `import()` lewat Function supaya transformasi import bundler tidak menyentuh kode yang diserialisasi ke worker.
  const dynamicImport = new Function("url", "return import(url)") as (url: string) => Promise<any>;
  scope.onmessage = async (event: MessageEvent) => {
    const data = event.data as Record<string, any>;
    if (data.type === "boot") {
      try {
        const module = await dynamicImport(String(data.indexURL) + "pyodide.mjs");
        pyodide = await module.loadPyodide({ indexURL: String(data.indexURL) });
        post({ type: "booted" });
      } catch (error) {
        post({ type: "boot-failed", message: String((error as Error)?.message ?? error) });
      }
      return;
    }
    if (data.type !== "run" || !pyodide) return;
    const id = data.id;
    let started = Date.now();
    pyodide.setStdout({
      batched: (text: string) => post({ type: "stdout", id, text: text + "\n" }),
    });
    pyodide.setStderr({
      batched: (text: string) => post({ type: "stderr", id, text: text + "\n" }),
    });
    // input(): baris masukan disiapkan pengguna sebelum menjalankan; habis = EOF.
    const stdinLines: string[] = Array.isArray(data.stdin) ? data.stdin.map(String) : [];
    pyodide.setStdin({ stdin: () => (stdinLines.length ? stdinLines.shift() : null) });
    // Traceback tanpa frame internal Pyodide: mulai dari header lalu frame kode pengguna ("<exec>").
    const cleanTraceback = (message: string) => {
      const lines = message.split("\n");
      const userFrame = lines.findIndex((line) => line.includes('File "<exec>"'));
      if (userFrame < 0) return message;
      const header = lines[0].startsWith("Traceback") ? [lines[0]] : [];
      return header.concat(lines.slice(userFrame)).join("\n");
    };
    try {
      post({ type: "status", id, stage: "packages" });
      await pyodide.loadPackagesFromImports(String(data.code), {
        messageCallback: (detail: string) =>
          post({ type: "status", id, stage: "packages", detail }),
        errorCallback: (detail: string) => post({ type: "stderr", id, text: detail + "\n" }),
      });
      if (/\bmatplotlib\b/.test(String(data.code))) {
        // Backend tanpa layar; plt.show() tidak membuka jendela, gambar diekspor sesudah eksekusi.
        // plt.show() di backend tanpa layar memicu UserWarning "non-interactive" yang membingungkan: disaring.
        pyodide.runPython(
          "import os, warnings\nos.environ['MPLBACKEND'] = 'AGG'\nwarnings.filterwarnings('ignore', message='.*non-interactive.*')",
        );
        // Impor pertama matplotlib membangun cache font (bisa >20 dtk di Chrome nyata): dilakukan di tahap "paket"
        // supaya status informatif dan durasi "Selesai dalam N ms" mencerminkan kode pengguna saja.
        post({ type: "status", id, stage: "packages", detail: "matplotlib" });
        await pyodide.runPythonAsync("import matplotlib.pyplot");
      }
      post({ type: "status", id, stage: "running" });
      // Durasi dihitung sejak kode pengguna mulai berjalan (tanpa waktu memuat paket).
      started = Date.now();
      await pyodide.runPythonAsync(String(data.code));
      if (/\bmatplotlib\b/.test(String(data.code))) {
        const images = pyodide
          .runPython(
            [
              "import sys, io, base64, warnings",
              "out = []",
              "if 'matplotlib.pyplot' in sys.modules:",
              "    import matplotlib.pyplot as plt",
              "    with warnings.catch_warnings():",
              "        # Peringatan internal saat ekspor (bukan dari kode pengguna) tidak ikut ke stderr.",
              "        warnings.simplefilter('ignore')",
              "        for n in plt.get_fignums()[:6]:",
              "            buf = io.BytesIO()",
              "            plt.figure(n).savefig(buf, format='png', dpi=110, bbox_inches='tight')",
              "            out.append(base64.b64encode(buf.getvalue()).decode('ascii'))",
              "    plt.close('all')",
              "out",
            ].join("\n"),
          )
          .toJs();
        for (const image of images as string[]) {
          post({ type: "image", id, dataUrl: "data:image/png;base64," + image });
        }
      }
      post({ type: "done", id, ok: true, durationMs: Date.now() - started });
    } catch (error) {
      post({
        type: "stderr",
        id,
        text: cleanTraceback(String((error as Error)?.message ?? error)),
      });
      post({ type: "done", id, ok: false, durationMs: Date.now() - started });
    }
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

// ---------------------------------------------------------------------------------------------------------------
// Sisi induk.
// ---------------------------------------------------------------------------------------------------------------

interface Runner {
  iframe: HTMLIFrameElement;
  channel: string;
  booted: Promise<void>;
  onMessage: (data: Record<string, unknown>) => void;
  dispose: () => void;
}

let current: Runner | null = null;
let queue: Promise<unknown> = Promise.resolve();

function randomChannel(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function createRunner(): Runner {
  const channel = randomChannel();
  const iframe = document.createElement("iframe");
  iframe.setAttribute("sandbox", "allow-scripts");
  iframe.setAttribute("aria-hidden", "true");
  iframe.setAttribute("title", "python-runner");
  iframe.tabIndex = -1;
  iframe.style.cssText =
    "position:fixed;width:0;height:0;border:0;opacity:0;pointer-events:none;left:-9999px;top:0;";
  iframe.srcdoc = `<!doctype html><meta charset="utf-8"><script>(${iframeMain.toString()})();</script>`;

  let resolveBoot: () => void = () => undefined;
  let rejectBoot: (error: Error) => void = () => undefined;
  const booted = new Promise<void>((resolve, reject) => {
    resolveBoot = resolve;
    rejectBoot = reject;
  });
  const runner: Runner = {
    iframe,
    channel,
    booted,
    onMessage: () => undefined,
    dispose: () => {
      window.removeEventListener("message", listener);
      iframe.remove();
      if (current === runner) current = null;
      rejectBoot(new Error("disposed"));
    },
  };
  const listener = (event: MessageEvent) => {
    if (event.source !== iframe.contentWindow) return;
    const data = event.data as Record<string, unknown> | null;
    if (!data) return;
    if (data.type === "iframe-ready") {
      iframe.contentWindow?.postMessage(
        {
          type: "init",
          channel,
          indexURL: pyodideIndexUrl(),
          workerSource: `(${workerMain.toString()})();`,
        },
        "*",
      );
      return;
    }
    if (data.channel !== channel) return;
    if (data.type === "booted") resolveBoot();
    else if (data.type === "boot-failed" || data.type === "fatal")
      rejectBoot(new Error(String(data.message ?? "boot failed")));
    else runner.onMessage(data);
  };
  window.addEventListener("message", listener);
  document.body.appendChild(iframe);
  return runner;
}

function getRunner(): Runner {
  if (!current) current = createRunner();
  return current;
}

/** Hentikan dan buang runner aktif (eksekusi berikutnya memuat ulang Pyodide dari cache HTTP). */
export function disposePythonRunner(): void {
  current?.dispose();
}

/**
 * Jalankan kode Python. Event (status/stdout/stderr/image) dikirim lewat `onEvent`; `result` selesai saat
 * eksekusi berakhir, kena batas waktu, dihentikan, atau Pyodide gagal dimuat. Eksekusi diantre satu per satu.
 */
export function runPython(
  code: string,
  onEvent: (event: RunEvent) => void,
  options: { timeoutMs?: number; stdin?: string[] } = {},
): RunHandle {
  let stopRequested = false;
  let finish: (result: RunResult) => void = () => undefined;
  const result = new Promise<RunResult>((resolve) => {
    finish = resolve;
  });
  let stopCurrent = () => {
    stopRequested = true;
  };

  queue = queue.then(async () => {
    if (stopRequested) return finish({ ok: false, durationMs: 0, stopped: true });
    const started = Date.now();
    const runner = getRunner();
    let settled = false;
    let timer: number | undefined;
    const settle = (value: RunResult) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      runner.onMessage = () => undefined;
      finish(value);
    };
    stopCurrent = () => {
      runner.dispose();
      settle({ ok: false, durationMs: Date.now() - started, stopped: true });
    };
    onEvent({ type: "status", stage: "loading" });
    const bootTimer = window.setTimeout(() => runner.dispose(), BOOT_TIMEOUT_MS);
    try {
      await runner.booted;
    } catch {
      window.clearTimeout(bootTimer);
      if (!settled)
        settle({
          ok: false,
          durationMs: Date.now() - started,
          bootFailed: !stopRequested,
          stopped: stopRequested,
        });
      return;
    }
    window.clearTimeout(bootTimer);
    if (settled) return;
    const id = randomChannel();
    runner.onMessage = (data) => {
      if (data.id !== id) return;
      if (data.type === "status") {
        const stage = data.stage as RunStage;
        onEvent({
          type: "status",
          stage,
          detail: typeof data.detail === "string" ? data.detail : undefined,
        });
        if (stage === "running") {
          window.clearTimeout(timer);
          timer = window.setTimeout(() => {
            runner.dispose();
            settle({ ok: false, durationMs: Date.now() - started, timedOut: true });
          }, options.timeoutMs ?? RUN_TIMEOUT_MS);
        }
      } else if (data.type === "stdout" || data.type === "stderr") {
        onEvent({ type: data.type, text: String(data.text ?? "") });
      } else if (data.type === "image" && typeof data.dataUrl === "string") {
        onEvent({ type: "image", dataUrl: data.dataUrl });
      } else if (data.type === "done") {
        settle({
          ok: Boolean(data.ok),
          durationMs: Number(data.durationMs ?? Date.now() - started),
        });
      }
    };
    runner.iframe.contentWindow?.postMessage(
      { channel: runner.channel, type: "run", id, code, stdin: options.stdin ?? [] },
      "*",
    );
    await result;
  });

  return { result, stop: () => stopCurrent() };
}

export { importedModules, isStandalonePython } from "./python-standalone";
