import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import type { Translate, TranslationKey } from "../i18n";

type AstNode = {
  type: string;
  depth?: number;
  value?: string;
  alt?: string;
  children?: AstNode[];
  position?: { start: { offset?: number }; end: { offset?: number } };
};
export type ResponseSection = {
  title: string;
  markdown: string;
  body: string;
  start: number;
  end: number;
};
export type SectionAction = "simple" | "deeper" | "diagram";
export const SECTION_CONTEXT_LIMIT = 800;
const parser = unified().use(remarkParse).use(remarkGfm).use(remarkMath);
const nodeText = (node: AstNode): string =>
  node.type === "html"
    ? ""
    : (node.value ?? node.alt ?? node.children?.map(nodeText).join("") ?? "");

/** Root H2 saja; fence/quote/list/math tidak menjadi batas bagian. H1 menutup bagian. */
export function extractResponseSections(markdown: string): ResponseSection[] {
  const root = parser.parse(markdown) as AstNode;
  const children = root.children ?? [];
  return children.flatMap((node, index) => {
    if (node.type !== "heading" || node.depth !== 2) return [];
    const start = node.position?.start.offset;
    const bodyStart = node.position?.end.offset;
    if (start === undefined || bodyStart === undefined) return [];
    const next = children
      .slice(index + 1)
      .find((item) => item.type === "heading" && (item.depth ?? 6) <= 2);
    const end = next?.position?.start.offset ?? markdown.length;
    return [
      {
        title: nodeText(node).trim(),
        markdown: markdown.slice(start, end).trimEnd(),
        body: markdown.slice(bodyStart, end).trim(),
        start,
        end,
      },
    ];
  });
}

/** Local AST offset -> bagian lengkap, termasuk Markdown lanjutan setelah visual v2. */
export function collectResponseSections(parts: Array<{ key: string; text: string }>) {
  let offset = 0;
  const ranges = parts.map((part) => {
    const range = { ...part, start: offset, end: offset + part.text.length };
    offset = range.end + 2;
    return range;
  });
  const markdown = parts.map((part) => part.text).join("\n\n");
  const sections = extractResponseSections(markdown);
  const byPosition = new Map<string, ResponseSection>();
  for (const section of sections) {
    const part = ranges.find((range) => section.start >= range.start && section.start < range.end);
    if (part) byPosition.set(`${part.key}:${section.start - part.start}`, section);
  }
  return { sections, byPosition, markdown };
}

function boundedText(text: string, limit: number): string {
  if (text.length <= limit) return text;
  let prefix = text.slice(0, limit - 1);
  if (/[\uD800-\uDBFF]$/.test(prefix)) prefix = prefix.slice(0, -1);
  return prefix.trimEnd() + "…";
}
const PROMPT_KEYS: Record<SectionAction, TranslationKey> = {
  simple: "bot.section.promptSimple",
  deeper: "bot.section.promptDeeper",
  diagram: "bot.section.promptDiagram",
};
export function buildSectionPrompt(
  section: ResponseSection,
  action: SectionAction,
  t: Translate,
): string {
  return t(PROMPT_KEYS[action], {
    title: JSON.stringify(boundedText(section.title, 200)),
    excerpt: boundedText(section.body, SECTION_CONTEXT_LIMIT),
  });
}

export function canUseSectionFollowup(guard: {
  enabled: boolean;
  pending: boolean;
  treeBusy?: boolean;
  treeStale?: boolean;
  activeQuestion?: unknown;
}): boolean {
  return (
    guard.enabled && !guard.pending && !guard.treeBusy && !guard.treeStale && !guard.activeQuestion
  );
}
export function isLongReadingAnswer(text: string, sectionCount: number): boolean {
  return text.trim().length >= 1200 || sectionCount >= 3;
}
