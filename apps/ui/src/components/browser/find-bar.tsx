import { ChevronDown, ChevronUp, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { IconButton } from "@/components/icon-button";

/**
 * Bilah Find (34.7): di DOM Works, di bawah bilah alamat (tidak menimpa view). Enter = berikutnya, Shift+Enter = sebelumnya, Esc = tutup.
 * `inFile` (34.18d): kotak mengambang di atas isi tab berkas.
 */
export function FindBar({ text, result, onText, onStep, onClose, inFile = false }: { text: string; result: { active: number; matches: number; truncated?: boolean }; onText: (text: string) => void; onStep: (forward: boolean) => void; onClose: () => void; inFile?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  return (
    <div
      role="search"
      data-browser-find={inFile ? undefined : ""}
      className={inFile ? "absolute top-2 right-4 z-(--z-raised) flex items-center gap-1 rounded-lg border-hairline-strong bg-surface p-1 shadow-popover" : "flex shrink-0 items-center gap-1 border-b-[0.5px] border-border bg-surface px-2 py-1"}
    >
      <input
        ref={ref}
        type="text"
        value={text}
        spellCheck={false}
        aria-label={inFile ? "Find in file" : "Find on page"}
        placeholder={inFile ? "Find in file" : "Find on page"}
        className={`${inFile ? "w-44" : "flex-1"} h-8 min-w-0 rounded-lg border-hairline bg-background px-2 text-body text-foreground outline-none placeholder:text-muted-foreground`}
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
      <span data-browser-find-count={inFile ? undefined : ""} aria-live="polite" className="min-w-16 text-center text-footnote tabular-nums text-muted-foreground">
        {!text ? "" : !inFile ? `${result.active} / ${result.matches}` : result.matches ? `${result.active} of ${result.matches}${result.truncated ? "+" : ""}` : "No results"}
      </span>
      <IconButton label={inFile ? "Previous result" : "Previous match"} size={32} variant="plain" disabled={!text} onClick={() => onStep(false)}>
        <ChevronUp className="icon-md" aria-hidden="true" />
      </IconButton>
      <IconButton label={inFile ? "Next result" : "Next match"} size={32} variant="plain" disabled={!text} onClick={() => onStep(true)}>
        <ChevronDown className="icon-md" aria-hidden="true" />
      </IconButton>
      <IconButton label={inFile ? "Close" : "Close find"} size={32} variant="plain" onClick={onClose}>
        <X className="icon-md" aria-hidden="true" />
      </IconButton>
    </div>
  );
}
