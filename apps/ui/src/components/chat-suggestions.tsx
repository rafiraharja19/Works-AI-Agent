import { useRef, useState } from "react";
import { Pencil, Sparkles, X } from "lucide-react";
import type { FileSuggestion } from "@/lib/chat-store";
import { IconButton } from "@/components/icon-button";
import { Button } from "@/components/ui/button";
import { UnstyledButton } from "@/components/ui/unstyled";

const ROW =
  "flex w-full items-center gap-2.5 border-t border-border px-3.5 py-2.25 text-left text-body transition-colors duration-(--duration-fast) ease-(--ease-standard) hover:bg-surface focus-visible:bg-surface data-[active]:bg-surface disabled:cursor-not-allowed disabled:opacity-50";
const KEY = "flex size-5 shrink-0 items-center justify-center rounded-item bg-surface-2 font-mono text-footnote";

/**
 * Suggestion popover shown above the composer after a file has been analysed (mockup tab 24).
 * Numbered rows (click, 1-4, or arrows + Enter), a free-text "Something else" row and a plain Skip.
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
  const [dismissed, setDismissed] = useState(false);
  const [custom, setCustom] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const rows = useRef<(HTMLButtonElement | null)[]>([]);

  if (dismissed || (suggestions.length === 0 && !note)) return null;

  const items = suggestions.slice(0, 4);
  // Rows reachable by arrows: the suggestions plus the "Something else" row (gone while its input is open).
  const count = items.length + (custom === null ? 1 : 0);

  const pick = (i: number) => {
    if (disabled) return;
    if (i < items.length) onPick(items[i].label);
    else setCustom("");
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = (active + (e.key === "ArrowDown" ? 1 : count - 1)) % count;
      setActive(next);
      rows.current[next]?.focus();
    } else if (e.key === "Enter" && e.target === e.currentTarget) {
      e.preventDefault();
      pick(active);
    } else if (/^[1-4]$/.test(e.key) && Number(e.key) <= items.length) {
      e.preventDefault();
      pick(Number(e.key) - 1);
    }
  };

  return (
    <div
      role="dialog"
      aria-label="Suggestions"
      tabIndex={-1}
      onKeyDown={onKeyDown}
      className="overflow-hidden rounded-xl border border-border-strong bg-background text-foreground shadow-popover"
    >
      <div className="flex items-center gap-2 py-2 pl-3.5 pr-2">
        <Sparkles className="icon-md text-muted-foreground" aria-hidden />
        <p className="min-w-0 flex-1 truncate text-callout font-semibold">{`Suggestions for ${fileName ?? "file"}`}</p>
        <IconButton label="Close suggestions" size="sm" onClick={() => setDismissed(true)}>
          <X aria-hidden />
        </IconButton>
      </div>

      <ul>
        {items.map((s, i) => (
          <li key={`${s.action}-${s.label}`}>
            <UnstyledButton
              type="button"
              ref={(el) => {
                rows.current[i] = el;
              }}
              disabled={disabled}
              onClick={() => pick(i)}
              onFocus={() => setActive(i)}
              data-active={active === i || undefined}
              className={ROW}
            >
              <kbd className={KEY}>{i + 1}</kbd>
              <span className="min-w-0 flex-1">{s.label}</span>
            </UnstyledButton>
          </li>
        ))}

        <li>
          {custom === null ? (
            <UnstyledButton
              type="button"
              ref={(el) => {
                rows.current[items.length] = el;
              }}
              disabled={disabled}
              onClick={() => pick(items.length)}
              onFocus={() => setActive(items.length)}
              data-active={active === items.length || undefined}
              className={ROW}
            >
              <span className={KEY}>
                <Pencil className="icon-sm" aria-hidden />
              </span>
              <span className="flex-1 text-muted-foreground">Something else</span>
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
              className="flex items-center gap-2.5 border-t border-border px-3.5 py-2.25"
            >
              <span className={KEY}>
                <Pencil className="icon-sm" aria-hidden />
              </span>
              <input
                autoFocus
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
                placeholder="Type your own instruction…"
                aria-label="Something else"
                className="h-8.5 min-w-0 flex-1 rounded-control border border-border-control bg-background px-2.5 text-body placeholder:text-muted-foreground focus-visible:border-muted-foreground"
              />
              <Button type="submit" variant="primary" size="sm" disabled={disabled || !custom.trim()}>
                Send
              </Button>
            </form>
          )}
        </li>
      </ul>

      {note && <p className="border-t border-border px-3.5 py-2 text-footnote text-muted-foreground">{note}</p>}

      <div className="flex items-center gap-2 border-t border-border px-3.5 py-2">
        <small className="flex-1 text-footnote text-muted-foreground">↑↓ to move · Enter to pick</small>
        <Button variant="plain" size="sm" onClick={() => setDismissed(true)}>
          Skip
        </Button>
      </div>
    </div>
  );
}
