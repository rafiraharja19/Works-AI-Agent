import type { ChatMessage } from "@/lib/chat-store";
import { describeCodeBlock, normalizeCodeLanguage } from "@/lib/code-block-meta";
import { getActionPromptTranslations, type TranslationKey } from "@/lib/i18n";

export type MessageSignals = {
  hasDiagram: boolean;
  hasCode: boolean;
  hasTable: boolean;
  hasWebSources: boolean;
  charCount: number;
  headingCount: number;
  listItemCount: number;
  hasExampleWords: boolean;
};

export type ActionChip = {
  id: "explainCode" | "visualizeTable" | "diagram" | "simplify" | "example" | "otherSources";
  labelKey: TranslationKey;
  promptKey: TranslationKey;
  icon: "code" | "table" | "diagram" | "simplify" | "example" | "sources";
};

export const ACTION_THRESHOLDS = {
  diagramChars: 500,
  diagramMinChars: 300,
  diagramListItems: 3,
  simplifyChars: 900,
  simplifyMinChars: 400,
  simplifyHeadings: 2,
  simplifyListItems: 8,
  exampleChars: 300,
} as const;

export const ACTION_CHIPS: readonly ActionChip[] = [
  {
    id: "explainCode",
    labelKey: "bot.followUpExplainCode",
    promptKey: "bot.followUpExplainCodePrompt",
    icon: "code",
  },
  {
    id: "visualizeTable",
    labelKey: "bot.followUpVisualizeTable",
    promptKey: "bot.followUpVisualizeTablePrompt",
    icon: "table",
  },
  {
    id: "diagram",
    labelKey: "bot.followUpDiagram",
    promptKey: "bot.followUpDiagramPrompt",
    icon: "diagram",
  },
  {
    id: "simplify",
    labelKey: "bot.followUpSimpler",
    promptKey: "bot.followUpSimplerPrompt",
    icon: "simplify",
  },
  {
    id: "example",
    labelKey: "bot.followUpExample",
    promptKey: "bot.followUpExamplePrompt",
    icon: "example",
  },
  {
    id: "otherSources",
    labelKey: "bot.followUpOtherSources",
    promptKey: "bot.followUpOtherSourcesPrompt",
    icon: "sources",
  },
];

/** Exact matching untuk prompt terpakai; tidak bergantung bahasa UI atau state sesi. */
export function normalizeUsedPrompt(text: string): string {
  return text.trim().toLowerCase();
}

export function analyzeMessageSignals(
  message: ChatMessage,
  displayedText?: string,
): MessageSignals {
  const text = displayedText ?? message.text;
  let hasDiagram = false;
  let hasCode = false;
  const fences = /```([^\n`]*)\r?\n([\s\S]*?)```/g;
  const prose = text.replace(fences, (_match, language: string, code: string) => {
    // Metadata yang ada mengklasifikasikan Mermaid sebagai code: khususkan diagram di sini.
    if (normalizeCodeLanguage(language) === "mermaid") hasDiagram = true;
    else {
      const { kind } = describeCodeBlock(language, code);
      if (kind === "diagram") hasDiagram = true;
      if (kind === "code") hasCode = true;
    }
    return "";
  });
  const segmentTypes = new Set(message.segments?.map((segment) => segment.type));
  const artifactTypes = new Set(message.artifacts?.map((artifact) => artifact.type));
  const table = /^\s*\|?\s*:?-{3,}:?\s*\|(?:\s*:?-{3,}:?\s*\|?)+\s*$/m;
  return {
    hasDiagram:
      hasDiagram ||
      segmentTypes.has("diagram") ||
      segmentTypes.has("chart") ||
      artifactTypes.has("diagram") ||
      artifactTypes.has("chart") ||
      artifactTypes.has("parametric-chart"),
    hasCode,
    hasTable: table.test(prose) || segmentTypes.has("table") || artifactTypes.has("table"),
    hasWebSources: Boolean(message.webSources?.length),
    charCount: text.trim().length,
    headingCount: (prose.match(/^\s{0,3}#{1,6}\s+\S/gm) ?? []).length,
    listItemCount: (prose.match(/^\s*(?:[-*+]\s+|\d+[.)]\s+)\S/gm) ?? []).length,
    hasExampleWords: /\b(?:contoh|misalnya|example|for\s+example)\b/i.test(text),
  };
}

export function computeActionChips(
  signals: MessageSignals,
  usedPrompts: Set<string>,
): ActionChip[] {
  const s = signals;
  const threshold = ACTION_THRESHOLDS;
  const eligible: Record<ActionChip["id"], boolean> = {
    explainCode: s.hasCode,
    visualizeTable: s.hasTable && !s.hasDiagram,
    diagram:
      !s.hasDiagram &&
      !s.hasCode &&
      s.charCount >= threshold.diagramMinChars &&
      (s.charCount >= threshold.diagramChars || s.listItemCount >= threshold.diagramListItems),
    simplify:
      s.charCount >= threshold.simplifyMinChars &&
      (s.charCount >= threshold.simplifyChars ||
        s.headingCount >= threshold.simplifyHeadings ||
        s.listItemCount >= threshold.simplifyListItems),
    example: !s.hasExampleWords && s.charCount >= threshold.exampleChars && !s.hasCode,
    otherSources: s.hasWebSources,
  };
  const used = new Set([...usedPrompts].map(normalizeUsedPrompt));
  return ACTION_CHIPS.filter(
    (chip) =>
      eligible[chip.id] &&
      !getActionPromptTranslations(chip.promptKey).some((prompt) =>
        used.has(normalizeUsedPrompt(prompt)),
      ),
  );
}

export function collectUsedPrompts(messages: ChatMessage[]): Set<string> {
  const used = new Set<string>();
  for (const message of messages) {
    if (message.role !== "user") continue;
    used.add(message.text);
    used.add(normalizeUsedPrompt(message.text));
  }
  return used;
}
