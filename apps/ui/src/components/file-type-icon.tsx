/** Kategori tampilan ikon file: warna + label pada lembar berlipat (ala ikon dokumen). */
type IconSpec = { color: string; label: string };

const BY_EXTENSION: Record<string, IconSpec> = {
  pdf: { color: "#E0524F", label: "PDF" },
  doc: { color: "#2B6CB0", label: "DOC" },
  docx: { color: "#2B6CB0", label: "DOC" },
  rtf: { color: "#2B6CB0", label: "RTF" },
  odt: { color: "#2B6CB0", label: "ODT" },
  xls: { color: "#2F855A", label: "XLS" },
  xlsx: { color: "#2F855A", label: "XLS" },
  ods: { color: "#2F855A", label: "ODS" },
  csv: { color: "#2F855A", label: "CSV" },
  ppt: { color: "#DD6B20", label: "PPT" },
  pptx: { color: "#DD6B20", label: "PPT" },
  odp: { color: "#DD6B20", label: "ODP" },
  zip: { color: "#B7791F", label: "ZIP" },
  rar: { color: "#B7791F", label: "RAR" },
  "7z": { color: "#B7791F", label: "7Z" },
  tar: { color: "#B7791F", label: "TAR" },
  gz: { color: "#B7791F", label: "GZ" },
  mp3: { color: "#805AD5", label: "MP3" },
  wav: { color: "#805AD5", label: "WAV" },
  m4a: { color: "#805AD5", label: "M4A" },
  ogg: { color: "#805AD5", label: "OGG" },
  mp4: { color: "#6B46C1", label: "MP4" },
  mov: { color: "#6B46C1", label: "MOV" },
  webm: { color: "#6B46C1", label: "WEBM" },
  mkv: { color: "#6B46C1", label: "MKV" },
  txt: { color: "#718096", label: "TXT" },
  md: { color: "#718096", label: "MD" },
  log: { color: "#718096", label: "LOG" },
  ini: { color: "#718096", label: "INI" },
  env: { color: "#4A5568", label: "ENV" },
  json: { color: "#4A5568", label: "JSON" },
  html: { color: "#C05621", label: "HTML" },
  png: { color: "#319795", label: "PNG" },
  jpg: { color: "#319795", label: "JPG" },
  jpeg: { color: "#319795", label: "JPG" },
  gif: { color: "#319795", label: "GIF" },
  webp: { color: "#319795", label: "WEBP" },
  svg: { color: "#319795", label: "SVG" },
};

const CODE_EXTENSIONS = new Set([
  "js", "ts", "tsx", "jsx", "py", "java", "c", "cpp", "cs", "go", "rs", "php", "rb", "sql", "sh", "css",
  "yml", "yaml", "toml", "xml", "ps1", "bat", "cmd",
]);

function specFor(name: string, mimeType?: string | null): IconSpec {
  const trimmed = name.trim();
  const lower = trimmed.toLowerCase();
  if (lower === ".env" || lower.endsWith("/.env") || lower.endsWith("\\.env")) {
    return BY_EXTENSION.env!;
  }
  const dot = trimmed.lastIndexOf(".");
  const ext = dot > 0 ? trimmed.slice(dot + 1).toLowerCase() : "";
  if (BY_EXTENSION[ext]) return BY_EXTENSION[ext];
  if (CODE_EXTENSIONS.has(ext)) return { color: "#4A5568", label: ext.toUpperCase().slice(0, 4) };
  const mime = (mimeType ?? "").toLowerCase();
  if (mime.startsWith("image/")) return { color: "#319795", label: "IMG" };
  if (mime.startsWith("audio/")) return { color: "#805AD5", label: "AUDIO" };
  if (mime.startsWith("video/")) return { color: "#6B46C1", label: "VIDEO" };
  if (mime === "application/pdf") return BY_EXTENSION.pdf;
  return { color: "#718096", label: ext ? ext.toUpperCase().slice(0, 4) : "FILE" };
}

/** Ikon dokumen berwarna sesuai jenis file (PDF merah, Word biru, Excel hijau, dst.). */
export function FileTypeIcon({
  name,
  mimeType,
  className,
}: {
  name: string;
  mimeType?: string | null;
  className?: string;
}) {
  const { color, label } = specFor(name, mimeType);
  return (
    <svg viewBox="0 0 48 60" className={className} aria-hidden="true" focusable="false">
      <path d="M6 2h26l14 14v40a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V6a4 4 0 0 1 4-4Z" fill={color} />
      <path d="M32 2l14 14H36a4 4 0 0 1-4-4V2Z" fill="#fff" fillOpacity="0.35" />
      <text
        x="24"
        y="42"
        textAnchor="middle"
        fontSize={label.length > 3 ? 11 : 14}
        fontWeight="800"
        fill="#fff"
        fontFamily="system-ui, sans-serif"
      >
        {label}
      </text>
    </svg>
  );
}
