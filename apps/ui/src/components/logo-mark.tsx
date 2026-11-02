import { cn } from "@/lib/utils";

/** Lencana W (mockup `sidebar`): kotak biru bersudut membulat dengan huruf W putih; dipakai di header sidebar dan rail. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cn("inline-flex size-6 shrink-0 items-center justify-center rounded-md bg-primary text-footnote font-semibold text-primary-foreground", className)}>
      W
    </span>
  );
}
