import * as React from "react";

import { Button, type ButtonProps } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Pemilih berkas bergaya Works (docs/design/works-design.md §8 dan Lampiran A A4): `Button` yang membuka dialog berkas bawaan sistem, sementara
 * `<input type="file">` disembunyikan di dalam komponen. Nama berkas terpilih tampil di sebelah tombol (terpotong dengan tooltip).
 * `onPick` menerima berkas terpilih, atau `null` bila dialog dibatalkan setelah sebelumnya ada pilihan. Memilih berkas yang sama dua kali tetap memanggil `onPick`.
 */
export function FilePickButton({ onPick, accept, label = "Choose file", variant = "secondary", size = 32, disabled, className, "aria-label": ariaLabel }: { onPick: (file: File | null) => void; accept?: string; label?: string; disabled?: boolean; className?: string; "aria-label"?: string } & Pick<ButtonProps, "variant" | "size">) {
  const input = React.useRef<HTMLInputElement>(null);
  const [name, setName] = React.useState<string | null>(null);
  return (
    <span className={cn("relative inline-flex min-w-0 items-center gap-2", className)}>
      <input
        ref={input}
        type="file"
        accept={accept}
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        data-file-pick-input=""
        onChange={(event) => {
          const file = event.target.files?.[0] ?? null;
          if (file) setName(file.name);
          else if (name !== null) setName(null);
          if (file || name !== null) onPick(file);
          event.target.value = ""; // pilihan berikutnya, juga berkas yang sama, memicu perubahan lagi
        }}
      />
      <Button variant={variant} size={size} disabled={disabled} aria-label={ariaLabel} onClick={() => input.current?.click()}>
        {label}
      </Button>
      {name ? (
        <span title={name} className="min-w-0 truncate text-footnote text-muted-foreground">
          {name}
        </span>
      ) : null}
    </span>
  );
}
