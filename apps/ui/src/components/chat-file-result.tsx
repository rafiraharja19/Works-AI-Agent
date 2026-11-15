import { FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useChatStore } from "@/lib/chat-store";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { openFilePreview, previewKind } from "@/lib/file-preview";
import { formatSize } from "@/lib/upload-limits";

/** Label jenis ("Markdown", "PDF", "XLSX"); kosong bila tanpa ekstensi. */
function kindLabel(name: string): string {
  const dot = name.lastIndexOf(".");
  if (dot <= 0 || dot === name.length - 1) return "";
  const ext = name.slice(dot + 1);
  return ext.toLowerCase() === "md" ? "Markdown" : ext.toUpperCase();
}

/**
 * Kartu berkas inline di jawaban bot (7.8, mockup `ci-report.md`): ikon, nama, "jenis · ukuran", Preview.
 * Klik kartu atau Preview membuka preview berkas yang ada (`openFilePreview`); jenis tanpa preview hanya menampilkan info.
 */
export function ChatFileResult({ name, mimeType, sizeBytes, storagePath }: { name: string; mimeType?: string | null; sizeBytes?: number | null; storagePath: string }) {
  const { t } = useI18n();
  const meta = [kindLabel(name), typeof sizeBytes === "number" ? formatSize(sizeBytes) : ""].filter(Boolean).join(" · ");
  const canPreview = previewKind(name, mimeType) !== "unsupported";
  const { conversationId } = useChatStore();
  const bridge = typeof window === "undefined" ? undefined : window.works?.desktop;
  // Membuka dengan aplikasi bawaan (L5.7): proses utama menolak berkas di luar folder kerja/izin atau jenis yang tidak aman ("" = berhasil).
  const openExternally = () => {
    void bridge!.openFile(storagePath, conversationId).then(
      (error) => error && notify.error(t("bot.fileOpenFailed")),
      () => notify.error(t("bot.fileOpenFailed")),
    );
  };
  const open = () => openFilePreview({ fileId: storagePath, name, mimeType, storagePath });
  return (
    <div
      data-file-result
      onClick={canPreview ? open : undefined}
      className={`flex w-full max-w-[340px] items-center gap-2.5 rounded-xl border border-border bg-background px-3 py-2.5 ${canPreview ? "cursor-pointer" : ""}`}
    >
      <FileText className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-callout" title={name}>
          {name}
        </p>
        {meta && <p className="text-footnote text-muted-foreground">{meta}</p>}
      </div>
      {bridge?.openFile && (
        <Button
          variant="secondary"
          size="sm"
          className="min-h-8"
          onClick={(event) => {
            event.stopPropagation();
            openExternally();
          }}
        >
          {t("bot.fileOpen")}
        </Button>
      )}
      {canPreview && (
        <Button
          variant="secondary"
          size="sm"
          className="min-h-8"
          onClick={(event) => {
            event.stopPropagation();
            open();
          }}
        >
          {t("bot.filePreview")}
        </Button>
      )}
    </div>
  );
}
