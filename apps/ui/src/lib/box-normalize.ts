/**
 * Phase 206b: perapih tepi kotak diagram teks (box drawing Unicode garis tunggal).
 *
 * Probe live phase 206 menunjukkan ±17% diagram bertepi kanan tertutup meleset, karena label lebih panjang dari kotak
 * atau spasi isi tidak sama. Perbaikan ini deterministik dan konservatif:
 * - hanya kotak `┌─┐ … └─┘` yang tepi kirinya lurus;
 * - isi tiap baris disamakan lebarnya (tepi kanan dipindah ke kolom yang sama);
 * - kotak dilebarkan ke kanan hanya bila tidak ada karakter lain di sebelah kanan kotak pada baris-baris kotak;
 * - kasus lain (tepi kiri meleset, konten di kanan yang akan tergeser, karakter lebar) dibiarkan apa adanya.
 */

const HORIZONTAL = new Set(["─", "┬", "┴", "┼"]);
const DIVIDER_FILL = new Set(["─", "┬", "┴", "┼"]);

interface Box {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

function isWide(ch: string): boolean {
  const cp = ch.codePointAt(0) ?? 0;
  return (
    (cp >= 0x1100 && cp <= 0x115f) ||
    (cp >= 0x2e80 && cp <= 0xa4cf) ||
    (cp >= 0xac00 && cp <= 0xd7a3) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0xfe30 && cp <= 0xfe6f) ||
    (cp >= 0xff00 && cp <= 0xff60) ||
    (cp >= 0xffe0 && cp <= 0xffe6) ||
    (cp >= 0x1f300 && cp <= 0x1faff)
  );
}

/** Ujung kanan garis horizontal kotak yang dimulai di `start` (setelah sudut kiri), atau -1. */
function runEnd(row: string[], start: number, corner: string): number {
  let i = start;
  while (i < row.length && HORIZONTAL.has(row[i])) i += 1;
  return i > start && row[i] === corner ? i : -1;
}

function findBoxes(grid: string[][]): Box[] {
  const boxes: Box[] = [];
  for (let top = 0; top < grid.length; top += 1) {
    const row = grid[top];
    for (let left = 0; left < row.length; left += 1) {
      if (row[left] !== "┌") continue;
      const right = runEnd(row, left + 1, "┐");
      if (right < 0) continue;
      let bottom = top + 1;
      while (bottom < grid.length && (grid[bottom][left] === "│" || grid[bottom][left] === "├"))
        bottom += 1;
      if (bottom >= grid.length || grid[bottom][left] !== "└" || bottom === top + 1) continue;
      if (runEnd(grid[bottom], left + 1, "┘") < 0) continue;
      boxes.push({ top, bottom, left, right });
    }
  }
  return boxes;
}

/** Kolom tepi kanan sebuah baris isi: `│`/`┤` pertama sesudah tepi kiri. */
function contentEdge(row: string[], left: number): number {
  for (let i = left + 1; i < row.length; i += 1) if (row[i] === "│" || row[i] === "┤") return i;
  return -1;
}

function rebuildBorder(
  row: string[],
  left: number,
  oldRight: number,
  width: number,
  cornerL: string,
  cornerR: string,
): string[] {
  const inner = row.slice(left + 1, oldRight);
  const filled = inner.concat(Array(Math.max(0, width - inner.length)).fill("─")).slice(0, width);
  return [...row.slice(0, left), cornerL, ...filled, cornerR, ...row.slice(oldRight + 1)];
}

function repairBox(grid: string[][], box: Box): boolean {
  const topWidth = box.right - box.left - 1;
  const bottomRight = runEnd(grid[box.bottom], box.left + 1, "┘");
  const rows: { index: number; edge: number; divider: boolean; text: string[] }[] = [];
  let needed = topWidth;
  let misaligned = bottomRight !== box.right;
  for (let r = box.top + 1; r < box.bottom; r += 1) {
    const row = grid[r];
    const divider = row[box.left] === "├";
    const edge = contentEdge(row, box.left);
    if (edge < 0) return false;
    const inner = row.slice(box.left + 1, edge);
    if (divider && !inner.every((ch) => DIVIDER_FILL.has(ch))) return false;
    let text = inner;
    if (!divider) {
      while (text.length && text[text.length - 1] === " ") text = text.slice(0, -1);
      needed = Math.max(needed, text.length + 1);
    }
    if (edge !== box.right) misaligned = true;
    rows.push({ index: r, edge, divider, text });
  }
  // Kotak yang sudah sejajar tidak disentuh, meski labelnya menempel tepi kanan.
  if (!misaligned) return false;
  const width = needed;
  if (width > topWidth) {
    // Melebar ke kanan hanya bila tidak ada isi di kanan kotak (agar konten lain tidak tergeser).
    for (let r = box.top; r <= box.bottom; r += 1) {
      const row = grid[r];
      const edge =
        r === box.top
          ? box.right
          : r === box.bottom
            ? bottomRight
            : (rows.find((x) => x.index === r)?.edge ?? -1);
      if (row.slice(edge + 1).some((ch) => ch !== " ")) return false;
    }
  } else {
    // Tanpa pelebaran: konten di kanan baris yang tepinya dipindah tidak boleh ada.
    for (const row of rows) {
      if (row.edge !== box.right && grid[row.index].slice(row.edge + 1).some((ch) => ch !== " "))
        return false;
    }
  }
  grid[box.top] = rebuildBorder(grid[box.top], box.left, box.right, width, "┌", "┐");
  grid[box.bottom] = rebuildBorder(grid[box.bottom], box.left, bottomRight, width, "└", "┘");
  for (const row of rows) {
    const current = grid[row.index];
    const tail = current.slice(row.edge + 1);
    const body = row.divider
      ? row.text.concat(Array(Math.max(0, width - row.text.length)).fill("─")).slice(0, width)
      : row.text.concat(Array(width - row.text.length).fill(" "));
    grid[row.index] = [
      ...current.slice(0, box.left),
      current[box.left],
      ...body,
      row.divider ? "┤" : "│",
      ...tail,
    ];
  }
  return true;
}

/** Perbaiki tepi kotak yang meleset; kembalikan teks asli bila tidak ada yang aman diperbaiki. */
export function normalizeBoxBorders(code: string): string {
  if (!code.includes("┌")) return code;
  const lines = code.split("\n");
  if (lines.some((line) => [...line].some(isWide))) return code;
  const grid = lines.map((line) => [...line.replace(/\r$/, "")]);
  let changed = false;
  // Proses dari kotak paling kanan/bawah supaya pelebaran tidak menggeser koordinat kotak lain yang belum diproses.
  const boxes = findBoxes(grid).sort((a, b) => b.left - a.left || b.top - a.top);
  for (const box of boxes) changed = repairBox(grid, box) || changed;
  if (!changed) return code;
  return grid.map((row) => row.join("").replace(/\s+$/, "")).join("\n");
}
