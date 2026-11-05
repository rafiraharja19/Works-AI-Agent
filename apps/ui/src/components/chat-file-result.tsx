import { File as FileIcon, FileImage, FileMusic, FileSpreadsheet, FileText, FolderOpen, Presentation, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { openFilePreview, previewKind, type PreviewKind } from "@/lib/file-preview";
import { formatSize } from "@/lib/upload-limits";
import { cn } from "@/lib/utils";

const KIND_ICONS: Partial<Record<PreviewKind, LucideIcon>> = {
  image: FileImage,
  audio: FileMusic,
  xlsx: FileSpreadsheet,
  csv: FileSpreadsheet,
  pptx: Presentation,
  pdf: FileText,
  docx: FileText,
  markdown: FileText,
  text: FileText,
};

/** Ekstensi huruf besar sebagai label jenis ("PDF", "XLSX"); kosong bila tidak ada ekstensi. */
function kindLabel(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 && dot < name.length - 1 ? name.slice(dot + 1).toUpperCase() : "";
}

/**
 * Kartu hasil berkas untuk berkas yang dibuat atau diekspor agent (14b.10b-5, AS-11): ikon jenis, nama, jenis · ukuran,
 * Preview (sheet Session rail) dan Show in folder. `onShowInFolder` hanya diberikan di Electron; di remote web tombolnya tidak ada.
 */
export function ChatFileResult({
  fileId,
  name,
  mimeType,
  sizeBytes,
  storagePath,
  onShowInFolder,
  className,
}: {
  fileId: string;
  name: string;
  mimeType?: string | null;
  sizeBytes?: number | null;
  storagePath?: string;
  onShowInFolder?: () => void;
  className?: string;
}) {
  const { t } = useI18n();
  const kind = previewKind(name, mimeType);
  const Icon = KIND_ICONS[kind] ?? FileIcon;
  const meta = [kindLabel(name), typeof sizeBytes === "number" ? formatSize(sizeBytes) : ""].filter(Boolean).join(" · ");
  const canPreview = kind !== "unsupported";
  return (
    <div
      data-file-result
      className={cn("flex w-full max-w-sm items-center gap-3 rounded-xl border border-border bg-card px-4 py-3", className)}
    >
      <Icon className="icon-lg shrink-0 text-muted-foreground" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-body font-semibold text-foreground" title={name}>
          {name}
        </p>
        {meta && <p className="text-footnote text-muted-foreground">{meta}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {canPreview && (
          <Button variant="secondary" size="sm" data-hit onClick={() => openFilePreview({ fileId, name, mimeType, storagePath })}>
            {t("bot.filePreview")}
          </Button>
        )}
        {onShowInFolder && (
          <Button variant="plain" size="sm" data-hit onClick={onShowInFolder}>
            <FolderOpen className="icon-sm" aria-hidden="true" />
            {t("bot.fileShowInFolder")}
          </Button>
        )}
      </div>
    </div>
  );
}
