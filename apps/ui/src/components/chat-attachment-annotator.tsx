import { useEffect, useState } from "react";
import { DrawOnScreenshot } from "@/components/side-chat-draw";
import { inheritWebOrigin } from "@/lib/browser/web-attachment";
import { getAnnotation, pinsFromOps, setAnnotation } from "@/lib/image-pins";
import { notify } from "@/lib/notify";
import { MB, maxProcessBytes } from "@/lib/upload-limits";

/**
 * Editor pin untuk lampiran gambar di composer (34.9e): memakai komponen Draw yang sama. Selalu mengedit gambar asli (`source`) dengan op tersimpan,
 * jadi membuka ulang tidak menggambar pin dua kali. Hasilnya berkas baru yang mewarisi tanda web berkas lama dan membawa catatan pinnya.
 */
export function AttachmentAnnotator({ file, onDone, onCancel }: { file: File; onDone: (next: File) => void; onCancel: () => void }) {
  const annotation = getAnnotation(file);
  const source = annotation?.source ?? file;
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const objectUrl = URL.createObjectURL(source);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [source]);
  if (!url) return null;
  return (
    <DrawOnScreenshot
      variant="annotate"
      imageUrl={url}
      initialOps={annotation?.ops}
      fileName={`${source.name.replace(/\.[^.]+$/, "")}-pins.png`}
      onCancel={onCancel}
      onSend={(png, ops) => {
        if (ops.length === 0) {
          inheritWebOrigin(file, source);
          onDone(source);
          return;
        }
        if (png.size > maxProcessBytes(png)) {
          notify.error(`The annotated image is too large (max ${maxProcessBytes(png) / MB} MB). Remove some marks or use a smaller image.`);
          return;
        }
        inheritWebOrigin(file, png);
        setAnnotation(png, { source, ops, pins: pinsFromOps(ops) });
        onDone(png);
      }}
    />
  );
}
