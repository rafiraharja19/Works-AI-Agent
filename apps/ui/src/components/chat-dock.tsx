import type { ReactNode } from "react";
import { ArrowDown, X } from "lucide-react";
import { IconButton } from "@/components/icon-button";
import { UnstyledButton } from "@/components/ui/unstyled";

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
  notice,
  hint,
  onHintClick,
  steerStrip,
  styleBar,
  children,
}: {
  showJump: boolean;
  onJump: () => void;
  /** Pesan yang diketik saat agent bekerja; terkirim otomatis setelah giliran selesai. */
  queued: string[];
  onDequeue: (index: number) => void;
  /** Strip pemberitahuan (offline, menyambung ulang, konteks penuh) tepat di atas antrean. */
  notice?: ReactNode;
  /** `DockHint` di atas composer. Dengan `onHintClick` pil menjadi tombol (mis. gulir kembali ke kartu tanya yang di luar layar). */
  hint?: ReactNode;
  onHintClick?: () => void;
  /** 14c-6: strip catatan steer yang menunggu, di atas antrean. */
  steerStrip?: ReactNode;
  /** 25.10: chip dashboard gaya di baris sendiri tepat di atas composer (bukan strip K1). */
  styleBar?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div data-dock="" className="relative z-(--z-raised) w-full shrink-0 bg-chat-bg">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-full mx-auto h-6 max-w-(--chat-column-width) bg-gradient-to-t from-chat-bg to-transparent" />
      {showJump ? (
        <UnstyledButton
          type="button"
          onClick={onJump}
          data-hit
          aria-label="Jump to latest"
          title="Jump to latest"
          className="absolute bottom-full left-1/2 mb-3 flex size-9 -translate-x-1/2 items-center justify-center rounded-full bg-accent text-accent-foreground shadow-popover transition-opacity hover:opacity-90 "
        >
          <ArrowDown className="icon-md" aria-hidden="true" />
        </UnstyledButton>
      ) : null}
      {hint ? (
        onHintClick ? (
          <UnstyledButton type="button" data-hit onClick={onHintClick} className="block w-full">
            {hint}
          </UnstyledButton>
        ) : (
          hint
        )
      ) : null}
      {notice}
      {steerStrip}
      {queued.length > 0 ? (
        <ul aria-label="Queued messages" className="mx-auto flex w-full max-w-(--chat-column-width) flex-col gap-1 px-4 pb-2">
          {queued.map((text, index) => (
            <li key={`${index}-${text}`} className="flex w-fit max-w-full items-center gap-1 rounded-md border-hairline bg-surface-2 py-0.5 pl-3 pr-1 text-footnote text-muted-foreground">
              <span className="min-w-0 truncate">{`Queued: ${text}`}</span>
              <IconButton label="Remove queued message" size={28} onClick={() => onDequeue(index)} data-hit>
                <X aria-hidden="true" />
              </IconButton>
            </li>
          ))}
        </ul>
      ) : null}
      {styleBar}
      {children}
    </div>
  );
}
