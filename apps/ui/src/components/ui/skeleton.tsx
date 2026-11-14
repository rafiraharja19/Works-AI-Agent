import { cn } from "@/lib/utils";

/** Bilah pemuatan (L0.4): `--surface-0` (token `surface-2`) berdenyut 1,2 dtk; denyut mati saat reduced motion. Atur lebar/tinggi lewat `className`. */
export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden="true" data-skeleton className={cn("block h-[9px] rounded-[5px] bg-surface-2 motion-safe:animate-[pulse_1.2s_ease-in-out_infinite]", className)} />;
}
