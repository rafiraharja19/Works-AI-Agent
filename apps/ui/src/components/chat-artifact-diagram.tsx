import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  Copy,
  Download,
  ImageDown,
  Maximize2,
  Minimize2,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useI18n } from "@/lib/i18n";
/** Kode rincian peristiwa visual (tidak lagi dicatat; prop onEvent dipertahankan untuk pemanggil). */
type VisualDetail = string;
import { SaveMenu } from "@/components/files/save-menu";

type DiagramArtifactData = { title?: string; content: string };

function isDiagramArtifact(artifact: Record<string, unknown>): artifact is DiagramArtifactData {
  return typeof artifact.content === "string" && artifact.content.trim().length > 0;
}

/** Ukuran alami diagram dari viewBox SVG hasil mermaid; null bila tidak terbaca. */
function parseSvgSize(svg: string): { w: number; h: number } | null {
  const match = /viewBox="\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)\s*"/.exec(svg);
  if (!match) return null;
  const w = parseFloat(match[1]);
  const h = parseFloat(match[2]);
  return w > 0 && h > 0 ? { w, h } : null;
}

/**
 * SVG mermaid -> PNG di kanvas (2x, dibatasi ~16 MP). Latar diisi warna halaman (SVG transparan; garis tema gelap
 * tak terbaca di latar putih). Font web halaman tidak ikut ke gambar SVG, jadi teks memakai font cadangan.
 */
async function svgToPngBlob(
  svg: string,
  size: { w: number; h: number } | null,
  background: string,
): Promise<Blob> {
  const w = Math.ceil(size?.w ?? 800);
  const h = Math.ceil(size?.h ?? 600);
  const scale = Math.max(1, Math.min(2, Math.sqrt(16_000_000 / (w * h))));
  const sized = svg.replace(/<svg\b[^>]*>/, (tag) =>
    tag
      .replace(/\s(?:width|height)="[^"]*"/g, "")
      .replace("<svg", `<svg width="${w}" height="${h}"`),
  );
  const image = new Image();
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error("svg-load"));
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sized)}`;
  });
  const canvas = document.createElement("canvas");
  canvas.width = Math.floor(w * scale);
  canvas.height = Math.floor(h * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("canvas");
  context.fillStyle = background;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("png"))), "image/png"),
  );
}

/** Buang width/height/style (max-width, latar) bawaan mermaid di <svg> akar; ukuran dikendalikan pembungkus. */
function fitSvgToWrapper(svg: string): string {
  return svg.replace(/<svg\b[^>]*>/, (tag) =>
    tag
      .replace(/\s(?:width|height)="[^"]*"/g, "")
      .replace(/\sstyle="[^"]*"/, "")
      .replace("<svg", '<svg width="100%" height="100%"'),
  );
}

// mermaid.render() memutasi state global pustaka (id counter internal,
// staging div di document.body) -- dua panggilan yang jalan bersamaan
// (mis. diagram sama tampil inline di chat SEKALIGUS terbuka di panel, atau
// >1 diagram di riwayat chat) terbukti bisa membuat salah satu render gagal
// ("Cannot read properties of null (reading 'firstChild')") walau masing-
// masing sudah punya renderId unik. Queue tingkat modul ini memaksa semua
// pemanggilan render() dari SELURUH instance ChatArtifactDiagram berjalan
// berurutan, satu per satu, apa pun jumlah instance yang ter-mount.
let mermaidRenderQueue: Promise<unknown> = Promise.resolve();

// Cache SVG hasil render per (tema, isi): pindah halaman (/bot -> /dashboard -> /bot) memasang ulang diagram, dan
// tanpa cache Mermaid (parse + layout dagre) merender ulang SEMUA diagram dari nol di main thread -- terukur 2-2,7 dtk
// blokir tambahan per kembali ke /bot dengan 2 diagram. LRU kecil agar memori terbatas.
const SVG_CACHE_MAX = 24;
const svgCache = new Map<string, string>();
const svgCacheKey = (content: string, theme: string) => `${theme}|${content}`;
function readCachedSvg(key: string): string | null {
  const hit = svgCache.get(key);
  if (hit === undefined) return null;
  svgCache.delete(key);
  svgCache.set(key, hit);
  return hit;
}
function rememberSvg(key: string, svg: string) {
  svgCache.delete(key);
  svgCache.set(key, svg);
  while (svgCache.size > SVG_CACHE_MAX) {
    const oldest = svgCache.keys().next().value;
    if (oldest === undefined) break;
    svgCache.delete(oldest);
  }
}
function readDocumentTheme(): "default" | "dark" {
  return typeof document !== "undefined" && document.documentElement.dataset.theme === "dark"
    ? "dark"
    : "default";
}
let mermaidTheme: "default" | "dark" | null = null;

/** Sintaks Mermaid salah: tidak ada gunanya diulang, langsung tampilkan galat. */
class MermaidSyntaxError extends Error {}

/** Jeda sebelum percobaan ulang untuk galat sementara (balapan render, bukan sintaks). */
const RENDER_RETRY_DELAYS_MS = [150, 400];

async function renderMermaidOnce(
  renderId: string,
  content: string,
  theme: "default" | "dark",
): Promise<string> {
  const task = mermaidRenderQueue.then(async () => {
    const mermaid = (await import("mermaid")).default;
    if (mermaidTheme !== theme) {
      mermaid.initialize({
        startOnLoad: false,
        theme: "base",
        look: "classic",
        securityLevel: "strict",
        // Diagram ringkas: font dan jarak antar-node lebih kecil supaya tidak banyak ruang kosong.
        themeVariables: (() => {
          const css = getComputedStyle(document.documentElement);
          const token = (name: string) => css.getPropertyValue(name).trim();
          return {
            fontSize: "14px",
            darkMode: theme === "dark",
            fontFamily: getComputedStyle(document.body).fontFamily,
            background: token("--bg"),
            primaryColor: token("--bg-elev"),
            primaryTextColor: token("--fg"),
            primaryBorderColor: token("--accent"),
            secondaryColor: token("--bg-elev-2"),
            secondaryTextColor: token("--fg"),
            secondaryBorderColor: token("--accent"),
            tertiaryColor: token("--bg-elev"),
            tertiaryTextColor: token("--fg"),
            tertiaryBorderColor: token("--border-strong"),
            textColor: token("--fg"),
            lineColor: token("--fg-dim"),
            mainBkg: token("--bg-elev"),
            nodeBorder: token("--accent"),
            nodeTextColor: token("--fg"),
            clusterBkg: token("--bg-elev-2"),
            clusterBorder: token("--border-strong"),
            edgeLabelBackground: token("--bg"),
            actorBkg: token("--bg-elev"),
            actorTextColor: token("--fg"),
            actorBorder: token("--accent"),
            noteBkgColor: token("--bg-elev-2"),
            noteTextColor: token("--fg"),
            noteBorderColor: token("--accent"),
          };
        })(),
        flowchart: {
          useMaxWidth: false,
          nodeSpacing: 30,
          rankSpacing: 36,
          padding: 8,
          diagramPadding: 6,
        },
      });
      mermaidTheme = theme;
    }
    // parse() tidak menyentuh DOM: false = sintaks salah, bukan galat sementara.
    if ((await mermaid.parse(content, { suppressErrors: true })) === false) {
      throw new MermaidSyntaxError("Sintaks Mermaid tidak valid");
    }
    const { svg } = await mermaid.render(renderId, content);
    return svg;
  });
  // Antrean harus tetap berjalan walau task ini gagal -- kalau tidak,
  // diagram BERIKUTNYA akan menunggu selamanya di belakang promise yang
  // reject.
  mermaidRenderQueue = task.catch(() => undefined);
  return task;
}

async function renderMermaidDiagram(
  renderId: string,
  content: string,
  theme: "default" | "dark",
  isCancelled: () => boolean,
): Promise<string> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= RENDER_RETRY_DELAYS_MS.length; attempt++) {
    // renderId baru per percobaan: mermaid memakai id sebagai id elemen staging.
    const attemptId = attempt === 0 ? renderId : `${renderId}-r${attempt}`;
    try {
      return await renderMermaidOnce(attemptId, content, theme);
    } catch (error) {
      lastError = error;
      // Staging div percobaan gagal dibuang presisi per-id (bukan diff seluruh body).
      document.getElementById(`d${attemptId}`)?.remove();
      if (error instanceof MermaidSyntaxError || isCancelled()) break;
      const delay = RENDER_RETRY_DELAYS_MS[attempt];
      if (delay === undefined) break;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  throw lastError;
}

export function ChatArtifactDiagram({
  artifact,
  onRepair,
  variant = "panel",
  onExpand,
  onEvent,
}: {
  artifact: Record<string, unknown>;
  /** Regenerasi di tempat dengan hint; tidak ada = tombol perbaiki disembunyikan (mis. di panel atau pesan lama). */
  onRepair?: (failedCode: string, error?: string) => void;
  /** `inline`: menyatu dengan alur chat (tanpa kartu/scroll vertikal); `panel`: toolbar penuh di panel/layar penuh. */
  variant?: "inline" | "panel";
  /** Hanya varian inline: buka diagram di panel. */
  onExpand?: () => void;
  /** Pencatatan penggunaan visual (P2-2): kode peristiwa saja, tanpa isi diagram. */
  onEvent?: (
    event: "copy" | "download_png" | "render_error" | "expand",
    detail?: VisualDetail,
  ) => void;
}) {
  const { t } = useI18n();
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;
  const inline = variant === "inline";
  const [copied, setCopied] = useState(false);
  const rawId = useId().replace(/:/g, "-");
  const valid = isDiagramArtifact(artifact);
  const content = valid ? artifact.content : "";
  const [svg, setSvg] = useState<string | null>(() =>
    content ? readCachedSvg(svgCacheKey(content, readDocumentTheme())) : null,
  );
  const lastContentRef = useRef(content);
  const [renderError, setRenderError] = useState(false);
  const [renderErrorMessage, setRenderErrorMessage] = useState("");
  const [zoom, setZoom] = useState(1);
  const [inlineFit, setInlineFit] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const diagramContainerRef = useRef<HTMLDivElement>(null);
  // Pembungkus selebar area tersedia (bukan kartu yang menyusut mengikuti diagram) untuk mengukur skala "muat".
  const measureRef = useRef<HTMLDivElement>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [containerWidth, setContainerWidth] = useState(0);
  const [theme, setTheme] = useState<"default" | "dark">(readDocumentTheme);

  useEffect(() => {
    const root = document.documentElement;
    const updateTheme = () => setTheme(root.dataset.theme === "dark" ? "dark" : "default");
    updateTheme();
    const observer = new MutationObserver(updateTheme);
    observer.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!content) return;
    let cancelled = false;
    setRenderError(false);
    setRenderErrorMessage("");
    const cacheKey = svgCacheKey(content, theme);
    const cached = readCachedSvg(cacheKey);
    if (cached) {
      lastContentRef.current = content;
      setSvg(cached);
      return;
    }
    // Ganti tema saja: gambar lama tetap tampil sampai versi tema baru siap (tanpa runtuh ke "Memuat" dan tanpa
    // lonjakan tinggi halaman). Isi berbeda: kosongkan.
    if (lastContentRef.current !== content) setSvg(null);
    lastContentRef.current = content;
    const renderId = `mermaid-${rawId}`;
    void (async () => {
      try {
        const rendered = await renderMermaidDiagram(renderId, content, theme, () => cancelled);
        rememberSvg(cacheKey, rendered);
        if (!cancelled) setSvg(rendered);
      } catch (error) {
        if (!cancelled) {
          setRenderErrorMessage(error instanceof Error ? error.message : "");
          setRenderError(true);
          onEventRef.current?.(
            "render_error",
            error instanceof MermaidSyntaxError ? "mermaid_syntax" : "render",
          );
        }
      } finally {
        // Saat render gagal, mermaid meninggalkan div staging miliknya
        // sendiri (id `d${renderId}`) di document.body -- normalnya dihapus
        // mermaid sendiri setelah render sukses. Hapus HANYA elemen dengan id
        // spesifik ini, BUKAN diff "semua children baru di body": walau
        // render() sekarang diserialisasi lewat mermaidRenderQueue (tidak
        // ada lagi dua render() yang benar-benar jalan bersamaan), cleanup
        // tetap harus presisi supaya tidak menyentuh staging div diagram
        // lain yang masih menunggu di antrean. Percobaan ulang (-rN)
        // dibersihkan sendiri di renderMermaidDiagram.
        document.getElementById(`d${renderId}`)?.remove();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [content, rawId, theme]);

  useEffect(() => {
    if (!svg || !diagramContainerRef.current) return;
    const container = diagramContainerRef.current;
    container.querySelectorAll<SVGGElement>("[class~='node']").forEach((node) => {
      node.style.cursor = "pointer";
    });
    // Event delegation pada container (elemen stabil yang dikelola React),
    // BUKAN listener per-node langsung pada elemen hasil dangerouslySetInnerHTML
    // -- listener per-node terbukti tidak reliable pada struktur SVG Mermaid
    // yang memakai foreignObject untuk label (audit live: addEventListener
    // terpanggil & listener terpasang, tapi tidak pernah benar-benar
    // ter-invoke saat elemen label di dalam foreignObject diklik). Delegasi
    // di container + closest() pada saat event terjadi menghindari masalah
    // itu sepenuhnya.
    const handleClick = (event: MouseEvent) => {
      const target = event.target as Element | null;
      const node = target?.closest("[class~='node']") as SVGGElement | null;
      if (!node || !container.contains(node)) return;
      setSelectedNodeId((current) => (current === node.id ? null : node.id));
    };
    container.addEventListener("click", handleClick);
    return () => container.removeEventListener("click", handleClick);
  }, [svg]);

  useEffect(() => {
    setSelectedNodeId(null);
  }, [content]);

  // Layar penuh: Esc keluar (tombol saja tidak cukup jika tersembunyi/terpotong).
  useEffect(() => {
    if (!fullscreen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFullscreen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [fullscreen]);

  useEffect(() => {
    const measured = measureRef.current;
    if (!measured || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => setContainerWidth(entry.contentRect.width));
    observer.observe(measured);
    return () => observer.disconnect();
  }, [svg, fullscreen]);

  useEffect(() => {
    const container = diagramContainerRef.current;
    if (!container) return;
    container.querySelectorAll<SVGGElement>("[class~='node']").forEach((node) => {
      node.classList.toggle("works-node-selected", node.id === selectedNodeId);
    });
  }, [selectedNodeId, svg]);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timer);
  }, [copied]);

  const svgSize = useMemo(() => (svg ? parseSvgSize(svg) : null), [svg]);
  const fittedSvg = useMemo(() => (svg ? fitSvgToWrapper(svg) : null), [svg]);

  if (!valid) {
    return <p className="text-xs text-muted-foreground">{t("bot.artifactInvalid")}</p>;
  }
  if (renderError) {
    return (
      <div className="space-y-3 rounded-lg border border-destructive/40 bg-destructive/5 p-3">
        <p className="text-xs text-destructive-text">{t("bot.artifactDiagramError")}</p>
        <details>
          <summary className="cursor-pointer text-xs font-medium text-foreground">
            {t("bot.artifactDiagramSource")}
          </summary>
          <pre className="mt-2 overflow-x-auto rounded-md border border-border bg-background p-2 text-xs text-foreground">
            <code>{content}</code>
          </pre>
        </details>
        {onRepair && (
          <button
            type="button"
            onClick={() => onRepair(content, renderErrorMessage || undefined)}
            className="min-h-8 rounded-lg border border-border px-2 py-1 text-xs font-medium text-foreground transition-colors hover:border-accent hover:bg-accent/10"
          >
            {t("bot.artifactDiagramRepair")}
          </button>
        )}
      </div>
    );
  }

  const iconBtn =
    "flex size-9 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:border-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50";

  const pngFileName = `${artifact.title && typeof artifact.title === "string" ? artifact.title : "diagram"}.png`;
  const getPngBlob = () => {
    onEventRef.current?.("download_png");
    return svgToPngBlob(
      svg ?? "",
      svgSize,
      getComputedStyle(document.body).backgroundColor || "#ffffff",
    );
  };
  const svgFileName = `${artifact.title && typeof artifact.title === "string" ? artifact.title : "diagram"}.svg`;

  const title = typeof artifact.title === "string" && artifact.title ? artifact.title : null;

  // Skala efektif = "muat di kontainer" (maks. 1, tanpa memperbesar diagram kecil) x zoom pengguna.
  const naturalWidth = svgSize?.w ?? 0;
  const fitScale =
    naturalWidth > 0 && containerWidth > 0
      ? Math.min(1, (containerWidth - (inline ? 8 : 26)) / naturalWidth)
      : 1;
  // Inline: tidak diperkecil di bawah 0.6 supaya teks tetap terbaca; selebihnya scroll horizontal pada diagram saja.
  const scale = inline
    ? inlineFit
      ? Math.min(fitScale, 420 / (svgSize?.h || 420))
      : Math.max(0.6, fitScale)
    : Math.max(0.1, fitScale * zoom);

  const copySource = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      onEventRef.current?.("copy");
      return;
    } catch {
      // Clipboard API bisa ditolak (izin/konteks tidak aman); coba jalur lama di bawah.
    }
    const area = document.createElement("textarea");
    area.value = content;
    area.setAttribute("readonly", "");
    area.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0";
    document.body.appendChild(area);
    try {
      area.select();
      if (document.execCommand("copy")) {
        setCopied(true);
        onEventRef.current?.("copy");
      }
    } catch {
      // Gagal total: tombol tetap tersedia untuk dicoba lagi.
    } finally {
      area.remove();
    }
  };
  const toolbar = (
    <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
      <SaveMenu
        getBlob={async () => new Blob([svg ?? ""], { type: "image/svg+xml;charset=utf-8;" })}
        name={svgFileName}
        disabled={!svg}
      >
        {() => (
          <button
            type="button"
            aria-label={t("bot.artifactSaveAs", { format: "SVG" })}
            className={`${iconBtn} disabled:opacity-40`}
          >
            <Download className="size-3.5" />
          </button>
        )}
      </SaveMenu>
      <SaveMenu getBlob={getPngBlob} name={pngFileName} disabled={!svg}>
        {() => (
          <button
            type="button"
            aria-label={t("bot.artifactSaveAs", { format: "PNG" })}
            title={t("bot.artifactSaveAs", { format: "PNG" })}
            className={`${iconBtn} disabled:opacity-40`}
          >
            <ImageDown className="size-3.5" />
          </button>
        )}
      </SaveMenu>
      <button
        type="button"
        onClick={() => void copySource()}
        aria-label={t("bot.artifactCopySource")}
        title={copied ? t("bot.copiedText") : t("bot.artifactCopySource")}
        className={iconBtn}
      >
        {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      </button>
      <button
        type="button"
        onClick={() => setZoom((zoomLevel) => Math.max(0.5, zoomLevel - 0.25))}
        aria-label={t("bot.artifactZoomOut")}
        className={iconBtn}
      >
        <ZoomOut className="size-3.5" />
      </button>
      <button
        type="button"
        onClick={() => setZoom((zoomLevel) => Math.min(3, zoomLevel + 0.25))}
        aria-label={t("bot.artifactZoomIn")}
        className={iconBtn}
      >
        <ZoomIn className="size-3.5" />
      </button>
      <button
        type="button"
        onClick={() => setZoom(1)}
        aria-label={t("bot.artifactZoomReset")}
        className={iconBtn}
      >
        <RotateCcw className="size-3.5" />
      </button>
      <button
        type="button"
        onClick={() => {
          if (!fullscreen) onEventRef.current?.("expand", "fullscreen");
          setFullscreen((value) => !value);
        }}
        aria-label={fullscreen ? t("bot.artifactFullscreenExit") : t("bot.artifactFullscreenEnter")}
        className={iconBtn}
      >
        {fullscreen ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
      </button>
      {fullscreen && (
        <button
          type="button"
          onClick={() => setFullscreen(false)}
          aria-label={t("bot.artifactFullscreenExit")}
          title={t("bot.artifactFullscreenExit")}
          className={`${iconBtn} border-accent text-foreground hover:bg-accent/10`}
        >
          <X className="size-4" />
        </button>
      )}
    </div>
  );

  // Area diagram: ukuran pembungkus = ukuran alami x skala (bukan transform), dipusatkan dengan `m-auto`,
  // sehingga tidak ada ruang kosong berlebih dan zoom tetap bisa di-scroll ke semua arah.
  const canvas = (
    <div ref={measureRef} className={fullscreen ? "flex min-h-0 flex-1" : "flex"}>
      <div
        ref={diagramContainerRef}
        className={`mx-auto flex max-w-full overflow-auto rounded-xl border border-border bg-card p-3 ${
          fullscreen ? "h-full w-full" : "max-h-[70vh] min-h-24 w-fit"
        }`}
      >
        {fittedSvg ? (
          <>
            <style>{`.works-node-selected rect, .works-node-selected polygon, .works-node-selected circle, .works-node-selected ellipse, .works-node-selected path { stroke: var(--accent) !important; stroke-width: 3px !important; }`}</style>
            <div
              className="m-auto shrink-0"
              style={
                svgSize
                  ? { width: svgSize.w * scale, height: svgSize.h * scale }
                  : { width: "100%" }
              }
              dangerouslySetInnerHTML={{ __html: fittedSvg }}
            />
          </>
        ) : (
          <p className="m-auto text-xs text-muted-foreground">{t("bot.artifactDiagramLoading")}</p>
        )}
      </div>
    </div>
  );

  if (inline) {
    return (
      <div className="group relative w-full min-w-0 max-w-3xl" data-chat-diagram="">
        <div className="absolute right-0 top-0 z-10 flex items-center gap-1 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
          {onExpand && (
            <button
              type="button"
              onClick={onExpand}
              aria-label={t("bot.artifactExpandPanel")}
              title={t("bot.artifactExpandPanel")}
              className={`${iconBtn} bg-background/80 backdrop-blur-sm`}
            >
              <Maximize2 className="size-3.5" />
            </button>
          )}
          <SaveMenu
            getBlob={async () => new Blob([svg ?? ""], { type: "image/svg+xml;charset=utf-8;" })}
            name={svgFileName}
            disabled={!svg}
          >
            {() => (
              <button
                type="button"
                aria-label={t("bot.artifactSaveAs", { format: "SVG" })}
                title={t("bot.artifactSaveAs", { format: "SVG" })}
                className={`${iconBtn} bg-background/80 backdrop-blur-sm disabled:opacity-40`}
              >
                <Download className="size-3.5" />
              </button>
            )}
          </SaveMenu>
          <SaveMenu getBlob={getPngBlob} name={pngFileName} disabled={!svg}>
            {() => (
              <button
                type="button"
                aria-label={t("bot.artifactSaveAs", { format: "PNG" })}
                title={t("bot.artifactSaveAs", { format: "PNG" })}
                className={`${iconBtn} bg-background/80 backdrop-blur-sm disabled:opacity-40`}
              >
                <ImageDown className="size-3.5" />
              </button>
            )}
          </SaveMenu>
          <button
            type="button"
            onClick={() => void copySource()}
            aria-label={t("bot.artifactCopySource")}
            title={copied ? t("bot.copiedText") : t("bot.artifactCopySource")}
            className={`${iconBtn} bg-background/80 backdrop-blur-sm`}
          >
            {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
          </button>
        </div>
        {title && <p className="mb-1 pr-32 text-xs font-medium text-muted-foreground">{title}</p>}
        <div ref={measureRef} className="flex w-full">
          <div
            ref={diagramContainerRef}
            className="mx-auto flex max-h-[420px] max-w-full overflow-auto py-1"
          >
            {fittedSvg ? (
              <>
                <style>{`.works-node-selected rect, .works-node-selected polygon, .works-node-selected circle, .works-node-selected ellipse, .works-node-selected path { stroke: var(--accent) !important; stroke-width: 3px !important; }`}</style>
                <div
                  className="m-auto shrink-0"
                  style={
                    svgSize
                      ? { width: svgSize.w * scale, height: svgSize.h * scale }
                      : { width: "100%" }
                  }
                  dangerouslySetInnerHTML={{ __html: fittedSvg }}
                />
              </>
            ) : (
              <p className="m-auto text-xs text-muted-foreground">
                {t("bot.artifactDiagramLoading")}
              </p>
            )}
          </div>
        </div>
        {svgSize && svgSize.h * Math.max(0.6, fitScale) > 420 && (
          <button
            type="button"
            className="mt-2 min-h-10 rounded-lg border border-border px-3 py-2 text-xs text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            onClick={() => setInlineFit((value) => !value)}
            aria-pressed={inlineFit}
          >
            {t("bot.diagramFit")}
          </button>
        )}
      </div>
    );
  }

  if (fullscreen && typeof document !== "undefined") {
    // Portal ke <body>: di dalam panel kanan (transform + overflow-hidden) `fixed` terkurung/terpotong dan
    // header aplikasi menutupi toolbar-nya, sehingga tombol keluar tidak terlihat. Kartu dibatasi lebarnya
    // supaya fokus pada diagram, bukan melebar sepanjang layar.
    return createPortal(
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title ?? t("bot.artifactDiagramHint")}
        className="fixed inset-0 z-[90] bg-[var(--overlay)] p-3 backdrop-blur-[2px] sm:p-8"
        onClick={() => setFullscreen(false)}
      >
        <div
          className="mx-auto flex h-full max-w-5xl flex-col gap-3 rounded-2xl border border-border bg-background p-4 shadow-2xl"
          onClick={(event) => event.stopPropagation()}
        >
          <div className="flex shrink-0 items-start justify-between gap-3">
            <div className="min-w-0">
              {title && (
                <h2 className="truncate font-display text-base font-semibold text-foreground">
                  {title}
                </h2>
              )}
              <p className="text-xs text-muted-foreground">{t("bot.artifactFullscreenHint")}</p>
            </div>
            {toolbar}
          </div>
          {canvas}
        </div>
      </div>,
      document.body,
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 text-xs text-muted-foreground">{t("bot.artifactDiagramHint")}</p>
        {toolbar}
      </div>
      {canvas}
    </div>
  );
}
