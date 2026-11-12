import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Keadaan kosong (apple-design §6): ikon, satu kalimat, dan paling banyak satu aksi. Bukan kotak putus-putus berisi teks. */
export function EmptyState({ icon: Icon, children, action, className }: { icon: LucideIcon; children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center gap-2 px-3 py-8 text-center", className)}>
      <Icon className="size-5 text-muted-foreground" aria-hidden="true" />
      <p className="max-w-prose text-body text-muted-foreground">{children}</p>
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}
