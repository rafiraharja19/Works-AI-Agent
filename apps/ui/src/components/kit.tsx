/** Komponen kecil bersama untuk halaman Pengaturan (8c): kartu, kolom form, penanda, dan pembungkus aksi dengan toast. */

import { useState, type ComponentProps, type HTMLAttributes, type ReactNode } from "react";
import { toast } from "sonner";
import { errorCode } from "@/lib/notify";
import { describeError } from "@/lib/describe-error";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Spinner } from "@/components/ui/spinner";
import { UnstyledButton } from "@/components/ui/unstyled";

export const inputClass =
  "h-8 w-full min-w-0 rounded-control border-[0.5px] border-emphasis bg-background px-2.5 text-body text-foreground placeholder:text-muted-foreground disabled:opacity-60";
/** Input halaman Tasks/Knowledge (P20): 32 px, teks 14 (`text-body`), garis 0,5-px-gaya Settings. Select/DateTimeField sudah 32/14. */
export const pageInput = inputClass;
export const pageTextarea = cn(pageInput, "h-auto min-h-20 py-1.5 leading-relaxed");
export const textareaClass = cn(inputClass, "h-auto min-h-24 py-2 leading-relaxed");

/**
 * @deprecated untuk pane Settings (11.2d): pakai `PaneCard` + `Row`/`FormRow` di bawah (gaya acuan Appearance); 11.2e/11.2f memigrasikan pane.
 * Tetap dipakai Knowledge, Tasks, setup, dan `ChatBlock` (bukan Settings), jadi gayanya tidak diubah di sini.
 * Satu-satunya permukaan kartu (docs/design/works-design.md §8 dan Lampiran A A4): radius 10 px, garis `border`, latar `card`. Tanpa `title`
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
    <Tag {...rest} className={cn("rounded-lg border-hairline bg-card p-4 sm:p-5", className)}>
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

/** Judul kelompok di luar kartu (P23): 1 px di atas isi (Settings 14, halaman 15 lewat `.page-scale`), 600, teks utama. `note` (kalimat penjelas) di bawahnya, footnote muted. Jarak antar kelompok diatur `styles.css` lewat `.pane-group`. */
export const PaneHeading = ({ children, note }: { children: ReactNode; note?: string }) => (
  <div className="pane-group pane-head mb-3 flex flex-col gap-1">
    <h2 className="text-(length:--pane-heading) font-semibold leading-[1.4] text-foreground">{children}</h2>
    {note ? <p className="text-footnote leading-[1.35] text-muted-foreground">{note}</p> : null}
  </div>
);

/**
 * Kartu baris (works-design.md §4.1, K1): judul di luar kartu, badan `grouped-card` radius 14 dengan garis 1 px, tanpa bayangan.
 * Isinya baris (`Row`/`PaneRow`/`FormRow`) yang menjorok sendiri, jadi badan kartu tanpa padding samping. Jarak 12/40 px diatur `styles.css`.
 */
export function PaneCard({ title, icon, note, badge, actions, id, children }: { title?: string; icon?: ReactNode; note?: string; badge?: ReactNode; actions?: ReactNode; id?: string; children: ReactNode }) {
  return (
    <section id={id} className={cn("pane-card flex flex-col gap-3", title && "pane-group")}>
      {title ? (
        <header data-card-head className="flex items-end gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <div className="flex flex-wrap items-center gap-2">
              {icon}
              <h2 className="text-(length:--pane-card-title,var(--text-headline)) font-semibold leading-[1.4] text-foreground">{title}</h2>
              {badge}
            </div>
            {note ? <p className="text-footnote leading-[1.35] text-muted-foreground">{note}</p> : null}
          </div>
          {actions ? <div className="flex shrink-0 items-center gap-1.5">{actions}</div> : null}
        </header>
      ) : null}
      <div data-card-body className="overflow-hidden isolate rounded-card border border-border bg-grouped-card empty:hidden">
        {children}
      </div>
    </section>
  );
}

/** Garis pemisah kartu (works-design.md §4.1 K1): menjorok 20 px di kiri dan kanan; isi baris sejajar dengan ujung garis. */
export const CARD_LINE = "mx-5 border-t border-border";

/** Baris-tombol di luar `Row` (K2): garis menjorok, sorotan selebar kartu lewat `card-link` di styles.css. */
export function CardButton({ line = CARD_LINE, className, ...props }: ComponentProps<typeof UnstyledButton> & { line?: string }) {
  return (
    <div className={cn("card-link", line)}>
      <UnstyledButton type="button" {...props} className={cn("flex w-full items-center text-left disabled:cursor-default disabled:before:hidden", className)} />
    </div>
  );
}

// Baris menjorok sendiri (mx-5), bukan lewat padding badan kartu: isi tulisan tangan yang sudah berpadding tidak jadi ganda.
export const ROW_CLASS = "card-row mx-5 border-t border-border py-[9px] min-h-11 text-callout first:border-t-0";

/**
 * Satu baris pane (mockup `.r`): label dan deskripsi di kiri, kontrol di kanan, garis 1 px di atas kecuali baris pertama.
 * Dengan `onClick` (K2) seluruh baris menjadi satu tombol: `children` harus tanpa kontrol interaktif dan `htmlFor` diabaikan.
 */
export function Row({ label, description, htmlFor, icon, lead, onClick, children }: { label: ReactNode; description?: ReactNode; htmlFor?: string; icon?: ReactNode; lead?: ReactNode; onClick?: () => void; children?: ReactNode }) {
  // Di dalam tombol hanya boleh isi frasa, dan label tidak boleh.
  const Box = onClick ? "span" : "div";
  const Label = onClick ? "span" : "label";
  const content = (
    <>
      {icon}
      <Box className="flex min-w-0 flex-1 flex-col gap-0.5">
        <Label data-row-label={onClick ? "" : undefined} htmlFor={onClick ? undefined : htmlFor} className="font-medium text-foreground">
          {label}
        </Label>
        {description ? <span className="text-footnote leading-[1.45] text-muted-foreground">{description}</span> : null}
      </Box>
      {children ? <Box className="ml-auto flex shrink-0 items-center gap-1.5">{children}</Box> : null}
    </>
  );
  if (!onClick) return <div className={cn("flex items-center gap-2.5", ROW_CLASS)}>{content}</div>;
  return (
    <div className={cn("card-link", ROW_CLASS, "py-0", lead && "flex items-center gap-2.5")}>
      {/* Kontrol sendiri (mis. centang) di samping tombol baris: tombol tidak boleh berisi kontrol lain. */}
      {lead}
      <UnstyledButton type="button" onClick={onClick} className="flex min-h-11 w-full cursor-pointer items-center gap-2.5 py-[9px] text-left">
        {content}
      </UnstyledButton>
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
        <label htmlFor={htmlFor} className="font-medium text-foreground">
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
  neutral: "bg-surface-2 text-foreground",
  info: "bg-accent-soft text-accent-link",
  good: "bg-success-bg text-success",
  warn: "bg-warning-bg text-warning",
  bad: "bg-status-danger-bg text-destructive-text",
} as const;

export function Badge({ tone = "neutral", children }: { tone?: keyof typeof TONES; children: ReactNode }) {
  return <span className={cn("inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-caption font-normal leading-[1.45]", TONES[tone])}>{children}</span>;
}

/** Satu status utama sebagai lencana, sisanya teks sekunder (works-design.md §8 dan Lampiran A A4). `items` berurutan dari prioritas tertinggi; yang kosong dilewati. */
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
      const title = describeError(error).title;
      toast.error(code ? `${title} (${code})` : title);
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
      <span>{describeError(error).title}</span>
      {onRetry ? (
        <Button variant="secondary" onClick={onRetry}>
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
