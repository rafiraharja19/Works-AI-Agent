/** Komponen kecil bersama untuk halaman Pengaturan (8c): kartu, kolom form, penanda, dan pembungkus aksi dengan toast. */

import { useState, type HTMLAttributes, type ReactNode } from "react";
import { toast } from "sonner";
import { errorCode } from "@/lib/notify";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Spinner } from "@/components/ui/spinner";

export const inputClass =
  "h-10 w-full min-w-0 rounded-md border border-border bg-background px-3 text-body text-foreground placeholder:text-muted-foreground    disabled:opacity-60";
/** Input halaman Tasks/Knowledge (P20): 32 px, teks 14 (`text-body`), garis 0,5-px-gaya Settings. Select/DateTimeField sudah 32/14. */
export const pageInput = "h-8 w-full min-w-0 rounded-md border border-border bg-background px-2.5 text-body text-foreground placeholder:text-muted-foreground disabled:opacity-60";
export const pageTextarea = cn(pageInput, "h-auto min-h-20 py-1.5 leading-relaxed");
export const textareaClass = cn(inputClass, "h-auto min-h-24 py-2 leading-relaxed");

/**
 * @deprecated untuk pane Settings (11.2d): pakai `PaneCard` + `Row`/`FormRow` di bawah (gaya acuan Appearance); 11.2e/11.2f memigrasikan pane.
 * Tetap dipakai Knowledge, Tasks, setup, dan `ChatBlock` (bukan Settings), jadi gayanya tidak diubah di sini.
 * Satu-satunya permukaan kartu (docs/design/apple-design.md §4): radius 10 px, garis `border`, latar `card`. Tanpa `title`
 * tidak ada header. Jangan menumpuk kartu di dalam kartu; di dalam kartu, pisahkan bagian dengan jarak atau garis pemisah.
 */
export function Card({
  title,
  titleIcon,
  description,
  actions,
  as: Tag = "section",
  className,
  children,
  ...rest
}: {
  title?: string;
  /** Ikon kecil di kiri judul (mis. ikon kanal). */
  titleIcon?: ReactNode;
  description?: string;
  actions?: ReactNode;
  as?: "section" | "div" | "article";
  className?: string;
  children: ReactNode;
} & Omit<HTMLAttributes<HTMLElement>, "title" | "className" | "children">) {
  return (
    <Tag {...rest} className={cn("rounded-lg border border-border bg-card p-4 sm:p-5", className)}>
      {title ? (
        <header className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-headline font-semibold text-foreground">
              {titleIcon}
              {title}
            </h2>
            {description ? <p className="mt-1 text-body text-muted-foreground">{description}</p> : null}
          </div>
          {actions}
        </header>
      ) : null}
      {children}
    </Tag>
  );
}

/** Judul kelompok di luar kartu (P23): 1 px di atas isi (Settings 14, halaman 15 lewat `.page-scale`), 600, teks utama. `note` (kalimat penjelas sesudah titik tengah): ukuran sama, 400, muted. */
export const PaneHeading = ({ children, note }: { children: ReactNode; note?: string }) => (
  <h2 className="px-1 pb-1.5 pt-0.5 text-(length:--pane-heading) font-semibold text-foreground">
    {children}
    {note ? <span className="font-normal text-muted-foreground"> · {note}</span> : null}
  </h2>
);

/**
 * Kartu baris (P24, Apple grouped): latar `grouped-card`, radius 12, 0,5 px. Tanpa `title` isinya hanya baris (`Row`/`PaneRow`/`FormRow`).
 * Tanpa `title` kartu memberi jarak bawah 12 (urutan `PaneHeading` + kartu); dengan `title` jarak diatur induk. Dengan `title` ada header `.ch` 13/500 dengan `note`, `badge`, `actions` di kanan.
 */
export function PaneCard({ title, note, badge, actions, id, children }: { title?: string; note?: string; badge?: ReactNode; actions?: ReactNode; id?: string; children: ReactNode }) {
  return (
    <section id={id} className={cn("overflow-hidden rounded-xl border-[0.5px] border-border bg-grouped-card", !title && "mb-3")}>
      {title ? (
        <header className="flex items-center gap-2 px-3.5 py-2.5 text-callout font-medium text-foreground">
          <h2 className="font-medium">{title}</h2>
          {note ? <small className="text-footnote font-normal text-muted-foreground">· {note}</small> : null}
          {badge}
          {actions ? <span className="ml-auto flex items-center gap-1.5 font-normal">{actions}</span> : null}
        </header>
      ) : null}
      {children}
    </section>
  );
}

const ROW_CLASS = "border-t-[0.5px] border-border px-3.5 py-[9px] text-callout first:border-t-0";

/** Satu baris pane (mockup `.r`): label dan deskripsi di kiri, kontrol di kanan, garis 0,5 px di atas kecuali baris pertama. */
export function Row({ label, description, htmlFor, icon, children }: { label: ReactNode; description?: ReactNode; htmlFor?: string; icon?: ReactNode; children?: ReactNode }) {
  return (
    <div className={cn("flex items-center gap-2.5", ROW_CLASS)}>
      {icon}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <label htmlFor={htmlFor} className="text-foreground">
          {label}
        </label>
        {description ? <span className="text-footnote leading-[1.45] text-muted-foreground">{description}</span> : null}
      </div>
      {children ? <div className="ml-auto flex shrink-0 items-center gap-1.5">{children}</div> : null}
    </div>
  );
}

/** Alias `Row` dengan `hint` (nama lama pane Usage/Access/Hooks); `hint` kini tampil di bawah label. */
export function PaneRow({ label, hint, icon, children }: { label: ReactNode; hint?: string; icon?: ReactNode; children?: ReactNode }) {
  return (
    <Row label={label} description={hint} icon={icon}>
      {children}
    </Row>
  );
}

/** Baris form berat (P3): label + deskripsi di atas, lalu input/textarea di baris sendiri selebar kartu. */
export function FormRow({ label, description, htmlFor, children }: { label: string; description?: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className={cn("flex flex-col gap-2", ROW_CLASS)}>
      <div className="flex min-w-0 flex-col gap-0.5">
        <label htmlFor={htmlFor} className="text-foreground">
          {label}
        </label>
        {description ? <span className="text-footnote leading-[1.45] text-muted-foreground">{description}</span> : null}
      </div>
      {children}
    </div>
  );
}

export function Field({ label, hint, children, className }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn("flex min-w-0 flex-col gap-1 text-body", className)}>
      <span className="font-semibold text-foreground">{label}</span>
      {children}
      {hint ? <span className="text-footnote text-muted-foreground">{hint}</span> : null}
    </label>
  );
}

const TONES = {
  neutral: "bg-surface-2 text-secondary-foreground",
  good: "bg-success-bg text-success",
  warn: "bg-warning-bg text-warning",
  bad: "bg-destructive/15 text-destructive-text",
} as const;

export function Badge({ tone = "neutral", children }: { tone?: keyof typeof TONES; children: ReactNode }) {
  return <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-footnote font-semibold", TONES[tone])}>{children}</span>;
}

/** Satu status utama sebagai lencana, sisanya teks sekunder (apple-design.md §4). `items` berurutan dari prioritas tertinggi; yang kosong dilewati. */
export function BadgeList({ items }: { items: Array<{ label: string; tone?: keyof typeof TONES } | null | false | undefined> }) {
  const shown = items.filter((item): item is { label: string; tone?: keyof typeof TONES } => Boolean(item));
  if (!shown.length) return null;
  const [primary, ...rest] = shown;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <Badge tone={primary!.tone}>{primary!.label}</Badge>
      {rest.length ? <span className="text-footnote text-muted-foreground">{rest.map((item) => item.label).join(" · ")}</span> : null}
    </span>
  );
}

/** Kotak centang bergaya Works: implementasinya di `ui/checkbox.tsx` (input mentah hanya boleh ada di `components/ui`). */
export { Checkbox } from "@/components/ui/checkbox";

/** Pesan galat yang aman ditampilkan dari `ApiError` atau galat biasa. */
export function describeError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.kind === "offline") return "Cannot reach the Works backend.";
    if (error.kind === "unauthorized") return "The session token was rejected. Reconnect in Settings > Diagnostics.";
    if (error.kind === "unavailable") return error.message || "The Works backend is temporarily unavailable.";
    return error.message;
  }
  return error instanceof Error ? error.message : "Something went wrong.";
}

/** Menjalankan aksi async dengan status sibuk dan toast sukses/gagal; mengembalikan true bila berhasil. */
export function useAction({ quiet = false }: { quiet?: boolean } = {}) {
  const [busy, setBusy] = useState(false);
  async function run(action: () => Promise<unknown>, success?: string): Promise<boolean> {
    setBusy(true);
    try {
      await action();
      // 14b.10e-2: toast sukses hanya di Settings; di luar Settings `quiet` (umpan balik = keadaan yang terlihat).
      if (success && !quiet) toast.success(success);
      return true;
    } catch (error) {
      const code = errorCode(error);
      toast.error(code ? `${describeError(error)} (${code})` : describeError(error));
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, run };
}

export function ErrorNotice({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 text-body text-destructive-text">
      <span>{describeError(error)}</span>
      {onRetry ? (
        <Button variant="secondary" size="sm" onClick={onRetry} className="min-h-9">
          Retry
        </Button>
      ) : null}
    </div>
  );
}

export function QueryState({ query, children }: { query: { isPending: boolean; isError: boolean; error: unknown; refetch?: () => unknown }; children: ReactNode }) {
  if (query.isPending) return <Spinner />;
  if (query.isError) return <ErrorNotice error={query.error} onRetry={query.refetch ? () => void query.refetch?.() : undefined} />;
  return <>{children}</>;
}
