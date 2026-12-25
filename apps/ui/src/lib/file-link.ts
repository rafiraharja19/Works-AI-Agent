/**
 * Pengurai jalur berkas untuk tautan di jawaban chat (34.18c). Hanya memeriksa bentuk teks, tidak
 * menyentuh disk. Aturan akses tetap ditegakkan pembuka berkas (34.18a); di sini UNC, jalur
 * perangkat, dan skema selain `file:` lokal tidak pernah menjadi tautan.
 */
export type FileLink = { path: string; line?: number };

const KNOWN_EXTENSION =
  /\.(tsx?|jsx?|mjs|cjs|jsonc?|md|markdown|mdx|txt|csv|tsv|py|ipynb|rb|go|rs|java|kt|swift|c|h|cpp|hpp|cs|php|sql|sh|ps1|bat|cmd|ya?ml|toml|ini|cfg|conf|xml|html?|css|scss|less|svg|png|jpe?g|gif|webp|pdf|docx|xlsx|pptx|log|lock|gradle|vue|svelte|dart|lua|r|ex|exs|prisma|proto)$/i;

function decode(text: string): string | null {
  try {
    return decodeURIComponent(text);
  } catch {
    return null;
  }
}

function toFileLink(input: string): FileLink | null {
  let text = input;
  if (/^file:/i.test(text)) {
    const local = /^file:\/\/(?:localhost)?\/([a-z]:[\\/].*)$/i.exec(text);
    if (!local) return null;
    text = local[1];
  }
  text = text.replace(/^\/(?=[a-z]:)/i, "");
  const suffix = /(?::(\d+)(?::\d+)?|#L(\d+)(?:-L?\d+)?)$/i.exec(text);
  const line = suffix ? Number(suffix[1] ?? suffix[2]) : undefined;
  text = suffix ? text.slice(0, suffix.index) : text.replace(/#[^\\/.#]*$/, "");
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f<>"|?*]/.test(text)) return null;
  if (/^[\\/]{2}/.test(text) || /^[%~$#]|^\/api\//i.test(text)) return null;
  if (text.replace(/^[a-z]:[\\/]/i, "").includes(":")) return null;
  return /[^\\/.]\.[a-z0-9]{1,8}$/i.test(text) ? { path: text, line } : null;
}

/** `href` tautan markdown; react-markdown mengirimnya ter-encode (`%5C`, `%20`). */
export function parseFileLink(href: string): FileLink | null {
  const text = decode(href);
  return text === null ? null : toFileLink(text);
}

/** Teks di dalam backtick: lebih ketat, supaya kode biasa (`console.log`) tidak jadi tautan. */
export function parseCodeFileLink(code: string): FileLink | null {
  if (code !== code.trim() || /^-|[='";`]/.test(code) || /^[\\/](?![\\/])/.test(code)) return null;
  if (/\s/.test(code) && (!/^[a-z]:[\\/]/i.test(code) || /\s-|\s[a-z]:[\\/]/i.test(code))) return null;
  const link = toFileLink(/^file:/i.test(code) ? (decode(code) ?? "") : code);
  if (!link || !KNOWN_EXTENSION.test(link.path)) return null;
  const bare = !/[\\/]/.test(link.path) && link.line === undefined;
  return bare && /^[A-Z][A-Za-z0-9]*\.js$|^(console|Math|res|req|response|request)\./.test(link.path) ? null : link;
}

/**
 * Tautan atau gambar relatif di dokumen Markdown (34.18d), dihitung dari folder dokumen itu. `..` boleh, tetapi tidak
 * melewati akar drive atau share. Null untuk absolut, UNC, perangkat, atau berskema. Izin baca tetap diputus proses
 * utama; pembatasan gambar ke folder dokumen ada di `doc-markdown.tsx`.
 * shortcut: berkas tanpa ekstensi (`LICENSE`) tidak jadi tautan, sama dengan tautan berkas di chat.
 */
export function resolveDocLink(docPath: string, href: string): FileLink | null {
  const link = parseFileLink(href);
  if (!link || /^[a-z]:|^[\\/]/i.test(link.path)) return null;
  const folder = docPath.replace(/[\\/][^\\/]*$/, "");
  const root = /^([a-z]:|[\\/]{2}[^\\/]+[\\/][^\\/]+)/i.exec(folder)?.[0] ?? "";
  const parts = folder.slice(root.length).split(/[\\/]/).filter(Boolean);
  for (const part of link.path.split(/[\\/]/)) {
    if (part === "" || part === ".") continue;
    if (part === "..") {
      if (!parts.pop()) return null;
      continue;
    }
    // Windows membuang titik dan spasi di ujung nama: `.. ` akan menjadi `..` saat dibuka.
    if (/[. ]$/.test(part)) return null;
    parts.push(part);
  }
  return { path: [root, ...parts].join("\\"), line: link.line };
}
