/** Kode sebaris (Tingkat 2): latar dan warna teks dari tema kode aktif, tanpa nomor baris. */
import type { CSSProperties, ReactNode } from "react";
import { useCodeTheme } from "@/lib/use-code-theme";

export function InlineCode({ children, className = "", style }: { children?: ReactNode; className?: string; style?: CSSProperties }) {
  const theme = useCodeTheme();
  return (
    <code
      data-inline-code=""
      data-code-theme={theme?.id}
      className={`rounded px-1 py-0.5 text-inline ${theme ? "" : "bg-surface-2 text-foreground"} ${className}`}
      style={{ fontFamily: "var(--font-code)", ...(theme ? { background: theme.bg, color: theme.fg } : null), ...style }}
    >
      {children}
    </code>
  );
}
