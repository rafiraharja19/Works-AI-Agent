/** Potongan tata letak pane Settings (11.2f) di atas `PaneCard`/`Row`/`FormRow`: catatan, input 32 px, dan baris aksi. Hanya gaya; tanpa perilaku. */

import type { ReactNode } from "react";
import { QueryState, Row } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

const ROW = "mx-5 border-t border-border first:border-t-0";

/** Input dan textarea di dalam `FormRow`: tinggi 32, teks 13 (callout), sama dengan kontrol baris foto 3. */
export const paneInput =
  "h-8 w-full min-w-0 rounded-md border-hairline bg-background px-2.5 text-callout text-foreground placeholder:text-muted-foreground disabled:opacity-60";
export const paneTextarea = cn(paneInput, "h-auto min-h-20 py-1.5 leading-relaxed");

/** Paragraf penjelas selebar kartu (dulu deskripsi `Card` atau `<p>` bebas). */
export function PaneNote({ children, className, role }: { children: ReactNode; className?: string; role?: string }) {
  return (
    <p role={role} className={cn(ROW, "py-2.5 text-footnote leading-[1.45] text-muted-foreground", className)}>
      {children}
    </p>
  );
}

/** Blok bebas di dalam kartu (daftar, form, pratinjau) dengan garis 1 px di atas. */
export function PaneBlock({ children, className, role, "aria-label": ariaLabel }: { children: ReactNode; className?: string; role?: string; "aria-label"?: string }) {
  return (
    <div role={role} aria-label={ariaLabel} className={cn(ROW, "py-3", className)}>
      {children}
    </div>
  );
}

/** Input angka pendek di baris (rata kanan, 96 px). */
export const paneNumber =
  "h-8 w-24 rounded-md border-[0.5px] border-emphasis bg-background px-2.5 text-right text-callout text-foreground disabled:opacity-60";

/** Kelas `Select` di baris (sama dengan "Interface font" di Appearance). */
export const PANE_SELECT = "min-w-40 text-footnote";

/** Memuat/galat di dalam kartu: diberi padding baris agar tidak menempel ke tepi. */
export function PaneQuery({ query, children }: { query: { isPending: boolean; isError: boolean; error: unknown; refetch?: () => unknown }; children: ReactNode }) {
  if (query.isPending || query.isError) {
    return (
      <PaneBlock>
        <QueryState query={query}>{null}</QueryState>
      </PaneBlock>
    );
  }
  return <>{children}</>;
}

/** Muat ulang latar gagal: isi lama tetap tampil, ditandai, dan bisa dicoba lagi. */
export function StaleNotice({ query }: { query: { isError: boolean; data?: unknown; refetch: () => unknown } }) {
  if (!query.isError || query.data === undefined) return null;
  return (
    <div role="status" className="flex flex-wrap items-center gap-2 px-5 py-1.5 text-footnote text-muted-foreground">
      Could not refresh. Showing the last loaded data.
      <Button size={24} variant="plain" onClick={() => void query.refetch()}>
        Retry
      </Button>
    </div>
  );
}

/** Baris sakelar (pengganti `SwitchRow` di dalam kartu): label 13 + deskripsi 12 di kiri, `Switch` di kanan. */
export function PaneSwitch({ label, description, icon, checked, onCheckedChange, disabled }: { label: string; description?: ReactNode; icon?: ReactNode; checked: boolean; onCheckedChange: (checked: boolean) => void; disabled?: boolean }) {
  return (
    <Row label={label} description={description} icon={icon}>
      <Switch aria-label={label} checked={checked} disabled={disabled} onCheckedChange={onCheckedChange} />
    </Row>
  );
}
