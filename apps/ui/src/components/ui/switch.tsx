import * as React from "react";
import type { ReactNode } from "react";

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
      "relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border border-transparent transition-colors duration-(--duration-fast) ease-(--ease-standard) disabled:cursor-not-allowed disabled:opacity-40",
      checked ? "bg-primary" : "bg-border-strong",
      className,
    )}
    {...props}
  >
    <span
      aria-hidden="true"
      className={cn("pointer-events-none block size-4 rounded-full bg-primary-foreground transition-transform duration-(--duration-fast) ease-(--ease-standard)", checked ? "translate-x-4" : "translate-x-0.5")}
    />
  </button>
));
Switch.displayName = "Switch";

/**
 * Baris pengaturan nyala/mati (14b.17): label di kiri (boleh berisi deskripsi satu-dua kalimat di bawahnya), `Switch` di kanan. Mengklik label
 * ikut mengubah sakelar; nama aksesibel diambil dari label (`aria-labelledby`) dan deskripsi dari `aria-describedby`.
 * Pakai ini untuk semua toggle fitur/saluran/aturan; kotak centang hanya untuk memilih butir dalam daftar dan pernyataan persetujuan.
 */
export function SwitchRow({ label, description, checked, onCheckedChange, disabled, className }: { label: ReactNode; description?: ReactNode; checked: boolean; onCheckedChange: (checked: boolean) => void; disabled?: boolean; className?: string }) {
  const uid = React.useId();
  return (
    <div className={cn("flex min-h-8 items-start justify-between gap-4 py-1", disabled && "opacity-60", className)}>
      <div className="min-w-0">
        <label id={`${uid}-label`} htmlFor={`${uid}-switch`} className={cn("block text-body text-foreground", disabled ? "cursor-not-allowed" : "cursor-pointer")}>
          {label}
        </label>
        {description ? (
          <p id={`${uid}-desc`} className="text-footnote text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      <Switch
        id={`${uid}-switch`}
        className="mt-0.5"
        checked={checked}
        disabled={disabled}
        onCheckedChange={onCheckedChange}
        aria-labelledby={`${uid}-label`}
        aria-describedby={description ? `${uid}-desc` : undefined}
      />
    </div>
  );
}
