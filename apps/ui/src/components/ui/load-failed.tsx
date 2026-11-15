import { CircleX, ImageOff } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Gambar gagal dimuat (L0.4): kotak pengganti `surface` dengan satu kalimat dan Retry. Teks diberikan pemanggil (i18n). */
export function ImageLoadFailed({ message, retryLabel, onRetry, className }: { message: string; retryLabel: string; onRetry: () => void; className?: string }) {
  return (
    <div role="img" aria-label={message} className={cn("flex min-h-[120px] flex-col items-center justify-center gap-1.5 rounded-xl border border-hairline bg-surface px-3 py-4 text-center text-footnote text-muted-foreground", className)}>
      <ImageOff className="size-[22px]" aria-hidden="true" />
      <span>{message}</span>
      <Button variant="secondary" size="sm" onClick={onRetry}>
        {retryLabel}
      </Button>
    </div>
  );
}

/** Artifact gagal ditampilkan (L0.4): kartu artifact (judul + ikon) berisi kartu galat dengan Retry. */
export function ArtifactLoadFailed({ title, icon, message, retryLabel, onRetry, className }: { title: string; icon?: ReactNode; message: string; retryLabel: string; onRetry: () => void; className?: string }) {
  return (
    <div className={cn("overflow-hidden rounded-xl border border-hairline", className)}>
      <div className="flex items-center gap-2 border-b border-hairline bg-surface px-3 py-2 text-footnote font-medium">
        {icon}
        {title}
      </div>
      <div className="p-3">
        <div role="alert" className="flex items-center gap-2 rounded-lg border border-status-danger bg-status-danger-bg px-3 py-2 text-footnote text-foreground">
          <CircleX className="size-4 shrink-0 text-status-danger-text" aria-hidden="true" />
          <span className="min-w-0 flex-1">{message}</span>
          <Button variant="secondary" size="sm" onClick={onRetry}>
            {retryLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
