/**
 * Tampilan kode bersama (14b 9.8): gutter nomor baris, sorotan baris, diff, wrap, tinggi maksimum, fokus ke baris. Warna dari
 * tema kode (`lib/code-themes.ts`) lewat mesin Shiki (`lib/code-highlight.ts`, dimuat malas). Selama tema/grammar dimuat, atau
 * untuk bahasa tanpa grammar, baris yang sama tampil polos dengan tata letak yang sama, jadi tidak ada lompatan.
 * Tema = pilihan pengguna per mode (terang/gelap), lihat `code-theme-picker.tsx` (9.10).
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { CodeThemeMode } from "@/lib/code-themes";
import { diffLineKind } from "@/lib/code-block-meta";
import { parseDiff } from "@/components/question-card/command-highlight";
import { highlightCode } from "@/lib/code-highlight";
import { useCodeTheme, useCodeThemeMode } from "@/lib/use-code-theme";

type Token = { content: string; color?: string; fontStyle?: number };

/** Rentang sorotan dalam satu baris (offset karakter), mis. hasil Cari. */
export interface CodeViewMark {
  start: number;
  end: number;
  active: boolean;
}

export interface CodeViewProps {
  code: string;
  /** Kunci bahasa Works (mis. `typescript`); tak dikenal atau tanpa grammar = teks polos. */
  language?: string;
  lineNumbers?: boolean;
  /** Nomor baris (sesuai gutter, mulai `firstLine`) yang disorot. */
  highlightLines?: ReadonlySet<number> | readonly number[];
  /** Beri latar tambah/hapus per baris unified diff. */
  diff?: boolean;
  wrap?: boolean;
  /** Tinggi maksimum CSS; lebih dari itu menggulir di dalam. */
  maxHeight?: string | number;
  /** Nomor baris pertama (bawaan 1). */
  firstLine?: number;
  /** Nomor baris yang digulirkan ke tengah dan diberi tanda. */
  focusLine?: number;
  /**
   * Unified diff berkas (14b 9.9a): header dibuang, dua kolom nomor (lama + baru) dan kolom tanda +/−; kode disorot per baris tanpa
   * tanda. Nomor selalu tampil. Menggantikan `diff` (yang menandai baris mentah).
   */
  unifiedDiff?: boolean;
  /** `block` = bantalan lega (chat, dialog); `compact` = rapat (panel sempit); `card` = bingkai kartu izin/diff chat (mockup 9.9a-m: garis 0,5px, baris 20px, nomor selalu tampil, gutter menempel). */
  variant?: "block" | "compact" | "card";
  /** Kecocokan Cari per indeks baris (0-based). */
  marks?: ReadonlyMap<number, readonly CodeViewMark[]>;
  /** Teks aksesibel untuk area gulir. */
  label?: string;
  /** Mengganti ukuran font (mis. mode ringkas). */
  fontSize?: string;
  /** Mengganti warna teks dasar (mis. stderr di output jalankan kode); token sorotan tetap. */
  foreground?: string;
  className?: string;
  /** Pratinjau tema tertentu (pemilih tema) menggantikan tema aktif dan mode aplikasi. */
  previewTheme?: { id: string; mode: CodeThemeMode };
  /** Jenis baris eksplisit (pratinjau diff tanpa tanda): menggantikan `diff`/`unifiedDiff`. */
  rowKinds?: readonly ("add" | "remove" | "context")[];
  /** Nomor yang ditampilkan per baris (gutter), menggantikan `firstLine + indeks`. */
  lineLabels?: readonly (number | string)[];
}

const MATCH_STYLE: CSSProperties = { background: "rgba(250, 204, 21, 0.3)", color: "inherit", borderRadius: 2 };
const ACTIVE_MATCH_STYLE: CSSProperties = { background: "#facc15", color: "#1a1610", borderRadius: 2, boxShadow: "0 0 0 1px #fde68a" };
// Sorotan baris = varian A (disetujui pemilik 2026-11-11, mockup 9.8a): tint accent-link + garis kiri 2px `--accent`.
const HIGHLIGHT_LIGHT = "color-mix(in srgb, var(--accent-link) 9%, transparent)";
const HIGHLIGHT_DARK = "color-mix(in srgb, var(--accent-link) 16%, transparent)";
const HUNK_BG = "rgba(56, 139, 253, 0.16)";

function plainLines(code: string): Token[][] {
  return code.split("\n").map((line) => [{ content: line }]);
}

/** Pecah token satu baris menjadi segmen berwarna/tertanda sesuai rentang kecocokan. */
function segments(tokens: Token[], marks: readonly CodeViewMark[] | undefined) {
  if (!marks?.length) return tokens.map((t) => ({ ...t, mark: null as CodeViewMark | null }));
  const out: (Token & { mark: CodeViewMark | null })[] = [];
  let offset = 0;
  for (const token of tokens) {
    let local = 0;
    while (local < token.content.length) {
      const pos = offset + local;
      const hit = marks.find((m) => pos >= m.start && pos < m.end) ?? null;
      const boundary = hit ? hit.end : (marks.filter((m) => m.start > pos).map((m) => m.start).sort((a, b) => a - b)[0] ?? Infinity);
      const take = Math.min(token.content.length - local, boundary - pos);
      out.push({ ...token, content: token.content.slice(local, local + take), mark: hit });
      local += take;
    }
    offset += token.content.length;
  }
  return out;
}

export function CodeView({
  code,
  language,
  lineNumbers = false,
  highlightLines,
  diff = false,
  unifiedDiff = false,
  wrap = false,
  maxHeight,
  firstLine = 1,
  focusLine,
  variant = "block",
  marks,
  label,
  fontSize,
  foreground,
  className,
  previewTheme,
  rowKinds: kindsProp,
  lineLabels,
}: CodeViewProps) {
  const theme = useCodeTheme(previewTheme);
  const appMode = useCodeThemeMode();
  const mode = previewTheme?.mode ?? appMode;
  const [highlighted, setHighlighted] = useState<{ code: string; lines: Token[][] } | null>(null);

  const uni = useMemo(() => (unifiedDiff ? parseDiff(code) : null), [unifiedDiff, code]);
  // Diff berkas: yang disorot hanya isi baris (tanpa tanda); selain itu seluruh `code`.
  const src = useMemo(() => (uni ? uni.map((row) => row.text).join("\n") : code), [uni, code]);

  useEffect(() => {
    if (!language || !theme) return;
    let live = true;
    void highlightCode(src, language, theme.id, mode).then((h) => live && setHighlighted(h ? { code: src, lines: h.lines } : null));
    return () => {
      live = false;
    };
  }, [src, language, theme, mode]);

  const plain = useMemo(() => plainLines(src), [src]);
  // Hanya pakai hasil sorot untuk kode yang sama; selain itu polos (tata letak sama).
  const lines = highlighted && highlighted.code === src && highlighted.lines.length === plain.length ? highlighted.lines : plain;
  const marked = useMemo(() => new Set(Array.isArray(highlightLines) ? highlightLines : highlightLines ? [...highlightLines] : []), [highlightLines]);
  const rowKinds = useMemo(
    () => kindsProp ?? (uni ? uni.map((row) => (row.sign === "+" ? "add" : row.sign === "−" ? "remove" : "context")) : diff ? plain.map((l) => diffLineKind(l[0].content)) : null),
    [kindsProp, uni, diff, plain],
  );

  const focusRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    focusRef.current?.scrollIntoView?.({ block: "center" });
  }, [focusLine, code]);

  const last = firstLine + lines.length - 1;
  const gutterCh = String(Math.max(last, 1)).length;
  const card = variant === "card";
  const showNumbers = card || unifiedDiff || lineNumbers;
  const pad = card ? "py-1" : variant === "compact" ? "px-2 py-2" : "p-4";
  const noWidth = Math.max(2, ...(uni ?? []).flatMap((row) => [row.oldNo, row.newNo]).map((n) => String(n ?? "").length), String(Math.max(last, 1)).length);
  const rowH = card ? 20 : undefined;
  // Garis sorot 2px di tepi baris menimpa digit pertama; gutter `card` sudah punya bantalan sendiri.
  const barGap = !card && (marked.size > 0 || focusLine !== undefined) ? 6 : undefined;
  const lineHighlight = mode === "dark" ? HIGHLIGHT_DARK : HIGHLIGHT_LIGHT;
  const bg = theme?.bg ?? "var(--code-bg)";
  const fg = foreground ?? theme?.fg ?? "var(--code-fg)";

  return (
    <pre
      tabIndex={0}
      aria-label={label}
      data-code-view=""
      data-code-theme={theme?.id}
      data-code-highlighted={highlighted && lines === highlighted.lines ? "true" : undefined}
      className={`thin m-0 overflow-auto ${pad} ${card ? "rounded-lg border-hairline-strong" : ""} ${className ?? ""}`}
      style={{
        background: bg,
        color: fg,
        maxHeight,
        fontFamily: "var(--font-code)",
        fontSize: fontSize ?? "var(--code-font-size)",
        lineHeight: card ? "20px" : 1.6,
        tabSize: 2,
      }}
    >
      <code style={{ fontFamily: "inherit", display: "block", width: card && !wrap ? "max-content" : undefined, minWidth: card ? "100%" : "fit-content" }}>
        {lines.map((tokens, index) => {
          const n = firstLine + index;
          const kind = rowKinds?.[index];
          const isMarked = marked.has(n);
          const isFocus = focusLine === n;
          let background: string | undefined;
          if (kind === "add") background = theme?.diffAddBg ?? "rgba(46, 160, 67, 0.18)";
          else if (kind === "remove") background = theme?.diffRemoveBg ?? "rgba(248, 81, 73, 0.18)";
          else if (kind === "hunk") background = HUNK_BG;
          if (isMarked || isFocus) background = lineHighlight;
          const urow = uni?.[index];
          const rowBg = background ?? bg;
          return (
            <span
              key={index}
              ref={isFocus ? focusRef : undefined}
              data-line={n}
              data-line-highlight={isMarked ? "true" : undefined}
              data-line-focus={isFocus ? "true" : undefined}
              data-diff-line={kind === "add" || kind === "remove" || kind === "hunk" ? kind : undefined}
              style={{ display: "flex", minHeight: rowH ? undefined : "1.6em", height: rowH, paddingLeft: barGap, background, boxShadow: isMarked || isFocus ? "inset 2px 0 0 var(--accent)" : undefined }}
            >
              {urow ? (
                <>
                  <span
                    aria-hidden="true"
                    data-line-number=""
                    style={{ position: "sticky", left: 0, flex: "none", display: "flex", gap: 10, padding: "0 10px", background: rowBg, color: theme?.gutterFg ?? "var(--muted)", borderRight: "0.5px solid var(--border)", userSelect: "none" }}
                  >
                    <span data-old-no="" style={{ minWidth: `${noWidth}ch`, textAlign: "right" }}>{urow.oldNo ?? ""}</span>
                    <span data-new-no="" style={{ minWidth: `${noWidth}ch`, textAlign: "right" }}>{urow.newNo ?? ""}</span>
                  </span>
                  <span
                    aria-hidden="true"
                    data-diff-sign=""
                    style={{ flex: "none", width: "2ch", textAlign: "center", userSelect: "none", color: kind === "add" ? theme?.diffAddMark : kind === "remove" ? theme?.diffRemoveMark : "transparent" }}
                  >
                    {urow.sign === " " ? "" : urow.sign}
                  </span>
                </>
              ) : (
                showNumbers && (
                  <span
                    aria-hidden="true"
                    data-line-number=""
                    style={{
                      flex: "none",
                      ...(card ? { position: "sticky", left: 0, padding: "0 10px", background: rowBg, borderRight: "0.5px solid var(--border)", minWidth: `${noWidth}ch`, boxSizing: "content-box" } : { width: `${gutterCh}ch`, marginRight: "1.25em" }),
                      textAlign: "right",
                      userSelect: "none",
                      color: theme?.gutterFg ?? "var(--muted)",
                    }}
                  >
                    {lineLabels?.[index] ?? n}
                  </span>
                )
              )}
              <span style={{ flex: "1 1 auto", minWidth: 0, padding: card ? "0 10px 0 4px" : undefined, whiteSpace: wrap ? "pre-wrap" : "pre", overflowWrap: wrap ? "anywhere" : undefined }}>
                {segments(tokens, marks?.get(index)).map((seg, i) => {
                  const italic = (seg.fontStyle ?? 0) & 1;
                  const bold = (seg.fontStyle ?? 0) & 2;
                  const style: CSSProperties = {
                    color: seg.color,
                    fontStyle: italic ? "italic" : undefined,
                    fontWeight: bold ? 600 : undefined,
                  };
                  return seg.mark ? (
                    <mark
                      key={i}
                      data-code-match="true"
                      data-code-match-active={seg.mark.active ? "true" : undefined}
                      style={{ ...style, ...(seg.mark.active ? ACTIVE_MATCH_STYLE : MATCH_STYLE) }}
                    >
                      {seg.content}
                    </mark>
                  ) : (
                    <span key={i} style={style}>
                      {seg.content}
                    </span>
                  );
                })}
              </span>
            </span>
          );
        })}
      </code>
    </pre>
  );
}
