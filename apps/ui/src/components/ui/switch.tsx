import * as React from "react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Sakelar nyala/mati (docs/design/works-design.md §8 dan Lampiran A A4; acuan `.tg` di mockup-14b-spec/settings.md). Tombol `role="switch"` dengan
 * `aria-checked`; Space dan Enter mengubahnya (perilaku bawaan tombol). `size="default"` 32x18 (knob 14, inset 2px);
 * `size="sm"` 28x16 untuk rail dan menu (knob 12). Target klik mengikuti baris pembungkus. Hanya token desain.
 */
type SwitchProps = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onChange" | "role"> & {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  size?: "default" | "sm";
  /** Menunggu hasil simpan: `aria-busy`, klik diabaikan, knob berkedip pelan. Tetap fokus (tidak `disabled`). */
  pending?: boolean;
};

const SWITCH_SIZE = {
  default: { track: "h-[18px] w-8", knob: "h-3.5 w-3.5", off: "translate-x-0.5", on: "translate-x-3.5" },
  sm: { track: "h-4 w-7", knob: "h-3 w-3", off: "translate-x-0.5", on: "translate-x-3" },
} as const;

export const Switch = React.forwardRef<HTMLButtonElement, SwitchProps>(({ checked, onCheckedChange, className, disabled, size = "default", type = "button", pending = false, ...props }, ref) => (
  <button
    ref={ref}
    type={type}
    role="switch"
    aria-checked={checked}
    aria-busy={pending || undefined}
    data-pending={pending || undefined}
    disabled={disabled}
    data-state={checked ? "checked" : "unchecked"}
    data-size={size}
    onClick={() => !pending && onCheckedChange(!checked)}
    className={cn(
      "relative inline-flex shrink-0 cursor-pointer items-center rounded-full before:absolute before:-inset-y-1 before:inset-x-0 before:content-[''] transition-colors duration-(--duration-fast) ease-(--ease-standard) disabled:cursor-not-allowed disabled:opacity-40 aria-busy:cursor-progress",
      SWITCH_SIZE[size].track,
      checked ? "bg-switch-on" : "bg-border-strong",
      className,
    )}
    {...props}
  >
    <span
      aria-hidden="true"
      className={cn(
        "pointer-events-none block rounded-full bg-switch-knob transition-transform duration-(--duration-fast) ease-(--ease-standard)",
        SWITCH_SIZE[size].knob,
        checked ? SWITCH_SIZE[size].on : SWITCH_SIZE[size].off,
        pending && "animate-pulse",
      )}
    />
  </button>
));
Switch.displayName = "Switch";

/**
 * Baris pengaturan nyala/mati (14b.17): label di kiri (boleh berisi deskripsi satu-dua kalimat di bawahnya), `Switch` di kanan. Mengklik label
 * ikut mengubah sakelar; nama aksesibel diambil dari label (`aria-labelledby`) dan deskripsi dari `aria-describedby`.
 * Pakai ini untuk semua toggle fitur/saluran/aturan; kotak centang hanya untuk memilih butir dalam daftar dan pernyataan persetujuan.
 */
export function SwitchRow({ label, description, checked, onCheckedChange, disabled, pending, className }: { label: ReactNode; description?: ReactNode; checked: boolean; onCheckedChange: (checked: boolean) => void; disabled?: boolean; pending?: boolean; className?: string }) {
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
        pending={pending}
        onCheckedChange={onCheckedChange}
        aria-labelledby={`${uid}-label`}
        aria-describedby={description ? `${uid}-desc` : undefined}
      />
    </div>
  );
}
