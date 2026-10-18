/** Blok konservatif: konstruk lintas paragraf tetap bersama, tanpa parser baru. */
export function splitStreamingMarkdown(text: string): string[] {
  // Definisi referensi/footnote dan HTML dapat mengubah makna blok sebelumnya.
  if (/\[[^\n]+\]:|^ {0,3}</m.test(text)) return [text];
  const blocks: string[] = [];
  const lines = text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  let start = 0;
  let offset = 0;
  let complex = false;
  let fence: { marker: string; length: number } | undefined;
  let math = false;
  let blank = false;
  for (const raw of lines) {
    const line = raw.replace(/\r?\n$/, "");
    // Heading berindentasi dapat merupakan anak list, jadi bukan batas aman.
    const heading = /^#{1,6}(?:\s|$)/.test(line);
    if (!fence && !math && offset > start && (heading || (blank && !complex && line.trim()))) {
      blocks.push(text.slice(start, offset));
      start = offset;
      complex = false;
    }
    if (fence) {
      const closing = line.match(/^ {0,3}(`+|~+)[ \t]*$/);
      if (closing && closing[1][0] === fence.marker && closing[1].length >= fence.length)
        fence = undefined;
    } else {
      const opening = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
      if (opening && !(opening[1][0] === "`" && opening[2].includes("`"))) {
        fence = { marker: opening[1][0], length: opening[1].length };
        complex = true;
      } else {
        const dollars = line.match(/(?<!\\)\$\$/g)?.length ?? 0;
        if (dollars % 2) math = !math;
        if (dollars) complex = true;
      }
    }
    if (
      /^(?: {4}|\t)|^ {0,3}(?:>|(?:[-+*]|\d+[.)])\s|(?:[-_*]\s*){3,}$)/.test(line) ||
      line.includes("|")
    )
      complex = true;
    blank = !line.trim();
    offset += raw.length;
  }
  blocks.push(text.slice(start));
  return blocks.filter(Boolean);
}
