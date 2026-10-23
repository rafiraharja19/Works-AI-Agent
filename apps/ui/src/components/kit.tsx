/** Komponen kecil bersama untuk halaman Pengaturan (8c): kartu, kolom form, penanda, dan pembungkus aksi dengan toast. */

import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";

export const inputClass =
  "h-10 w-full min-w-0 rounded-[4px] border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60";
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
}: {
  title?: string;
  description?: string;
  actions?: ReactNode;
  as?: "section" | "div" | "article";
  className?: string;
  children: ReactNode;
}) {
  return (
    <Tag className={cn("rounded-lg border border-border bg-card p-4 sm:p-5", className)}>
      {title ? (
        <header className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-foreground">{title}</h2>
            {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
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
    <label className={cn("flex min-w-0 flex-col gap-1 text-sm", className)}>
      <span className="font-medium text-foreground">{label}</span>
      {children}
      {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
    </label>
  );
}

const TONES = {
  neutral: "bg-secondary text-secondary-foreground",
  good: "bg-success-bg text-success",
  warn: "bg-warning-bg text-warning",
  bad: "bg-destructive/15 text-destructive-text",
} as const;

export function Badge({ tone = "neutral", children }: { tone?: keyof typeof TONES; children: ReactNode }) {
  return <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium", TONES[tone])}>{children}</span>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-sm text-muted-foreground">{children}</p>;
}

export function Checkbox({ checked, onChange, label, disabled }: { checked: boolean; onChange: (value: boolean) => void; label: ReactNode; disabled?: boolean }) {
  return (
    <label className={cn("flex min-h-10 cursor-pointer items-center gap-2 text-sm", disabled && "cursor-not-allowed opacity-60")}>
      <input type="checkbox" className="size-4 accent-[var(--color-accent)]" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
      <span>{label}</span>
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
export function useAction() {
  const [busy, setBusy] = useState(false);
  async function run(action: () => Promise<unknown>, success?: string): Promise<boolean> {
    setBusy(true);
    try {
      await action();
      if (success) toast.success(success);
      return true;
    } catch (error) {
      toast.error(describeError(error));
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, run };
}

export function ErrorNotice({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive-text">
      <span>{describeError(error)}</span>
      {onRetry ? (
        <button type="button" onClick={onRetry} className="min-h-9 rounded-[4px] border border-border px-3 text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
          Retry
        </button>
      ) : null}
    </div>
  );
}

export function QueryState({ query, children }: { query: { isPending: boolean; isError: boolean; error: unknown; refetch?: () => unknown }; children: ReactNode }) {
  if (query.isPending) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (query.isError) return <ErrorNotice error={query.error} onRetry={query.refetch ? () => void query.refetch?.() : undefined} />;
  return <>{children}</>;
}
