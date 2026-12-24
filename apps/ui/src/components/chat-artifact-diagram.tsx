import { useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { CodeView } from "@/components/code-view";
import type { CodeThemeMode } from "@/lib/code-themes";
import { PreviewThemeContext, readThemedStyle, useCodeThemeMode, useShowLineNumbers } from "@/lib/use-code-theme";
import { useModalPanelFocus } from "@/hooks/use-modal-panel-focus";
import { createPortal } from "react-dom";
import { Check, Copy, Ellipsis, Maximize2, X } from "lucide-react";
import { artifactTypeLabel } from "@/components/chat-artifact-card";
import { ChatBlock } from "@/components/chat-block";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { UnstyledButton } from "@/components/ui/unstyled";
import { cn } from "@/lib/utils";
import { useDimLayer } from "@/lib/title-bar-dim";
/** Kode rincian peristiwa visual (tidak lagi dicatat; prop onEvent dipertahankan untuk pemanggil). */
type VisualDetail = string;
import { SaveMenuItems } from "@/components/files/save-menu";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/icon-button";
import { Spinner } from "@/components/ui/spinner";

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
/** Kunci tema Mermaid: wadah bertema (34.18e) punya token sendiri, jadi tidak berbagi setelan dengan tema aplikasi. */
let mermaidTheme: string | null = null;
const themeKey = (theme: "default" | "dark", scoped: CodeThemeMode | null) => (scoped ? `${theme}+${scoped}` : theme);

const INLINE_MAX_HEIGHT = 420;
// Blok ```mermaid duduk di dalam ChatMarkdown: gaya `[&_h3]` miliknya harus kalah dari kepala kartu, dan lebar harus pasti
// (kolom teks menyusut selebar isi, sehingga `w-full` membuat kartu dan skala diagram ikut mengecil).
const INLINE_FRAME =
  "not-prose w-3xl min-w-0 max-w-full [&_header>h3]:m-0 [&_header>h3]:max-w-none [&_header>h3]:text-headline [&_header>h3]:leading-(--text-headline--line-height)";
const SELECTED_NODE_CSS =
  ".works-node-selected rect, .works-node-selected polygon, .works-node-selected circle, .works-node-selected ellipse, .works-node-selected path { stroke: var(--accent) !important; stroke-width: 3px !important; }";

/** Sintaks Mermaid salah: tidak ada gunanya diulang, langsung tampilkan galat. */
class MermaidSyntaxError extends Error {}

/** Jeda sebelum percobaan ulang untuk galat sementara (balapan render, bukan sintaks). */
const RENDER_RETRY_DELAYS_MS = [150, 400];

async function renderMermaidOnce(
  renderId: string,
  content: string,
  theme: "default" | "dark",
  scoped: CodeThemeMode | null,
): Promise<string> {
  const task = mermaidRenderQueue.then(async () => {
    const mermaid = (await import("mermaid")).default;
    if (mermaidTheme !== themeKey(theme, scoped)) {
      mermaid.initialize({
        startOnLoad: false,
        theme: "base",
        look: "classic",
        securityLevel: "strict",
        // Diagram ringkas: font dan jarak antar-node lebih kecil supaya tidak banyak ruang kosong.
        themeVariables: readThemedStyle(scoped, (css) => {
          const token = (name: string) => css.getPropertyValue(name).trim();
          return {
            fontSize: "13px",
            darkMode: theme === "dark",
            fontFamily: getComputedStyle(document.body).fontFamily,
            background: token("--bg"),
            primaryColor: token("--bg"),
            primaryTextColor: token("--fg"),
            primaryBorderColor: token("--border-strong"),
            secondaryColor: token("--bg-elev-2"),
            secondaryTextColor: token("--fg"),
            secondaryBorderColor: token("--border-strong"),
            tertiaryColor: token("--bg-elev"),
            tertiaryTextColor: token("--fg"),
            tertiaryBorderColor: token("--border-strong"),
            textColor: token("--fg"),
            lineColor: token("--muted"),
            mainBkg: token("--bg"),
            nodeBorder: token("--border-strong"),
            nodeTextColor: token("--fg"),
            clusterBkg: token("--bg-elev-2"),
            clusterBorder: token("--border-strong"),
            edgeLabelBackground: token("--bg"),
            actorBkg: token("--bg"),
            actorTextColor: token("--fg"),
            actorBorder: token("--border-strong"),
            noteBkgColor: token("--bg-elev-2"),
            noteTextColor: token("--fg"),
            noteBorderColor: token("--border-strong"),
          };
        }),
        // Node seperti mockup: radius kontrol 8, garis rambut.
        themeCSS: ".node rect { rx: 8px; ry: 8px; stroke-width: 0.5px; }",
        flowchart: {
          useMaxWidth: false,
          nodeSpacing: 30,
          rankSpacing: 36,
          padding: 8,
          diagramPadding: 6,
        },
      });
      mermaidTheme = themeKey(theme, scoped);
    }
    // parse() tidak menyentuh DOM: false = sintaks salah, bukan galat sementara.
    if ((await mermaid.parse(content, { suppressErrors: true })) === false) {
      throw new MermaidSyntaxError("Invalid Mermaid syntax");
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
  scoped: CodeThemeMode | null,
  isCancelled: () => boolean,
): Promise<string> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= RENDER_RETRY_DELAYS_MS.length; attempt++) {
    // renderId baru per percobaan: mermaid memakai id sebagai id elemen staging.
    const attemptId = attempt === 0 ? renderId : `${renderId}-r${attempt}`;
    try {
      return await renderMermaidOnce(attemptId, content, theme, scoped);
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
  /** `inline`: kartu artefak di kolom chat; `panel`: tanpa bingkai, di panel pratinjau/layar penuh. */
  variant?: "inline" | "panel";
  /** Hanya varian inline: buka diagram di panel. */
  onExpand?: () => void;
  /** Pencatatan penggunaan visual (P2-2): kode peristiwa saja, tanpa isi diagram. */
  onEvent?: (
    event: "copy" | "download_png" | "render_error" | "expand",
    detail?: VisualDetail,
  ) => void;
}) {
  const showLineNumbers = useShowLineNumbers();
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;
  const inline = variant === "inline";
  const [copied, setCopied] = useState(false);
  const rawId = useId().replace(/:/g, "-");
  const valid = isDiagramArtifact(artifact);
  const content = valid ? artifact.content : "";
  const scoped = useContext(PreviewThemeContext);
  const theme: "default" | "dark" = useCodeThemeMode() === "dark" ? "dark" : "default";
  const [svg, setSvg] = useState<string | null>(() =>
    content ? readCachedSvg(svgCacheKey(content, themeKey(theme, scoped))) : null,
  );
  const lastContentRef = useRef(content);
  const [renderError, setRenderError] = useState(false);
  const [renderErrorMessage, setRenderErrorMessage] = useState("");
  const [zoom, setZoom] = useState(1);
  const [inlineFit, setInlineFit] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [showSource, setShowSource] = useState(false);
  useDimLayer(fullscreen);
  const diagramContainerRef = useRef<HTMLDivElement>(null);
  // Pembungkus selebar area tersedia (bukan kartu yang menyusut mengikuti diagram) untuk mengukur skala "muat".
  const measureRef = useRef<HTMLDivElement>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [containerWidth, setContainerWidth] = useState(0);
  // Tinggi grup zoom: kanvas diberi ruang bawah setinggi itu supaya node tidak tertutup (ikut skala font dan target sentuh 40).
  const zoomRef = useRef<HTMLDivElement>(null);
  const [zoomHeight, setZoomHeight] = useState(0);
  useEffect(() => {
    if (!content) return;
    let cancelled = false;
    setRenderError(false);
    setRenderErrorMessage("");
    const cacheKey = svgCacheKey(content, themeKey(theme, scoped));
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
        const rendered = await renderMermaidDiagram(renderId, content, theme, scoped, () => cancelled);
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
  }, [content, rawId, theme, scoped]);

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
  }, [svg, fullscreen]);

  useEffect(() => {
    setSelectedNodeId(null);
  }, [content]);

  // Layar penuh = dialog modal: fokus awal di tombol keluar, Tab terjebak di dalam, Esc keluar, fokus kembali ke pemicu.
  const fullscreenRef = useRef<HTMLDivElement>(null);
  const exitFullscreenRef = useRef<HTMLButtonElement>(null);
  useModalPanelFocus({ active: fullscreen, modal: true, containerRef: fullscreenRef, initialFocusRef: exitFullscreenRef, onClose: () => setFullscreen(false) });
  // Pemicu di panel di-unmount selama layar penuh, jadi hook di atas tidak bisa mengembalikan fokus ke sana.
  const expandRef = useRef<HTMLButtonElement>(null);
  const wasFullscreen = useRef(false);
  useEffect(() => {
    if (!fullscreen && wasFullscreen.current) expandRef.current?.focus();
    wasFullscreen.current = fullscreen;
  }, [fullscreen]);

  useEffect(() => {
    const measured = measureRef.current;
    if (!measured || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      setContainerWidth(measured.clientWidth);
      setZoomHeight(zoomRef.current?.offsetHeight ?? 0);
    });
    observer.observe(measured);
    if (zoomRef.current) observer.observe(zoomRef.current);
    return () => observer.disconnect();
  }, [svg, fullscreen]);

  useEffect(() => {
    const container = diagramContainerRef.current;
    if (!container) return;
    container.querySelectorAll<SVGGElement>("[class~='node']").forEach((node) => {
      node.classList.toggle("works-node-selected", node.id === selectedNodeId);
    });
  }, [selectedNodeId, svg, fullscreen]);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timer);
  }, [copied]);

  const svgSize = useMemo(() => (svg ? parseSvgSize(svg) : null), [svg]);
  const fittedSvg = useMemo(() => (svg ? fitSvgToWrapper(svg) : null), [svg]);

  if (!valid) {
    return <p className="text-footnote text-muted-foreground">{"This artifact's data is incomplete or malformed."}</p>;
  }
  const pngFileName = `${artifact.title && typeof artifact.title === "string" ? artifact.title : "diagram"}.png`;
  const getPngBlob = () => {
    onEventRef.current?.("download_png");
    return svgToPngBlob(
      svg ?? "",
      svgSize,
      (scoped ? readThemedStyle(scoped, (css) => css.getPropertyValue("--bg").trim()) : getComputedStyle(document.body).backgroundColor) || "#ffffff",
    );
  };
  const svgFileName = `${artifact.title && typeof artifact.title === "string" ? artifact.title : "diagram"}.svg`;

  const title = typeof artifact.title === "string" && artifact.title ? artifact.title : null;

  // Skala efektif = "muat di kontainer" (maks. 1, tanpa memperbesar diagram kecil) x zoom pengguna.
  const naturalWidth = svgSize?.w ?? 0;
  const fitScale =
    naturalWidth > 0 && containerWidth > 0
      ? Math.min(1, (containerWidth - (inline ? 28 : 26)) / naturalWidth)
      : 1;
  // Inline: tidak diperkecil di bawah 0.6 supaya teks tetap terbaca; selebihnya scroll horizontal pada diagram saja.
  const inlineHeight = INLINE_MAX_HEIGHT - 36 - zoomHeight; // dikurangi padding kanvas 18 atas + bawah dan ruang zoom
  const baseScale = !inline
    ? fitScale
    : inlineFit
      ? Math.min(fitScale, inlineHeight / (svgSize?.h || inlineHeight))
      : Math.max(0.6, fitScale);
  const scale = Math.max(0.1, baseScale * zoom);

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
  const label = artifactTypeLabel("diagram");
  const svgBlob = async () => new Blob([svg ?? ""], { type: "image/svg+xml;charset=utf-8;" });
  const saveItem = (getBlob: () => Promise<Blob>, name: string, text: string) =>
    svg ? <SaveMenuItems getBlob={getBlob} name={name} label={text} /> : <DropdownMenuItem disabled>{text}</DropdownMenuItem>;

  const headActions = (
    <>
      <IconButton
        variant="secondary"
        size={28}
        onClick={() => void copySource()}
        label="Copy diagram code"
        title={copied ? "✓ Copied" : "Copy diagram code"}
      >
        {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
      </IconButton>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton label="More actions" size={28} variant="secondary">
            <Ellipsis aria-hidden="true" />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {!renderError && (
            <>
              {saveItem(svgBlob, svgFileName, "Save as SVG")}
              {saveItem(getPngBlob, pngFileName, "Save as PNG")}
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuCheckboxItem checked={showSource} onCheckedChange={setShowSource}>
            View source
          </DropdownMenuCheckboxItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );

  const source = showSource ? (
    <div
      data-diagram-source=""
      className={cn("max-h-80 shrink-0 overflow-auto", inline && "border-t-[0.5px] border-border px-(--card-pad-x) py-(--card-pad-y)")}
    >
      <CodeView code={content} language="mermaid" variant="compact" lineNumbers={showLineNumbers} label="Diagram source code" className="rounded-control border-hairline" />
    </div>
  ) : null;

  const errorCallout = (
    <div data-diagram-error="" className="flex items-center gap-2.5 rounded-control bg-status-danger-bg px-2.5 py-2 text-footnote text-status-danger-text">
      <p className="min-w-0 flex-1">
        <span className="font-semibold">Could not draw this diagram.</span> {renderErrorMessage}
      </p>
      {onRepair && (
        <Button variant="secondary" size={24} onClick={() => onRepair(content, renderErrorMessage || undefined)}>
          Try to fix
        </Button>
      )}
    </div>
  );

  const zoomButton = (name: string, text: string, onClick: () => void) => (
    <UnstyledButton
      type="button"
      aria-label={name}
      onClick={onClick}
      className="min-h-6 min-w-6 rounded-item px-3 py-1 text-footnote tabular-nums text-foreground hover:bg-background"
    >
      {text}
    </UnstyledButton>
  );

  // Area diagram: ukuran pembungkus = ukuran alami x skala (bukan transform), dipusatkan dengan `m-auto`,
  // sehingga tidak ada ruang kosong berlebih dan zoom tetap bisa di-scroll ke semua arah.
  const canvas = (
    <div ref={measureRef} data-diagram-canvas="" className={cn("group/dgm relative flex w-full", fullscreen && "min-h-0 flex-1")}>
      <div
        ref={diagramContainerRef}
        style={{ paddingBottom: (inline ? 18 : 12) + zoomHeight }}
        className={cn(
          "flex w-full overflow-auto",
          inline ? "max-h-[420px] px-3.5 py-4.5" : "rounded-xl border-hairline bg-surface p-3",
          !inline && (fullscreen ? "h-full" : "max-h-[70vh] min-h-24"),
        )}
      >
        {fittedSvg ? (
          <>
            <style>{SELECTED_NODE_CSS}</style>
            <div
              className="m-auto shrink-0"
              style={svgSize ? { width: svgSize.w * scale, height: svgSize.h * scale } : { width: "100%" }}
              dangerouslySetInnerHTML={{ __html: fittedSvg }}
            />
          </>
        ) : (
          <Spinner label="Loading diagram…" className="m-auto text-footnote" />
        )}
      </div>
      {fittedSvg && (
        <div
          ref={zoomRef}
          role="group"
          aria-label="Zoom"
          className="absolute bottom-2.5 right-2.5 inline-flex gap-0.5 rounded-control bg-surface-2 p-0.5 opacity-0 transition-opacity duration-(--duration-fast) focus-within:opacity-100 group-hover/dgm:opacity-100 [@media(hover:none)]:opacity-100"
        >
          {zoomButton("Zoom out on diagram", "−", () => setZoom((level) => Math.max(0.5, level - 0.25)))}
          {zoomButton("Reset zoom", `${Math.round(zoom * 100)}%`, () => setZoom(1))}
          {zoomButton("Zoom in on diagram", "+", () => setZoom((level) => Math.min(3, level + 0.25)))}
        </div>
      )}
    </div>
  );

  if (inline) {
    const heading = title ?? label;
    const tall = !renderError && svgSize !== null && svgSize.h * Math.max(0.6, fitScale) > inlineHeight;
    return (
      <div className={INLINE_FRAME} data-chat-diagram="">
        <ChatBlock
          type="diagram"
          title={heading}
          typeLabel={heading === label ? "" : label}
          actions={headActions}
          onExpand={onExpand}
          flush
          footer={
            tall ? (
              <Button variant="secondary" size={24} onClick={() => setInlineFit((value) => !value)} aria-pressed={inlineFit}>
                Fit to screen
              </Button>
            ) : undefined
          }
          // Aksi kepala tetap tampil selagi menunya terbuka (fokus pindah ke portal).
          className="has-[[aria-expanded=true]]:[&>header>div]:opacity-100!"
        >
          {renderError ? <div className="px-(--card-pad-x) py-(--card-pad-y)">{errorCallout}</div> : canvas}
          {source}
        </ChatBlock>
      </div>
    );
  }

  const body = renderError ? errorCallout : canvas;

  if (fullscreen && typeof document !== "undefined") {
    // Portal ke <body>: di dalam panel kanan (transform + overflow-hidden) `fixed` terkurung/terpotong dan
    // header aplikasi menutupi toolbar-nya, sehingga tombol keluar tidak terlihat. Kartu dibatasi lebarnya
    // supaya fokus pada diagram, bukan melebar sepanjang layar.
    return createPortal(
      <div
        ref={fullscreenRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title ?? "Click a node to highlight it."}
        data-theme={scoped ?? undefined}
        className="fixed inset-0 z-(--z-modal) bg-[var(--overlay)] p-3 backdrop-blur-[2px] sm:p-8"
        onClick={() => setFullscreen(false)}
      >
        <div
          className="mx-auto flex h-full max-w-5xl flex-col gap-3 rounded-2xl border-hairline bg-background p-4 shadow-popover"
          onClick={(event) => event.stopPropagation()}
        >
          <div className="flex shrink-0 items-start justify-between gap-3">
            <div className="min-w-0">
              {title && (
                <h2 className="truncate text-headline font-semibold text-foreground">
                  {title}
                </h2>
              )}
              <p className="text-footnote text-muted-foreground">Press Esc or the exit button at the top right to go back.</p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {headActions}
              <IconButton
                ref={exitFullscreenRef}
                variant="secondary"
                size={28}
                onClick={() => setFullscreen(false)}
                label="Exit fullscreen"
                title="Exit fullscreen"
              >
                <X aria-hidden="true" />
              </IconButton>
            </div>
          </div>
          {body}
          {source}
        </div>
      </div>,
      document.body,
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 text-footnote text-muted-foreground">Click a node to highlight it.</p>
        <div className="flex shrink-0 items-center gap-1">
          {headActions}
          {!renderError && (
            <IconButton
              ref={expandRef}
              variant="secondary"
              size={28}
              onClick={() => {
                onEventRef.current?.("expand", "fullscreen");
                setFullscreen(true);
              }}
              label="Expand to fullscreen"
            >
              <Maximize2 aria-hidden="true" />
            </IconButton>
          )}
        </div>
      </div>
      {body}
      {source}
    </div>
  );
}
