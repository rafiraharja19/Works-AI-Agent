import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { openFilePreview } from "@/lib/file-preview";
import { FileTypeIcon } from "@/components/file-type-icon";
import { readTextPreview } from "@/lib/files/preview";
import type { ChatAttachment, MessageAttachment } from "@/lib/chat-store";
import { UnstyledButton } from "@/components/ui/unstyled";

/** Tile lampiran persegi panjang (Fase 30.4 B9): thumbnail 40 px (foto, baris awal teks, atau ikon ekstensi)
 * di kiri, nama berkas di kanan; klik membuka pratinjau bila `onOpen` ada. X per item saat hover/fokus. */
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
      className={`group relative flex h-14 w-52 shrink-0 items-center gap-2 overflow-hidden rounded-xl border p-2 text-left text-foreground ${onOpen ? "cursor-pointer " : ""}${
        error ? "border-destructive bg-destructive/10" : "border-emphasis bg-surface"
      }`}
    >
      <div className="relative flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg">
        {showImage ? (
          <img src={previewUrl} alt={name} className="absolute inset-0 size-full object-cover" onError={() => setImageFailed(true)} />
        ) : kind === "text" ? (
          <pre aria-label={name} className="absolute inset-0 overflow-hidden whitespace-pre-wrap break-all font-mono text-caption leading-tight text-muted-foreground">
            {previewText}
          </pre>
        ) : (
          <FileTypeIcon name={name} mimeType={mimeType} className="h-8 w-auto shrink-0" />
        )}
      </div>
      <span className="min-w-0 flex-1 truncate text-callout">{name}</span>
      {error ? (
        <span className="absolute inset-x-0 bottom-0 line-clamp-2 bg-destructive px-1 py-0.5 text-center text-caption font-semibold leading-tight text-destructive-foreground">{error}</span>
      ) : busy ? (
        <span role="status" className="absolute inset-x-0 bottom-0 animate-pulse bg-surface/90 px-1 py-0.5 text-center text-caption font-semibold leading-tight">
          {busy}
        </span>
      ) : null}
      {onRemove && (
        <UnstyledButton
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onRemove();
          }}
          aria-label={removeLabel ? `${removeLabel}: ${name}` : name}
          className="absolute right-1 top-1 flex size-5 items-center justify-center rounded-full border border-emphasis bg-surface text-foreground shadow transition-opacity hover:bg-destructive hover:text-destructive-foreground focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:opacity-0"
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
}: {
  attachment: ChatAttachment;
  onRemove: () => void;
  removeLabel: string;
  errorLabel?: string;
  busyLabel?: string;
  compressionLabel?: string;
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
