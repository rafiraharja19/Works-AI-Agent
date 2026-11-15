import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { claimArtifactPrompt } from "@/lib/chat-foundation/artifact-draft";
import { getChatDraftScope, isChatArtifactActive, suggestArtifactDraft } from "@/lib/chat-store";
import { UnstyledButton } from "@/components/ui/unstyled";

type WebAppArtifactData = { title?: string; content: string };

function isWebAppArtifact(artifact: Record<string, unknown>): artifact is WebAppArtifactData {
  return typeof artifact.content === "string" && artifact.content.trim().length > 0;
}

const SEND_PROMPT_MARKER = "__works_artifact_send_prompt__";
const REPORT_HEIGHT_MARKER = "__works_artifact_report_height__";
// Protokol dengan public/webapp-frame.html: dokumen itu mengabari "ready", induk membalas dengan HTML widget.
const FRAME_READY_MARKER = "__works_webapp_ready__";
const FRAME_HTML_MARKER = "__works_webapp_html__";
const INLINE_MIN_HEIGHT = 220;
const INLINE_MAX_HEIGHT = 640;

/** Skrip yang disisipkan ke dalam HTML artifact, expose window.sendPrompt(text)
 * widget hanya menyarankan draft, tanpa akses pengiriman chat, lewat
 * postMessage tervalidasi (lihat listener di ChatArtifactWebApp di bawah). */
const SEND_PROMPT_BRIDGE_SCRIPT = `<script>
(function () {
  window.sendPrompt = function (text) {
    try {
      window.parent.postMessage(
        { source: "${SEND_PROMPT_MARKER}", text: String(text) },
        "*"
      );
    } catch (e) {}
  };
})();
</script>`;

/** Lapor tinggi konten sebenarnya ke parent (dipakai variant "inline" untuk
 * auto-resize iframe di kolom chat) -- ResizeObserver + fallback timer,
 * karena "load" saja tidak menangkap perubahan tinggi belakangan (mis.
 * setelah script CDN seperti Chart.js/Leaflet selesai render). */
const REPORT_HEIGHT_BRIDGE_SCRIPT = `<script>
(function () {
  function reportHeight() {
    try {
      var height = Math.max(
        document.documentElement.scrollHeight || 0,
        document.body ? document.body.scrollHeight : 0
      );
      window.parent.postMessage(
        { source: "${REPORT_HEIGHT_MARKER}", height: height },
        "*"
      );
    } catch (e) {}
  }
  if (window.ResizeObserver) {
    new ResizeObserver(reportHeight).observe(document.documentElement);
  }
  window.addEventListener("load", reportHeight);
  setTimeout(reportHeight, 150);
  setTimeout(reportHeight, 600);
})();
</script>`;

/** Paksa font widget konsisten dengan identitas visual Works (Inter) alih-alih
 * apa pun yang dipilih model / default preflight Tailwind Play CDN. Cuma
 * target `html, body` (bukan `*`) -- font-family DIWARISKAN ke elemen anak
 * yang tidak set font-family sendiri, tapi elemen yang sengaja pakai kelas
 * seperti "font-mono" tetap dihormati karena deklarasi langsung pada elemen
 * itu sendiri selalu menang atas nilai yang diwariskan, apa pun importance-nya
 * di leluhurnya. `!important` tetap perlu: Tailwind Play CDN menyuntik
 * stylesheet-nya sendiri belakangan lewat <script>, yang tanpa !important
 * akan menang di cascade karena urutan DOM-nya lebih akhir. */
const FONT_BRIDGE_STYLE = `<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
  html, body {
    font-family: 'Inter', ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif !important;
  }
</style>`;

const THEME_MARKER = "__works_artifact_theme__";

/** Variabel tema Works yang diteruskan ke dalam iframe (nama di kiri dijanjikan
 * ke model lewat prompt backend: lihat blok "TEMA WEB-APP" di prompt_builder.py --
 * jangan diubah sepihak). Nilai diambil dari CSS custom property halaman induk,
 * jadi selalu mengikuti tema terang/gelap/sistem yang sedang aktif. */
const THEME_VARIABLES: ReadonlyArray<readonly [string, string]> = [
  ["--works-bg", "--bg"],
  ["--works-fg", "--fg"],
  ["--works-muted", "--muted"],
  ["--works-card", "--card"],
  ["--works-border", "--border-emphasis"],
  ["--works-accent", "--accent"],
  ["--works-accent-fg", "--bg"],
];

/** Nilai CSS hanya boleh berupa warna sederhana -- tolak apa pun yang bisa
 * menutup deklarasi/rule (defensif, sumbernya CSS milik kita sendiri). */
function isSafeCssValue(value: string): boolean {
  return value.length > 0 && value.length < 80 && !/[;{}<>]/.test(value);
}

function isDarkBackground(value: string): boolean {
  const probe = document.createElement("canvas");
  probe.width = 1;
  probe.height = 1;
  const ctx = probe.getContext("2d");
  if (!ctx) return document.documentElement.dataset.theme !== "light";
  ctx.fillStyle = value;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 < 0.5;
}

/** CSS tema untuk iframe: variabel `--works-*`, `color-scheme`, dan latar/teks
 * default html+body (tanpa !important, jadi warna yang SENGAJA diset widget
 * tetap menang). Aman dipanggil di server (fallback terang). */
function readThemeCss(): string {
  if (typeof document === "undefined") {
    return ":root{color-scheme:light}html,body{background:#ffffff;color:#111111}";
  }
  const computed = getComputedStyle(document.documentElement);
  const declarations: string[] = [];
  let background = "";
  for (const [name, source] of THEME_VARIABLES) {
    const value = computed.getPropertyValue(source).trim();
    if (!isSafeCssValue(value)) continue;
    declarations.push(`${name}:${value}`);
    if (name === "--works-bg") background = value;
  }
  const scheme = background && isDarkBackground(background) ? "dark" : "light";
  return (
    `:root{${declarations.join(";")};color-scheme:${scheme}}` +
    "html,body{background:var(--works-bg,#ffffff);color:var(--works-fg,#111111)}"
  );
}

/** Di dalam iframe: (1) terima pembaruan tema dari induk, (2) pengaman kontras --
 * kalau >= 25% teks terlihat kontrasnya < 3:1 terhadap latar efektifnya (mis.
 * widget lama/model yang memakai teks putih tanpa latar sendiri), paksa latar
 * html/body ke warna yang kontras dengan teks itu. Hanya aktif saat ada masalah,
 * jadi widget yang sudah benar tidak disentuh. Sengaja tanpa regex/backslash. */
const THEME_BRIDGE_SCRIPT = `<script>
(function () {
  var THEME_MARKER = "${THEME_MARKER}";
  var GUARD_ID = "__works_guard";
  var canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  var ctx = canvas.getContext("2d", { willReadFrequently: true });

  function rgba(color) {
    if (!ctx) return null;
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = "#000000";
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 1, 1);
    var d = ctx.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3] / 255];
  }
  function lum(c) {
    function f(v) { v = v / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
  }
  function over(top, bottom) {
    var a = top[3];
    return [top[0] * a + bottom[0] * (1 - a), top[1] * a + bottom[1] * (1 - a), top[2] * a + bottom[2] * (1 - a), 1];
  }
  function contrast(a, b) {
    var l1 = lum(a), l2 = lum(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }
  // own = true bila ada elemen SELAIN html/body di rantai leluhur yang punya latar
  // sendiri (mis. tombol berwarna): kontras teks itu tidak bisa diperbaiki lewat
  // latar halaman, jadi tidak boleh ikut dihitung oleh pengaman.
  function backdrop(el) {
    var chain = [];
    var own = false;
    for (var e = el; e; e = e.parentElement) {
      var c = rgba(getComputedStyle(e).backgroundColor);
      chain.push(c);
      if (c && c[3] > 0.1 && e !== document.body && e !== document.documentElement) own = true;
    }
    var base = [255, 255, 255, 1];
    for (var i = chain.length - 1; i >= 0; i--) { if (chain[i]) base = over(chain[i], base); }
    return { color: base, own: own };
  }
  function hasOwnText(el) {
    for (var n = el.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3 && n.nodeValue.trim()) return true;
    }
    return false;
  }
  function guard() {
    var old = document.getElementById(GUARD_ID);
    if (old) old.remove();
    if (!document.body) return;
    var els = document.body.getElementsByTagName("*");
    var low = 0, total = 0, lowLum = 0;
    for (var i = 0; i < els.length && total < 150; i++) {
      var el = els[i];
      if (el.tagName === "SCRIPT" || el.tagName === "STYLE" || !hasOwnText(el)) continue;
      var cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || cs.display === "none") continue;
      var fg = rgba(cs.color);
      if (!fg || fg[3] === 0) continue;
      var back = backdrop(el);
      if (back.own) continue;
      var bg = back.color;
      var fgc = over(fg, bg);
      total++;
      if (contrast(fgc, bg) < 3) { low++; lowLum += lum(fgc); }
    }
    if (total >= 2 && low / total >= 0.25) {
      var lightText = lowLum / low > 0.5;
      var style = document.createElement("style");
      style.id = GUARD_ID;
      style.textContent = "html,body{background:" + (lightText ? "#1a1a1a" : "#fbf7ee") +
        " !important;color-scheme:" + (lightText ? "dark" : "light") + " !important}";
      document.head.appendChild(style);
    }
  }
  var timer = null;
  function schedule(delay) { clearTimeout(timer); timer = setTimeout(guard, delay); }

  window.addEventListener("message", function (event) {
    if (event.source !== window.parent) return;
    var data = event.data;
    if (!data || data.source !== THEME_MARKER || typeof data.css !== "string") return;
    var el = document.getElementById("__works_theme");
    if (el) el.textContent = data.css;
    schedule(30);
  });
  window.addEventListener("load", function () { schedule(50); });
  setTimeout(function () { schedule(0); }, 500);
  setTimeout(function () { schedule(0); }, 1800);
  if (window.MutationObserver) {
    var start = function () {
      if (!document.body) return;
      new MutationObserver(function () { schedule(600); }).observe(document.body, {
        childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style"]
      });
    };
    if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
  }
})();
</script>`;

/** Sisipkan bridge SEBELUM script/konten lain dari artifact supaya
 * window.sendPrompt sudah tersedia begitu HTML mulai dieksekusi -- coba
 * sisipkan tepat setelah <head>, lalu <html>, baru fallback ke awal
 * dokumen kalau keduanya tidak ada (artifact fragment tanpa <html>/<head>). */
function injectBridgeScripts(html: string, themeCss: string): string {
  const themeStyle = `<style id="__works_theme">${themeCss}</style>`;
  const scripts =
    SEND_PROMPT_BRIDGE_SCRIPT +
    REPORT_HEIGHT_BRIDGE_SCRIPT +
    FONT_BRIDGE_STYLE +
    themeStyle +
    THEME_BRIDGE_SCRIPT;
  const headMatch = html.match(/<head[^>]*>/i);
  if (headMatch && headMatch.index !== undefined) {
    const insertAt = headMatch.index + headMatch[0].length;
    return html.slice(0, insertAt) + scripts + html.slice(insertAt);
  }
  const htmlMatch = html.match(/<html[^>]*>/i);
  if (htmlMatch && htmlMatch.index !== undefined) {
    const insertAt = htmlMatch.index + htmlMatch[0].length;
    return html.slice(0, insertAt) + scripts + html.slice(insertAt);
  }
  return scripts + html;
}

/**
 * `content` adalah HTML mentah dari LLM -- dianggap semi-tepercaya.
 * `allow-scripts` TANPA `allow-same-origin` sengaja (kombinasi keduanya
 * memungkinkan sandbox escape); iframe tidak bisa akses cookie/storage
 * parent origin. Karena TANPA allow-same-origin, iframe punya origin
 * opaque ("null") -- validasi pesan masuk lewat `event.source` (harus
 * PERSIS contentWindow iframe ini), BUKAN lewat `event.origin`.
 *
 * variant="panel" (default): iframe mengisi tinggi container (dipakai di
 * ChatArtifactPanel, yang sudah setinggi layar).
 * variant="inline": dipakai langsung di kolom chat -- tinggi menyesuaikan
 * konten sungguhan lewat REPORT_HEIGHT_BRIDGE_SCRIPT (dibatasi
 * INLINE_MIN_HEIGHT..INLINE_MAX_HEIGHT), dan iframe baru di-mount saat
 * elemen benar-benar masuk viewport (IntersectionObserver) supaya widget
 * lama di riwayat panjang tidak semuanya eksekusi script sekaligus.
 */
/** Batas waktu muat iframe inline sebelum tampil galat. */
export const WEBAPP_LOAD_TIMEOUT_MS = 15_000;

export function ChatArtifactWebApp({
  artifact,
  onSuggestDraft,
  onOpenPanel,
  variant = "panel",
}: {
  artifact: Record<string, unknown>;
  onSend?: (text: string) => void;
  /** Fixture lokal bisa memasang penerima draft; produksi memakai composer store. */
  onSuggestDraft?: (text: string) => void;
  /** Dipakai tombol "Open in panel" saat muat inline melewati batas waktu. */
  onOpenPanel?: () => void;
  variant?: "panel" | "inline";
}) {
  const { t } = useI18n();
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const isInline = variant === "inline";
  const [shouldMount, setShouldMount] = useState(!isInline);
  const [loaded, setLoaded] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [inlineHeight, setInlineHeight] = useState(INLINE_MIN_HEIGHT);
  const [permission, setPermission] = useState<{ artifact: object; scope: string } | null>(null);
  const enabled = permission?.artifact === artifact && permission.scope === getChatDraftScope();
  // Tema awal dibaca SEKALI: srcDoc harus stabil (mengubahnya me-reload iframe dan
  // mereset state widget). Pergantian tema berikutnya dikirim lewat postMessage.
  const [initialThemeCss] = useState(readThemeCss);
  // Skrip inline widget dilarang CSP dokumen utama (dan srcdoc mewarisinya), jadi widget dimuat di dokumen statis sendiri ber-CSP khusus
  // (/webapp-frame.html) dan HTML-nya dikirim lewat postMessage setelah dokumen itu siap. Origin tetap opak (tanpa allow-same-origin).
  const frameSrc = typeof document === "undefined" ? "webapp-frame.html" : new URL("webapp-frame.html", document.baseURI).href;
  const widgetHtml = useMemo(
    () => (isWebAppArtifact(artifact) ? injectBridgeScripts(artifact.content, initialThemeCss) : ""),
    [artifact, initialThemeCss],
  );

  const pushTheme = useCallback(() => {
    iframeRef.current?.contentWindow?.postMessage(
      { source: THEME_MARKER, css: readThemeCss() },
      "*",
    );
  }, []);

  useEffect(() => {
    const observer = new MutationObserver(pushTheme);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "class"],
    });
    return () => observer.disconnect();
  }, [pushTheme]);

  useEffect(() => {
    if (!isInline || shouldMount) return;
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setShouldMount(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShouldMount(true);
          observer.disconnect();
        }
      },
      { rootMargin: "200px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [isInline, shouldMount]);

  // Batas waktu muat (W5): iframe inline yang tak kunjung selesai dimuat menjadi galat dengan Retry / Open in panel.
  useEffect(() => {
    if (!isInline || !shouldMount || loaded) return;
    const timer = window.setTimeout(() => setTimedOut(true), WEBAPP_LOAD_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [isInline, shouldMount, loaded, attempt]);

  useEffect(() => {
    function handleMessage(event: MessageEvent) {
      if (event.source !== iframeRef.current?.contentWindow) return;
      const data = event.data as { source?: string; text?: unknown; height?: unknown } | null;
      if (!data) return;

      if (data.source === FRAME_READY_MARKER) {
        iframeRef.current?.contentWindow?.postMessage({ source: FRAME_HTML_MARKER, html: widgetHtml }, "*");
        return;
      }

      if (data.source === SEND_PROMPT_MARKER && typeof data.text === "string") {
        const scope = permission?.scope ?? "";
        const text = claimArtifactPrompt(artifact, {
          text: data.text,
          interacted: permission?.artifact === artifact,
          active:
            scope === getChatDraftScope() &&
            (Boolean(onSuggestDraft) || isChatArtifactActive(artifact, scope)),
          now: performance.now(),
        });
        if (text) {
          if (onSuggestDraft) onSuggestDraft(text);
          else suggestArtifactDraft(text, scope);
        }
        return;
      }

      if (
        isInline &&
        data.source === REPORT_HEIGHT_MARKER &&
        typeof data.height === "number" &&
        Number.isFinite(data.height)
      ) {
        const clamped = Math.min(
          INLINE_MAX_HEIGHT,
          Math.max(INLINE_MIN_HEIGHT, Math.round(data.height)),
        );
        setInlineHeight(clamped);
      }
    }
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [artifact, permission, onSuggestDraft, isInline, widgetHtml]);

  if (!isWebAppArtifact(artifact)) {
    return <p className="text-footnote text-muted-foreground">{t("bot.artifactInvalid")}</p>;
  }

  const iframeTitle = artifact.title || t("bot.artifactTypeWebApp");
  const rawSource = (artifact as Record<string, unknown>).source;
  const sourceName =
    typeof rawSource === "object" && rawSource !== null && typeof (rawSource as { name?: unknown }).name === "string"
      ? (rawSource as { name: string }).name
      : "";
  const suggestionControl = (
    <div className="flex flex-wrap items-center gap-x-2 text-footnote text-muted-foreground">
      {sourceName && <span>{t("bot.artifactFromSource", { source: sourceName })}</span>}
      {sourceName && <span aria-hidden="true">·</span>}
      <span>{t("bot.artifactSuggestPermission")}</span>
      <UnstyledButton
        type="button"
        disabled={enabled}
        onClick={(event) => {
          if (event.isTrusted) setPermission({ artifact, scope: getChatDraftScope() });
        }}
        className="min-h-6 rounded-md px-1.5 text-accent-link hover:underline disabled:cursor-default disabled:text-muted-foreground disabled:no-underline"
      >
        {t(enabled ? "bot.artifactSuggestEnabled" : "bot.artifactSuggestEnable")}
      </UnstyledButton>
    </div>
  );

  if (!isInline) {
    return (
      <div className="flex h-full min-h-0 flex-col gap-1">
        <iframe
          ref={iframeRef}
          title={iframeTitle}
          src={frameSrc}
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          onLoad={pushTheme}
          className="min-h-[220px] w-full flex-1 rounded-xl border border-border bg-background"
        />
        {suggestionControl}
      </div>
    );
  }

  return (
    <div className="w-full space-y-1">
      <div
        ref={containerRef}
        className="relative w-full overflow-hidden rounded-lg"
        style={{ height: inlineHeight }}
      >
        {timedOut && !loaded ? (
          <div role="alert" className="flex h-full flex-col items-center justify-center gap-2 bg-surface px-4 text-center text-footnote text-muted-foreground">
            <p>{t("bot.artifactLoadTimeout")}</p>
            <div className="flex gap-3">
              <UnstyledButton
                type="button"
                className="min-h-6 text-accent-link hover:underline"
                onClick={() => {
                  setTimedOut(false);
                  setAttempt((value) => value + 1);
                }}
              >
                {t("bot.artifactRetry")}
              </UnstyledButton>
              {onOpenPanel && (
                <UnstyledButton type="button" className="min-h-6 text-accent-link hover:underline" onClick={onOpenPanel}>
                  {t("bot.artifactOpenInPanel")}
                </UnstyledButton>
              )}
            </div>
          </div>
        ) : shouldMount ? (
          <>
            {!loaded && (
              <div className="absolute inset-0 flex items-center justify-center bg-surface">
                <Loader2 className="size-5 animate-spin text-muted-foreground" aria-hidden="true" />
              </div>
            )}
            <iframe
              key={attempt}
              ref={iframeRef}
              title={iframeTitle}
              src={frameSrc}
              sandbox="allow-scripts"
              referrerPolicy="no-referrer"
              onLoad={() => {
                setLoaded(true);
                pushTheme();
              }}
              className="h-full w-full bg-background"
            />
          </>
        ) : (
          <div className="flex h-full items-center justify-center text-footnote text-muted-foreground">
            {t("bot.artifactTypeWebApp")}
          </div>
        )}
      </div>
      {suggestionControl}
    </div>
  );
}
