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
export const textareaClass = cn(inputClass, "h-auto min-h-24 py-2 leading-relaxed");

/**
 * Satu-satunya permukaan kartu (docs/design/apple-design.md §4): radius 10 px, garis `border`, latar `card`. Tanpa `title`
 * tidak ada header. Jangan menumpuk kartu di dalam kartu; di dalam kartu, pisahkan bagian dengan jarak atau garis pemisah.
 */
export function Card({
  title,
  description,
  actions,
  as: Tag = "section",
  className,
  children,
  ...rest
}: {
  title?: string;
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
            <h2 className="text-headline font-semibold text-foreground">{title}</h2>
            {description ? <p className="mt-1 text-body text-muted-foreground">{description}</p> : null}
          </div>
          {actions}
        </header>
      ) : null}
      {children}
    </Tag>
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

/** Kotak centang sejajar baris pertama label (`items-start`), supaya label berbaris banyak tidak menggeser kotaknya ke tengah. */
export function Checkbox({ checked, onChange, label, disabled }: { checked: boolean; onChange: (value: boolean) => void; label: ReactNode; disabled?: boolean }) {
  return (
    <label className={cn("flex min-h-8 cursor-pointer items-start gap-2 py-1 text-body", disabled && "cursor-not-allowed opacity-60")}>
      <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-[var(--color-accent)]" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
      <span className="min-w-0">{label}</span>
    </label>
  );
}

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
