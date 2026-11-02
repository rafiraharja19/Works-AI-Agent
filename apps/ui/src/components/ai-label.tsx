import { useCallback, useRef, useState, type ReactNode } from "react";
import { Search, Sparkles } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { AiExplainPopover } from "@/components/ai-explain-popover";
import { useI18n } from "@/lib/i18n";
import { UnstyledButton } from "@/components/ui/unstyled";

type AiLabelProps = { variant: "ai" | "local"; popover?: ReactNode };

export function AiLabel({ variant, popover }: AiLabelProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const setTriggerRef = useCallback((element: HTMLButtonElement | null) => {
    triggerRef.current = element;
  }, []);
  const isAi = variant === "ai";
  const label = isAi ? t("bot.aiLabel") : t("bot.localSearchLabel");
  const contents = (
    <>
      {isAi ? (
        <Sparkles className="icon-sm" aria-hidden="true" />
      ) : (
        <Search className="icon-sm" aria-hidden="true" />
      )}
      {label}
    </>
  );
  const className =
    "inline-flex items-center gap-1 rounded-full border border-border bg-accent/10 px-2 py-1 text-footnote font-semibold text-foreground";

  const popoverContent = popover ?? (isAi ? <AiExplainPopover /> : undefined);
  if (!popoverContent) return <span className={className}>{contents}</span>;

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (!nextOpen && open) triggerRef.current?.focus();
  };

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <UnstyledButton ref={setTriggerRef} type="button" className={className} aria-label={label}>
          {contents}
        </UnstyledButton>
      </PopoverTrigger>
      <PopoverContent className="max-w-[calc(100vw-2rem)] break-words">{popoverContent}</PopoverContent>
    </Popover>
  );
}
