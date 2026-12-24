import type { ReactNode, Ref } from "react";

/** Pembungkus isi halaman Tasks/Knowledge (11.2t0): area gulir, lebar 768, dan skala teks halaman (`.page-scale`, P12). */
export function PageShell({ children, scrollRef, onScroll }: { children: ReactNode; /** Untuk memulihkan posisi gulir (N-9). */ scrollRef?: Ref<HTMLDivElement>; onScroll?: (scrollTop: number) => void }) {
  return (
    <div ref={scrollRef} onScroll={onScroll ? (event) => onScroll(event.currentTarget.scrollTop) : undefined} className="min-h-0 flex-1 overflow-y-auto bg-grouped">
      <div className="page-scale mx-auto w-full max-w-3xl px-3 py-4 sm:px-4 sm:py-6">{children}</div>
    </div>
  );
}
