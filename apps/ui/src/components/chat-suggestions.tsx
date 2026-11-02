import { useState } from "react";
import { Pencil, Sparkles, X } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import type { FileSuggestion } from "@/lib/chat-store";
import { UnstyledButton } from "@/components/ui/unstyled";

/**
 * Floating dark suggestion card shown after a file has been analysed.
 * Numbered items, a free-text "Something else" row and a small Skip button.
 */
export function ChatSuggestionChips({
  suggestions,
  note,
  fileName,
  disabled,
  onPick,
}: {
  suggestions: FileSuggestion[];
  note?: string;
  fileName?: string;
  disabled?: boolean;
  onPick: (label: string) => void;
}) {
  const { t } = useI18n();
  const [dismissed, setDismissed] = useState(false);
  const [custom, setCustom] = useState<string | null>(null);

  if (dismissed || (suggestions.length === 0 && !note)) return null;

  const items = suggestions.slice(0, 4);

  return (
    <div className="ask-surface rounded-2xl border border-emphasis bg-composer p-3 text-composer-foreground shadow-popover">
      <div className="flex items-center gap-2">
        <Sparkles className="size-4 text-send" aria-hidden />
        <p className="min-w-0 flex-1 truncate text-footnote font-semibold">
          {t("bot.suggestTitle", { name: fileName ?? "file" })}
        </p>
        <UnstyledButton
          type="button"
          onClick={() => setDismissed(true)}
          aria-label={t("bot.suggestClose")}
          className="inline-flex size-9 items-center justify-center rounded-lg text-composer-muted transition-colors hover:bg-composer-foreground/10 hover:text-composer-foreground"
        >
          <X className="icon-sm" aria-hidden />
        </UnstyledButton>
      </div>

      <ul className="mt-2 space-y-1.5">
        {items.map((s, i) => (
          <li key={`${s.action}-${s.label}`}>
            <UnstyledButton
              type="button"
              disabled={disabled}
              onClick={() => onPick(s.label)}
              className="flex min-h-10 w-full items-center gap-2.5 rounded-xl border border-emphasis bg-background/40 px-2.5 py-2 text-left text-footnote transition-colors hover:border-accent hover:bg-composer-foreground/10 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-send text-footnote font-semibold text-send-foreground">
                {i + 1}
              </span>
              <span className="min-w-0 flex-1">{s.label}</span>
            </UnstyledButton>
          </li>
        ))}

        <li>
          {custom === null ? (
            <UnstyledButton
              type="button"
              disabled={disabled}
              onClick={() => setCustom("")}
              className="flex min-h-10 w-full items-center gap-2.5 rounded-xl border border-emphasis bg-background/40 px-2.5 py-2 text-left text-footnote transition-colors hover:border-accent hover:bg-composer-foreground/10 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-composer-foreground/10">
                <Pencil className="icon-sm" aria-hidden />
              </span>
              <span>{t("bot.suggestOther")}</span>
            </UnstyledButton>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const value = custom.trim();
                if (!value) return;
                setCustom(null);
                onPick(value);
              }}
              className="flex items-center gap-2"
            >
              <input
                autoFocus
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
                placeholder={t("bot.suggestOtherPh")}
                aria-label={t("bot.suggestOther")}
                className="min-h-10 min-w-0 flex-1 rounded-xl bg-composer-foreground/10 px-2.5 py-2 text-footnote focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent placeholder:text-composer-muted"
              />
              <UnstyledButton
                type="submit"
                disabled={disabled || !custom.trim()}
                className="min-h-9 rounded-xl bg-send px-3 py-2 text-footnote font-semibold text-send-foreground disabled:cursor-not-allowed disabled:border disabled:border-emphasis disabled:bg-[var(--disabled-bg)] disabled:text-[var(--disabled-fg)]"
              >
                {t("bot.send")}
              </UnstyledButton>
            </form>
          )}
        </li>
      </ul>

      {note && <p className="mt-2 text-footnote text-composer-muted">{note}</p>}

      <div className="mt-2 flex justify-end">
        <UnstyledButton
          type="button"
          onClick={() => setDismissed(true)}
          className="min-h-9 rounded-lg px-3 py-1 text-footnote text-composer-muted transition-colors hover:bg-composer-foreground/10"
        >
          {t("bot.suggestSkip")}
        </UnstyledButton>
      </div>
    </div>
  );
}
