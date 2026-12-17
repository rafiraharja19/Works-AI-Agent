import { useEffect, useState } from "react";
import { Pencil, X } from "lucide-react";
import { openFilePreview } from "@/lib/file-preview";
import { FileTypeIcon } from "@/components/file-type-icon";
import { readTextPreview } from "@/lib/files/preview";
import type { ChatAttachment, MessageAttachment } from "@/lib/chat-store";
import { getAnnotation } from "@/lib/image-pins";
import { UnstyledButton } from "@/components/ui/unstyled";

/** Tile lampiran ramping (Fase 30.4 B9, revisi): h-8 selebar isi (ikon/foto 24 px + nama terpotong, maks w-52);
 * klik membuka pratinjau bila `onOpen` ada. Jenis "text" tetap ditandai di data-attachment-kind tapi tampil sebagai ikon. X muncul saat hover/fokus. */
function AttachmentSquare({
  name,
  mimeType,
  previewUrl,
  previewText,
  onRemove,
  removeLabel,
  error,
  busy,
  note,
  onOpen,
  onAnnotate,
  annotateLabel,
  pinCount,
}: {
  name: string;
  mimeType?: string | null;
  previewUrl?: string;
  previewText?: string | null;
  onRemove?: () => void;
  removeLabel?: string;
  error?: string;
  busy?: string;
  /** Catatan netral (hasil kompresi, file tidak disimpan) yang hanya muncul di tooltip. */
  note?: string;
  onOpen?: () => void;
  /** 34.9e: tombol pensil membuka editor pin untuk gambar di composer. */
  onAnnotate?: () => void;
  annotateLabel?: string;
  pinCount?: number;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const showImage = Boolean(previewUrl) && !imageFailed;
  const kind = showImage ? "image" : previewText ? "text" : "icon";
  const tooltip = [name, error, busy, note].filter(Boolean).join(" · ");
  return (
    <div
      data-attachment-kind={kind}
      title={tooltip}
      {...(onOpen
        ? {
            role: "button",
            tabIndex: 0,
            onClick: onOpen,
            onKeyDown: (e: React.KeyboardEvent) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onOpen();
              }
            },
          }
        : {})}
      className={`group relative flex h-8 w-fit max-w-52 shrink-0 items-center gap-1.5 overflow-hidden rounded-lg border px-1.5 text-left text-foreground ${onOpen ? "cursor-pointer " : ""}${
        error ? "border-destructive bg-status-danger-bg" : "border-emphasis bg-surface-2"
      }`}
    >
      <div className="relative flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-md">
        {showImage ? (
          <img src={previewUrl} alt="" className="absolute inset-0 size-full object-cover" onError={() => setImageFailed(true)} />
        ) : (
          <FileTypeIcon name={name} mimeType={mimeType} className="h-5 w-auto shrink-0" />
        )}
      </div>
      <span className="min-w-0 truncate text-footnote">{name}</span>
      {pinCount ? <span data-pin-count="" className="shrink-0 text-caption text-muted-foreground">{pinCount === 1 ? "1 pin" : `${pinCount} pins`}</span> : null}
      {error ? (
        <span className="shrink-0 truncate rounded-sm bg-destructive px-1 text-caption font-semibold text-destructive-foreground">{error}</span>
      ) : busy ? (
        <span role="status" className="shrink-0 animate-pulse truncate text-caption font-semibold text-muted-foreground">
          {busy}
        </span>
      ) : null}
      {onAnnotate && (
        <UnstyledButton
          type="button"
          data-attachment-annotate=""
          onClick={(event) => {
            event.stopPropagation();
            onAnnotate();
          }}
          aria-label={`${annotateLabel ?? "Annotate image"}: ${name}`}
          className="flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-surface hover:text-foreground"
        >
          <Pencil className="icon-sm" aria-hidden />
        </UnstyledButton>
      )}
      {onRemove && (
        <UnstyledButton
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onRemove();
          }}
          aria-label={removeLabel ? `${removeLabel}: ${name}` : name}
          className="absolute right-1 top-1/2 flex size-5 -translate-y-1/2 items-center justify-center rounded-full border border-emphasis bg-surface text-foreground shadow transition-opacity hover:bg-destructive hover:text-destructive-foreground focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:opacity-0"
        >
          <X className="icon-sm" aria-hidden />
        </UnstyledButton>
      )}
    </div>
  );
}

/** Tile file pada bubble pesan pengguna (tanpa tombol hapus). */
export function ChatAttachmentTile(props: {
  mimeType?: string | null;
  storageNotice?: string;
  onOpen?: () => void;
  name: string;
  previewUrl?: string;
  busy?: string;
  onRemove?: () => void;
  removeLabel?: string;
  error?: string;
}) {
  const { storageNotice, ...rest } = props;
  return <AttachmentSquare {...rest} note={storageNotice} />;
}

/** Tile untuk lampiran yang masih di composer: membuat (dan membersihkan) object URL
 * pratinjau sendiri supaya tidak bocor, dan membaca baris awal file teks. */
export function ComposerAttachmentTile({
  attachment,
  onRemove,
  removeLabel,
  errorLabel,
  busyLabel,
  compressionLabel,
  onAnnotate,
}: {
  attachment: ChatAttachment;
  onRemove: () => void;
  removeLabel: string;
  errorLabel?: string;
  busyLabel?: string;
  compressionLabel?: string;
  onAnnotate?: () => void;
}) {
  const file = attachment.file;
  const [previewUrl, setPreviewUrl] = useState<string | undefined>(undefined);
  const [previewText, setPreviewText] = useState<string | null>(null);

  useEffect(() => {
    if (!file || !file.type.startsWith("image/")) {
      setPreviewUrl(undefined);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    let cancelled = false;
    setPreviewText(null);
    if (file) void readTextPreview(file).then((text) => !cancelled && setPreviewText(text));
    return () => {
      cancelled = true;
    };
  }, [file]);

  return (
    <AttachmentSquare
      name={attachment.name ?? file?.name ?? "file"}
      mimeType={file?.type}
      previewUrl={previewUrl}
      previewText={previewText}
      onRemove={onRemove}
      removeLabel={removeLabel}
      error={errorLabel}
      busy={attachment.compressing ? busyLabel : undefined}
      note={compressionLabel}
      onAnnotate={file && file.type.startsWith("image/") && !attachment.compressing && !attachment.issue ? onAnnotate : undefined}
      pinCount={getAnnotation(file)?.pins.length}
    />
  );
}

/** Deretan tile pada pesan pengguna (rata kanan). Pesan lama yang hanya punya
 * `fileNames` tetap tampil sebagai tile tanpa pratinjau. */
export function MessageAttachmentTiles({
  attachments,
  fileNames,
}: {
  attachments?: MessageAttachment[];
  fileNames?: string[];
}) {
  const items: Array<{
    name: string;
    mimeType?: string | null;
    previewUrl?: string;
    fileId?: string;
  }> =
    attachments && attachments.length > 0
      ? attachments
      : (fileNames ?? []).map((name) => ({ name }));
  if (items.length === 0) return null;
  return (
    <div className="flex flex-wrap justify-end gap-2">
      {items.map((item, index) => (
        <ChatAttachmentTile
          key={`${item.name}-${index}`}
          name={item.name}
          mimeType={item.mimeType}
          previewUrl={item.previewUrl}
          storageNotice={item.fileId ? undefined : "Not stored"}
          onOpen={
            item.fileId
              ? () =>
                  openFilePreview({
                    fileId: item.fileId as string,
                    name: item.name,
                    mimeType: item.mimeType,
                  })
              : undefined
          }
        />
      ))}
    </div>
  );
}
