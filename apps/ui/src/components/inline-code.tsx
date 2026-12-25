/** Kode sebaris (Tingkat 2): warna teks = fg tema kode aktif; latar chip = token Works `--surface-1` = token `surface` (keputusan pemilik 2026-11-12), bukan dari tema, tanpa nomor baris. */
import type { CSSProperties, ReactNode } from "react";
import { useCodeTheme } from "@/lib/use-code-theme";

export function InlineCode({ children, className = "", style }: { children?: ReactNode; className?: string; style?: CSSProperties }) {
  const theme = useCodeTheme();
  return (
    <code
      data-inline-code=""
      data-code-theme={theme?.id}
      className={`rounded-sm bg-code-inline px-1 py-0.5 text-inline ${theme ? "" : "text-foreground"} ${className}`}
      style={{ fontFamily: "var(--font-code)", ...(theme ? { color: theme.fg } : null), ...style }}
    >
      {children}
    </code>
  );
}
