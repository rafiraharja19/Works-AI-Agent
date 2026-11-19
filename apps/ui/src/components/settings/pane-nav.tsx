import { UnstyledButton } from "@/components/ui/unstyled";
import { useEffect, useState, type RefObject } from "react";

const MIN_CARDS = 3; // 14g: navigasi hanya untuk pane panjang

/** Lencana "New" berlaku selama satu rilis (S-17): hanya saat versi aplikasi (mayor.minor) sama dengan rilis `newIn`. Versi tak diketahui = tanpa lencana. */
export function isNewIn(newIn: string | undefined, version: string | undefined): boolean {
  return Boolean(newIn && version && version.split(".").slice(0, 2).join(".") === newIn);
}

/** Gulir `box` sendiri (bukan scrollIntoView, yang ikut menggeser dialog induk) sampai `el` terlihat penuh, dengan jarak 8 px. */
export function revealInScroller(box: HTMLElement, el: HTMLElement): void {
  const b = box.getBoundingClientRect();
  const e = el.getBoundingClientRect();
  const gap = 8;
  if (e.left < b.left + gap) box.scrollLeft += e.left - b.left - gap;
  else if (e.right > b.right - gap) box.scrollLeft += e.right - b.right + gap;
  if (e.top < b.top + gap) box.scrollTop += e.top - b.top - gap;
  else if (e.bottom > b.bottom - gap) box.scrollTop += e.bottom - b.bottom + gap;
}

/** Judul kartu (`PaneCard`) yang kini ada di isi pane, sesuai urutan tampil. */
function cardTitles(root: HTMLElement): string[] {
  return [...root.querySelectorAll<HTMLElement>("section > header > h2")].map((h) => h.textContent?.trim() ?? "").filter(Boolean);
}

/** Navigasi dalam pane panjang (14g): satu tombol per kartu, gulir ke kartunya. Tampil bila ≥ 3 kartu. */
export function PaneNav({ body, paneId }: { body: RefObject<HTMLElement | null>; paneId: string }) {
  const [titles, setTitles] = useState<string[]>([]);

  useEffect(() => {
    const root = body.current;
    if (!root) return;
    const read = () => setTitles((prev) => {
      const next = cardTitles(root);
      return prev.length === next.length && prev.every((title, i) => title === next[i]) ? prev : next;
    });
    read();
    const observer = new MutationObserver(read);
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [body, paneId]);

  if (titles.length < MIN_CARDS) return null;

  const go = (title: string) => {
    const root = body.current;
    const heading = root ? [...root.querySelectorAll<HTMLElement>("section > header > h2")].find((el) => el.textContent?.trim() === title) : undefined;
    const card = heading?.closest("section");
    if (!root || !card) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const bar = root.querySelector<HTMLElement>("[data-pane-nav]");
    // Gulir `root` sendiri: scrollIntoView ikut menggeser dialog induk yang overflow-hidden.
    const top = card.getBoundingClientRect().top - root.getBoundingClientRect().top + root.scrollTop - (bar?.offsetHeight ?? 0) - 8;
    root.scrollTo?.({ top: Math.max(0, top), behavior: reduced ? "auto" : "smooth" });
  };

  return (
    <nav aria-label="On this pane" data-pane-nav className="sticky -top-4 z-(--z-raised) -mx-5 -mt-4 mb-3 flex flex-wrap gap-1.5 border-b-[0.5px] border-border bg-grouped px-5 py-2">
      {titles.map((title) => (
        <UnstyledButton
          key={title}
          type="button"
          onClick={() => go(title)}
          className="cursor-pointer rounded-md px-2 py-1 text-footnote text-muted-foreground hover:bg-surface-2 hover:text-foreground"
        >
          {title}
        </UnstyledButton>
      ))}
    </nav>
  );
}
