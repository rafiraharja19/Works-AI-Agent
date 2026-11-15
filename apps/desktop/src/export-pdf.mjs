// Ekspor percakapan ke PDF (14b-L L3.15b). Renderer hanya mengirim HTML hasil `buildConversationExport` dan nama berkas yang disarankan;
// jalur tujuan selalu dipilih pengguna lewat dialog simpan sistem (renderer tidak pernah memberi jalur). Dependensi diinjeksi agar bisa diuji tanpa Electron.

export const MAX_EXPORT_HTML = 20 * 1024 * 1024;

/** Nama berkas aman: tanpa pemisah jalur/karakter terlarang Windows, tanpa ekstensi sebelumnya, maks. 120 karakter. */
export function safePdfName(value) {
  const base = String(value ?? "")
    .replace(/\.(pdf|html?|md)$/i, "")
    .replace(/[\/:*?"<>|\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "")
    .slice(0, 120)
    .trim();
  return `${base || "conversation"}.pdf`;
}

export function validateExportRequest(request) {
  if (!request || typeof request !== "object") throw new Error("permintaan ekspor tidak valid");
  const { html, filename } = request;
  if (typeof html !== "string" || html.length === 0 || html.length > MAX_EXPORT_HTML) throw new Error("isi ekspor tidak valid");
  if (typeof filename !== "string") throw new Error("nama berkas tidak valid");
  return { html, filename: safePdfName(filename) };
}

/**
 * @param {unknown} request  { html, filename }
 * @param {object} deps
 * @param {(defaultName: string) => Promise<string | null>} deps.chooseTarget  dialog simpan; null bila dibatalkan
 * @param {(html: string) => Promise<Buffer>} deps.render  html → PDF (jendela tersembunyi tanpa JS dan tanpa jaringan)
 * @param {(path: string, data: Buffer) => Promise<void>} deps.write
 * @returns {Promise<{ saved: boolean }>}
 */
export async function exportPdf(request, { chooseTarget, render, write }) {
  const { html, filename } = validateExportRequest(request);
  const target = await chooseTarget(filename);
  if (!target) return { saved: false };
  const data = await render(html);
  await write(/\.pdf$/i.test(target) ? target : `${target}.pdf`, data);
  return { saved: true };
}
