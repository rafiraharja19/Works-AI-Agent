import { useI18n } from "@/lib/i18n";
import { useEffect, useId, useRef, useState } from "react";
import {
  ChartNoAxesCombined,
  Code2,
  CornerDownRight,
  GitFork,
  Lightbulb,
  ListFilter,
  Search,
  type LucideIcon,
} from "lucide-react";
import type { ChatMessage } from "@/lib/chat-store";
import {
  analyzeMessageSignals,
  computeActionChips,
  type ActionChip,
} from "@/lib/follow-up-chip-rules";
import { composeChips } from "@/lib/follow-up-chip-compose";
import { UnstyledButton } from "@/components/ui/unstyled";

const ACTION_ICONS: Record<ActionChip["icon"], LucideIcon> = {
  code: Code2,
  table: ChartNoAxesCombined,
  diagram: GitFork,
  simplify: ListFilter,
  example: Lightbulb,
  sources: Search,
};

const CHIP_STYLES = `
  @keyframes follow-up-chip-enter { from { opacity: 0; } to { opacity: 1; } }
  .follow-up-chips .chip-enter { animation: follow-up-chip-enter var(--duration-fast) var(--ease-standard) both; }
  .follow-up-chips .chip-topics { transition: height var(--duration-fast) var(--ease-standard); }
  @media (prefers-reduced-motion: reduce) {
    .follow-up-chips .chip-enter { animation: none !important; }
    .follow-up-chips .chip-topics, .follow-up-chips button { transition: none !important; }
  }
  @media (forced-colors: active) {
    .follow-up-chips button { color: ButtonText; forced-color-adjust: auto; }
    .follow-up-chips [data-chip-kind="action"] { border-color: ButtonText; }
    .follow-up-chips button:focus-visible { outline: 2px solid Highlight; }
  }
`;

export function ChatFollowUpChips({
  disabled,
  onPick,
  message,
  displayedText,
  usedPrompts,
  showingLatest = true,
}: {
  disabled: boolean;
  onPick: (prompt: string) => void;
  message: ChatMessage;
  displayedText?: string;
  usedPrompts: Set<string>;
  showingLatest?: boolean;
}) {
  const { t } = useI18n();

  const actions = computeActionChips(analyzeMessageSignals(message, displayedText), usedPrompts);
  const chips = composeChips({
    topics: showingLatest ? message.followUps : undefined,
    state: showingLatest ? message.followUpsState : "none",
    actions,
    usedPrompts,
  });
  const [expanded, setExpanded] = useState(false);
  const groupId = useId();
  const topics = chips.filter((chip) => chip.kind === "topic");
  const actionChips = chips.filter((chip) => chip.kind === "action");
  const visibleTopics = expanded ? topics : topics.slice(0, 3);
  const visibleActions = expanded ? actionChips : actionChips.slice(0, 4);
  const hiddenCount = Math.max(0, topics.length - 3) + Math.max(0, actionChips.length - 4);
  const waiting = showingLatest && message.followUpsState === "waiting";
  const topicsRef = useRef<HTMLDivElement>(null);
  const [topicsHeight, setTopicsHeight] = useState(waiting || topics.length > 0 ? 44 : 0);
  useEffect(() => {
    const element = topicsRef.current;
    if (!element) return;
    const measure = () =>
      setTopicsHeight(visibleTopics.length > 0 ? element.scrollHeight : waiting ? 44 : 0);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [visibleTopics.length, waiting]);
  if (chips.length === 0) return null;

  return (
    <div
      className="follow-up-chips min-w-0 max-w-full space-y-1 pl-1"
      role="group"
      aria-label={t("bot.followUpGroupLabel")}
    >
      <style>{CHIP_STYLES}</style>
      <div className="chip-topics overflow-hidden" style={{ height: topicsHeight }}>
        <div
          ref={topicsRef}
          id={`${groupId}-topics`}
          className="flex min-w-0 flex-wrap gap-x-4 gap-y-0 px-1 py-1"
        >
          {visibleTopics.map((chip) => (
            <UnstyledButton
              key={chip.id}
              type="button"
              data-chip-kind="topic"
              data-chip-id={chip.id}
              disabled={disabled}
              onClick={() => onPick(chip.label)}
              className="chip-enter group/chip inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-sm border-0 bg-transparent py-1 text-left text-body leading-5 text-foreground/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
            >
              <CornerDownRight className="icon-sm shrink-0" aria-hidden="true" />
              <span className="min-w-0 break-words whitespace-normal underline decoration-foreground/40 underline-offset-4 group-hover/chip:decoration-foreground">
                {chip.label}
              </span>
            </UnstyledButton>
          ))}
        </div>
      </div>
      <div id={`${groupId}-actions`} className="flex min-w-0 flex-wrap items-center gap-1.5">
        {visibleActions.map((chip) => {
          const Icon = ACTION_ICONS[chip.action.icon];
          return (
            <UnstyledButton
              key={chip.id}
              type="button"
              data-chip-kind="action"
              data-chip-id={chip.id}
              disabled={disabled}
              onClick={() => onPick(t(chip.action.promptKey))}
              className="chip-enter inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-full border border-border/50 bg-surface-2/20 px-2.5 py-1 text-left text-footnote leading-4 text-foreground/80 transition-colors hover:bg-surface-2/50 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Icon className="icon-sm shrink-0" aria-hidden="true" />
              <span className="min-w-0 break-words whitespace-normal">
                {t(chip.action.labelKey)}
              </span>
            </UnstyledButton>
          );
        })}
        {hiddenCount > 0 && (
          <UnstyledButton
            type="button"
            data-chip-more
            disabled={disabled}
            aria-expanded={expanded}
            aria-controls={`${groupId}-topics ${groupId}-actions`}
            aria-label={t(expanded ? "bot.followUpCollapseLabel" : "bot.followUpMoreLabel", {
              n: hiddenCount,
            })}
            onClick={() => setExpanded((value) => !value)}
            className="min-h-9 max-w-full rounded-sm px-2 py-1 text-footnote text-foreground/80 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
          >
            {t(expanded ? "bot.followUpLess" : "bot.followUpMore", { n: hiddenCount })}
          </UnstyledButton>
        )}
      </div>
    </div>
  );
}
