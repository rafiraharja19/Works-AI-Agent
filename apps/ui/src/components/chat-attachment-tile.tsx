import { useEffect, useState } from "react";
import { DatabaseZap, X } from "lucide-react";
import { openFilePreview } from "@/lib/file-preview";
import { useI18n } from "@/lib/i18n";
import { FileTypeIcon } from "@/components/file-type-icon";
import type { ChatAttachment, MessageAttachment } from "@/lib/chat-store";
import { UnstyledButton } from "@/components/ui/unstyled";

/**
 * Tile file ala Claude.ai: ikon jenis file berwarna di tengah, nama (maks. 2 baris) di bawahnya;
 * gambar tampil sebagai thumbnail penuh. Dipakai di composer (dengan tombol hapus)
 * dan di bubble pesan pengguna (tanpa tombol hapus).
 */
export function ChatAttachmentTile({
  name,
  previewUrl,
  onRemove,
  removeLabel,
  error,
  busy,
  onOpen,
  mimeType,
  storageNotice,
}: {
  mimeType?: string | null;
  storageNotice?: string;
  /** Bila ada, tile bisa diklik (mis. buka file tersimpan). */
  onOpen?: () => void;
  name: string;
  previewUrl?: string;
  /** Label proses (mis. "Mengompres…"): badge berdenyut, tanpa sorotan galat. */
  busy?: string;
  onRemove?: () => void;
  removeLabel?: string;
  /** Label masalah (mis. "12 MB (maks 10)"): tile disorot merah dan badge ekstensi diganti label ini. */
  error?: string;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const showImage = Boolean(previewUrl) && !imageFailed;

  return (
    <div
      title={error ? `${name}: ${error}` : name}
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
      className={`${onOpen ? "cursor-pointer transition-shadow duration-(--duration-fast) ease-(--ease-standard) hover:shadow-popover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent motion-reduce:transition-none " : ""}group relative flex size-28 shrink-0 flex-col justify-between overflow-hidden rounded-xl border p-2.5 text-left text-foreground ${
        error ? "border-destructive bg-destructive/10" : "border-emphasis bg-surface"
      }`}
    >
      {showImage ? (
        <>
          <img
            src={previewUrl}
            alt={name}
            className="absolute inset-0 size-full object-cover"
            onError={() => setImageFailed(true)}
          />
          {error && (
            <span className="absolute bottom-1.5 left-1.5 line-clamp-2 max-w-[calc(100%-0.75rem)] rounded-md bg-destructive px-1.5 py-0.5 text-footnote font-semibold text-destructive-foreground">
              {error}
            </span>
          )}
        </>
      ) : (
        <div className="flex size-full flex-col items-center justify-center gap-1.5">
          <FileTypeIcon
            name={name}
            mimeType={mimeType}
            className={`w-auto shrink-0 ${error || busy ? "h-9" : "h-12"}`}
          />
          <span
            className={`w-full break-all text-center text-footnote font-semibold leading-tight ${
              error || busy ? "line-clamp-1" : "line-clamp-2"
            }`}
          >
            {name}
          </span>
          {error ? (
            <span className="line-clamp-2 max-w-full rounded-md bg-destructive px-1.5 py-0.5 text-center text-footnote font-semibold text-destructive-foreground">
              {error}
            </span>
          ) : busy ? (
            <span
              role="status"
              className="w-fit animate-pulse rounded-md bg-accent/20 px-1.5 py-0.5 text-footnote font-semibold text-foreground"
            >
              {busy}
            </span>
          ) : null}
        </div>
      )}
      {storageNotice && (
        <span className="absolute bottom-1 left-1 inline-flex max-w-[calc(100%-0.5rem)] items-center gap-1 rounded bg-surface/90 px-1 py-0.5 text-caption leading-tight text-muted-foreground">
          <DatabaseZap className="icon-sm shrink-0" aria-hidden />
          <span className="line-clamp-1">{storageNotice}</span>
        </span>
      )}
      {onRemove && (
        <UnstyledButton
          type="button"
          onClick={onRemove}
          aria-label={removeLabel ? `${removeLabel}: ${name}` : name}
          className="absolute right-1 top-1 flex size-6 items-center justify-center rounded-full border border-emphasis bg-surface text-foreground shadow transition-colors hover:bg-destructive hover:text-destructive-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <X className="icon-sm" aria-hidden />
        </UnstyledButton>
      )}
    </div>
  );
}

/** Tile untuk lampiran yang masih di composer: membuat (dan membersihkan) object URL
 * pratinjau sendiri supaya tidak bocor. */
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

  useEffect(() => {
    if (!file || !file.type.startsWith("image/")) {
      setPreviewUrl(undefined);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const name = attachment.name ?? file?.name ?? "file";
  const status = errorLabel ? (
    <p className="line-clamp-2 text-footnote leading-tight text-destructive-text">{errorLabel}</p>
  ) : attachment.compressing ? (
    <p className="text-footnote text-muted-foreground">{busyLabel}</p>
  ) : compressionLabel ? (
    <p className="text-footnote text-muted-foreground">{compressionLabel}</p>
  ) : null;
  const remove = (
    <UnstyledButton
      type="button"
      onClick={onRemove}
      aria-label={`${removeLabel}: ${name}`}
      className="absolute right-1 top-1 flex size-6 items-center justify-center rounded-full border border-emphasis bg-surface text-foreground shadow transition-colors hover:bg-destructive hover:text-destructive-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      <X className="icon-sm" aria-hidden />
    </UnstyledButton>
  );

  // 14b.10a-R: bentuk mengikuti jenis file (bukan halaman): gambar = thumbnail, lainnya = chip; setiap lampiran punya X sendiri.
  if (previewUrl) {
    return (
      <div data-attachment-kind="image" className="relative h-20 w-28 shrink-0 overflow-hidden rounded-xl border border-emphasis bg-surface">
        <img src={previewUrl} alt={name} className="size-full object-cover" />
        {status ? <div className="absolute inset-x-0 bottom-0 bg-surface/90 px-1.5 py-0.5">{status}</div> : null}
        {remove}
      </div>
    );
  }
  return (
    <div data-attachment-kind="chip" className="relative flex h-14 w-56 shrink-0 items-center gap-2 rounded-xl border border-emphasis bg-surface px-2 pr-8 text-foreground">
      <FileTypeIcon name={name} mimeType={file?.type} className="h-8 w-auto shrink-0" />
      <div className="min-w-0 flex-1 text-left">
        <p className="line-clamp-1 text-footnote font-semibold leading-tight">{name}</p>
        {status}
      </div>
      {remove}
    </div>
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
  const { t } = useI18n();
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
          storageNotice={item.fileId ? undefined : t("bot.filesNotStored")}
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
