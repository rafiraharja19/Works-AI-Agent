import { useCallback, useState } from "react";
import { notify } from "@/lib/notify";
import { saveLazy } from "./save-file";
import { FILE_ERROR_TEXT, type SinkId } from "./types";

/**
 * Logika "simpan" bersama untuk semua tombol: cegah klik ganda, toast progres/sukses/galat.
 * Unduh lokal tidak menampilkan toast sukses (browser sudah memberi umpan balik).
 */
export function useSaveFile() {
  const [busy, setBusy] = useState(false);

  const save = useCallback(
    async (getBlob: () => Promise<Blob>, name: string, sink: SinkId = "local") => {
      if (busy) return;
      setBusy(true);
      try {
        const result = await saveLazy(getBlob, name, sink);
        if (!result.ok) {
          if (result.code !== "cancelled") {
            notify.error(FILE_ERROR_TEXT[result.code]);
          }
        }
      } catch {
        notify.error("Could not save the file. Please try again.");
      } finally {
        setBusy(false);
      }
    },
    [busy],
  );

  return { busy, save };
}
