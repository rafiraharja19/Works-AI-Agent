import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Kotak centang bergaya Works (docs/design/works-design.md §8 dan Lampiran A A4): kotak 16 px bersudut `rounded-sm`, centang berupa gambar vektor, warna dari token.
 * Tetap `<input type="checkbox">` sungguhan yang disembunyikan secara visual (`sr-only`), jadi form, papan ketik (Spasi), dan pembaca layar
 * berperilaku seperti kotak centang biasa. Tanpa cincin fokus (keputusan pemilik 2026-11-03): fokus keyboard terlihat dari batas kotak yang menebal dan berwarna aksen (aturan `input:focus-visible + [data-checkbox-box]` di styles.css).
 * `<label>` berposisi `relative` sebagai acuan input `sr-only` (absolute): tanpa itu acuannya akar aplikasi `h-dvh overflow-hidden` dan fokus saat klik menggulirnya (bug centang Notify, 2026-11-18).
 * Sejajar baris pertama label (`items-start`) supaya label berbaris banyak tidak menggeser kotaknya ke tengah.
 */
export function Checkbox({ checked, onChange, label, disabled, name, id, "aria-label": ariaLabel }: { checked: boolean; onChange: (value: boolean) => void; label?: ReactNode; disabled?: boolean; name?: string; id?: string; "aria-label"?: string }) {
  return (
    <label className={cn("relative flex min-h-8 cursor-pointer items-start gap-2 py-1 text-body", disabled && "cursor-not-allowed opacity-60")}>
      <input
        type="checkbox"
        id={id}
        name={name}
        aria-label={ariaLabel}
        className="peer sr-only"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span
        aria-hidden="true"
        data-checkbox-box=""
        className={cn(
          "mt-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded-sm border text-primary-foreground transition-colors duration-(--duration-fast) ease-(--ease-standard)",
          checked ? "border-primary bg-primary" : "border-border-strong bg-background",
        )}
      >
        {checked ? (
          <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 8.5l2.5 2.5L12 5.5" />
          </svg>
        ) : null}
      </span>
      {label !== undefined ? <span className="min-w-0">{label}</span> : null}
    </label>
  );
}
