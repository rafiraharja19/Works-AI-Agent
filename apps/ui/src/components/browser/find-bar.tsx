import { ChevronDown, ChevronUp, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { IconButton } from "@/components/icon-button";

/** Bilah Find (34.7): di DOM Works, di bawah bilah alamat (tidak menimpa view). Enter = berikutnya, Shift+Enter = sebelumnya, Esc = tutup. */
export function FindBar({ text, result, onText, onStep, onClose }: { text: string; result: { active: number; matches: number }; onText: (text: string) => void; onStep: (forward: boolean) => void; onClose: () => void }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  return (
    <div role="search" data-browser-find="" className="flex shrink-0 items-center gap-1 border-b-[0.5px] border-border bg-surface px-2 py-1">
      <input
        ref={ref}
        type="text"
        value={text}
        spellCheck={false}
        aria-label="Find on page"
        placeholder="Find on page"
        className="h-8 min-w-0 flex-1 rounded-lg border-hairline bg-background px-2 text-body text-foreground outline-none placeholder:text-muted-foreground"
        onChange={(event) => onText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onClose();
          } else if (event.key === "Enter") {
            event.preventDefault();
            onStep(!event.shiftKey);
          }
        }}
      />
      <span data-browser-find-count="" aria-live="polite" className="min-w-16 text-center text-footnote tabular-nums text-muted-foreground">
        {text ? `${result.active} / ${result.matches}` : ""}
      </span>
      <IconButton label="Previous match" size={32} variant="plain" disabled={!text} onClick={() => onStep(false)}>
        <ChevronUp className="icon-md" aria-hidden="true" />
      </IconButton>
      <IconButton label="Next match" size={32} variant="plain" disabled={!text} onClick={() => onStep(true)}>
        <ChevronDown className="icon-md" aria-hidden="true" />
      </IconButton>
      <IconButton label="Close find" size={32} variant="plain" onClick={onClose}>
        <X className="icon-md" aria-hidden="true" />
      </IconButton>
    </div>
  );
}
