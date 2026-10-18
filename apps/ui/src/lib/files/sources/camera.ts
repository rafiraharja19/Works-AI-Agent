import { Camera } from "lucide-react";
import { MAX_FILES_PER_MESSAGE } from "@/lib/upload-limits";
import { requestCamera } from "../camera/controller";
import type { FileSource } from "../types";

/** Kamera realtime (getUserMedia). Hasil: foto JPEG sebagai File, masuk jalur lampiran biasa. */
export const cameraSource: FileSource = {
  id: "camera",
  labelKey: "files.source.camera",
  icon: Camera,
  available: () =>
    typeof navigator !== "undefined" &&
    typeof window !== "undefined" &&
    window.isSecureContext &&
    typeof navigator.mediaDevices?.getUserMedia === "function",
  // Slot habis => item menu dinonaktifkan (bukan dialog yang tak bisa memotret).
  disabled: ({ maxFiles }) => maxFiles !== undefined && maxFiles <= 0,
  pick: ({ maxFiles }) => requestCamera(maxFiles ?? MAX_FILES_PER_MESSAGE),
};
