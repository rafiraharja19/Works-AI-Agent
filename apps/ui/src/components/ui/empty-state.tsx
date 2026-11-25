import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Keadaan kosong (works-design.md §8 dan Lampiran A A6, L0.4 gaya A): ubin 30 px berisi ikon, satu kalimat 13 px, dan paling banyak satu aksi; `title` opsional (h3 15 px) di antara ikon dan kalimat. Bukan kotak putus-putus. */
export function EmptyState({ icon: Icon, title, children, action, className }: { icon: LucideIcon; title?: string; children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center gap-2 px-3 py-8 text-center", className)}>
      <span data-empty-tile className="inline-flex size-[30px] items-center justify-center rounded-lg bg-surface text-muted-foreground">
        <Icon className="size-[17px]" aria-hidden="true" />
      </span>
      {title ? <h3 className="text-headline font-semibold text-foreground">{title}</h3> : null}
      <p className="max-w-80 text-footnote text-muted-foreground">{children}</p>
      {action ? <div className="mt-0.5">{action}</div> : null}
    </div>
  );
}
