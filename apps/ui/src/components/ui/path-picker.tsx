import * as React from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Isian jalur + tombol "Browse…" (docs/design/works-design.md §8 dan Lampiran A A4). Di aplikasi desktop tombol memanggil dialog sistem lewat jembatan
 * Electron (`pickFolder`/`pickFile`, hanya mengembalikan jalur yang dipilih pengguna). Di web/remote (tanpa jembatan) hanya ada
 * isian teks biasa. Komponen tidak memvalidasi jalur: backend (mis. `PUT work-folder`) yang memvalidasi.
 */
export function PathPicker({
  value,
  onChange,
  onCommit,
  mode = "folder",
  filter = "all",
  placeholder,
  disabled,
  className,
  id,
  "aria-label": ariaLabel,
}: {
  value: string;
  onChange: (path: string) => void;
  /** Simpan otomatis (L3.13b): dipanggil setelah Browse memilih jalur, dan saat isian kehilangan fokus atau Enter dengan nilai yang berubah. */
  onCommit?: (path: string) => void;
  mode?: "folder" | "file";
  /** Hanya untuk mode berkas; kunci dari daftar tetap di proses utama. */
  filter?: "all" | "documents" | "images";
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  id?: string;
  "aria-label"?: string;
}) {
  const desktop = typeof window === "undefined" ? undefined : window.works?.desktop;
  const canBrowse = Boolean(mode === "folder" ? desktop?.pickFolder : desktop?.pickFile);
  const [busy, setBusy] = React.useState(false);
  const focusValue = React.useRef(value);

  async function browse() {
    if (!desktop) return;
    setBusy(true);
    try {
      const start = value.trim() || undefined;
      const picked = mode === "folder" ? await desktop.pickFolder(start) : await desktop.pickFile(filter, start);
      if (picked) {
        onChange(picked);
        onCommit?.(picked);
      }
    } catch {
      // dialog gagal dibuka: isian teks tetap bisa dipakai
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className={cn("flex min-w-0 items-center gap-2", className)}>
      <input
        id={id}
        type="text"
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        aria-label={ariaLabel}
        spellCheck={false}
        autoComplete="off"
        onChange={(event) => onChange(event.target.value)}
        onFocus={() => {
          focusValue.current = value;
        }}
        onBlur={(event) => {
          if (onCommit && event.target.value !== focusValue.current) onCommit(event.target.value);
        }}
        onKeyDown={(event) => {
          if (onCommit && event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
        className="h-8 min-w-0 flex-1 rounded-md border-hairline bg-background px-3 text-body text-foreground disabled:opacity-50"
      />
      {canBrowse ? (
        <Button variant="secondary" size="md" disabled={disabled || busy} onClick={() => void browse()}>
          Browse…
        </Button>
      ) : null}
    </span>
  );
}
