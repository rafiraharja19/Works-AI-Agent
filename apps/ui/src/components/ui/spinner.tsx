import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

/** Indikator memuat (works-design.md §8 dan Lampiran A A6): `role="status"` dengan teks; pengganti teks "Loading…" polos. */
export function Spinner({ label = "Loading…", className }: { label?: string; className?: string }) {
  return (
    <span role="status" className={cn("inline-flex items-center gap-2 text-body text-muted-foreground", className)}>
      <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden="true" />
      {label}
    </span>
  );
}
