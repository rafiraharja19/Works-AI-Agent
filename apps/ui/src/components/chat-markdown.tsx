import { ChatSectionHeading } from "@/components/chat-section-actions";
import { memo, useMemo, type ReactNode } from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, Info, Lightbulb, Sparkles } from "lucide-react";
import ReactMarkdown, { type Components } from "react-markdown";
import { splitStreamingMarkdown } from "@/lib/streaming-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { MathCode } from "@/components/math-code";
import { SINGLE_LINE_DISPLAY_MATH, displayMathBlock } from "@/lib/math-text";
import { mathKindOf } from "@/lib/math-render";
import { type TranslationKey, useI18n } from "@/lib/i18n";
import { remarkSoftBreaks } from "@/lib/remark-soft-breaks";
import type { WebSource, ImageResult } from "@/lib/chat-sse";
import { ChatImageGallery } from "@/components/chat-image-gallery";
import { CodeBlock, CodeCompare } from "@/components/chat-code-block";
import { collectTitledFiles, pairBeforeAfter, type ComparePayload } from "@/lib/code-block-meta";
import { ChatArtifactDiagram } from "@/components/chat-artifact-diagram";
import { CODE_HEADER_BG, CODE_TEXT_SIZE } from "@/lib/code-surface";
import { convertTextTables } from "@/lib/text-table";
import { AiLabel } from "@/components/ai-label";
import { InlineLink } from "@/components/inline-link";
import { parseLink } from "@/lib/link-detect";
import { AiExplainPopover } from "@/components/ai-explain-popover";
import { BoundValue, InteractiveSolution } from "@/components/chat-calc";
import { useCalc } from "@/lib/calc/context";
import { CALC_EQUATION_LANGUAGE, transformCalcText, unitsByVariable, valueIdFromHref } from "@/lib/calc/tokens";
import "katex/dist/katex.min.css";

/**
 * Gemini menulis rumus sebagai \( \), \[ \], atau fenced ```math -- ubah
 * jadi $...$/$$...$$ (sintaks yang dipahami remark-math). Tidak menyentuh
 * isi fenced code block BUKAN math (mis. ```js), karena backslash di
 * kode (regex literal dsb.) tidak boleh ikut diutak-atik.
 */
export function normalizeMathDelimiters(input: string): string {
  const segments = input.split(/(```[\s\S]*?```)/g);
  return segments
    .map((segment, index) => {
      const isFence = index % 2 === 1;
      if (isFence) {
        const mathFence = segment.match(/^```math\s*\n?([\s\S]*?)\n?```$/);
        return mathFence ? `$$${mathFence[1]}$$` : segment;
      }
      return segment
        .replace(/\\\[([\s\S]+?)\\\]/g, (_match, inner: string) => `$$${inner}$$`)
        .replace(/\\\(([\s\S]+?)\\\)/g, (_match, inner: string) => `$${inner}$`)
        .replace(SINGLE_LINE_DISPLAY_MATH, (_match, indent: string, inner: string) => displayMathBlock(indent, inner));
    })
    .join("");
}

const CALLOUT_LABELS: Record<string, { icon: typeof Info; i18nKey: TranslationKey }> = {
  note: { icon: Info, i18nKey: "bot.calloutNote" },
  tip: { icon: Lightbulb, i18nKey: "bot.calloutTip" },
  warning: { icon: AlertTriangle, i18nKey: "bot.calloutWarning" },
  important: { icon: AlertCircle, i18nKey: "bot.calloutImportant" },
  success: { icon: CheckCircle2, i18nKey: "bot.calloutSuccess" },
};

/**
 * Ubah blockquote gaya GFM-alert (`> [!NOTE]` dst., sintaks standar yang
 * dipakai GitHub) jadi fenced block `callout-<type>` supaya bisa ditangkap
 * handler `code` yang sudah ada -- tanpa perlu plugin remark baru. Blok
 * fenced code lain (```js dst.) DILEWATI, pola sama seperti
 * `normalizeMathDelimiters`.
 */
// Fungsi normalisasi diekspor untuk pengujian transformasi markdown.
// eslint-disable-next-line react-refresh/only-export-components
export function normalizeCallouts(input: string): string {
  const segments = input.split(/(```[\s\S]*?```)/g);
  return segments
    .map((segment, index) => {
      const isFence = index % 2 === 1;
      if (isFence) return segment;
      return segment.replace(
        /^>\s*\[!(NOTE|TIP|WARNING|IMPORTANT|SUCCESS)\][ \t]*\r?\n((?:^>.*(?:\r?\n|$))*)/gim,
        (_match: string, type: string, body: string) => {
          const content = body
            .split(/\r?\n/)
            .map((line) => line.replace(/^>[ \t]?/, ""))
            .join("\n")
            .trimEnd();
          return "```callout-" + type.toLowerCase() + "\n" + content + "\n```\n";
        },
      );
    })
    .join("");
}

/**
 * Ubah marker sitasi polos `[1]`, `[2]` dst. (ditulis Gemini sesuai aturan
 * di backend prompt_builder.py) jadi markdown link `[1](#cite-1)` supaya
 * ReactMarkdown merender lewat komponen `a` custom di `ChatMarkdown` --
 * HANYA untuk angka yang benar-benar ada dalam rentang `1..sources.length`
 * (mencegah bracket teks lain seperti "[TODO]" ikut ter-transform), dan
 * HANYA kalau belum berupa link (`(...)`) supaya tidak menimpa markdown
 * link asli yang kebetulan diawali angka dalam kurung siku. Mendukung
 * grup dalam satu kurung seperti `[4, 5]` -- tiap nomor valid dipecah
 * jadi chip terpisah. Kalau SEMUA nomor dalam grup di luar rentang
 * (Gemini kadang menyitir nomor yang tidak ada, mis. `[6]` padahal
 * cuma 5 sumber -- lihat pemakaian multi-query web_search yang bisa
 * membuat penomoran sitasi Gemini tidak sinkron dengan daftar sumber
 * akhir), marker dibuang sepenuhnya alih-alih ditampilkan sebagai teks
 * kurung siku mentah yang terlihat seperti bug.
 *
 * Gemini kadang juga mengabaikan format `[N]` sama sekali dan menyitir
 * pakai domain langsung, mis. `[cite: ebsco.com]` (terbukti live,
 * kadang dipakai utk SEMUA sitasi dalam satu respons) -- ini pola bebas
 * yang tidak diinstruksikan sama sekali. Beda dengan kasus nomor di luar
 * rentang, domain di sini biasanya VALID (cocok dgn salah satu sumber
 * asli), jadi alih-alih dibuang, dicocokkan ke `sources` by domain dan
 * dirender sebagai chip yang sama seperti sitasi `[N]` normal; domain
 * yang tidak cocok ke sumber manapun baru dibuang.
 *
 * Blok fenced code dilewati di kedua pola, sama seperti
 * `normalizeMathDelimiters`/`normalizeCallouts`.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function findCitedSource(sources: WebSource[], num: number): WebSource | undefined {
  return sources.find((source) => source.n === num) ?? sources[num - 1];
}

// eslint-disable-next-line react-refresh/only-export-components
export function normalizeCitations(input: string, sources: WebSource[]): string {
  if (sources.length === 0) return input;
  const segments = input.split(/(```[\s\S]*?```)/g);
  return segments
    .map((segment, index) => {
      const isFence = index % 2 === 1;
      if (isFence) return segment;
      const withNumbered = segment.replace(
        /\[(\d+(?:\s*,\s*\d+)*)\](?!\()/g,
        (_match, group: string) => {
          const links = group
            .split(",")
            .map((num) => num.trim())
            .filter((num) => {
              return findCitedSource(sources, Number(num)) !== undefined;
            })
            .map((num) => `[${num}](#cite-${num})`);
          return links.join("");
        },
      );
      return withNumbered.replace(/\[cite:\s*([^\]]+)\]/gi, (_match, domainList: string) => {
        const links = domainList
          .split(",")
          .map((domain) =>
            domain
              .trim()
              .toLowerCase()
              .replace(/^www\./, ""),
          )
          .map((domain) => sources.findIndex((source) => source.domain.toLowerCase() === domain))
          .filter((idx) => idx >= 0)
          .map((idx) => `[${sources[idx].n ?? idx + 1}](#cite-${sources[idx].n ?? idx + 1})`);
        return links.join("");
      });
    })
    .join("");
}

/**
 * Ubah baris marker polos `[IMAGES]` (ditulis Gemini sesuai instruksi
 * backend prompt_builder.py Phase 38) jadi fenced block
 * ```image-group``` supaya ReactMarkdown merender lewat handler `code`
 * yang sudah ada di `ChatMarkdown` -- pola sama seperti
 * `normalizeCallouts`. FALLBACK: kalau `hasImages` true tapi teks tidak
 * mengandung marker sama sekali, marker ditambahkan sendiri di akhir
 * teks supaya galeri tidak pernah hilang total. SEBALIKNYA: Gemini
 * kadang menulis marker `[IMAGES]` walau tidak benar-benar memanggil
 * web_search dengan gambar turn ini (terbukti live -- instruksi prompt
 * saja tidak cukup mencegahnya) -- kalau `hasImages` false, baris
 * marker dibuang sepenuhnya alih-alih dibiarkan tampil sebagai teks
 * `[IMAGES]` mentah yang terlihat seperti bug. Blok fenced code lain
 * dilewati.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function normalizeImageMarker(input: string, hasImages: boolean): string {
  const segments = input.split(/(```[\s\S]*?```)/g);

  if (!hasImages) {
    return segments
      .map((segment, index) => {
        const isFence = index % 2 === 1;
        if (isFence) return segment;
        return segment.replace(/^[ \t]*\[IMAGES\][ \t]*\r?\n?/gm, "");
      })
      .join("");
  }

  let found = false;
  const replaced = segments
    .map((segment, index) => {
      const isFence = index % 2 === 1;
      if (isFence) return segment;
      return segment.replace(/^[ \t]*\[IMAGES\][ \t]*$/gm, () => {
        found = true;
        return "```image-group\n```";
      });
    })
    .join("");
  return found ? replaced : `${replaced}\n\n\`\`\`image-group\n\`\`\`\n`;
}

function ChatCallout({ type, text }: { type: string; text: string }) {
  const { t } = useI18n();
  const config = CALLOUT_LABELS[type];
  if (!config) return <p className="whitespace-pre-wrap text-body">{text}</p>;
  const Icon = config.icon;
  return (
    <div className="my-2 flex gap-2 rounded-xl border border-border bg-surface-2/30 px-3 py-2.5">
      <Icon className="mt-0.5 size-4 shrink-0 text-accent-link" aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-footnote font-semibold uppercase tracking-wide text-muted-foreground">
          {t(config.i18nKey)}
        </p>
        <p className="whitespace-pre-wrap text-body text-foreground">{text}</p>
      </div>
    </div>
  );
}

/**
 * Kelas ChatMarkdown mengacu ke token typography di styles.css
 * (--chat-body-*, --chat-h1/h2/h3-*, --chat-content-width) supaya skala
 * font/heading/margin punya satu sumber kebenaran, bukan angka Tailwind
 * yang diulang di sini.
 */
const CHAT_CONTENT_CLASSES =
  "chat-prose max-w-none text-[length:var(--chat-body-size)] leading-[var(--chat-body-leading)] " +
  "[&_a]:text-primary [&_a]:underline [&_li]:ml-4 [&_li]:mb-1 [&_ul>li]:list-disc [&_ol>li]:list-decimal " +
  "[&_strong]:font-semibold [&_a]:focus-visible:outline-none [&_a]:focus-visible:ring-2 [&_a]:focus-visible:ring-accent [&_a]:rounded-sm " +
  "[&_p]:max-w-[var(--chat-content-width)] [&_ul]:max-w-[var(--chat-content-width)] [&_ol]:max-w-[var(--chat-content-width)] " +
  "[&_blockquote]:max-w-[var(--chat-content-width)] [&_blockquote]:border-l-2 [&_blockquote]:border-border [&_blockquote]:pl-3 [&_blockquote]:italic " +
  "[&_.katex-display]:max-w-none " +
  "[&_h1]:max-w-[var(--chat-content-width)] [&_h1]:text-[length:var(--chat-h1-size)] [&_h1]:font-semibold [&_h1]:leading-[var(--chat-h1-leading)] [&_h1]:mt-[var(--chat-h1-mt)] [&_h1]:mb-[var(--chat-h1-mb)] " +
  "[&_h2]:max-w-[var(--chat-content-width)] [&_h2]:text-[length:var(--chat-h2-size)] [&_h2]:font-semibold [&_h2]:leading-[var(--chat-h2-leading)] [&_h2]:mt-[var(--chat-h2-mt)] [&_h2]:mb-[var(--chat-h2-mb)] " +
  "[&_h3]:max-w-[var(--chat-content-width)] [&_h3]:text-[length:var(--chat-h3-size)] [&_h3]:font-semibold [&_h3]:leading-[var(--chat-h3-leading)] [&_h3]:mt-[var(--chat-h3-mt)] [&_h3]:mb-[var(--chat-h3-mb)] " +
  "[&_hr]:my-4 [&_hr]:border-border";

/**
 * Sel status tabel ekstraksi berkas (Phase 8): `confirmed | uncertain | unreadable` diberi lencana dengan teks
 * (bukan hanya warna) supaya ketidakpastian terbaca di layar kecil dan oleh pembaca layar.
 */
const EXTRACTION_STATUS_STYLES: Record<string, string> = {
  // Tabel kini berlatar gelap (seperti block kode) di KEDUA tema, jadi lencana memakai warna terang untuk permukaan gelap.
  // Status tetap dibedakan lewat TEKS, bukan hanya warna.
  confirmed: "border-[var(--code-fg)]/40 bg-[var(--code-fg)]/10 text-[var(--code-fg)]",
  uncertain: "border-warning/60 bg-warning-bg text-warning",
  unreadable: "border-status-danger/60 bg-status-danger-bg text-destructive-text",
};

function extractionStatusOf(children: ReactNode): string | null {
  const raw = Array.isArray(children) ? children.join("") : children;
  if (typeof raw !== "string") return null;
  const value = raw.trim().toLowerCase();
  return value in EXTRACTION_STATUS_STYLES ? value : null;
}

// eslint-disable-next-line react-refresh/only-export-components
export function parseFenceLanguage(className?: string): string | undefined {
  return /language-([\w-]+)/.exec(className ?? "")?.[1];
}

// eslint-disable-next-line react-refresh/only-export-components
export function isBlockCode(language: string | undefined, original: string): boolean {
  return language !== undefined || original.includes("\n");
}

const MARKDOWN_PLUGINS = [remarkGfm, remarkMath, remarkSoftBreaks];
const MarkdownBlock = memo(function MarkdownBlock({
  text,
  components,
}: {
  text: string;
  components: Components;
}) {
  return (
    <ReactMarkdown
      remarkPlugins={MARKDOWN_PLUGINS}
      components={components}
    >
      {text}
    </ReactMarkdown>
  );
});

// eslint-disable-next-line react-refresh/only-export-components
export function prepareMarkdownText(
  text: string,
  webSources?: WebSource[],
  images?: ImageResult[],
): string {
  return normalizeImageMarker(
    // Tabel yang digambar di fence teks dijadikan tabel Markdown lebih dulu (deteksi ketat; diagram tidak tersentuh).
    normalizeCitations(
      normalizeCallouts(normalizeMathDelimiters(convertTextTables(text))),
      webSources ?? [],
    ),
    Boolean(images && images.length > 0),
  );
}

/** Renders an AI answer as markdown, with highlighted code blocks. */
export const ChatMarkdown = memo(function ChatMarkdown({
  text,
  webSources,
  images,
  streaming,
  renderMode = "progressive",
  sectionScope,
}: {
  text: string;
  webSources?: WebSource[];
  images?: ImageResult[];
  streaming?: boolean;
  /** Pembanding harness; produksi memakai progressive. */
  renderMode?: "full" | "progressive";
  sectionScope?: string;
}) {
  const { t } = useI18n();
  // Phase 309: blok ```calc disembunyikan; token rumus interaktif menjadi fence/tautan yang dirender komponen khusus.
  const calc = useCalc();
  const prepared = prepareMarkdownText(
    transformCalcText(text, calc?.status ?? "unavailable", unitsByVariable(calc?.model ?? null)),
    webSources,
    images,
  );
  // Phase 202: daftar file bertitle untuk navigasi antarfile; pasangan sebelum/sesudah digabung TERAKHIR (sesudah
  // normalisasi lain) menjadi fence `code-compare`.
  const fileKey = JSON.stringify(collectTitledFiles(prepared));
  const files = useMemo(
    () => JSON.parse(fileKey) as ReturnType<typeof collectTitledFiles>,
    [fileKey],
  );
  const normalized = pairBeforeAfter(prepared);
  const components = useMemo<Components>(
    () => ({
      h2({ node, children, ...props }) {
        return (
          <ChatSectionHeading
            {...props}
            sectionKey={`${sectionScope}:${node?.position?.start.offset ?? -1}`}
          >
            {children}
          </ChatSectionHeading>
        );
      },
      a({ href, children }) {
        const boundValueId = valueIdFromHref(href);
        if (boundValueId) {
          // Teks tautan = teks cadangan dari token [[val:id|nilai]] ("…" berarti tanpa cadangan).
          const linkText = (Array.isArray(children) ? children : [children]).filter((part) => typeof part === "string").join("");
          return <BoundValue id={boundValueId} fallback={linkText === "…" ? "" : linkText} />;
        }
        const citeMatch = href?.match(/^#cite-(\d+)$/);
        const source = citeMatch
          ? findCitedSource(webSources ?? [], Number(citeMatch[1]))
          : undefined;
        if (citeMatch && source) {
          return (
            <a
              href={source.url}
              target="_blank"
              rel="noopener noreferrer"
              title={source.title}
              aria-label={`${citeMatch?.[1]}. ${source.title} (${source.domain})`}
              className="mx-0.5 inline-flex min-h-4 items-center gap-0.5 rounded border border-border bg-surface-2 px-1 py-0 align-middle text-caption leading-none font-semibold text-muted-foreground no-underline! transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-background"
            >
              <img src={source.favicon} alt="" className="size-2.5 shrink-0 rounded-sm" />
              <span className="max-w-[6rem] truncate">{source.domain}</span>
            </a>
          );
        }
        const external = href && !citeMatch ? parseLink(href) : null;
        if (external) {
          return (
            <InlineLink href={external.href} domain={external.domain} className="">
              {children}
            </InlineLink>
          );
        }
        return <a href={href}>{children}</a>;
      },
      code({ node, className, children, ...props }) {
        const mathKind = mathKindOf(className);
        if (mathKind) return <MathCode source={String(children ?? "")} display={mathKind === "display"} />;
        const language = parseFenceLanguage(className);
        const info = (node?.data as { meta?: string | null } | undefined)?.meta ?? undefined;
        const original = String(children ?? "");
        const raw = original.replace(/\n$/, "");
        if (language === "image-group") {
          return <ChatImageGallery images={images ?? []} />;
        }
        if (language === CALC_EQUATION_LANGUAGE) {
          return <InteractiveSolution ids={raw.trim().split(",").map((id) => id.trim()).filter(Boolean)} />;
        }
        const calloutMatch = language?.match(/^callout-(note|tip|warning|important|success)$/);
        if (calloutMatch) {
          return <ChatCallout type={calloutMatch[1]} text={raw} />;
        }
        const isMermaid =
          language?.toLowerCase() === "mermaid" || language?.toLowerCase() === "mmd";
        if (isMermaid && !streaming && raw.trim()) {
          return (
            <ChatArtifactDiagram
              artifact={{ title: t("bot.mermaidFenceTitle"), content: raw }}
              variant="inline"
            />
          );
        }
        if (language === "code-compare") {
          try {
            return <CodeCompare payload={JSON.parse(raw) as ComparePayload} files={files} />;
          } catch {
            return <CodeBlock language="text" code={raw} />;
          }
        }
        if (isBlockCode(language, original)) {
          return <CodeBlock language={language ?? ""} code={raw} info={info} files={files} />;
        }
        return (
          <code className="rounded bg-surface-2 px-1 py-0.5 font-mono text-inline" {...props}>
            {children}
          </code>
        );
      },
      pre({ children }) {
        return <>{children}</>;
      },
      table({ children }) {
        return (
          <div className="max-w-none overflow-x-auto rounded-lg border border-border-strong bg-[var(--code-bg)]">
            <table
              style={{ fontSize: CODE_TEXT_SIZE }}
              className="w-full border-collapse text-[var(--code-fg)] [&_a:not([title])]:text-[var(--code-fg)] [&_code]:bg-[var(--code-fg)]/15 [&_code]:text-[var(--code-fg)] [&_tbody_tr:last-child_td]:border-b-0"
            >
              {children}
            </table>
          </div>
        );
      },
      th({ children, style }) {
        return (
          <th
            style={{ ...style, background: CODE_HEADER_BG }}
            className="border-b border-[var(--code-fg)]/20 px-3 py-2 text-left font-semibold"
          >
            {children}
          </th>
        );
      },
      td({ children, style }) {
        const status = extractionStatusOf(children);
        if (status) {
          return (
            <td className="border-b border-[var(--code-fg)]/10 px-3 py-2 align-top">
              <span
                className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-footnote font-semibold uppercase tracking-wide ${EXTRACTION_STATUS_STYLES[status]}`}
              >
                {status}
              </span>
            </td>
          );
        }
        return (
          <td style={style} className="border-b border-[var(--code-fg)]/10 px-3 py-2 align-top">
            {children}
          </td>
        );
      },
    }),
    [t, webSources, images, streaming, files, sectionScope],
  );
  const blocks =
    streaming && renderMode === "progressive" ? splitStreamingMarkdown(normalized) : [normalized];
  let offset = 0;
  return (
    <div className={CHAT_CONTENT_CLASSES} data-chat-md="">
      {blocks.map((text) => {
        const key = offset;
        offset += text.length;
        return <MarkdownBlock key={key} text={text} components={components} />;
      })}
    </div>
  );
});

export function ChatBubble({
  role,
  children,
  error,
  hideLabel,
  source,
}: {
  role: "user" | "bot";
  children: ReactNode;
  error?: boolean;
  /** Segmen lanjutan dalam satu jawaban tidak mengulang label pengirim. */
  hideLabel?: boolean;
  source?: "local";
}) {
  const { t } = useI18n();
  if (role === "user") {
    return (
      <div className="flex justify-end">
        <div
          role={error ? "alert" : undefined}
          className="max-w-[88%] whitespace-pre-wrap break-words [overflow-wrap:anywhere] rounded-xl rounded-br-sm bg-primary px-4 py-3 text-headline text-primary-foreground md:max-w-[78%]"
        >
          {children}
        </div>
      </div>
    );
  }
  return (
    <div className="flex justify-start">
      <div
        role={error ? "alert" : undefined}
        className={`min-w-0 max-w-full rounded-lg rounded-bl-sm px-0 py-1.5 sm:px-2 ${
          error ? "bg-status-danger-bg text-destructive-text" : "bg-transparent"
        }`}
      >
        {!hideLabel && (
          <AiLabel
            variant={source === "local" ? "local" : "ai"}
            popover={source === "local" ? undefined : <AiExplainPopover />}
          />
        )}
        {children}
      </div>
    </div>
  );
}
