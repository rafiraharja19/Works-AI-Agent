import { Upload } from "lucide-react";
import type { FileSource, PickOptions } from "../types";

/** Pemilih file bawaan browser lewat <input type=file> sementara. */
function pickLocal({ accept, multiple = true }: PickOptions): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = multiple;
    if (accept) input.accept = accept;
    input.style.display = "none";
    // Dilampirkan ke DOM: sebagian browser (Safari lama) tidak memicu `change` pada input terlepas.
    document.body.appendChild(input);

    const finish = (files: File[]) => {
      input.remove();
      resolve(files);
    };
    input.addEventListener("change", () => finish(Array.from(input.files ?? [])), { once: true });
    // Dialog ditutup tanpa memilih => bukan galat, hasil kosong.
    input.addEventListener("cancel", () => finish([]), { once: true });
    input.click();
  });
}

export const localSource: FileSource = {
  id: "local",
  labelKey: "files.source.local",
  icon: Upload,
  available: () => typeof document !== "undefined",
  pick: pickLocal,
};
