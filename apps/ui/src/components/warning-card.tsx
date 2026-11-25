import type { ComponentType, ReactNode } from "react";
import { UnstyledButton } from "@/components/ui/unstyled";
import { cn } from "@/lib/utils";

export type WarningTone = "warning" | "danger";
/** answer = di bawah jawaban; toast = pil gelap di atas composer; banner = strip di atas composer (mis. offline). */
export type WarningPlacement = "answer" | "toast" | "banner";

type IconType = ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" }>;

// Teks selalu text-foreground (kontras AA); warna nada hanya pada border dan ikon (L0.4).
const TONE: Record<WarningTone, { box: string; icon: string }> = {
  warning: { box: "border-status-warning bg-status-warning-bg", icon: "text-status-warning-text" },
  danger: { box: "border-status-danger bg-status-danger-bg", icon: "text-status-danger-text" },
};

/**
 * Kartu peringatan tunggal (K9, L2.5): hairline berwarna, ikon, teks sebab, aksi opsional.
 * Dasar `ChatStreamStatus`; tiga penempatan memakai pola yang sama.
 */
export function WarningCard({
  tone,
  icon: Icon,
  title,
  detail,
  action,
  secondaryAction,
  placement = "answer",
  role = "alert",
  className,
  ...data
}: {
  tone: WarningTone;
  icon?: IconType;
  title: ReactNode;
  detail?: ReactNode;
  /** Tanpa `action` (mis. offline) kartu tidak punya tombol. */
  action?: { label: string; onClick: () => void; icon?: IconType };
  /** Aksi kedua di kiri `action` (mis. "Start Ollama", 25.2); paling banyak dua tombol per kartu. */
  secondaryAction?: { label: string; onClick: () => void; disabled?: boolean };
  placement?: WarningPlacement;
  role?: "alert" | "status";
  className?: string;
  [key: `data-${string}`]: string | undefined;
}) {
  const toast = placement === "toast";
  const ActionIcon = action?.icon;
  const content = (
    <div
      role={role}
      data-warning-card={tone}
      data-placement={placement}
      {...data}
      className={cn(
        "flex flex-wrap items-center gap-2 rounded-lg px-3 py-2 text-callout",
        toast ? "bg-foreground text-background" : cn("border text-foreground", TONE[tone].box),
        className,
      )}
    >
      {Icon ? <Icon className={cn("icon-md shrink-0", !toast && TONE[tone].icon)} aria-hidden="true" /> : null}
      <span className="min-w-0 flex-1">
        <span className="font-semibold">{title}</span>
        {detail ? <span className="block text-footnote opacity-90">{detail}</span> : null}
      </span>
      {secondaryAction ? (
        <UnstyledButton
          type="button"
          data-hit=""
          disabled={secondaryAction.disabled}
          onClick={secondaryAction.onClick}
          className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-current px-3 text-footnote font-semibold transition-colors hover:bg-background/20 disabled:opacity-40"
        >
          {secondaryAction.label}
        </UnstyledButton>
      ) : null}
      {action ? (
        <UnstyledButton
          type="button"
          data-hit=""
          onClick={action.onClick}
          className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-current px-3 text-footnote font-semibold transition-colors hover:bg-background/20"
        >
          {ActionIcon ? <ActionIcon className="icon-sm" aria-hidden="true" /> : null}
          {action.label}
        </UnstyledButton>
      ) : null}
    </div>
  );
  if (placement === "answer") return content;
  // toast/banner: di atas composer, selebar kolom chat (sama dengan DockHint).
  return <div className="mx-auto w-full max-w-(--chat-column-width) px-4 pb-2">{content}</div>;
}
