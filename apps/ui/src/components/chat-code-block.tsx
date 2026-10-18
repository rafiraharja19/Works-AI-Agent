import {
  lazy,
  Suspense,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  CircleAlert,
  Code,
  Copy,
  Download,
  Eye,
  FileArchive,
  FileText,
  FolderTree,
  Maximize2,
  MoreHorizontal,
  Pencil,
  Send,
  Play,
  ListOrdered,
  Search,
  SquareTerminal,
  Workflow,
  WrapText,
  X,
} from "lucide-react";
import type { createElementProps, SyntaxHighlighterProps } from "react-syntax-highlighter";
import createSyntaxElement from "react-syntax-highlighter/dist/esm/create-element";
import { toast } from "sonner";
import { SyntaxHighlighter } from "@/components/prism-light";
import { oneDark } from "react-syntax-highlighter/dist/esm/styles/prism";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { GoogleDriveIcon } from "@/components/files/google-drive-icon";
import { availableSinks, preloadSinks } from "@/lib/files/save-file";
import { useSaveFile } from "@/lib/files/use-save-file";
import { CODE_HEADER_BG, CODE_TEXT_SIZE } from "@/lib/code-surface";
import { useI18n } from "@/lib/i18n";
import { useTrackVisualView, useVisualEvents } from "@/lib/visual-events";
import {
  type CodeBlockDescription,
  type CodeBlockKind,
  type CodeBlockRole,
  type CodeMatch,
  type ComparePayload,
  type TitledFile,
  copyTextFor,
  codeBlockMenuFor,
  describeCodeBlock,
  diffLineKind,
  downloadBlobText,
  downloadNameFor,
  expandHints,
  findMatches,
  hasAsciiFallback,
  newVersionFromDiff,
  parseFenceMeta,
  previewKindFor,
  safeZipPath,
  previewCode,
  toAsciiDiagram,
} from "@/lib/code-block-meta";
import { normalizeBoxBorders } from "@/lib/box-normalize";
import { setChatPrefill } from "@/lib/chat-store";
import { isStandalonePython } from "@/lib/python-standalone";
// Panel Jalankan (beserta runner Pyodide) dimuat malas: tidak ikut chunk chat sampai pengguna menekan Jalankan.
// Pratinjau HTML/SVG (Phase 211) juga dimuat malas.
const CodePreviewPanel = lazy(() =>
  import("@/components/code-preview-panel").then((module) => ({
    default: module.CodePreviewPanel,
  })),
);
const CodeRunPanel = lazy(() =>
  import("@/components/code-run-panel").then((module) => ({ default: module.CodeRunPanel })),
);

const CODE_FONT = '"Fira Code", "Fira Mono", Menlo, Consolas, "DejaVu Sans Mono", monospace';
const BODY_TEXT_SIZE = CODE_TEXT_SIZE;
/**
 * Diagram teks dan pohon folder: SATU font untuk semua glyph. Font web JetBrains Mono dari Google Fonts tidak memuat blok
 * U+2500, dan font sistem berbeda per OS (Windows jatuh ke Consolas, Mac ke Menlo), sehingga garis bisa melenceng.
 * Phase 203: subset DejaVu Sans Mono di-self-host (17 KB, `@font-face` di styles.css, diunduh hanya saat diagram tampil)
 * agar ASCII, box drawing, arsiran, dan bentuk selalu selebar satu sel di semua OS. DejaVu/Menlo = cadangan sejenis.
 */
const DIAGRAM_FONT =
  '"Works Diagram Mono", "DejaVu Sans Mono", Menlo, Consolas, "Liberation Mono", monospace';
const HEADER_BG = CODE_HEADER_BG;
const ACTION_CLASS =
  "flex min-h-7 shrink-0 items-center gap-1 rounded-md px-2 py-0.5 transition-colors hover:bg-[var(--code-fg)]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

/**
 * Sorotan hasil Cari (Phase 200). Permukaan kode selalu gelap di kedua tema: semua cocok = kuning transparan,
 * cocok aktif = kuning pekat + teks gelap. Tanpa padding/border supaya kolom diagram ASCII tidak bergeser.
 */
const MATCH_STYLE: CSSProperties = {
  background: "rgba(250, 204, 21, 0.3)",
  color: "inherit",
  borderRadius: 2,
};
const ACTIVE_MATCH_STYLE: CSSProperties = {
  background: "#facc15",
  color: "#1a1610",
  borderRadius: 2,
  boxShadow: "0 0 0 1px #fde68a",
};

/** Phase 209: baris yang disorot lewat meta fence `{3,5-7}`; garis kiri + latar lembut, tanpa menggeser kolom. */
const LINE_HIGHLIGHT_STYLE: CSSProperties = {
  background: "rgba(250, 204, 21, 0.12)",
  boxShadow: "inset 3px 0 0 #facc15",
};

/** Kecocokan per baris + penanda kecocokan aktif (indeks global). */
interface SearchHighlights {
  matches: CodeMatch[];
  active: number;
}

type LineRange = { start: number; end: number; active: boolean };

function rangesByLine({ matches, active }: SearchHighlights): Map<number, LineRange[]> {
  const byLine = new Map<number, LineRange[]>();
  matches.forEach((match, index) => {
    const list = byLine.get(match.line) ?? [];
    list.push({ start: match.start, end: match.end, active: index === active });
    byLine.set(match.line, list);
  });
  return byLine;
}

/** Pecah satu baris teks menjadi segmen polos dan segmen cocok. */
function splitByRanges(text: string, ranges: LineRange[]) {
  const segments: { text: string; range: LineRange | null }[] = [];
  let cursor = 0;
  for (const range of ranges) {
    if (range.start > cursor) segments.push({ text: text.slice(cursor, range.start), range: null });
    segments.push({ text: text.slice(range.start, range.end), range });
    cursor = range.end;
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor), range: null });
  return segments;
}

type SyntaxNode = createElementProps["node"];
type RendererProps = Parameters<NonNullable<SyntaxHighlighterProps["renderer"]>>[0];

function markNode(range: LineRange, text: string): SyntaxNode {
  return {
    type: "element",
    tagName: "mark",
    properties: {
      className: [],
      style: range.active ? ACTIVE_MATCH_STYLE : MATCH_STYLE,
      "data-code-match": "true",
      ...(range.active ? { "data-code-match-active": "true" } : {}),
    },
    children: [{ type: "text", value: text }],
  };
}

/**
 * Sisipkan <mark> ke dalam satu baris pohon token Prism tanpa mengubah warna token: offset dihitung dari teks token
 * (newline tidak dihitung), span nomor baris dilewati, kecocokan yang melintasi batas token dipecah per token.
 */
function markSyntaxRow(row: SyntaxNode, ranges: LineRange[]): SyntaxNode {
  let offset = 0;
  const visit = (node: SyntaxNode): SyntaxNode[] => {
    if (node.type === "text") {
      const value = String(node.value ?? "");
      const out: SyntaxNode[] = [];
      // Segmen berjalan: range null = teks polos, selain itu isi <mark>.
      const run: { range: LineRange | null; text: string } = { range: null, text: "" };
      const flush = () => {
        if (run.text)
          out.push(run.range ? markNode(run.range, run.text) : { type: "text", value: run.text });
        run.text = "";
      };
      for (const ch of value) {
        let range: LineRange | null = null;
        if (ch !== "\n") {
          const position = offset;
          offset += ch.length;
          range = ranges.find((r) => position >= r.start && position < r.end) ?? null;
        }
        if (range !== run.range) {
          flush();
          run.range = range;
        }
        run.text += ch;
      }
      flush();
      return out;
    }
    const className = node.properties?.className ?? [];
    if (Array.isArray(className) && className.includes("linenumber")) return [node];
    return [{ ...node, children: (node.children ?? []).flatMap(visit) }];
  };
  return visit(row)[0];
}

/** Zip semua file jawaban (fflate dimuat malas; path aman, LF). */
async function zipFilesBlob(files: TitledFile[]): Promise<Blob> {
  const { zipSync, strToU8 } = await import("fflate");
  const used = new Set<string>();
  const entries: Record<string, Uint8Array> = {};
  files.forEach((file, index) => {
    entries[safeZipPath(file.title, index, used)] = strToU8(downloadBlobText(file.code));
  });
  const bytes = zipSync(entries, { level: 6 });
  return new Blob([bytes.slice().buffer], { type: "application/zip" });
}

const DIFF_LINE_BG: Record<string, string | undefined> = {
  add: "rgba(46, 160, 67, 0.18)",
  remove: "rgba(248, 81, 73, 0.18)",
  hunk: "rgba(56, 139, 253, 0.16)",
};

interface CodeBlockActionsProps {
  meta: CodeBlockDescription;
  language: string;
  code: string;
  /** Path file dari info string (`title="..."`), dipakai untuk nama unduhan. */
  title?: string;
  /** File bertitle dalam jawaban; >= 2 = tampil "Unduh semua (.zip)". */
  files?: TitledFile[];
  wrap: boolean;
  lineNumbers: boolean;
  overflowed: boolean;
  onWrap: (checked: boolean) => void;
  onLineNumbers: (checked: boolean) => void;
}

function CodeBlockMenu({
  meta,
  language,
  code,
  title,
  files,
  wrap,
  lineNumbers,
  overflowed,
  onWrap,
  onLineNumbers,
  onExpand,
  onSearch,
  onRun,
}: CodeBlockActionsProps & {
  onExpand: (opener: HTMLElement) => void;
  /** Ada = item "Jalankan" (Python yang tidak berdiri sendiri; yang berdiri sendiri punya tombol di header). */
  onRun?: () => void;
  /** Buka dialog dengan kotak Cari langsung aktif (blok >= SEARCH_MIN_LINES). */
  onSearch: (opener: HTMLElement) => void;
}) {
  const { t } = useI18n();
  const { busy, save } = useSaveFile();
  const trigger = useRef<HTMLButtonElement>(null);
  const expanding = useRef(false);
  const options = codeBlockMenuFor(meta, code);
  const hasDrive = availableSinks().some((sink) => sink.id === "drive");
  const getBlob = async () =>
    new Blob([downloadBlobText(code)], { type: "text/plain;charset=utf-8" });
  const name = downloadNameFor(meta, language, title);

  return (
    <DropdownMenu
      onOpenChange={(isOpen) => {
        if (isOpen) {
          expanding.current = false;
          preloadSinks();
        }
      }}
    >
      <DropdownMenuTrigger asChild>
        <button
          ref={trigger}
          type="button"
          className={ACTION_CLASS}
          aria-label={t("bot.codeMoreActions")}
          title={t("bot.codeMoreActions")}
        >
          <MoreHorizontal className="size-3.5" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        data-chat-code-menu=""
        align="end"
        onCloseAutoFocus={(event) => {
          // Dialog mengambil fokus; penutupan dropdown tidak boleh menariknya kembali.
          if (expanding.current) event.preventDefault();
        }}
      >
        <DropdownMenuItem
          className="gap-2"
          onSelect={() => {
            if (trigger.current) {
              expanding.current = true;
              onExpand(trigger.current);
            }
          }}
        >
          <Maximize2 className="size-4" aria-hidden />
          {t("bot.codeExpand")}
        </DropdownMenuItem>
        {onRun && (
          <DropdownMenuItem className="gap-2" onSelect={() => onRun()}>
            <Play className="size-4" aria-hidden />
            {t("bot.codeRun")}
          </DropdownMenuItem>
        )}
        {options.canSearch && (
          <DropdownMenuItem
            className="gap-2"
            onSelect={() => {
              if (trigger.current) {
                expanding.current = true;
                onSearch(trigger.current);
              }
            }}
          >
            <Search className="size-4" aria-hidden />
            {t("bot.codeSearch")}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem
          disabled={busy}
          className="gap-2"
          onSelect={() => void save(getBlob, name, "local")}
        >
          <Download className="size-4" aria-hidden />
          {t("bot.codeDownload")}
        </DropdownMenuItem>
        {hasDrive && (
          <DropdownMenuItem
            disabled={busy}
            className="gap-2"
            onSelect={() => void save(getBlob, name, "drive")}
          >
            <GoogleDriveIcon className="size-4" aria-hidden />
            {t("files.save.toDrive")}
          </DropdownMenuItem>
        )}
        {files && files.length >= 2 && (
          <DropdownMenuItem
            disabled={busy}
            className="gap-2"
            onSelect={() => void save(() => zipFilesBlob(files), "kode.zip", "local")}
          >
            <FileArchive className="size-4" aria-hidden />
            {t("bot.codeDownloadAll", { count: String(files.length) })}
          </DropdownMenuItem>
        )}
        {meta.language === "diff" && (
          <DropdownMenuItem
            className="gap-2"
            onSelect={() => {
              void copyToClipboard(newVersionFromDiff(code)).then((ok) =>
                ok
                  ? toast.success(t("bot.codeCopiedNewVersion"))
                  : toast.error(t("bot.copyFailed")),
              );
            }}
          >
            <Copy className="size-4" aria-hidden />
            {t("bot.codeCopyNewVersion")}
          </DropdownMenuItem>
        )}
        {(meta.kind === "diagram" || meta.role === "tree") && hasAsciiFallback(code) && (
          <DropdownMenuItem
            className="gap-2"
            onSelect={() => {
              void copyToClipboard(toAsciiDiagram(code)).then((ok) =>
                ok ? toast.success(t("bot.codeCopiedAscii")) : toast.error(t("bot.copyFailed")),
              );
            }}
          >
            <Copy className="size-4" aria-hidden />
            {t("bot.codeCopyAscii")}
          </DropdownMenuItem>
        )}
        {options.canWrap && (overflowed || wrap) && (
          <DropdownMenuCheckboxItem checked={wrap} onCheckedChange={onWrap} className="gap-2">
            <WrapText className="size-4" aria-hidden />
            {t("bot.codeWrap")}
          </DropdownMenuCheckboxItem>
        )}
        {options.canLineNumbers && (
          <DropdownMenuCheckboxItem
            checked={lineNumbers}
            onCheckedChange={onLineNumbers}
            className="gap-2"
          >
            <ListOrdered className="size-4" aria-hidden />
            {t("bot.codeLineNumbers")}
          </DropdownMenuCheckboxItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function CodeBlockToolbar({
  meta,
  language,
  code,
  title,
  files,
  wrap,
  lineNumbers,
  overflowed,
  onWrap,
  onLineNumbers,
}: CodeBlockActionsProps) {
  const { t } = useI18n();
  const { busy, save } = useSaveFile();
  const options = codeBlockMenuFor(meta, code);
  return (
    <>
      <button
        type="button"
        disabled={busy}
        className={ACTION_CLASS}
        aria-label={t("bot.codeDownload")}
        title={t("bot.codeDownload")}
        onClick={() =>
          void save(
            async () => new Blob([downloadBlobText(code)], { type: "text/plain;charset=utf-8" }),
            downloadNameFor(meta, language, title),
            "local",
          )
        }
      >
        <Download className="size-3" aria-hidden />
        <span className="hidden sm:inline">{t("bot.codeDownload")}</span>
      </button>
      {files && files.length >= 2 && (
        <button
          type="button"
          disabled={busy}
          className={ACTION_CLASS}
          aria-label={t("bot.codeDownloadAll", { count: String(files.length) })}
          title={t("bot.codeDownloadAll", { count: String(files.length) })}
          onClick={() => void save(() => zipFilesBlob(files), "kode.zip", "local")}
        >
          <FileArchive className="size-3" aria-hidden />
          <span className="hidden md:inline">
            {t("bot.codeDownloadAll", { count: String(files.length) })}
          </span>
        </button>
      )}
      {options.canWrap && (overflowed || wrap) && (
        <button
          type="button"
          className={ACTION_CLASS}
          aria-pressed={wrap}
          aria-label={t("bot.codeWrap")}
          title={t("bot.codeWrap")}
          onClick={() => onWrap(!wrap)}
        >
          <WrapText className="size-3" aria-hidden />
          <span className="hidden sm:inline">{t("bot.codeWrap")}</span>
        </button>
      )}
      {options.canLineNumbers && (
        <button
          type="button"
          className={ACTION_CLASS}
          aria-pressed={lineNumbers}
          aria-label={t("bot.codeLineNumbers")}
          title={t("bot.codeLineNumbers")}
          onClick={() => onLineNumbers(!lineNumbers)}
        >
          <ListOrdered className="size-3" aria-hidden />
          <span className="hidden sm:inline">{t("bot.codeLineNumbers")}</span>
        </button>
      )}
    </>
  );
}

type CopyStatus = "idle" | "copied" | "failed";

/** Salin teks MENTAH; fallback execCommand untuk konteks tanpa Clipboard API. Mengembalikan false bila gagal. */
async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // jatuh ke fallback di bawah
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

const KIND_ICON: Record<CodeBlockKind, typeof Code> = {
  code: Code,
  diagram: Workflow,
  text: FileText,
};

const ROLE_ICON: Record<CodeBlockRole, typeof Code> = {
  output: SquareTerminal,
  error: CircleAlert,
  tree: FolderTree,
  terminal: SquareTerminal,
};

const ROLE_LABEL_KEY: Record<
  CodeBlockRole,
  "bot.codeLabelOutput" | "bot.codeLabelError" | "bot.codeLabelTree" | "bot.codeLabelTerminal"
> = {
  output: "bot.codeLabelOutput",
  error: "bot.codeLabelError",
  tree: "bot.codeLabelTree",
  terminal: "bot.codeLabelTerminal",
};

function CodeBlockHeader({
  label,
  meta,
  code,
  onExpand,
  onCopied,
  reserveClose,
  menu,
  toolbar,
  sublabel,
  runButton,
}: {
  label: string;
  /** Tombol Jalankan (Phase 208) untuk kode Python berdiri sendiri. */
  runButton?: ReactNode;
  /** Label kecil sesudah label utama (mis. bahasa ketika label = path file). */
  sublabel?: string;
  meta: CodeBlockDescription;
  code: string;
  /** Ada = tombol Expand tampil (block panjang/lebar); menerima tombol pemicu agar fokus bisa dikembalikan. */
  onExpand?: (opener: HTMLElement) => void;
  /** Dipanggil setelah salin berhasil (pencatatan penggunaan visual, P2-2). */
  onCopied?: () => void;
  /** Ruang untuk tombol tutup dialog di pojok kanan atas. */
  reserveClose?: boolean;
  menu?: ReactNode;
  toolbar?: ReactNode;
}) {
  const { t } = useI18n();
  const [status, setStatus] = useState<CopyStatus>("idle");
  const timer = useRef<number | undefined>(undefined);
  const Icon = meta.role ? ROLE_ICON[meta.role] : KIND_ICON[meta.kind];

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const onCopy = async () => {
    const ok = await copyToClipboard(copyTextFor(meta, code));
    if (ok) onCopied?.();
    setStatus(ok ? "copied" : "failed");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setStatus("idle"), 1500);
  };

  const buttonText =
    status === "copied"
      ? t("bot.copied")
      : status === "failed"
        ? t("bot.copyFailed")
        : t("bot.copy");

  return (
    <div
      className={`flex min-h-9 items-center justify-between gap-2 border-b border-border px-3 py-1 text-xs text-[var(--code-fg)] ${
        reserveClose ? "pr-12" : ""
      }`}
      style={{ background: HEADER_BG }}
    >
      <span className="flex min-w-0 items-center gap-1.5 font-medium">
        <Icon className="size-3.5 shrink-0" aria-hidden />
        <span className="truncate" title={label}>
          {label}
        </span>
        {sublabel && <span className="shrink-0 font-normal opacity-60">{sublabel}</span>}
      </span>
      <span className="flex shrink-0 items-center gap-1">
        {runButton}
        {onExpand && (
          <button
            type="button"
            onClick={(event) => onExpand(event.currentTarget)}
            aria-label={`${t("bot.codeExpand")}: ${label}`}
            className={`${ACTION_CLASS} ${menu ? "hidden sm:flex" : ""}`}
          >
            <Maximize2 className="size-3" aria-hidden />
            <span>{t("bot.codeExpand")}</span>
          </button>
        )}
        {menu}
        {toolbar}
        <button
          type="button"
          onClick={() => void onCopy()}
          aria-label={t("bot.copy")}
          className={ACTION_CLASS}
        >
          {status === "copied" ? (
            <Check className="size-3" aria-hidden />
          ) : (
            <Copy className="size-3" aria-hidden />
          )}
          <span className={reserveClose ? "hidden sm:inline" : undefined}>{buttonText}</span>
        </button>
      </span>
      <span role="status" className="sr-only">
        {status === "idle" ? "" : buttonText}
      </span>
    </div>
  );
}

/** Teks polos / diagram ASCII: spasi dipertahankan; Wrap hanya untuk teks yang diizinkan. */
function PlainTextRenderer({
  code,
  label,
  diagram,
  wrap,
  highlights,
  fontSize,
  describedBy,
  lineHighlight,
}: {
  code: string;
  label: string;
  diagram?: boolean;
  wrap: boolean;
  highlights?: SearchHighlights;
  /** Nomor baris 1-based yang disorot (meta fence). */
  lineHighlight?: ReadonlySet<number>;
  /** Mode ringkas HP (Phase 205): ukuran font diagram yang diperkecil agar muat. */
  fontSize?: string;
  /** Id kalimat pengantar sebelum diagram, untuk pembaca layar. */
  describedBy?: string;
}) {
  const { t } = useI18n();
  const content = useMemo(() => {
    const searchActive = Boolean(highlights && highlights.matches.length > 0);
    if (!searchActive && !lineHighlight?.size) return code;
    const byLine = highlights ? rangesByLine(highlights) : new Map<number, LineRange[]>();
    const lines = code.split("\n");
    return lines.map((line, index) => {
      const ranges = byLine.get(index);
      const tail = index < lines.length - 1 ? "\n" : "";
      const marked = lineHighlight?.has(index + 1);
      if (!ranges && !marked) return line + tail;
      if (!ranges)
        return (
          <span key={index}>
            <span
              data-line-highlight="true"
              style={{ ...LINE_HIGHLIGHT_STYLE, display: "inline-block", minWidth: "100%" }}
            >
              {line || " "}
            </span>
            {tail}
          </span>
        );
      return (
        <span
          key={index}
          data-line-highlight={marked ? "true" : undefined}
          style={marked ? LINE_HIGHLIGHT_STYLE : undefined}
        >
          {splitByRanges(line, ranges).map((segment, part) =>
            segment.range ? (
              <mark
                key={part}
                data-code-match="true"
                data-code-match-active={segment.range.active ? "true" : undefined}
                style={segment.range.active ? ACTIVE_MATCH_STYLE : MATCH_STYLE}
              >
                {segment.text}
              </mark>
            ) : (
              segment.text
            ),
          )}
          {tail}
        </span>
      );
    });
  }, [code, highlights, lineHighlight]);
  return (
    <pre
      tabIndex={0}
      aria-label={label}
      aria-roledescription={diagram ? t("bot.codeDiagramRole") : undefined}
      aria-describedby={diagram ? describedBy : undefined}
      className={`m-0 overflow-x-auto bg-[var(--code-bg)] p-4 text-[var(--code-fg)] ${diagram ? "" : "leading-relaxed"} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent`}
      style={{
        fontFamily: diagram ? DIAGRAM_FONT : CODE_FONT,
        fontVariantLigatures: diagram ? "none" : undefined,
        letterSpacing: diagram ? 0 : undefined,
        fontSize: fontSize ?? BODY_TEXT_SIZE,
        // Diagram: tinggi glyph DejaVu ≈ 1,164 em, sehingga 1,2 menyambung garis │ dan baris arsiran █ tanpa celah besar.
        lineHeight: diagram ? 1.2 : undefined,
        whiteSpace: wrap ? "pre-wrap" : "pre",
        overflowWrap: wrap ? "anywhere" : undefined,
        tabSize: 2,
      }}
    >
      {/* `code` global memakai --font-mono; untuk diagram wariskan font pre supaya satu font memegang semua glyph. */}
      <code style={diagram ? { fontFamily: "inherit" } : undefined}>{content}</code>
    </pre>
  );
}

function CodeBlockBody({
  meta,
  code,
  label,
  wrap,
  lineNumbers,
  onOverflow,
  highlights,
  compactFontSize,
  describedBy,
  lineHighlight,
}: {
  meta: CodeBlockDescription;
  code: string;
  label: string;
  wrap: boolean;
  lineNumbers: boolean;
  onOverflow: (overflowed: boolean) => void;
  /** Hanya di dialog: sorot hasil Cari. */
  highlights?: SearchHighlights;
  compactFontSize?: string;
  describedBy?: string;
  lineHighlight?: ReadonlySet<number>;
}) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const searching = Boolean(highlights && highlights.matches.length > 0);
  const isDiff = meta.language === "diff" && meta.highlight;
  const diffLines = useMemo(() => (isDiff ? code.split("\n") : []), [isDiff, code]);
  // Renderer kustom hanya saat ada kecocokan; `wrapLines` membuat satu row per baris sehingga offset bisa dipetakan.
  // Renderer kustom bila ada kecocokan Cari atau diff: `wrapLines` membuat satu row per baris sehingga indeks row =
  // indeks baris. (`lineProps` tidak dipakai: pustaka mengirim `false` sebagai nomor baris bila nomor baris mati.)
  const renderer = useMemo(() => {
    if (!searching && !isDiff && !lineHighlight?.size) return undefined;
    const byLine = highlights ? rangesByLine(highlights) : new Map<number, LineRange[]>();
    return ({ rows, stylesheet, useInlineStyles }: RendererProps) =>
      rows.map((row, index) => {
        const ranges = byLine.get(index);
        let node = ranges ? markSyntaxRow(row, ranges) : row;
        if (lineHighlight?.has(index + 1)) {
          node = {
            ...node,
            properties: {
              ...node.properties,
              className: node.properties?.className ?? [],
              style: {
                ...(node.properties?.style ?? {}),
                display: "block",
                ...LINE_HIGHLIGHT_STYLE,
              },
              "data-line-highlight": "true",
            },
          };
        }
        if (isDiff) {
          const background = DIFF_LINE_BG[diffLineKind(diffLines[index] ?? "")];
          node = {
            ...node,
            properties: {
              ...node.properties,
              className: node.properties?.className ?? [],
              style: {
                ...(node.properties?.style ?? {}),
                display: "block",
                ...(background ? { background } : {}),
              },
              ...(background ? { "data-diff-line": diffLineKind(diffLines[index] ?? "") } : {}),
            },
          };
        }
        return createSyntaxElement({
          node,
          stylesheet,
          useInlineStyles,
          key: `code-segment-${index}`,
        });
      });
  }, [highlights, searching, isDiff, diffLines, lineHighlight]);
  useEffect(() => {
    const pre = bodyRef.current?.querySelector("pre");
    if (!pre) return;
    const measure = () => onOverflow(pre.scrollWidth > pre.clientWidth + 1);
    // Ukur segera juga: pane pengujian dapat menunda requestAnimationFrame.
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(pre);
    return () => observer.disconnect();
  }, [code, wrap, lineNumbers, meta.highlight, onOverflow]);

  return (
    <div ref={bodyRef} className="min-w-0">
      {!meta.highlight ? (
        <PlainTextRenderer
          code={code}
          label={label}
          diagram={meta.kind === "diagram" || meta.role === "tree"}
          wrap={wrap}
          highlights={highlights}
          fontSize={compactFontSize}
          describedBy={describedBy}
          lineHighlight={lineHighlight}
        />
      ) : (
        <SyntaxHighlighter
          language={meta.prismLanguage ?? undefined}
          style={oneDark}
          wrapLines={searching || isDiff || Boolean(lineHighlight?.size) || undefined}
          renderer={renderer}
          wrapLongLines={wrap}
          showLineNumbers={lineNumbers}
          startingLineNumber={1}
          lineNumberStyle={{ userSelect: "none" }}
          codeTagProps={{
            style: {
              fontFamily: CODE_FONT,
              whiteSpace: wrap ? "pre-wrap" : "pre",
              overflowWrap: wrap ? "anywhere" : undefined,
            },
          }}
          customStyle={{
            margin: 0,
            borderRadius: 0,
            background: "var(--code-bg)",
            fontSize: BODY_TEXT_SIZE,
            overflowX: "auto",
            whiteSpace: wrap ? "pre-wrap" : "pre",
            tabSize: 2,
          }}
        >
          {code}
        </SyntaxHighlighter>
      )}
    </div>
  );
}

/** Baris Cari di dialog Perluas: input, status "N dari M", sebelumnya/berikutnya, beda huruf besar/kecil. */
function CodeSearchBar({
  inputRef,
  query,
  onQuery,
  caseSensitive,
  onCaseSensitive,
  total,
  truncated,
  active,
  onStep,
}: {
  inputRef: RefObject<HTMLInputElement | null>;
  query: string;
  onQuery: (value: string) => void;
  caseSensitive: boolean;
  onCaseSensitive: (value: boolean) => void;
  total: number;
  truncated: boolean;
  active: number;
  onStep: (direction: 1 | -1) => void;
}) {
  const { t } = useI18n();
  const status = !query
    ? ""
    : total === 0
      ? t("bot.codeSearchNone")
      : truncated
        ? `${t("bot.codeSearchStatus", { current: String(active + 1), total: String(total) })} · ${t("bot.codeSearchTruncated")}`
        : t("bot.codeSearchStatus", { current: String(active + 1), total: String(total) });
  return (
    <div
      className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2 text-xs text-[var(--code-fg)]"
      style={{ background: HEADER_BG }}
    >
      <label className="flex min-w-0 flex-1 basis-48 items-center gap-1.5 rounded-md border border-[var(--code-fg)]/25 bg-[var(--code-bg)] px-2 focus-within:ring-2 focus-within:ring-accent">
        <Search className="size-3.5 shrink-0 opacity-70" aria-hidden />
        <input
          ref={inputRef}
          type="search"
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              onStep(event.shiftKey ? -1 : 1);
            }
          }}
          aria-label={t("bot.codeSearch")}
          placeholder={t("bot.codeSearch")}
          className="min-h-8 w-full min-w-0 bg-transparent text-[var(--code-fg)] placeholder:text-[var(--code-fg)]/50 focus:outline-none"
        />
      </label>
      <span aria-live="polite" className="min-w-16 tabular-nums">
        {status}
      </span>
      <span className="flex items-center gap-1">
        <button
          type="button"
          className={`${ACTION_CLASS} disabled:opacity-40`}
          disabled={total === 0}
          onClick={() => onStep(-1)}
          aria-label={t("bot.codeSearchPrev")}
          title={t("bot.codeSearchPrev")}
        >
          <ChevronUp className="size-3.5" aria-hidden />
        </button>
        <button
          type="button"
          className={`${ACTION_CLASS} disabled:opacity-40`}
          disabled={total === 0}
          onClick={() => onStep(1)}
          aria-label={t("bot.codeSearchNext")}
          title={t("bot.codeSearchNext")}
        >
          <ChevronDown className="size-3.5" aria-hidden />
        </button>
        <button
          type="button"
          className={`${ACTION_CLASS} font-semibold ${caseSensitive ? "bg-[var(--code-fg)]/15" : ""}`}
          aria-pressed={caseSensitive}
          onClick={() => onCaseSensitive(!caseSensitive)}
          aria-label={t("bot.codeSearchCase")}
          title={t("bot.codeSearchCase")}
        >
          Aa
        </button>
      </span>
    </div>
  );
}

/** Blok > 2000 baris: tunda pencarian 150 ms setelah ketikan terakhir. */
const SEARCH_DEBOUNCE_LINES = 2000;

/**
 * Blok kode chat: header ringkas + menu/toolbar, state tampilan lokal tanpa penyimpanan perangkat.
 * Bahasa dikenal -> Prism; selain itu PlainTextRenderer
 * sehingga isi tidak pernah gagal tampil. Block pendek-menengah tampil UTUH; block sangat panjang tampil sebagai
 * pratinjau + fade dan dibuka penuh lewat dialog (tanpa scroll vertikal bersarang di dalam chat).
 */
function baseLabelFor(meta: CodeBlockDescription, t: ReturnType<typeof useI18n>["t"]): string {
  if (meta.role) return t(ROLE_LABEL_KEY[meta.role]);
  if (meta.kind === "diagram") return t("bot.codeLabelDiagram");
  if (meta.kind === "text") return t("bot.codeLabelText");
  return meta.languageLabel ?? t("bot.codeLabelText");
}

export function CodeBlock({
  language,
  code: rawCode,
  info,
  files: answerFiles,
}: {
  language: string;
  code: string;
  /** Meta info string fence (mis. `title="src/app.py" before`), Phase 202. */
  info?: string;
  /** File bertitle dalam jawaban yang sama (dari ChatMarkdown) untuk navigasi antarfile di dialog. */
  files?: TitledFile[];
}) {
  const { t } = useI18n();
  const track = useVisualEvents();
  const asciiVisualRef = useRef(false);
  // Phase 206b: tepi kotak diagram yang meleset dirapikan sekali; tampilan, Salin, Unduh, dan Cari memakai hasilnya.
  const code = useMemo(
    () =>
      describeCodeBlock(language, rawCode).kind === "diagram"
        ? normalizeBoxBorders(rawCode)
        : rawCode,
    [language, rawCode],
  );
  const [open, setOpen] = useState(false);
  const [wrap, setWrap] = useState(false);
  const [lineNumbers, setLineNumbers] = useState(false);
  const [inlineOverflow, setInlineOverflow] = useState(false);
  const [dialogOverflow, setDialogOverflow] = useState(false);
  const openerRef = useRef<HTMLElement | null>(null);
  // Cari (Phase 200): state hanya hidup selama dialog terbuka; setiap pembukaan mulai kosong.
  const [query, setQuery] = useState("");
  const [searchedQuery, setSearchedQuery] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [activeMatch, setActiveMatch] = useState(0);
  const focusSearchRef = useRef(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const dialogBodyRef = useRef<HTMLDivElement>(null);

  // Phase 202: path file dari info string + navigasi antarfile (>= 2 file bertitle dalam jawaban yang sama).
  const fenceMeta = useMemo(() => parseFenceMeta(info), [info]);
  const title = fenceMeta.title;
  // Phase 209: sorot baris dari meta fence `{3,5-7}`.
  const lineHighlight = useMemo(
    () => (fenceMeta.highlight?.length ? new Set(fenceMeta.highlight) : undefined),
    [fenceMeta],
  );
  // Phase 209: Edit kode di dialog; hasilnya disalin atau dimasukkan ke kotak pesan (riwayat tidak diubah).
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState("");
  const allFiles = answerFiles ?? [];
  const fileIndex = title ? allFiles.findIndex((file) => file.title === title) : -1;
  const files = fileIndex >= 0 && allFiles.length >= 2 ? allFiles : undefined;
  const [viewIndex, setViewIndex] = useState(0);

  const stopEditing = () => {
    setEditing(false);
    setEditText("");
  };
  const resetSearch = () => {
    setQuery("");
    setSearchedQuery("");
    setActiveMatch(0);
  };
  const openFrom = (opener: HTMLElement) => {
    if (asciiVisualRef.current) track("ascii", "expand");
    openerRef.current = opener;
    focusSearchRef.current = false;
    resetSearch();
    stopEditing();
    setViewIndex(Math.max(0, fileIndex));
    setOpen(true);
  };
  const openSearchFrom = (opener: HTMLElement) => {
    openFrom(opener);
    focusSearchRef.current = true;
  };
  const meta = useMemo(() => describeCodeBlock(language, code), [language, code]);
  // P2-2: hanya visual ASCII (diagram/pohon) yang dicatat, bukan kode biasa; tanpa isi kode.
  const asciiVisual = meta.kind === "diagram" || meta.role === "tree";
  asciiVisualRef.current = asciiVisual;
  useTrackVisualView(track, "ascii", `${code.length}:${code.slice(0, 24)}`, asciiVisual);
  const hints = useMemo(() => expandHints(code), [code]);
  const menuOptions = useMemo(() => codeBlockMenuFor(meta, code), [meta, code]);

  // Isi dialog: file yang dipilih di tab (default = blok ini).
  const viewFile = files ? (files[viewIndex] ?? files[fileIndex]) : undefined;
  const viewCode = viewFile ? viewFile.code : code;
  const viewLanguage = viewFile ? viewFile.language : language;
  const viewTitle = viewFile ? viewFile.title : title;
  const viewMeta = useMemo(
    () => (viewFile ? describeCodeBlock(viewLanguage, viewCode) : meta),
    [viewFile, viewLanguage, viewCode, meta],
  );
  const viewLineCount = useMemo(() => viewCode.split("\n").length, [viewCode]);
  const viewMenuOptions = useMemo(() => codeBlockMenuFor(viewMeta, viewCode), [viewMeta, viewCode]);
  const searchEnabled = viewMenuOptions.canSearch;

  // Debounce hanya untuk blok sangat panjang; selain itu hasil langsung mengikuti ketikan.
  useEffect(() => {
    if (viewLineCount <= SEARCH_DEBOUNCE_LINES) {
      setSearchedQuery(query);
      return;
    }
    const timer = window.setTimeout(() => setSearchedQuery(query), 150);
    return () => window.clearTimeout(timer);
  }, [query, viewLineCount]);

  const search = useMemo(
    () =>
      open && searchEnabled
        ? findMatches(viewCode, searchedQuery, { caseSensitive })
        : { matches: [], truncated: false },
    [open, searchEnabled, viewCode, searchedQuery, caseSensitive],
  );
  const matchCount = search.matches.length;
  const safeActive = matchCount === 0 ? 0 : Math.min(activeMatch, matchCount - 1);
  const highlights = useMemo<SearchHighlights | undefined>(
    () => (matchCount > 0 ? { matches: search.matches, active: safeActive } : undefined),
    [search.matches, matchCount, safeActive],
  );
  const stepMatch = (direction: 1 | -1) => {
    if (matchCount === 0) return;
    setActiveMatch((safeActive + direction + matchCount) % matchCount);
  };

  // Gulir kecocokan aktif ke tampilan sesudah render (tanpa bergantung pada requestAnimationFrame).
  useEffect(() => {
    if (!highlights) return;
    const target = dialogBodyRef.current?.querySelector<HTMLElement>("[data-code-match-active]");
    target?.scrollIntoView({ block: "center", inline: "nearest" });
  }, [highlights]);
  const activeWrap = menuOptions.canWrap && wrap;
  const activeLineNumbers = menuOptions.canLineNumbers && lineNumbers;
  const viewActiveWrap = viewMenuOptions.canWrap && wrap;
  const viewActiveLineNumbers = viewMenuOptions.canLineNumbers && lineNumbers;
  const actions = {
    meta,
    language,
    code,
    title,
    files,
    wrap: activeWrap,
    lineNumbers: activeLineNumbers,
    onWrap: setWrap,
    onLineNumbers: setLineNumbers,
  };
  const viewActions = {
    meta: viewMeta,
    language: viewLanguage,
    code: viewCode,
    title: viewTitle,
    files,
    wrap: viewActiveWrap,
    lineNumbers: viewActiveLineNumbers,
    onWrap: setWrap,
    onLineNumbers: setLineNumbers,
  };
  const canExpand = hints.tall || hints.wide;
  const baseLabel = baseLabelFor(meta, t);
  const label = title ?? baseLabel;
  const viewBaseLabel = baseLabelFor(viewMeta, t);
  const viewLabel = viewTitle ?? viewBaseLabel;
  const shown = hints.tall ? previewCode(code) : code;

  // Phase 208: Jalankan Python di browser (Pyodide). Kode berdiri sendiri = tombol terlihat; lainnya lewat menu.
  const isPython = meta.language === "python";
  const standalone = useMemo(() => isPython && isStandalonePython(code), [isPython, code]);
  // Phase 211: pratinjau HTML lengkap / SVG, hanya atas klik.
  const previewKind = useMemo(() => previewKindFor(language, code), [language, code]);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [runOpen, setRunOpen] = useState(false);
  const [runKey, setRunKey] = useState(0);
  const startRun = () => {
    setRunOpen(true);
    setRunKey((key) => key + 1);
  };
  const previewButton = previewKind ? (
    <button
      type="button"
      onClick={() => setPreviewOpen((value) => !value)}
      className={ACTION_CLASS}
      aria-pressed={previewOpen}
      aria-label={t("bot.codePreview")}
      title={t("bot.codePreview")}
      data-code-preview-button="true"
    >
      <Eye className="size-3" aria-hidden />
      <span className="hidden sm:inline">{t("bot.codePreview")}</span>
    </button>
  ) : undefined;
  const runButton = standalone ? (
    <button
      type="button"
      onClick={startRun}
      className={ACTION_CLASS}
      aria-label={t("bot.codeRun")}
      title={t("bot.codeRun")}
      data-code-run-button="true"
    >
      <Play className="size-3" aria-hidden />
      <span className="hidden sm:inline">{t("bot.codeRun")}</span>
    </button>
  ) : undefined;

  // Phase 205: diagram/pohon di layar sempit diperkecil (min 11 px) sebelum jatuh ke scroll horizontal.
  const wrapperRef = useRef<HTMLDivElement>(null);
  const diagramLike = meta.kind === "diagram" || meta.role === "tree";
  const [compactFontSize, setCompactFontSize] = useState<string | undefined>(undefined);
  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper || !diagramLike || activeWrap || hints.maxColumns === 0) {
      setCompactFontSize(undefined);
      return;
    }
    const measure = () => {
      // p-4 kiri+kanan (32 px) + border (2 px); lebar sel font diagram = 0,602 em (DejaVu Sans Mono).
      const available = wrapper.clientWidth - 34;
      const perColumn = hints.maxColumns * 0.602;
      if (available <= 0 || perColumn * 14 <= available) {
        setCompactFontSize(undefined);
        return;
      }
      setCompactFontSize(`${Math.max(11, Math.floor((available / perColumn) * 10) / 10)}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(wrapper);
    // Cadangan: notifikasi ResizeObserver ikut siklus render dan bisa tertahan (mis. tab/pane tersembunyi).
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [diagramLike, activeWrap, hints.maxColumns]);

  // Kalimat pengantar tepat sebelum diagram menjadi deskripsi untuk pembaca layar.
  const generatedId = useId();
  const [introId, setIntroId] = useState<string | undefined>(undefined);
  useEffect(() => {
    if (!diagramLike) return;
    const previous = wrapperRef.current?.previousElementSibling;
    if (previous instanceof HTMLParagraphElement && previous.textContent?.trim()) {
      if (!previous.id) previous.id = `diagram-intro-${generatedId.replace(/:/g, "")}`;
      setIntroId(previous.id);
    }
  }, [diagramLike, generatedId]);

  return (
    <>
      <div
        ref={wrapperRef}
        className="not-prose my-2 overflow-hidden rounded-lg border border-border-strong bg-[var(--code-bg)]"
        data-code-compact={compactFontSize ? "true" : undefined}
        data-code-kind={meta.kind}
        data-code-language={meta.language}
        data-code-role={meta.role ?? undefined}
        data-code-title={title}
        data-code-expandable={canExpand ? "true" : undefined}
        data-code-wrap={activeWrap ? "true" : undefined}
        data-code-line-numbers={activeLineNumbers ? "true" : undefined}
      >
        <CodeBlockHeader
          label={label}
          sublabel={title ? baseLabel : undefined}
          meta={meta}
          code={code}
          onExpand={canExpand ? openFrom : undefined}
          onCopied={asciiVisual ? () => track("ascii", "copy") : undefined}
          runButton={
            runButton || previewButton ? (
              <>
                {previewButton}
                {runButton}
              </>
            ) : undefined
          }
          menu={
            menuOptions.showMenu ? (
              <CodeBlockMenu
                {...actions}
                overflowed={inlineOverflow}
                onExpand={openFrom}
                onSearch={openSearchFrom}
                onRun={isPython && !standalone ? startRun : undefined}
              />
            ) : undefined
          }
        />
        <div className="relative">
          <CodeBlockBody
            meta={meta}
            code={shown}
            label={label}
            wrap={activeWrap}
            lineNumbers={activeLineNumbers}
            onOverflow={setInlineOverflow}
            lineHighlight={lineHighlight}
            compactFontSize={compactFontSize}
            describedBy={introId}
          />
          {inlineOverflow && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 w-6"
              style={{ background: "linear-gradient(to right, transparent, var(--code-bg))" }}
            />
          )}
          {hints.tall && (
            <div
              aria-hidden
              className="pointer-events-none absolute inset-x-0 bottom-0 h-16"
              style={{ background: "linear-gradient(to bottom, transparent, var(--code-bg))" }}
            />
          )}
        </div>
        {hints.tall && (
          <button
            type="button"
            onClick={(event) => openFrom(event.currentTarget)}
            className="w-full border-t border-border px-3 py-2 text-xs text-[var(--code-fg)] transition-colors hover:bg-[var(--code-fg)]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
            style={{ background: HEADER_BG }}
          >
            {t("bot.codeExpandAll", { count: String(hints.lineCount) })}
          </button>
        )}
        {previewOpen && previewKind && (
          <Suspense fallback={null}>
            <CodePreviewPanel
              kind={previewKind}
              code={code}
              onClose={() => setPreviewOpen(false)}
            />
          </Suspense>
        )}
        {runOpen && (
          <Suspense fallback={null}>
            <CodeRunPanel code={code} runKey={runKey} onClose={() => setRunOpen(false)} />
          </Suspense>
        )}
      </div>
      {(canExpand || menuOptions.showMenu) && (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent
            data-chat-code-dialog=""
            data-code-wrap={viewActiveWrap ? "true" : undefined}
            data-code-line-numbers={viewActiveLineNumbers ? "true" : undefined}
            aria-describedby={undefined}
            onOpenAutoFocus={(event) => {
              // Dibuka dari item "Cari": fokus langsung ke kotak pencarian.
              if (focusSearchRef.current && searchInputRef.current) {
                event.preventDefault();
                searchInputRef.current.focus();
              }
            }}
            onEscapeKeyDown={(event) => {
              // Sedang mengedit dengan perubahan: Escape tidak menutup (pakai Batal), supaya hasil edit tidak hilang.
              if (editing && editText !== viewCode) {
                event.preventDefault();
                return;
              }
              // Escape pertama mengosongkan kueri; Escape berikutnya menutup dialog.
              if (query) {
                event.preventDefault();
                setQuery("");
                setActiveMatch(0);
              }
            }}
            onCloseAutoFocus={(event) => {
              // Kembalikan fokus ke tombol pemicu (Dialog dikendalikan state, tanpa Trigger Radix).
              event.preventDefault();
              openerRef.current?.focus();
            }}
            className="flex max-h-[90vh] w-[min(96vw,72rem)] max-w-none flex-col gap-0 overflow-hidden border-border bg-[var(--code-bg)] p-0 sm:rounded-lg"
          >
            <DialogTitle className="sr-only">{viewLabel}</DialogTitle>
            <CodeBlockHeader
              label={viewLabel}
              sublabel={viewTitle ? viewBaseLabel : undefined}
              meta={viewMeta}
              code={viewCode}
              onCopied={asciiVisual ? () => track("ascii", "copy") : undefined}
              reserveClose
              toolbar={
                editing ? (
                  <>
                    <button type="button" className={ACTION_CLASS} onClick={stopEditing}>
                      <X className="size-3" aria-hidden />
                      <span>{t("bot.codeEditCancel")}</span>
                    </button>
                    <button
                      type="button"
                      className={ACTION_CLASS}
                      onClick={() => {
                        const fence = "`".repeat(
                          Math.max(
                            3,
                            (editText.match(/`+/g) ?? []).reduce(
                              (m, r) => Math.max(m, r.length + 1),
                              3,
                            ),
                          ),
                        );
                        setChatPrefill(
                          `${t("bot.codeEditPrefill")}\n\n${fence}${viewLanguage === "text" ? "" : viewLanguage}\n${editText}\n${fence}`,
                        );
                        toast.success(t("bot.codeEditSent"));
                        stopEditing();
                        setOpen(false);
                      }}
                    >
                      <Send className="size-3" aria-hidden />
                      <span className="hidden sm:inline">{t("bot.codeEditSend")}</span>
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className={ACTION_CLASS}
                      onClick={() => {
                        setEditText(viewCode);
                        setEditing(true);
                        resetSearch();
                      }}
                      aria-label={t("bot.codeEdit")}
                      title={t("bot.codeEdit")}
                    >
                      <Pencil className="size-3" aria-hidden />
                      <span className="hidden sm:inline">{t("bot.codeEdit")}</span>
                    </button>
                    <CodeBlockToolbar {...viewActions} overflowed={dialogOverflow} />
                  </>
                )
              }
            />
            {files && (
              <div
                className="flex gap-1 overflow-x-auto border-b border-border px-2 py-1.5 text-xs text-[var(--code-fg)]"
                style={{ background: HEADER_BG }}
                role="group"
                aria-label={t("bot.codeFiles")}
              >
                {files.map((file, index) => (
                  <button
                    key={file.title}
                    type="button"
                    aria-pressed={index === viewIndex}
                    onClick={() => {
                      setViewIndex(index);
                      resetSearch();
                      stopEditing();
                    }}
                    className={`shrink-0 rounded-md px-2 py-1 font-mono transition-colors hover:bg-[var(--code-fg)]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                      index === viewIndex ? "bg-[var(--code-fg)]/15 font-semibold" : "opacity-75"
                    }`}
                  >
                    {file.title}
                  </button>
                ))}
              </div>
            )}
            {searchEnabled && !editing && (
              <CodeSearchBar
                inputRef={searchInputRef}
                query={query}
                onQuery={(value) => {
                  setQuery(value);
                  setActiveMatch(0);
                }}
                caseSensitive={caseSensitive}
                onCaseSensitive={(value) => {
                  setCaseSensitive(value);
                  setActiveMatch(0);
                }}
                total={matchCount}
                truncated={search.truncated}
                active={safeActive}
                onStep={stepMatch}
              />
            )}
            <div ref={dialogBodyRef} className="min-h-0 flex-1 overflow-auto">
              {editing ? (
                <textarea
                  value={editText}
                  onChange={(event) => setEditText(event.target.value)}
                  spellCheck={false}
                  autoFocus
                  aria-label={t("bot.codeEditLabel")}
                  data-code-editor="true"
                  className="block h-full min-h-[50vh] w-full resize-none bg-[var(--code-bg)] p-4 text-[var(--code-fg)] focus:outline-none"
                  style={{
                    fontFamily: CODE_FONT,
                    fontSize: BODY_TEXT_SIZE,
                    tabSize: 2,
                    whiteSpace: "pre",
                  }}
                />
              ) : (
                <CodeBlockBody
                  meta={viewMeta}
                  code={viewCode}
                  label={viewLabel}
                  wrap={viewActiveWrap}
                  lineNumbers={viewActiveLineNumbers}
                  onOverflow={setDialogOverflow}
                  highlights={highlights}
                  lineHighlight={!viewFile || viewFile.title === title ? lineHighlight : undefined}
                />
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

/** Phase 202: pasangan sebelum/sesudah — berdampingan mulai lebar `md`, bertumpuk di HP. */
export function CodeCompare({ payload, files }: { payload: ComparePayload; files?: TitledFile[] }) {
  const { t } = useI18n();
  const sides = [
    { key: "before", side: payload.before, fallback: t("bot.codeBefore") },
    { key: "after", side: payload.after, fallback: t("bot.codeAfter") },
  ];
  return (
    <div className="not-prose my-2 grid gap-x-3 md:grid-cols-2" data-code-compare="true">
      {sides.map(({ key, side, fallback }) => (
        <figure key={key} className="m-0 min-w-0" data-code-compare-side={key}>
          <figcaption className="mt-1 text-xs font-medium text-muted-foreground">
            {side.caption || fallback}
          </figcaption>
          <CodeBlock
            language={payload.language}
            code={side.code}
            info={side.title ? `title="${side.title.replace(/"/g, "'")}"` : undefined}
            files={files}
          />
        </figure>
      ))}
    </div>
  );
}
