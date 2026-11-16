import { useRef, useState, useEffect } from "react";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { addCompressedChatAttachment, chatAttachmentCount } from "@/lib/chat-store";
import type { Translate } from "@/lib/i18n";
import { MAX_FILES_PER_MESSAGE, MAX_RAW_FILE_BYTES, MB } from "@/lib/upload-limits";

/**
 * Attach a file coming from the paperclip picker, a paste, or a drop.
 * Di atas batas mentah (50 MB) atau melebihi jumlah file per pesan: ditolak dengan toast (dulu gagal
 * senyap hanya lewat console.error). Gambar/PDF dikompres otomatis di latar; file yang tetap > 10 MB disorot di composer.
 */
export function attachChatFile(file: File, t: Translate): boolean {
  if (file.size > MAX_RAW_FILE_BYTES) {
    notify.error(t("bot.fileRejectedRaw", { max: MAX_RAW_FILE_BYTES / MB }));
    return false;
  }
  if (chatAttachmentCount() >= MAX_FILES_PER_MESSAGE) {
    notify.error(t("bot.tooManyFiles", { n: MAX_FILES_PER_MESSAGE }));
    return false;
  }
  addCompressedChatAttachment(file);
  return true;
}

/** Wraps the whole chat surface (messages + composer) so files can be dropped anywhere. */
export function ChatDropZone({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  const { t } = useI18n();
  const [dragging, setDragging] = useState(false);
  const counter = useRef(0);

  const reset = () => {
    counter.current = 0;
    setDragging(false);
  };

  const onDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    counter.current += 1;
    setDragging(true);
  };

  const onDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    counter.current -= 1;
    if (counter.current <= 0) reset();
  };

  const onDragOver = (e: React.DragEvent) => e.preventDefault();

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    reset();
    Array.from(e.dataTransfer.files ?? []).forEach((file) => attachChatFile(file, t));
  };

  return (
    <div
      onDragEnter={onDragEnter}
      onDragLeave={onDragLeave}
      onDragOver={onDragOver}
      onDrop={onDrop}
      className={`relative ${className ?? ""}`}
    >
      {children}
      {dragging && (
        <div className="pointer-events-none absolute inset-0 z-(--z-raised) flex items-center justify-center rounded-3xl border-2 border-dashed border-primary bg-primary/10 backdrop-blur-[2px]">
          <span className="rounded-2xl bg-surface/90 px-4 py-2 text-body font-semibold text-primary">
            Drop your file here to analyse it
          </span>
        </div>
      )}
    </div>
  );
}
