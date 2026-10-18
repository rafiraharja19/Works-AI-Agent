import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { useI18n, type TranslationKey } from "@/lib/i18n";
import {
  parseDriveFolder,
  readDriveFolderRaw,
  subscribeDriveFolder,
  type DriveFolder,
} from "./google/folder-pref";
import { saveLazy } from "./save-file";
import { chooseDriveFolder } from "./sinks/drive";
import { FileSourceError, type SinkId } from "./types";

const DRIVE_TOAST = "files-save-drive";

/** Folder Drive tujuan yang diingat (reaktif; null = belum dipilih). */
export function useDriveFolder(): DriveFolder | null {
  const raw = useSyncExternalStore(subscribeDriveFolder, readDriveFolderRaw, () => null);
  return useMemo(() => parseDriveFolder(raw), [raw]);
}

/**
 * Logika "simpan" bersama untuk semua tombol: cegah klik ganda, toast progres/sukses/galat.
 * Unduh lokal tidak menampilkan toast sukses (browser sudah memberi umpan balik).
 * Panggil `save` langsung dari handler klik (token Drive butuh gestur pengguna).
 */
export function useSaveFile() {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);

  const save = useCallback(
    async (getBlob: () => Promise<Blob>, name: string, sink: SinkId = "local") => {
      if (busy) return;
      setBusy(true);
      if (sink === "drive") toast.loading(t("files.save.saving"), { id: DRIVE_TOAST });
      try {
        const result = await saveLazy(getBlob, name, sink);
        toast.dismiss(DRIVE_TOAST);
        if (!result.ok) {
          if (result.code !== "cancelled") {
            toast.error(t(`files.error.${result.code}` as TranslationKey));
          }
        } else if (sink === "drive") {
          const link = result.url;
          const message = result.folderName
            ? t("files.save.driveDoneIn", { name, folder: result.folderName })
            : t("files.save.driveDone", { name });
          toast.success(message, {
            action: link
              ? { label: t("files.save.open"), onClick: () => window.open(link, "_blank", "noopener") }
              : undefined,
          });
        }
      } catch {
        toast.dismiss(DRIVE_TOAST);
        toast.error(t("files.save.failed"));
      } finally {
        setBusy(false);
      }
    },
    [busy, t],
  );

  /** Ganti folder tujuan Drive (tanpa menyimpan). Panggil langsung dari handler klik. */
  const changeFolder = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      const folder = await chooseDriveFolder();
      if (folder) toast.success(t("files.save.folderSet", { folder: folder.name }));
    } catch (error) {
      const code = error instanceof FileSourceError ? error.code : "unavailable";
      if (code !== "cancelled") toast.error(t(`files.error.${code}` as TranslationKey));
    } finally {
      setBusy(false);
    }
  }, [busy, t]);

  return { busy, save, changeFolder };
}
