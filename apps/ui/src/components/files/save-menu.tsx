import { cloneElement, type ReactElement } from "react";
import { Download, FolderOpen } from "lucide-react";
import { GoogleDriveIcon } from "@/components/files/google-drive-icon";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { availableSinks, preloadSinks } from "@/lib/files/save-file";
import { useDriveFolder, useSaveFile } from "@/lib/files/use-save-file";
import { useI18n } from "@/lib/i18n";

type TriggerProps = { onClick?: () => void; disabled?: boolean };

/**
 * Pembungkus tombol "simpan". Tanpa Drive (belum dikonfigurasi) tombol bekerja persis seperti
 * unduhan lokal biasa; dengan Drive, klik membuka menu Unduh / Simpan ke Google Drive.
 *
 * `children` menerima status `busy` dan harus mengembalikan SATU elemen tombol (IconButton atau
 * <button>); tampilan tombol tetap milik pemanggil. `getBlob` malas: export baru jalan saat dipilih.
 */
export function SaveMenu({
  getBlob,
  name,
  disabled,
  children,
}: {
  getBlob: () => Promise<Blob>;
  name: string;
  disabled?: boolean;
  children: (state: { busy: boolean }) => ReactElement<TriggerProps>;
}) {
  const { t } = useI18n();
  const { busy, save, changeFolder } = useSaveFile();
  const folder = useDriveFolder();
  const hasDrive = availableSinks().some((sink) => sink.id === "drive");
  const button = children({ busy });
  const blocked = disabled || busy;

  if (!hasDrive) {
    return cloneElement(button, {
      onClick: () => void save(getBlob, name, "local"),
      disabled: blocked,
    });
  }

  return (
    <DropdownMenu onOpenChange={(open) => open && preloadSinks()}>
      <DropdownMenuTrigger asChild disabled={blocked}>
        {cloneElement(button, { disabled: blocked })}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-52">
        <DropdownMenuItem className="gap-2 py-2" onSelect={() => void save(getBlob, name, "local")}>
          <Download aria-hidden />
          {t("files.save.download")}
        </DropdownMenuItem>
        <DropdownMenuItem className="gap-2 py-2" onSelect={() => void save(getBlob, name, "drive")}>
          <GoogleDriveIcon aria-hidden className="size-4 shrink-0" />
          <span className="flex min-w-0 flex-col">
            {t("files.save.toDrive")}
            <span className="truncate text-xs text-muted-foreground">
              {folder ? folder.name : t("files.save.folderAsk")}
            </span>
          </span>
        </DropdownMenuItem>
        {folder && (
          <DropdownMenuItem className="gap-2 py-2" onSelect={() => void changeFolder()}>
            <FolderOpen aria-hidden />
            {t("files.save.changeFolder")}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
