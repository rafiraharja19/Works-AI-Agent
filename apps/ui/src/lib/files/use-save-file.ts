import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { apiJson } from "@/lib/api";
import { notify } from "@/lib/notify";
import { fetchGoogleStatus, getGoogleStatus, isDriveConfigured, subscribeGoogleStatus } from "./google/status";
import { openPicker } from "./google/picker";
import { preloadSinks, saveLazy } from "./save-file";
import { FILE_ERROR_TEXT, type SinkId } from "./types";

/**
 * Logika "simpan" bersama untuk semua tombol: cegah klik ganda, toast sukses/galat.
 * Unduh lokal tidak menampilkan toast sukses (browser sudah memberi umpan balik).
 * Drive: toast "Saved to Google Drive › {folder}: {name}" dengan Open; galat dengan Retry.
 */
export function useSaveFile() {
  const [busy, setBusy] = useState(false);
  // Folder tujuan Drive mengikuti status Google bersama (berubah dari Settings maupun menu ini).
  const folder = useSyncExternalStore(subscribeGoogleStatus, () => getGoogleStatus()?.drive.save_folder ?? null);

  const driveReady = useSyncExternalStore(subscribeGoogleStatus, isDriveConfigured);
  useEffect(() => preloadSinks(), []);

  const save = useCallback(
    async (getBlob: () => Promise<Blob>, name: string, sink: SinkId = "local"): Promise<boolean> => {
      if (busy) return false;
      setBusy(true);
      try {
        const result = await saveLazy(getBlob, name, sink);
        if (result.ok) {
          if (sink === "drive") {
            const { url } = result;
            notify.action(`Saved to Google Drive › ${result.folderName || "My Drive"}: ${name}`, {
              ...(url ? { label: "Open", onClick: () => window.open(url, "_blank", "noopener,noreferrer") } : {}),
            });
          }
          return true;
        } else if (result.code !== "cancelled") {
          notify.error(FILE_ERROR_TEXT[result.code], { retry: () => void save(getBlob, name, sink) });
        }
        return false;
      } catch {
        notify.error("Could not save the file. Please try again.", { retry: () => void save(getBlob, name, sink) });
        return false;
      } finally {
        setBusy(false);
      }
    },
    [busy],
  );

  /** Pilih folder tujuan lewat Picker Google lalu simpan di backend (token tidak lewat renderer). */
  const changeFolder = useCallback(async () => {
    try {
      const [picked] = await openPicker({ mode: "folder", multiple: false });
      if (!picked) return;
      await apiJson("/api/google/drive/folder", { method: "PUT", json: { id: picked.id, name: picked.name } });
      await fetchGoogleStatus();
    } catch {
      notify.error("Could not change the destination folder. Please try again.");
    }
  }, []);

  return { busy, save, folder, driveReady, changeFolder };
}
