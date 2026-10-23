import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Tombol aksi di bilah alat permukaan kode (header code block, panel pratinjau, panel hasil jalan). Permukaan kode selalu
 * gelap di kedua tema, jadi hover dan state tekan memakai `--code-fg`, bukan token latar halaman. Ikon di dalamnya 14 px.
 * Satu-satunya tempat gaya ini ditulis (docs/design/apple-design.md §4); jangan menyalin kelasnya ke tombol lain.
 */
type ToolbarButtonProps = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> & {
  /** Nama aksesibel sekaligus tooltip. Kosongkan hanya bila isi tombol sudah berupa teks yang jelas. */
  label?: string;
  /** Untuk tombol toggle: mengisi `aria-pressed` dan menyorot tombol. */
  pressed?: boolean;
};

export const ToolbarButton = React.forwardRef<HTMLButtonElement, ToolbarButtonProps>(
  ({ label, pressed, className, type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      className={cn(
        "flex min-h-7 shrink-0 cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 transition-colors duration-(--duration-fast) ease-(--ease-standard) hover:bg-[var(--code-fg)]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40 [&_svg]:pointer-events-none [&_svg]:icon-sm",
        pressed && "bg-[var(--code-fg)]/15",
        className,
      )}
      {...props}
    />
  ),
);
ToolbarButton.displayName = "ToolbarButton";
