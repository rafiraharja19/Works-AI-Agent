import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * Sakelar nyala/mati (docs/design/apple-design.md §4). Tombol `role="switch"` dengan `aria-checked`; Space dan Enter mengubahnya
 * (perilaku bawaan tombol). Trek 36x20 px, target klik mengikuti baris pembungkus. Hanya token desain.
 */
type SwitchProps = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onChange" | "role"> & {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
};

export const Switch = React.forwardRef<HTMLButtonElement, SwitchProps>(({ checked, onCheckedChange, className, disabled, type = "button", ...props }, ref) => (
  <button
    ref={ref}
    type={type}
    role="switch"
    aria-checked={checked}
    disabled={disabled}
    data-state={checked ? "checked" : "unchecked"}
    onClick={() => onCheckedChange(!checked)}
    className={cn(
      "relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border border-transparent transition-colors duration-(--duration-fast) ease-(--ease-standard) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40",
      checked ? "bg-primary" : "bg-border-strong",
      className,
    )}
    {...props}
  >
    <span
      aria-hidden="true"
      className={cn("pointer-events-none block size-4 rounded-full bg-primary-foreground shadow-sm transition-transform duration-(--duration-fast) ease-(--ease-standard)", checked ? "translate-x-4" : "translate-x-0.5")}
    />
  </button>
));
Switch.displayName = "Switch";
