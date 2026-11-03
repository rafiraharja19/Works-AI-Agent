/** 14b.10e-4: pratinjau isi lampiran untuk tile persegi (teks/kode); jenis lain memakai ikon ekstensi. */
const TEXT_EXTENSIONS = new Set([
  "txt", "md", "markdown", "csv", "tsv", "json", "jsonl", "yaml", "yml", "toml", "ini", "log", "xml", "html", "css",
  "js", "jsx", "ts", "tsx", "py", "rb", "go", "rs", "java", "c", "h", "cpp", "cs", "php", "sh", "sql",
]);
const PREVIEW_BYTES = 2048;
const PREVIEW_LINES = 6;

export function isTextPreviewable(file: Pick<File, "name" | "type">): boolean {
  if (file.type.startsWith("text/") || file.type === "application/json") return true;
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return file.name.includes(".") && TEXT_EXTENSIONS.has(ext);
}

function readSlice(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

/** Baris awal file teks (≤ 2 KB dibaca); `null` bila bukan teks, kosong, atau gagal dibaca. */
export async function readTextPreview(file: File): Promise<string | null> {
  if (!isTextPreviewable(file)) return null;
  try {
    const text = await readSlice(file.slice(0, PREVIEW_BYTES));
    if (text.includes("\u0000")) return null;
    const lines = text.replace(/\r\n/g, "\n").split("\n").slice(0, PREVIEW_LINES).join("\n").trim();
    return lines || null;
  } catch {
    return null;
  }
}
