import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Kelompok tombol sebaris (Fase 29.1): tombol bersebelahan berbagi sudut; hanya tepi luar yang bulat. Anak berupa Button/IconButton
 * dengan skala yang sama. `role="group"` butuh `aria-label` supaya pembaca layar menyebut kelompoknya.
 */
export const ButtonGroup = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement> & { "aria-label": string }>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      role="group"
      className={cn("inline-flex items-center [&>*:not(:first-child)]:rounded-l-none [&>*:not(:first-child)]:-ml-px [&>*:not(:last-child)]:rounded-r-none", className)}
      {...props}
    />
  ),
);
ButtonGroup.displayName = "ButtonGroup";
