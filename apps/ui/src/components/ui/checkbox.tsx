import { Minus } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Kotak centang bergaya Works (docs/design/works-design.md §8 dan Lampiran A A4): kotak 16 px bersudut `rounded-sm`, centang berupa gambar vektor, warna dari token.
 * Tetap `<input type="checkbox">` sungguhan yang disembunyikan secara visual (`sr-only`), jadi form, papan ketik (Spasi), dan pembaca layar
 * berperilaku seperti kotak centang biasa. Tanpa cincin atau penanda fokus (25c.2 / KC-1, keputusan pemilik 2026-11-27, T7 pilihan B).
 * `<label>` berposisi `relative` sebagai acuan input `sr-only` (absolute): tanpa itu acuannya akar aplikasi `h-dvh overflow-hidden` dan fokus saat klik menggulirnya (bug centang Notify, 2026-11-18).
 * `indeterminate` (campuran, mis. "pilih semua" sebagian): properti DOM `indeterminate` + ikon minus; `compact` = kotak 14 px untuk daftar padat; `bare` = tanpa `<label>` pembungkus (dipakai di dalam label baris).
 * Sejajar baris pertama label (`items-start`) supaya label berbaris banyak tidak menggeser kotaknya ke tengah.
 */
export function Checkbox({ checked, onChange, label, disabled, name, id, indeterminate, bare, compact, "aria-label": ariaLabel, "aria-describedby": describedBy }: { checked: boolean; onChange: (value: boolean) => void; label?: ReactNode; disabled?: boolean; name?: string; id?: string; indeterminate?: boolean; bare?: boolean; compact?: boolean; "aria-label"?: string; "aria-describedby"?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = !!indeterminate;
  }, [indeterminate]);
  const on = checked || !!indeterminate;
  const Wrapper = bare ? "span" : "label";
  return (
    // Tinggi sentuh sempit hanya untuk label sendiri; pada `bare` sasarannya milik baris pemanggil, dan tambahan ini menurunkan kotaknya.
    <Wrapper className={cn("relative flex cursor-pointer items-start gap-2 text-body leading-[1.45]", bare ? "inline-flex" : "max-md:min-h-8 max-md:py-1", disabled && "cursor-not-allowed opacity-60")}>
      <input
        type="checkbox"
        ref={ref}
        id={id}
        name={name}
        aria-label={ariaLabel}
        aria-describedby={describedBy}
        className="peer sr-only"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span
        aria-hidden="true"
        data-checkbox-box=""
        className={cn(
          compact ? "icon-sm" : "size-4",
          "mt-0.5 inline-flex shrink-0 items-center justify-center rounded-sm border text-primary-foreground transition-colors duration-(--duration-fast) ease-(--ease-standard)",
          on ? "border-primary bg-primary" : "border-emphasis bg-background",
        )}
      >
        {indeterminate ? (
          <Minus className="icon-sm" />
        ) : checked ? (
          <svg viewBox="0 0 16 16" className={compact ? "icon-sm" : "size-4"} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 8.5l2.5 2.5L12 5.5" />
          </svg>
        ) : null}
      </span>
      {label !== undefined ? <span className="min-w-0">{label}</span> : null}
    </Wrapper>
  );
}
