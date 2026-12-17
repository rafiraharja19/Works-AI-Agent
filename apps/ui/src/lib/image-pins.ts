import type { DrawOp } from "@/components/side-chat-draw";

/** Anotasi gambar dengan pin (34.9e). Catatan menempel pada File lewat WeakMap, jadi ikut lampiran tanpa mengubah tipe `ChatAttachment`. */
export const MAX_PINS = 10;
export const MAX_PIN_NOTE = 120;

export type PinNote = { n: number; text: string };
/** `source` = gambar asli tanpa coretan, supaya editor dapat dibuka lagi tanpa menggambar dua kali. */
export type Annotation = { source: File; ops: DrawOp[]; pins: PinNote[] };

const annotations = new WeakMap<File, Annotation>();

export const setAnnotation = (file: File, annotation: Annotation) => void annotations.set(file, annotation);
export const getAnnotation = (file: File | null | undefined): Annotation | undefined => (file ? annotations.get(file) : undefined);

/** Pin dari urutan op: nomor = urutan pin, batas jumlah dan panjang catatan dipaksa di sini. */
export function pinsFromOps(ops: readonly DrawOp[]): PinNote[] {
  const pins: PinNote[] = [];
  for (const op of ops) if (op.tool === "pin" && pins.length < MAX_PINS) pins.push({ n: pins.length + 1, text: op.text.trim().slice(0, MAX_PIN_NOTE) });
  return pins;
}

/** Daftar catatan bernomor untuk model; "" bila tak ada catatan berisi. Catatan milik pemilik, bukan konten web. */
export function pinNotesText(files: readonly (File | null | undefined)[]): string {
  const blocks: string[] = [];
  for (const file of files) {
    const notes = getAnnotation(file)?.pins.filter((pin) => pin.text);
    if (file && notes && notes.length > 0) blocks.push([`Image notes (${file.name}; numbers match the pins drawn on the image):`, ...notes.map((pin) => `${pin.n}. ${pin.text}`)].join("\n"));
  }
  return blocks.join("\n\n");
}

export const withPinNotes = (text: string, files: readonly (File | null | undefined)[]): string => {
  const notes = pinNotesText(files);
  return notes ? (text ? `${text}\n\n${notes}` : notes) : text;
};
