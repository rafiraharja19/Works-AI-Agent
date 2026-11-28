/** Pastikan nama berakhiran `.ext` (tanpa menggandakan bila sudah ada). */
export function withExtension(name: string, ext: string): string {
  const suffix = `.${ext}`;
  return name.toLowerCase().endsWith(suffix) ? name : `${name}${suffix}`;
}
