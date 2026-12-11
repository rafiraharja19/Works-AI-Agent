import * as React from "react";
import { controlSizeClasses, type ControlSize } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Tombol aksi di bilah alat permukaan kode (header code block, panel pratinjau, panel hasil jalan). Permukaan kode selalu
 * gelap di kedua tema, jadi hover dan state tekan memakai `--code-fg`, bukan token latar halaman. Ikon di dalamnya 14 px.
 * Satu-satunya tempat gaya ini ditulis (docs/design/works-design.md §8 dan Lampiran A A4); jangan menyalin kelasnya ke tombol lain.
 */
type ToolbarButtonProps = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> & {
  /** Nama aksesibel sekaligus tooltip; wajib. */
  label: string;
  size?: ControlSize;
  loading?: boolean;
  /** Untuk tombol toggle: mengisi `aria-pressed` dan menyorot tombol. */
  pressed?: boolean;
};

export const ToolbarButton = React.forwardRef<HTMLButtonElement, ToolbarButtonProps>(
  ({ label, size = 28, pressed, loading, disabled, className, type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      aria-busy={loading || undefined}
      disabled={disabled || loading}
      className={cn(
        "flex shrink-0 cursor-pointer items-center gap-1 rounded-md px-2 transition-colors duration-(--duration-fast) ease-(--ease-standard) hover:bg-[var(--code-fg)]/10 disabled:cursor-not-allowed disabled:opacity-40 [&_svg]:pointer-events-none",
        controlSizeClasses[size].box,
        "[&_svg]:icon-sm",
        pressed && "bg-[var(--code-fg)]/15",
        className,
      )}
      {...props}
    />
  ),
);
ToolbarButton.displayName = "ToolbarButton";
