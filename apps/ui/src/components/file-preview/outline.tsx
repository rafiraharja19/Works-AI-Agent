/** Daftar isi Preview Markdown (34.18d): dibaca dari judul yang dirender, jadi tanda `#` di blok kode tidak ikut. */
import { useLayoutEffect, useState, type RefObject } from "react";
import { X } from "lucide-react";
import { IconButton } from "@/components/icon-button";
import { Button } from "@/components/ui/button";

const INDENT: Record<string, string> = { H1: "pl-2", H2: "pl-5.5", H3: "pl-9" };

export function Outline({ root, onClose }: { root: RefObject<HTMLElement | null>; onClose: () => void }) {
  const [headings, setHeadings] = useState<HTMLElement[]>([]);
  useLayoutEffect(() => {
    const element = root.current;
    if (!element) return;
    const collect = () => setHeadings([...element.querySelectorAll<HTMLElement>("[data-chat-md] :is(h1,h2,h3)")]);
    collect();
    const observer = new MutationObserver(collect);
    observer.observe(element, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [root]);

  return (
    <nav
      aria-label="Outline"
      className="w-55 shrink-0 overflow-auto border-l border-border bg-background p-2 @max-[760px]:absolute @max-[760px]:inset-y-0 @max-[760px]:right-0 @max-[760px]:z-(--z-raised) @max-[760px]:shadow-popover"
    >
      <div className="flex items-center pl-2">
        <span className="flex-1 text-footnote font-semibold text-muted-foreground">Outline</span>
        <IconButton label="Close outline" size={28} onClick={onClose}>
          <X className="icon-sm" aria-hidden="true" />
        </IconButton>
      </div>
      {headings.length === 0 && <p className="px-2 text-footnote text-muted-foreground">No headings.</p>}
      <ul>
        {headings.map((heading, index) => (
          <li key={index}>
            <Button
              variant="plain"
              size={28}
              className={`h-auto min-h-7 w-full justify-start py-1 text-left font-normal whitespace-normal ${INDENT[heading.tagName]}`}
              onClick={() => heading.scrollIntoView?.({ block: "start" })}
            >
              <span className="min-w-0 break-words">{heading.textContent}</span>
            </Button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
