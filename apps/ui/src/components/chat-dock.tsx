import type { ReactNode } from "react";
import { ArrowDown, X } from "lucide-react";
import { IconButton } from "@/components/icon-button";
import { UnstyledButton } from "@/components/ui/unstyled";
import { useI18n } from "@/lib/i18n";

/**
 * Dock bawah chat (K1, 14b.16a): footer yang mengalir (bukan `position:absolute`) di bawah area gulir, sehingga tidak ada kontrol yang
 * tertimpa. Isinya dari atas: tombol bulat "jump to latest" di tengah tepi atas, antrean pesan, lalu anak (bar mode, goal, todo, composer).
 * Gradasi pudar di tepi atas hanya hiasan (`pointer-events-none`).
 */
export function ChatDock({
  showJump,
  onJump,
  queued,
  onDequeue,
  waiting = false,
  onWaitingClick,
  children,
}: {
  showJump: boolean;
  onJump: () => void;
  /** Pesan yang diketik saat agent bekerja; terkirim otomatis setelah giliran selesai. */
  queued: string[];
  onDequeue: (index: number) => void;
  /** Ada kartu pertanyaan/izin aktif yang berada di luar layar: tampilkan chip yang menggulir kembali ke kartu. */
  waiting?: boolean;
  onWaitingClick?: () => void;
  children: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <div data-dock="" className="relative z-20 w-full shrink-0 bg-background">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-full h-6 bg-gradient-to-t from-background to-transparent" />
      {showJump ? (
        <UnstyledButton
          type="button"
          onClick={onJump}
          data-hit
          aria-label={t("bot.scrollBottom")}
          title={t("bot.scrollBottom")}
          className="absolute bottom-full left-1/2 mb-3 flex size-9 -translate-x-1/2 items-center justify-center rounded-full bg-accent text-accent-foreground shadow-popover transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowDown className="icon-md" aria-hidden="true" />
        </UnstyledButton>
      ) : null}
      {waiting ? (
        <div className="mx-auto flex w-full max-w-3xl justify-center px-4 pb-2">
          <UnstyledButton
            type="button"
            data-hit
            onClick={onWaitingClick}
            className="rounded-full border border-border-strong bg-surface px-3 py-1 text-footnote font-semibold text-foreground shadow-popover transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Works is waiting for your answer ↑
          </UnstyledButton>
        </div>
      ) : null}
      {queued.length > 0 ? (
        <ul aria-label="Queued messages" className="mx-auto flex w-full max-w-3xl flex-col gap-1 px-4 pb-2">
          {queued.map((text, index) => (
            <li key={`${index}-${text}`} className="flex items-center gap-2 rounded-lg border border-border bg-surface-2 py-1 pl-3 pr-1 text-footnote text-muted-foreground">
              <span className="shrink-0 font-semibold text-foreground">Queued</span>
              <span className="min-w-0 flex-1 truncate">{text}</span>
              <IconButton label="Remove queued message" size="sm" onClick={() => onDequeue(index)} data-hit>
                <X aria-hidden="true" />
              </IconButton>
            </li>
          ))}
        </ul>
      ) : null}
      {children}
    </div>
  );
}
